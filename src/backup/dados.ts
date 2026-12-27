import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ChannelType } from 'discord.js';
import { naPastaDeDados, type DadosDoServidor } from '../armazenamento';
import { moduloDosCanais } from '../filas/dados';
import { FILAS } from '../filas/todas';
import { dataISO, hojeNoFuso } from '../util/tempo';

/**
 * Os backups ficam fora do dados.json, em data/backups/<servidor>/:
 *
 *   versoes/000042.json   o que cada versão tem (quando, por quê, os números) e a assinatura de cada parte
 *   partes/<sha256>.gz    a estrutura, as configurações e os feedbacks. O nome é o próprio conteúdo: uma parte que não
 *                         mudou é guardada uma vez só, e uma que estragou não passa na conferência
 *   feedbacks/, icone.png as imagens
 *
 * A versão só passa a existir quando o arquivo dela é gravado, depois das partes: um backup interrompido não deixa
 * nada pela metade. Um índice pequeno (data/backups/indice.json) diz quais servidores têm backup.
 */

/** Um cargo do servidor, como estava na hora do backup. */
export interface CargoSalvo {
	id: string;
	/** Quem ele é, mesmo com outro ID (src/backup/identidade.ts). Backups antigos não têm. */
	uid?: string;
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
	uid?: string;
	/** O canal (ou a call) de um ticket: abre e fecha o tempo todo, e não conta como mudança no servidor. */
	ticket?: true;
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
	/** Qual ícone está guardado, para não baixar o mesmo de novo. */
	iconeDe?: string | null;
	verificacao: number;
	notificacoes: number;
	filtro: number;
	afkId: string | null;
	afkTempo: number;
	sistemaId: string | null;
}

/** Para onde ia cada tipo de registro (log). */
export interface LogSalvo {
	/** "<módulo>.<evento>" */
	evento: string;
	nome: string;
	ligado: boolean;
	canalId: string | null;
	origem: 'evento' | 'modulo' | 'padrao' | null;
}

/** Um webhook que existia num canal. O endereço dele é uma senha: nunca é guardado. */
export interface WebhookSalvo {
	nome: string;
	canalId: string;
	/** Foi criado por um bot ou aplicativo (que cria outro quando precisar). */
	deAplicativo: boolean;
}

export interface BackupDoServidor {
	versao: 1;
	/** O número da versão guardada. */
	n?: number;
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
	logs?: LogSalvo[];
	webhooks?: WebhookSalvo[];
	config: DadosDoServidor;
	feedbacks: FeedbackSalvo[];
}

/** A parte que diz como o servidor é (sem as configurações do bot, os feedbacks e o que muda a cada backup). */
export type Estrutura = Omit<BackupDoServidor, 'versao' | 'n' | 'feitoEm' | 'feitoPor' | 'donoId' | 'autorizados' | 'config' | 'feedbacks'>;

export const MOTIVOS = {
	automatico: 'automático',
	manual: 'feito à mão',
	mudanca: 'depois de uma mudança',
	antes: 'antes de uma restauração',
	restauracao: 'depois de uma restauração',
	importado: 'do sistema antigo',
} as const;
export type Motivo = keyof typeof MOTIVOS;

export interface Versao {
	n: number;
	guildId: string;
	em: number;
	por: string;
	motivo: Motivo;
	/** A última vez que o servidor foi conferido e estava igual a esta versão. */
	conferidoEm: number;
	donoId: string;
	autorizados: string[];
	/** O sha256 do conteúdo de cada parte. */
	partes: { estrutura: string; config: string; feedbacks: string };
	resumo: { nome: string; categorias: number; canais: number; cargos: number; feedbacks: number; logs: number };
	/** O que mudou desde a versão de antes. */
	mudancas: string[];
	/** O sha256 de tudo acima: se este arquivo estragar, eu percebo. */
	selo: string;
}

