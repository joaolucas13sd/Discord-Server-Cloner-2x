import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { MessageCreateOptions } from 'discord.js';
import { naPastaDeDados } from '../armazenamento';
import { cifrar, decifrar } from '../util/cofre';
import { dataISO, hojeNoFuso } from '../util/tempo';

/**
 * O histórico: tudo o que os registros (logs) mostram fica também aqui, fora do Discord, num arquivo por mês em
 * data/historico/<servidor>/. Só se acrescenta: nada daqui é apagado nem trocado, nem por uma restauração. Assim,
 * recriar um canal de logs não perde o que ele já tinha.
 */
export interface Guardado {
	em: number;
	/** "<módulo>.<evento>" dos registros, ou "backup.<o que mudou>". */
	evento: string;
	texto: string;
	/** O canal em que apareceu, com o ID daquela época. null = nenhum canal estava escolhido. */
	canalId: string | null;
	/** O nome do canal na hora. */
	canal?: string;
	/** A mensagem original (só no que foi lido do canal). */
	mensagemId?: string;
	/** O arquivo que acompanhava (o transcript de um ticket). */
	arquivo?: string;
}

const ID_VALIDO = /^\d{15,25}$/;
const MES = /^\d{4}-\d{2}\.jsonl$/;
function pasta(guildId: string): string {
	if (!ID_VALIDO.test(guildId)) throw new Error(`ID de servidor inválido: ${guildId}`);
	return naPastaDeDados('historico', guildId);
}
const arquivoDoMes = (em: number) => `${dataISO(hojeNoFuso(em)).slice(0, 7)}.jsonl`;

/** Com o disco cheio, o que não coube espera aqui a próxima vez. */
const MAX_ESPERANDO = 1000;
const esperando = new Map<string, Guardado[]>();
let falha: { em: number; motivo: string } | null = null;
/** Por que não consigo gravar o histórico agora (null = tudo certo). */
export const problemaDoHistorico = () => falha;

/** Acrescenta no fim. Se o bot caiu no meio da última linha, começo outra: só aquela se perde. */
function acrescentar(arquivo: string, linhas: string) {
	fs.mkdirSync(path.dirname(arquivo), { recursive: true });
	const fd = fs.openSync(arquivo, 'a+');
	try {
		const { size } = fs.fstatSync(fd);
		const ultimo = Buffer.alloc(1);
		if (size) fs.readSync(fd, ultimo, 0, 1, size - 1);
		fs.writeSync(fd, size && ultimo[0] !== 10 ? `\n${linhas}` : linhas);
	} finally {
		fs.closeSync(fd);
	}
}

export function guardarNoHistorico(guildId: string, ...novos: Guardado[]) {
	const todos = [...(esperando.get(guildId) ?? []), ...novos];
	if (!todos.length) return;
	esperando.delete(guildId);
	const porMes = new Map<string, Guardado[]>();
	for (const g of todos) porMes.set(arquivoDoMes(g.em), [...(porMes.get(arquivoDoMes(g.em)) ?? []), g]);
	for (const [mes, lista] of porMes) {
		try {
			acrescentar(path.join(pasta(guildId), mes), `${lista.map((g) => JSON.stringify(g)).join('\n')}\n`);
			falha = null;
		} catch (e) {
			const motivo = e instanceof Error ? e.message : String(e);
			if (falha?.motivo !== motivo) console.error(`Histórico: não consegui gravar (${motivo}). Guardo na memória e tento de novo no próximo registro.`);
			falha = { em: Date.now(), motivo };
			esperando.set(guildId, [...(esperando.get(guildId) ?? []), ...lista].slice(-MAX_ESPERANDO));
		}
	}
}

const meses = (guildId: string): string[] => {
	try {
		return fs.readdirSync(pasta(guildId)).filter((n) => MES.test(n)).sort().reverse();
	} catch {
		return [];
	}
};

export interface FiltroDoHistorico {
	/** Só estes canais (os IDs de antes e o de agora). */
	canais?: readonly string[];
	/** Só o que começa assim: "tickets." */
	evento?: string;
	/** Só os que têm um arquivo junto (a conversa de um ticket). */
	comArquivo?: boolean;
	limite?: number;
	pular?: number;
}

/** Do mais novo para o mais antigo. Lê um mês por vez, e só o que precisa. */
export function lerHistorico(guildIds: readonly string[], { canais, evento, comArquivo = false, limite = 100, pular = 0 }: FiltroDoHistorico = {}): Guardado[] {
	const achados: Guardado[] = [];
	const vistas = new Set<string>();
	const arquivos = guildIds.flatMap((g) => meses(g).map((mes) => ({ g, mes }))).sort((a, b) => b.mes.localeCompare(a.mes));
	for (const [k, { g, mes }] of arquivos.entries()) {
		for (const linha of fs.readFileSync(path.join(pasta(g), mes), 'utf8').split('\n')) {
			if (!linha) continue;
			try {
				const r = JSON.parse(linha) as Guardado;
				// Lida do canal duas vezes (o bot caiu no meio da leitura)
				if (r.mensagemId && (vistas.has(r.mensagemId) || !vistas.add(r.mensagemId))) continue;
				if ((!canais || (r.canalId && canais.includes(r.canalId))) && (!evento || r.evento.startsWith(evento)) && (!comArquivo || r.arquivo)) achados.push(r);
			} catch {
				/* a linha que ficou pela metade numa queda */
			}
		}
		if (achados.length >= pular + limite && arquivos[k + 1]?.mes !== mes) break;
	}
	return achados.sort((a, b) => b.em - a.em).slice(pular, pular + limite);
}

