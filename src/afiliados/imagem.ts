import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { Guild, User } from 'discord.js';
import { naPastaDeDados } from '../armazenamento';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { baixarAvatar } from '../util/avatar';
import { naFilaDeImagens } from '../util/fila-de-imagens';
import { explicarErro } from '../util/validacao';
import { desenharPerfil, type DadosDaImagem } from './arte';
import { alturaDo, lerConfig, metasDe, nivelPorId } from './dados';
import { quemE, type Perfil } from './vendas';

/**
 * A imagem pronta de cada afiliado fica em data/afiliados-imagens. O nome do arquivo é a conta de tudo o que aparece nela:
 * mudou um número, o cargo ou o avatar, a conta é outra, a antiga é apagada e sai uma nova. Sem mudança, não desenho de novo.
 */

/** Aumente quando o desenho mudar: as guardadas deixam de valer. */
const VERSAO_DA_ARTE = 3;
const MAX_GUARDADAS = 20;
const LADO_DO_AVATAR = 224;
const pasta = (...p: string[]) => naPastaDeDados('afiliados-imagens', ...p);
const conta = (...partes: unknown[]) => createHash('sha256').update(JSON.stringify(partes)).digest('hex');

function guardadas(): string[] {
	try {
		return fs.readdirSync(pasta()).filter((f) => f.endsWith('.png'));
	} catch {
		return [];
	}
}
/** Sem espaço ou sem permissão, a imagem só não fica guardada. */
function guardar(nome: string, bytes: Buffer): void {
	try {
		fs.mkdirSync(pasta(), { recursive: true });
		const dono = nome.split('-')[0];
		const outras = guardadas().filter((f) => f !== nome);
		const maisVelhas = outras.filter((f) => !f.startsWith(`${dono}-`)).map((f) => ({ f, em: fs.statSync(pasta(f)).mtimeMs })).sort((a, b) => b.em - a.em).slice(MAX_GUARDADAS - 1);
		for (const f of [...outras.filter((x) => x.startsWith(`${dono}-`)), ...maisVelhas.map((x) => x.f)]) fs.rmSync(pasta(f), { force: true });
		fs.writeFileSync(pasta(nome), bytes);
	} catch (e) {
		console.warn(`🤝 Afiliados: não guardei a imagem: ${explicarErro(e)}`);
	}
}

export type NumerosDaImagem = Pick<Perfil, 'afiliado' | 'nome' | 'moeda' | 'total' | 'vendas' | 'maior' | 'rank' | 'rankMes' | 'totalMes' | 'nivel'>;

/** A imagem do perfil, com os números de agora. null = não deu para desenhar (já está nos registros). */
export async function imagemDoPerfil(guild: Guild, p: NumerosDaImagem, usuario: User): Promise<Buffer | null> {
	const { niveis } = lerConfig(guild.id);
	const url = usuario.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 });
	const dados: Omit<DadosDaImagem, 'avatar'> = {
		nome: p.nome ?? usuario.displayName,
		cargo: nivelPorId(guild.id, p.nivel)?.nome ?? null,
		altura: alturaDo(niveis, p.nivel),
		moeda: p.moeda,
		total: p.total,
		vendas: p.vendas,
		maior: p.maior,
		rank: p.rank,
		rankMes: p.rankMes,
		totalMes: p.totalMes,
		metas: metasDe(guild.id),
	};
	const nome = `${conta(guild.id, p.afiliado).slice(0, 24)}-${conta(VERSAO_DA_ARTE, dados, url).slice(0, 24)}.png`;
	if (guardadas().includes(nome)) {
		try {
			return fs.readFileSync(pasta(nome));
		} catch {
			/* sumiu agora: desenho de novo */
		}
	}
	let motivo = 'há imagens demais na fila';
	const bytes = await naFilaDeImagens(
		`afiliado:${nome}`,
		async () => {
			const avatar = await baixarAvatar(url, LADO_DO_AVATAR);
			const pronta = await desenharPerfil({ ...dados, avatar });
			// Sem o avatar, ela sai assim agora e tenta de novo na próxima vez
			if (avatar) guardar(nome, pronta);
			return pronta;
		},
		(e) => void (motivo = explicarErro(e)),
	);
	if (!bytes) {
		console.warn(`🤝 Afiliados: não desenhei a imagem: ${motivo}`);
		void registrarEvento(guild, 'afiliados.imagem', { cor: COR_DO_LOG.ruim, linhas: [['Afiliado', quemE({ afiliado: p.afiliado, nome: p.nome, pessoa: usuario.id })], ['Motivo', motivo]] });
	}
	return bytes;
}