/** O que o índice guarda de cada servidor: a versão que vale agora e as escolhas. */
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
}

/** Qual versão: a de agora, a de antes dela, ou o número. */
export type QualBackup = 'atual' | 'anterior' | number;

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
export function gravar(arquivo: string, dados: string | Buffer) {
	fs.mkdirSync(path.dirname(arquivo), { recursive: true });
	const tmp = `${arquivo}.tmp`;
	fs.writeFileSync(tmp, dados);
	fs.renameSync(tmp, arquivo);
}
const sha = (t: string) => createHash('sha256').update(t).digest('hex');

// ---------- As versões ----------

const pastaDasVersoes = (guildId: string) => path.join(pastaDoBackup(guildId), 'versoes');
const arquivoDaVersao = (guildId: string, n: number) => path.join(pastaDasVersoes(guildId), `${String(n).padStart(6, '0')}.json`);
const arquivoDaParte = (guildId: string, hash: string) => path.join(pastaDoBackup(guildId), 'partes', `${hash}.gz`);

const numerosDasVersoes = (guildId: string): number[] => {
	try {
		return fs
			.readdirSync(pastaDasVersoes(guildId))
			.filter((n) => /^\d{6}\.json$/.test(n))
			.map((n) => Number.parseInt(n, 10))
			.sort((a, b) => b - a);
	} catch {
		return [];
	}
};

const seloDe = ({ selo: _, ...v }: Versao) => sha(JSON.stringify(v));
export function verVersao(guildId: string, n: number): Versao | null {
	try {
		const v = JSON.parse(fs.readFileSync(arquivoDaVersao(guildId, n), 'utf8')) as Versao;
		return v.selo === seloDe(v) ? v : null;
	} catch {
		return null;
	}
}
function gravarVersao(v: Omit<Versao, 'selo'>): Versao {
	const pronta = { ...v, selo: '' };
	pronta.selo = seloDe(pronta);
	gravar(arquivoDaVersao(v.guildId, v.n), JSON.stringify(pronta));
	return pronta;
}

/** As versões guardadas, da mais nova para a mais antiga (sem as que estragaram: veja `versoesEstragadas`). */
export function versoesDe(guildId: string): Versao[] {
	importarAntigos(guildId);
	return numerosDasVersoes(guildId).flatMap((n) => verVersao(guildId, n) ?? []);
}
export const versoesEstragadas = (guildId: string): number[] => numerosDasVersoes(guildId).filter((n) => !verVersao(guildId, n));

/** Tira do caminho uma versão que não abre mais (o arquivo fica, com outro nome). */
export const separarEstragada = (guildId: string, n: number) => fs.renameSync(arquivoDaVersao(guildId, n), arquivoDaVersao(guildId, n).replace(/\.json$/, '.estragada'));

/** Abre uma parte, se o conteúdo ainda é o que foi guardado. */
function lerParte<T>(guildId: string, hash: string): T | null {
	try {
		const cru = gunzipSync(fs.readFileSync(arquivoDaParte(guildId, hash))).toString('utf8');
		return sha(cru) === hash ? (JSON.parse(cru) as T) : null;
	} catch {
		return null;
	}
}
export const lerEstrutura = (guildId: string, v: Versao): Estrutura | null => lerParte(guildId, v.partes.estrutura);
export const lerConfigDaVersao = (guildId: string, v: Versao): DadosDoServidor | null => lerParte(guildId, v.partes.config);

