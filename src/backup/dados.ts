import fs from 'node:fs';
import path from 'node:path';
import { naPastaDeDados, type DadosDoServidor } from '../armazenamento';

/**
 * Os backups ficam fora do dados.json (podem ser grandes): um arquivo por servidor em
 * data/backups/<servidor>/backup.json, com as imagens dos feedbacks e o ícone do lado. Um índice
 * pequeno (data/backups/indice.json) diz quais existem, para não abrir todos.
 */

/** Um cargo do servidor, como estava na hora do backup. */
export interface CargoSalvo {
	id: string;
	nome: string;
	/** Cor principal e, nos cargos com degradê, as outras duas. */
	cores: [number, number | null, number | null];
	separado: boolean;
	mencionavel: boolean;
	permissoes: string;
	posicao: number;
	emoji: string | null;
}

/** Uma permissão de canal: para um cargo (tipo 0) ou para uma pessoa (tipo 1). */
export interface PermissaoSalva {
	id: string;
	tipo: 0 | 1;
	permitir: string;
	negar: string;
}

export interface EtiquetaSalva {
	nome: string;
	emoji: string | null;
	moderada: boolean;
}

/** Uma categoria ou um canal (não os tópicos). */
export interface CanalSalvo {
	id: string;
	tipo: number;
	nome: string;
	posicao: number;
	paiId: string | null;
	topico: string | null;
	nsfw: boolean;
	/** Modo lento, em segundos. */
	lento: number;
	bitrate: number | null;
	limite: number | null;
	regiao: string | null;
	permissoes: PermissaoSalva[];
	/** Fóruns: etiquetas, reação padrão, ordem e jeito de mostrar os posts. */
	etiquetas?: EtiquetaSalva[];
	reacao?: string | null;
	ordem?: number | null;
	layout?: number | null;
	arquivar?: number | null;
	lentoNosTopicos?: number | null;
}

/** Um feedback de cliente, para reenviar por webhook com o nome e a foto de quem escreveu. */
export interface FeedbackSalvo {
	/** A mensagem (a original, ou a reenviada depois de uma restauração). */
	id: string;
	canalId: string;
	/** Quem escreveu (null quando só se sabe o nome e a foto: um feedback de webhook que não veio de mim). */
	autorId: string | null;
	nome: string;
	avatar: string | null;
	texto: string;
	/** Arquivos guardados na pasta de feedbacks do backup. */
	imagens: string[];
	/** Título do post (feedbacks num fórum). */
	titulo: string | null;
	em: number;
}

export interface ServidorSalvo {
	nome: string;
	/** "icone.png" na pasta do backup, se deu para guardar. */
	icone: string | null;
	verificacao: number;
	notificacoes: number;
	filtro: number;
	afkId: string | null;
	afkTempo: number;
	sistemaId: string | null;
}

export interface BackupDoServidor {
	versao: 1;
	guildId: string;
	feitoEm: number;
	feitoPor: string;
	donoId: string;
	/** Quem pode me fazer restaurar sozinho num servidor novo: o dono, quem fez o backup e os administradores. */
	autorizados: string[];
	servidor: ServidorSalvo;
	/** As permissões de @everyone. */
	everyone: string;
	/** O meu cargo (de bot) nesse servidor: no servidor novo ele vira o meu cargo de lá. */
	cargoDoBot: string | null;
	cargos: CargoSalvo[];
	canais: CanalSalvo[];
	config: DadosDoServidor;
	feedbacks: FeedbackSalvo[];
}

/** O que o índice guarda de cada backup. */
export interface ResumoDoBackup {
	guildId: string;
	nome: string;
	feitoEm: number;
	feitoPor: string;
	donoId: string;
	autorizados: string[];
	cargos: number;
	canais: number;
	feedbacks: number;
	/** Restaurar sozinho quando o dono (ou outro autorizado) me adicionar num servidor novo. */
	restaurarSozinho: boolean;
	/** Já foi restaurado sozinho (para não restaurar duas vezes). */
	restaurado: { para: string; em: number } | null;
	/** O backup de antes deste, que continua guardado (para voltar se o novo saiu de um servidor atacado). */
	anterior?: { feitoEm: number; cargos: number; canais: number; feedbacks: number } | null;
}