/** Quantos registros existem, por módulo. */
export function contarHistorico(guildIds: readonly string[]): { total: number; modulos: Map<string, number>; desde: number | null; bytes: number } {
	const modulos = new Map<string, number>();
	let [total, bytes] = [0, 0];
	let desde: number | null = null;
	for (const g of guildIds) {
		for (const mes of meses(g)) {
			const cru = fs.readFileSync(path.join(pasta(g), mes), 'utf8');
			bytes += Buffer.byteLength(cru);
			for (const m of cru.matchAll(/^\{"em":(\d+),"evento":"([a-z0-9_-]+)\./gm)) {
				total++;
				modulos.set(m[2], (modulos.get(m[2]) ?? 0) + 1);
				if (desde === null || Number(m[1]) < desde) desde = Number(m[1]);
			}
		}
	}
	return { total, modulos, desde, bytes };
}

/** O texto de uma mensagem montada: o dos componentes ou o do embed, sem os ícones. */
export function textoDaMensagem(m: Pick<MessageCreateOptions, 'content' | 'components' | 'embeds'>): string {
	const partes: string[] = [];
	const andar = (x: unknown) => {
		const c = (x as { toJSON?: () => unknown })?.toJSON?.() ?? x;
		if (!c || typeof c !== 'object') return;
		const o = c as { type?: number; content?: unknown; components?: unknown[]; accessory?: unknown };
		if (o.type === 10 && typeof o.content === 'string') partes.push(o.content);
		for (const filho of o.components ?? []) andar(filho);
	};
	if (m.content) partes.push(m.content);
	for (const c of m.components ?? []) andar(c);
	for (const e of m.embeds ?? []) {
		const j = ('toJSON' in e ? e.toJSON() : e) as { title?: string; description?: string; fields?: readonly { name: string; value: string }[] };
		partes.push(...[j.title, j.description, ...(j.fields ?? []).map((f) => `${f.name}: ${f.value}`)].filter((t): t is string => !!t));
	}
	return partes
		.join('\n')
		.replace(/<a?:\w+:\d+> ?/g, '')
		.replace(/^-# .*<t:\d+:f>$/gm, '')
		.trim();
}

// ---------- Arquivos (transcripts) ----------

const NOME_DE_ARQUIVO = /^[\w-]{1,80}\.html$/;
const usoDo = (guildId: string, nome: string) => `historico:${guildId}:${nome}`;

/** Guarda o transcript de um ticket, comprimido e cifrado. Um que já existe não é trocado. Devolve o nome guardado. */
export function guardarArquivo(guildId: string, nome: string, conteudo: Buffer): string | null {
	if (!NOME_DE_ARQUIVO.test(nome)) return null;
	const destino = path.join(pasta(guildId), 'arquivos', nome);
	try {
		if (fs.existsSync(destino)) return nome;
		fs.mkdirSync(path.dirname(destino), { recursive: true });
		fs.writeFileSync(`${destino}.tmp`, cifrar(gzipSync(conteudo).toString('base64'), usoDo(guildId, nome)));
		fs.renameSync(`${destino}.tmp`, destino);
		return nome;
	} catch (e) {
		console.warn(`Histórico: não consegui guardar o arquivo de um ticket: ${e instanceof Error ? e.message : e}`);
		return null;
	}
}
export function lerArquivo(guildId: string, nome: string): Buffer | null {
	if (!NOME_DE_ARQUIVO.test(nome)) return null;
	try {
		const aberto = decifrar(fs.readFileSync(path.join(pasta(guildId), 'arquivos', nome), 'utf8'), usoDo(guildId, nome));
		return aberto === null ? null : gunzipSync(Buffer.from(aberto, 'base64'));
	} catch {
		return null;
	}
}

// ---------- O que já estava nos canais antes deste histórico existir ----------

interface Importacao {
	/** Desde quando os registros novos entram aqui sozinhos. Só leio dos canais o que é de antes. */
	inicio: number;
	/** Os canais que já li inteiros. */
	canais: string[];
	/** O que estou lendo: a mensagem mais antiga a que já cheguei. */
	lendo?: { canalId: string; antes: string };
}
const arquivoDaImportacao = (guildId: string) => path.join(pasta(guildId), 'importacao.json');
export function lerImportacao(guildId: string): Importacao {
	try {
		return JSON.parse(fs.readFileSync(arquivoDaImportacao(guildId), 'utf8'));
	} catch {
		const nova = { inicio: Date.now(), canais: [] };
		salvarImportacao(guildId, nova);
		return nova;
	}
}
export function salvarImportacao(guildId: string, i: Importacao) {
	fs.mkdirSync(pasta(guildId), { recursive: true });
	fs.writeFileSync(`${arquivoDaImportacao(guildId)}.tmp`, JSON.stringify(i));
	fs.renameSync(`${arquivoDaImportacao(guildId)}.tmp`, arquivoDaImportacao(guildId));
}