/** O que há de errado com esta versão (null = inteira). Sem os feedbacks, ela ainda serve para recriar o servidor: `soOPrincipal` não olha eles. */
export function problemaDaVersao(guildId: string, v: Versao, soOPrincipal = false): string | null {
	const nomes = { estrutura: 'os cargos e os canais', config: 'as configurações', feedbacks: 'os feedbacks' } as const;
	for (const [parte, hash] of Object.entries(v.partes) as [keyof typeof nomes, string][]) {
		if (soOPrincipal && parte === 'feedbacks') continue;
		if (!fs.existsSync(arquivoDaParte(guildId, hash))) return `falta o arquivo com ${nomes[parte]}`;
		if (lerParte(guildId, hash) === null) return `o arquivo com ${nomes[parte]} está estragado`;
	}
	const e = lerEstrutura(guildId, v)!;
	return e.canais.length === v.resumo.canais && e.cargos.length === v.resumo.cargos ? null : 'os números não batem com o conteúdo';
}

/** A de antes de uma restauração mostra o servidor quebrado: serve para voltar atrás, e não como o estado certo. */
const valeComoAtual = (v: Versao) => v.motivo !== 'antes';
/** A versão que vale como o estado certo do servidor: a mais nova que está inteira. */
/** Há versões guardadas, mesmo que nenhuma abra. A que fica de antes de uma restauração não conta. */
export const temBackup = (guildId: string) => versoesDe(guildId).some(valeComoAtual) || versoesEstragadas(guildId).length > 0;

export function versaoAtual(guildId: string): Versao | null {
	for (const v of versoesDe(guildId).filter(valeComoAtual)) {
		const problema = problemaDaVersao(guildId, v, true);
		if (!problema) return v;
		console.warn(`Backup: a versão ${v.n} não abre (${problema}). Uso a anterior.`);
	}
	return null;
}

export function lerBackup(guildId: string, qual: QualBackup = 'atual'): BackupDoServidor | null {
	const v = typeof qual === 'number' ? verVersao(guildId, qual) : qual === 'atual' ? versaoAtual(guildId) : versoesDe(guildId).filter(valeComoAtual)[1];
	if (!v) return null;
	const [estrutura, config, feedbacks] = [lerEstrutura(guildId, v), lerConfigDaVersao(guildId, v), lerParte<FeedbackSalvo[]>(guildId, v.partes.feedbacks)];
	if (!estrutura || !config) return null;
	return { ...estrutura, versao: 1, n: v.n, feitoEm: v.em, feitoPor: v.por, donoId: v.donoId, autorizados: v.autorizados, config, feedbacks: feedbacks ?? [] };
}

/** Os canais e as calls dos tickets (abertos, e os fechados que ainda vão ser apagados), e os dos pedidos das filas de entrega: vêm e vão com cada atendimento. */
export function canaisDosTickets(config: DadosDoServidor): Set<string> {
	const dasFilas = FILAS.flatMap((f) => (config.modulos[moduloDosCanais(f)] as { canais?: string[] } | undefined)?.canais ?? []);
	const t = config.modulos.tickets as { abertos?: Record<string, { callId?: string | null }>; apagar?: { canais: string[] }[] } | undefined;
	return new Set([...Object.entries(t?.abertos ?? {}).flatMap(([id, x]) => (x.callId ? [id, x.callId] : [id])), ...(t?.apagar ?? []).flatMap((x) => x.canais), ...dasFilas]);
}

const DIA = 24 * 60 * 60_000;

/**
 * As versões que ficam: as 20 mais novas, uma por hora por 48 horas, uma por dia por 30 dias, uma por mês por um ano,
 * as 10 últimas feitas à mão e as 5 últimas de antes de uma restauração.
 */
export function versoesQueFicam(versoes: readonly Versao[], agora = Date.now()): Set<number> {
	const ficam = new Set(versoes.slice(0, 20).map((v) => v.n));
	const vistos = new Set<string>();
	for (const v of versoes) {
		const idade = agora - v.em;
		const dia = dataISO(hojeNoFuso(v.em));
		for (const [chave, ate] of [[`${dia} ${Math.floor(v.em / 3_600_000)}`, 2], [dia, 30], [dia.slice(0, 7), 366]] as const) {
			if (idade > ate * DIA || !valeComoAtual(v) || vistos.has(chave)) continue;
			vistos.add(chave);
			ficam.add(v.n);
		}
	}
	for (const [motivo, quantas] of [['manual', 10], ['antes', 5]] as const) for (const v of versoes.filter((x) => x.motivo === motivo).slice(0, quantas)) ficam.add(v.n);
	return ficam;
}