/** Qual dos dois backups guardados de um servidor. */
export type QualBackup = 'atual' | 'anterior';

const PASTA = () => naPastaDeDados('backups');
const INDICE = () => path.join(PASTA(), 'indice.json');
const ID_VALIDO = /^\d{15,25}$/;

/** A pasta de um backup (o ID do servidor vira o nome dela). */
export function pastaDoBackup(guildId: string): string {
	if (!ID_VALIDO.test(guildId)) throw new Error(`ID de servidor inválido: ${guildId}`);
	return path.join(PASTA(), guildId);
}

export const pastaDosFeedbacks = (guildId: string) => path.join(pastaDoBackup(guildId), 'feedbacks');

/** Escreve o arquivo de uma vez (um arquivo pela metade nunca fica no lugar do bom). */
function gravar(arquivo: string, dados: string) {
	fs.mkdirSync(path.dirname(arquivo), { recursive: true });
	const tmp = `${arquivo}.tmp`;
	fs.writeFileSync(tmp, dados);
	fs.renameSync(tmp, arquivo);
}

/** O resumo de um backup, para o índice. `antes`: o que já estava lá (guarda a escolha do Restaurar sozinho). */
const resumir = (b: BackupDoServidor, anterior: BackupDoServidor | null, antes?: ResumoDoBackup): ResumoDoBackup => ({
	guildId: b.guildId,
	nome: b.servidor.nome,
	feitoEm: b.feitoEm,
	feitoPor: b.feitoPor,
	donoId: b.donoId,
	autorizados: b.autorizados,
	cargos: b.cargos.length,
	canais: b.canais.length,
	feedbacks: b.feedbacks.length,
	restaurarSozinho: antes?.restaurarSozinho ?? true,
	restaurado: null,
	anterior: anterior ? { feitoEm: anterior.feitoEm, ...tamanho(anterior), feedbacks: anterior.feedbacks.length } : null,
});

function lerIndice(): Record<string, ResumoDoBackup> {
	try {
		const lido = JSON.parse(fs.readFileSync(INDICE(), 'utf8'));
		if (lido && typeof lido === 'object' && !Array.isArray(lido)) return lido;
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Backup: o índice estava estragado e foi refeito a partir dos backups guardados.');
	}
	return refazerIndice();
}

/** O índice sumiu ou estragou: ele é refeito com os backups que estão nas pastas, para nenhum ficar esquecido. */
function refazerIndice(): Record<string, ResumoDoBackup> {
	const indice: Record<string, ResumoDoBackup> = {};
	let pastas: string[] = [];
	try {
		pastas = fs.readdirSync(PASTA()).filter((n) => ID_VALIDO.test(n));
	} catch {
		/* nenhum backup ainda */
	}
	for (const id of pastas) {
		const b = lerBackup(id);
		// A escolha do Restaurar sozinho se perdeu com o índice: volta ao padrão (ligado)
		if (b) indice[id] = resumir(b, lerBackup(id, 'anterior'));
	}
	if (pastas.length) gravar(INDICE(), JSON.stringify(indice));
	return indice;
}

export function listarBackups(): ResumoDoBackup[] {
	return Object.values(lerIndice()).sort((a, b) => b.feitoEm - a.feitoEm);
}

export const resumoDoBackup = (guildId: string): ResumoDoBackup | null => lerIndice()[guildId] ?? null;

/** Muda o resumo de um backup no índice (ex.: ligar o Restaurar sozinho). */
export function mudarResumo(guildId: string, mudar: (r: ResumoDoBackup) => void): ResumoDoBackup | null {
	const indice = lerIndice();
	const r = indice[guildId];
	if (!r) return null;
	mudar(r);
	gravar(INDICE(), JSON.stringify(indice));
	return r;
}

const arquivoDoBackup = (guildId: string, qual: QualBackup) => path.join(pastaDoBackup(guildId), qual === 'atual' ? 'backup.json' : 'backup.anterior.json');

