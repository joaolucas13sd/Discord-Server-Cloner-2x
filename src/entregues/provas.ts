import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { naPastaDeDados } from '../armazenamento';
import { lerAte } from '../util/baixar';
import { ErroDeUsuario } from '../util/validacao';
import { rodar, todos, transacao, um } from './banco';
import type { Categoria } from './produtos';

/**
 * A captura de tela que comprova uma entrega: fica em data/entregues-provas/, ligada ao pedido, para consultas futuras. O
 * Discord apaga o link de um anexo depois de um tempo, então guardo a imagem, e não o endereço.
 */

export const LIMITE_DA_PROVA = 8 * 1024 * 1024;
/** Somadas. Passou disso, as mais antigas que já foram publicadas saem do disco (continuam no tópico). */
const TOTAL = 150 * 1024 * 1024;
const PENDENTE_POR = 2 * 24 * 60 * 60_000;
const pasta = (...partes: string[]) => naPastaDeDados('entregues-provas', ...partes);

export interface Prova {
	arquivo: string;
	tamanho: number;
	quem: string;
	em: number;
	confirmada: number;
}

/** O formato, pelo começo do arquivo: o nome e o tipo que vêm com ele podem mentir. */
function formatoDe(b: Buffer): 'png' | 'jpg' | 'webp' | null {
	if (b.length < 100) return null;
	if (b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return b.readUInt32BE(16) >= 64 && b.readUInt32BE(20) >= 64 ? 'png' : null;
	if (b.readUInt16BE(0) === 0xffd8 && b[2] === 0xff) return 'jpg';
	return b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
}

const chaves = (guild: string, categoria: Categoria, pedido: string) => [guild, categoria, pedido] as const;
/** A captura deste pedido: a confirmada ou, sem ela, a última enviada. */
export const provaDo = (guild: string, categoria: Categoria, pedido: string): Prova | null =>
	um<Prova>('SELECT arquivo, tamanho, quem, em, confirmada FROM provas WHERE guild = ? AND categoria = ? AND pedido = ? ORDER BY em DESC, rowid DESC LIMIT 1', ...chaves(guild, categoria, pedido));

const apagarArquivo = (nome: string) => fs.rmSync(pasta(nome), { force: true });
export function lerProva(nome: string | null): Buffer | null {
	try {
		return nome && /^[\w-]+\.(?:png|jpg|webp)$/.test(nome) ? fs.readFileSync(pasta(nome)) : null;
	} catch {
		return null;
	}
}

/** Baixa e guarda a captura que a pessoa acabou de enviar. A anterior, que ainda não valia, sai. */
export async function receberProva(guild: string, categoria: Categoria, pedido: string, anexo: { url: string; size: number }, quem: string): Promise<Prova> {
	const grande = new ErroDeUsuario(`a imagem passa de ${LIMITE_DA_PROVA / 1024 / 1024} MB: envie uma menor`);
	if (anexo.size > LIMITE_DA_PROVA) throw grande;
	const r = await fetch(anexo.url, { signal: AbortSignal.timeout(20_000) });
	if (!r.ok) throw new ErroDeUsuario('não consegui baixar a imagem do Discord: envie de novo');
	const bytes = await lerAte(r, LIMITE_DA_PROVA);
	if (!bytes) throw grande;
	const formato = formatoDe(bytes);
	if (!formato) throw new ErroDeUsuario('esse arquivo não é uma imagem que eu consiga abrir: envie um PNG, JPG ou WEBP');
	const arquivo = `${categoria}-${Date.now().toString(36)}-${randomBytes(6).toString('hex')}.${formato}`;
	fs.mkdirSync(pasta(), { recursive: true });
	fs.writeFileSync(pasta(arquivo), bytes);
	const velhas = transacao(() => {
		const antes = todos<{ arquivo: string }>('SELECT arquivo FROM provas WHERE guild = ? AND categoria = ? AND pedido = ? AND confirmada = 0', ...chaves(guild, categoria, pedido));
		rodar('DELETE FROM provas WHERE guild = ? AND categoria = ? AND pedido = ? AND confirmada = 0', ...chaves(guild, categoria, pedido));
		rodar('INSERT INTO provas (guild, categoria, pedido, arquivo, tamanho, quem, em) VALUES (?, ?, ?, ?, ?, ?, ?)', guild, categoria, pedido, arquivo, bytes.length, quem, Date.now());
		return antes;
	});
	for (const v of velhas) apagarArquivo(v.arquivo);
	return provaDo(guild, categoria, pedido)!;
}

/** O entregador conferiu a prévia: a captura passa a valer. Só a que ele viu. */
export const confirmarProva = (guild: string, categoria: Categoria, pedido: string, arquivo: string): boolean =>
	rodar('UPDATE provas SET confirmada = 1 WHERE guild = ? AND categoria = ? AND pedido = ? AND arquivo = ?', ...chaves(guild, categoria, pedido), arquivo) > 0;

/** As de um pedido de teste, quando ele some. */
export function apagarProvas(guild: string, categoria: Categoria, pedido: string): void {
	for (const { arquivo } of todos<{ arquivo: string }>('SELECT arquivo FROM provas WHERE guild = ? AND categoria = ? AND pedido = ?', ...chaves(guild, categoria, pedido))) apagarArquivo(arquivo);
	rodar('DELETE FROM provas WHERE guild = ? AND categoria = ? AND pedido = ?', ...chaves(guild, categoria, pedido));
}

/** Tira do disco as que ninguém confirmou e, se passar do total, as mais antigas que já estão publicadas. */
export function limparProvas(): void {
	const sair = todos<{ arquivo: string }>('SELECT arquivo FROM provas WHERE confirmada = 0 AND em < ?', Date.now() - PENDENTE_POR);
	for (const { arquivo } of sair) {
		rodar('DELETE FROM provas WHERE arquivo = ?', arquivo);
		apagarArquivo(arquivo);
	}
	let total = um<{ n: number }>('SELECT coalesce(sum(tamanho), 0) AS n FROM provas')!.n;
	if (total <= TOTAL) return;
	for (const p of todos<Prova>("SELECT provas.* FROM provas JOIN entregas ON entregas.prova = provas.arquivo WHERE entregas.publicacao = 'publicada' ORDER BY provas.em")) {
		rodar('DELETE FROM provas WHERE arquivo = ?', p.arquivo);
		apagarArquivo(p.arquivo);
		total -= p.tamanho;
		if (total <= TOTAL) return;
	}
}