export const ARQUIVO_DO_DIARIO = 'restauracao.json';
/** A versão que uma restauração está usando agora: ela não pode sair. */
function versaoEmUso(guildId: string): number | null {
	try {
		const d = JSON.parse(fs.readFileSync(path.join(pastaDoBackup(guildId), ARQUIVO_DO_DIARIO), 'utf8')) as { origem: string; versao: number | null };
		return d.origem === guildId ? d.versao : null;
	} catch {
		return null;
	}
}

/** Tira as versões que sobram e as partes que ninguém usa mais (as de um backup interrompido também). Só depois de conferir que a nova está inteira. */
export function arrumarVersoes(guildId: string) {
	const versoes = versoesDe(guildId);
	const ficam = versoesQueFicam(versoes);
	const emUso = versaoEmUso(guildId);
	if (emUso !== null) ficam.add(emUso);
	const saem = versoes.filter((v) => !ficam.has(v.n));
	for (const v of saem) fs.rmSync(arquivoDaVersao(guildId, v.n), { force: true });
	// Com uma versão ilegível, não sei que partes ela usa: não apago nenhuma
	if (versoesEstragadas(guildId).length) return;
	const restam = versoes.filter((v) => ficam.has(v.n));
	const usadas = new Set(restam.flatMap((v) => Object.values(v.partes).map((h) => `${h}.gz`)));
	const imagens = new Set([...new Set(restam.map((v) => v.partes.feedbacks))].flatMap((h) => (lerParte<FeedbackSalvo[]>(guildId, h) ?? []).flatMap((f) => f.imagens)));
	for (const [pasta, ficar] of [[path.join(pastaDoBackup(guildId), 'partes'), usadas], [pastaDosFeedbacks(guildId), imagens]] as const) {
		try {
			for (const nome of fs.readdirSync(pasta)) if (!ficar.has(nome)) fs.rmSync(path.join(pasta, nome), { force: true });
		} catch {
			/* sem a pasta de feedbacks */
		}
	}
}

export interface ComoGuardar {
	motivo?: Motivo;
	mudancas?: string[];
	/** Se nada mudou desde a última, só anoto que conferi. */
	soSeMudou?: boolean;
}

function criarVersao(b: BackupDoServidor, { motivo = 'manual', mudancas = [], soSeMudou = false }: ComoGuardar): Versao {
	const { versao: _v, n: _n, feitoEm, feitoPor, donoId, autorizados, config, feedbacks, ...estrutura } = b;
	const conteudo = { estrutura: JSON.stringify(estrutura), config: JSON.stringify(config), feedbacks: JSON.stringify(feedbacks) };
	const partes = { estrutura: sha(conteudo.estrutura), config: sha(conteudo.config), feedbacks: sha(conteudo.feedbacks) };
	const ultima = numerosDasVersoes(b.guildId)[0] ?? 0;
	const antes = ultima ? verVersao(b.guildId, ultima) : null;
	if (soSeMudou && antes && valeComoAtual(antes) && JSON.stringify(antes.partes) === JSON.stringify(partes) && !problemaDaVersao(b.guildId, antes)) return gravarVersao({ ...antes, conferidoEm: feitoEm, donoId, autorizados });
	for (const [parte, hash] of Object.entries(partes) as [keyof typeof partes, string][]) if (lerParte(b.guildId, hash) === null) gravar(arquivoDaParte(b.guildId, hash), gzipSync(conteudo[parte]));
	const categorias = b.canais.filter((c) => c.tipo === ChannelType.GuildCategory).length;
	const v = gravarVersao({
		n: ultima + 1,
		guildId: b.guildId,
		em: feitoEm,
		por: feitoPor,
		motivo,
		conferidoEm: feitoEm,
		donoId,
		autorizados,
		partes,
		resumo: { nome: b.servidor.nome, categorias, canais: b.canais.length, cargos: b.cargos.length, feedbacks: feedbacks.length, logs: b.logs?.filter((l) => l.ligado && l.canalId).length ?? 0 },
		mudancas: mudancas.slice(0, 30),
	});
	const lida = verVersao(b.guildId, v.n);
	const problema = lida ? problemaDaVersao(b.guildId, lida) : 'o arquivo dela não abre';
	if (problema) {
		fs.rmSync(arquivoDaVersao(b.guildId, v.n), { force: true });
		throw new Error(`o backup não passou na conferência (${problema}): os anteriores continuam guardados`);
	}
	return v;
}