export function lerBackup(guildId: string, qual: QualBackup = 'atual'): BackupDoServidor | null {
	try {
		const b = JSON.parse(fs.readFileSync(arquivoDoBackup(guildId, qual), 'utf8')) as BackupDoServidor;
		return b?.versao === 1 ? b : null;
	} catch {
		return null;
	}
}

/** Se em outro backup os canais ou os cargos caíram para menos disso, algo aconteceu com o servidor. */
const MINIMO_DO_ANTERIOR = 0.5;
type Tamanho = { cargos: number; canais: number };
const tamanho = (b: BackupDoServidor): Tamanho => ({ cargos: b.cargos.length, canais: b.canais.length });

/** O novo perdeu metade (ou mais) dos canais ou dos cargos: parece um ataque, não uma mudança. */
export function perdeuMuito(antes: Tamanho | null, agora: Tamanho): boolean {
	if (!antes) return false;
	const caiu = (a: number, b: number) => a >= 4 && b < a * MINIMO_DO_ANTERIOR;
	return caiu(antes.canais, agora.canais) || caiu(antes.cargos, agora.cargos);
}

/** Um backup completo, feito antes de uma queda, não é trocado por esse tempo. */
const PROTEGER_O_COMPLETO = 30 * 24 * 60 * 60_000;

/**
 * O backup que vai ficar como "anterior" depois de guardar um novo: o de agora, menos quando ele já
 * era muito menor que o anterior (aí o completo continua guardado por mais 30 dias).
 */
function proximoAnterior(guildId: string): BackupDoServidor | null {
	const atual = lerBackup(guildId);
	const velho = lerBackup(guildId, 'anterior');
	if (!atual || !velho) return atual ?? velho;
	return perdeuMuito(tamanho(velho), tamanho(atual)) && Date.now() - velho.feitoEm < PROTEGER_O_COMPLETO ? velho : atual;
}

/** Guarda o backup e o resumo dele (o Restaurar sozinho continua como estava; o padrão é ligado). */
export function guardarBackup(b: BackupDoServidor): ResumoDoBackup {
	const anterior = proximoAnterior(b.guildId);
	if (anterior) gravar(arquivoDoBackup(b.guildId, 'anterior'), JSON.stringify(anterior));
	gravar(arquivoDoBackup(b.guildId, 'atual'), JSON.stringify(b));
	const indice = lerIndice();
	const resumo = resumir(b, anterior, indice[b.guildId]);
	indice[b.guildId] = resumo;
	gravar(INDICE(), JSON.stringify(indice));
	// As imagens que nenhum dos dois backups usa mais saem da pasta
	const usadas = new Set([...b.feedbacks, ...(anterior?.feedbacks ?? [])].flatMap((f) => f.imagens));
	try {
		for (const nome of fs.readdirSync(pastaDosFeedbacks(b.guildId))) if (!usadas.has(nome)) fs.rmSync(path.join(pastaDosFeedbacks(b.guildId), nome), { force: true });
	} catch {
		/* sem pasta de feedbacks */
	}
	return resumo;
}

/**
 * Troca os IDs antigos pelos novos em qualquer valor (textos, listas, objetos e as chaves deles),
 * e também nas menções dentro dos textos (<#canal> e <@&cargo>).
 */
export function trocarIds<T>(valor: T, mapa: ReadonlyMap<string, string>): T {
	if (typeof valor === 'string') {
		const direto = mapa.get(valor);
		if (direto) return direto as T;
		return valor.replace(/<(#|@&)(\d{15,25})>/g, (todo, tipo: string, id: string) => (mapa.has(id) ? `<${tipo}${mapa.get(id)}>` : todo)) as T;
	}
	if (Array.isArray(valor)) return valor.map((v) => trocarIds(v, mapa)) as T;
	if (valor && typeof valor === 'object') {
		const r: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(valor)) r[mapa.get(k) ?? k] = trocarIds(v, mapa);
		return r as T;
	}
	return valor;
}