/** Os dois arquivos do sistema antigo viram versões. Eles continuam no lugar. */
function importarAntigos(guildId: string) {
	if (fs.existsSync(pastaDasVersoes(guildId))) return;
	const antigos = ['backup.anterior.json', 'backup.json'].flatMap((nome) => {
		try {
			const b = JSON.parse(fs.readFileSync(path.join(pastaDoBackup(guildId), nome), 'utf8')) as BackupDoServidor;
			return b?.versao === 1 ? [b] : [];
		} catch {
			return [];
		}
	});
	for (const b of antigos) criarVersao(b, { motivo: 'importado' });
}

// ---------- O índice ----------

const resumir = (v: Versao, antes?: ResumoDoBackup): ResumoDoBackup => ({
	guildId: v.guildId,
	nome: v.resumo.nome,
	feitoEm: v.em,
	feitoPor: v.por,
	donoId: v.donoId,
	autorizados: v.autorizados,
	cargos: v.resumo.cargos,
	canais: v.resumo.canais,
	feedbacks: v.resumo.feedbacks,
	restaurarSozinho: antes?.restaurarSozinho ?? true,
	restaurado: null,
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

export function servidoresComPasta(): string[] {
	try {
		return fs.readdirSync(PASTA()).filter((n) => ID_VALIDO.test(n));
	} catch {
		return [];
	}
}

/** O índice sumiu ou estragou: ele é refeito com os backups que estão nas pastas, para nenhum ficar esquecido. */
function refazerIndice(): Record<string, ResumoDoBackup> {
	const indice: Record<string, ResumoDoBackup> = {};
	const pastas = servidoresComPasta();
	for (const id of pastas) {
		const v = versaoAtual(id);
		// A escolha do Restaurar sozinho se perdeu com o índice: volta ao padrão (ligado)
		if (v) indice[id] = resumir(v);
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

/** Se em outro backup os canais ou os cargos caíram para menos disso, algo aconteceu com o servidor. */
const MINIMO_DO_ANTERIOR = 0.5;
type Tamanho = { cargos: number; canais: number };

/** O novo perdeu metade (ou mais) dos canais ou dos cargos: parece um ataque, não uma mudança. */
export function perdeuMuito(antes: Tamanho | null, agora: Tamanho): boolean {
	if (!antes) return false;
	const caiu = (a: number, b: number) => a >= 4 && b < a * MINIMO_DO_ANTERIOR;
	return caiu(antes.canais, agora.canais) || caiu(antes.cargos, agora.cargos);
}

/** Guarda uma versão nova (o Restaurar sozinho continua como estava; o padrão é ligado). */
export function guardarBackup(b: BackupDoServidor, como: ComoGuardar = {}): Versao {
	importarAntigos(b.guildId);
	const v = criarVersao(b, como);
	if (valeComoAtual(v)) {
		const indice = lerIndice();
		indice[b.guildId] = resumir(v, indice[b.guildId]);
		gravar(INDICE(), JSON.stringify(indice));
	}
	arrumarVersoes(b.guildId);
	return v;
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
