import fs from 'node:fs';
import path from 'node:path';
import { GLOBAL, naPastaDeDados, salvarModulo, verModulo } from '../armazenamento';
import type { AbaDaConta, CampoDaConta, DadosDoBrawler, ItemDoVestiario } from './descricao';

/**
 * As contas de Brawl Stars com a tag do jogador: o perfil vem da API oficial do Brawl Stars
 * (developer.brawlstars.com), com a chave do dono do bot, e vira as imagens dos botões Brawlers
 * (o nível, as estelares e os acessórios de cada brawler) e Classes (a faixa de troféus de cada
 * um). Os retratos e o ícone do jogador vêm da Brawlify.
 */

// ---------- A chave ----------

const MODULO = 'brawl-chave';
interface ConfigDaChave {
	chave: string | null;
}

/** O proxy da RoyaleAPI tem um IP fixo (a hospedagem do bot não tem): a chave é criada com esse IP. */
export const IP_DO_PROXY = '45.79.218.79';
const API_PADRAO = 'https://bsproxy.royaleapi.dev/v1';
const TEMPO = 10_000;

const chaveDoEnv = () => process.env.BRAWL_STARS_API_KEY?.trim() ?? '';
const chaveDoPainel = () => verModulo<ConfigDaChave>(GLOBAL, MODULO)?.chave?.trim() ?? '';
export const chaveDoBrawl = () => chaveDoEnv() || chaveDoPainel();
export const brawlConfigurado = () => chaveDoBrawl().length > 0;
export const origemDaChaveDoBrawl = (): 'env' | 'painel' | null => (chaveDoEnv() ? 'env' : chaveDoPainel() ? 'painel' : null);
/** O endereço da API: o proxy da RoyaleAPI, ou o do .env (BRAWL_STARS_API_URL, para quem tem IP fixo). */
const enderecoDaApi = () => {
	const doEnv = process.env.BRAWL_STARS_API_URL?.trim() ?? '';
	return (/^https:\/\//i.test(doEnv) ? doEnv : API_PADRAO).replace(/\/+$/, '');
};
const peloProxy = () => enderecoDaApi() === API_PADRAO;

export class ErroDoBrawl extends Error {}

async function motivoDoErro(r: Response): Promise<string> {
	let razao = '';
	try {
		razao = String(((await r.json()) as { reason?: unknown }).reason ?? '');
	} catch {
		// Sem corpo (ou não é JSON)
	}
	if (razao === 'accessDenied.invalidIp') return peloProxy() ? `a chave não aceita o IP de onde o bot pergunta: crie a chave com o IP ${IP_DO_PROXY}` : 'a chave não aceita o IP do servidor do bot';
	if (r.status === 403) return 'a chave foi recusada: confira se copiou ela inteira, ou crie outra';
	if (r.status === 429) return 'muitas consultas seguidas: tente de novo em instantes';
	if (r.status === 503) return 'o Brawl Stars está em manutenção';
	return `a API do Brawl Stars respondeu ${r.status}`;
}

/** Pergunta à API (null quando não existe: tag errada). A chave vai só no cabeçalho, nunca em mensagens. */
async function pedir(caminho: string, chave = chaveDoBrawl()): Promise<unknown | null> {
	let r: Response;
	try {
		r = await fetch(`${enderecoDaApi()}${caminho}`, { headers: { authorization: `Bearer ${chave}`, accept: 'application/json' }, signal: AbortSignal.timeout(TEMPO) });
	} catch {
		throw new ErroDoBrawl('a API do Brawl Stars não respondeu');
	}
	if (r.status === 404) return null;
	if (!r.ok) throw new ErroDoBrawl(await motivoDoErro(r));
	try {
		return await r.json();
	} catch {
		throw new ErroDoBrawl('a API do Brawl Stars respondeu algo que não entendi');
	}
}

/** Confere a chave (pergunta a lista de brawlers, que é leve) e, se funcionar, guarda. */
export async function conectarBrawl(chave: string): Promise<void> {
	const lista = await pedir('/brawlers', chave);
	if (!lista) throw new ErroDoBrawl('a API do Brawl Stars não achou a lista de brawlers');
	salvarModulo(GLOBAL, MODULO, { chave } satisfies ConfigDaChave);
	esquecerBrawl();
}

/** Apaga a chave guardada pelo painel (a do .env continua valendo). */
export function desconectarBrawl() {
	salvarModulo(GLOBAL, MODULO, { chave: null } satisfies ConfigDaChave);
}

// ---------- A tag do jogador ----------

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();

const ROTULO_TAG = /^(tag|tag do jogador|tag da conta|tag do perfil|tag no jogo|player tag|id|id do jogador|id da conta|id do perfil|id no jogo|codigo do jogador|hashtag)$/;
/** Sites de estatísticas com a tag no endereço ("brawlify.com/stats/profile/8LQ9URJ2Y"). */
const LINK_DE_PERFIL = /^https:\/\/(?:www\.)?(?:brawlify\.com\/(?:[a-z]{2}\/)?(?:stats\/profile|player)|brawlace\.com\/players|brawlstats\.com\/profile|brawltime\.ninja\/(?:[a-z]{2}\/)?profile)\/(?:%23|#)?([0-9a-z]{3,14})(?=$|[/?#])/i;

/** A tag como o jogo escreve ("#8LQ9URJ2Y", com a letra O trocada por zero); null se não parece uma. */
export function normalizarTag(t: string, solta = false): string | null {
	const s = t.trim().replace(/^#/, '').toUpperCase().replace(/O/g, '0');
	if (!/^[0289PYLQGRJCUV]{3,14}$/.test(s)) return null;
	// Solta no meio do texto, só as que parecem mesmo uma tag (e não "#200")
	if (solta && (s.length < 6 || !/[PYLQGRJCUV]/.test(s))) return null;
	return `#${s}`;
}

/** A tag do jogador: a que a loja escreveu ("Tag: #8LQ9URJ2Y"), a do link de estatísticas ou uma solta no texto. */
export function tagDaConta(campos: CampoDaConta[], links: (string | null | undefined)[], textos: string[]): string | null {
	for (const c of campos) {
		if (!ROTULO_TAG.test(normalizar(c.rotulo))) continue;
		const t = normalizarTag(c.valor.match(/#?\s*([0-9a-z]{3,14})\b/i)?.[1] ?? '');
		if (t) return t;
	}
	for (const u of links) {
		const m = u ? LINK_DE_PERFIL.exec(u) : null;
		const t = m ? normalizarTag(m[1]) : null;
		if (t) return t;
	}
	// Um link de estatísticas escrito no texto (sem ser um link clicável)
	for (const s of textos) {
		for (const m of s.matchAll(/https:\/\/[^\s<>"']+/gi)) {
			const l = LINK_DE_PERFIL.exec(m[0]);
			const t = l ? normalizarTag(l[1]) : null;
			if (t) return t;
		}
	}
	for (const s of textos) {
		for (const m of s.matchAll(/#([0-9a-z]{3,14})\b/gi)) {
			const t = normalizarTag(m[1], true);
			if (t) return t;
		}
	}
	return null;
}

// ---------- O perfil ----------

export interface BrawlerDoPerfil extends DadosDoBrawler {
	id: number;
	nome: string;
}

export interface PerfilBrawl {
	tag: string;
	nome: string;
	icone: number | null;
	clube: string | null;
	trofeus: number;
	maxTrofeus: number;
	nivel: number;
	vitorias3v3: number;
	vitoriasSolo: number;
	vitoriasDupla: number;
	prestigioTotal: number;
	/** Só os que a conta tem. */
	brawlers: BrawlerDoPerfil[];
	em: number;
}

/** Todos os brawlers do jogo (para os bloqueados e os totais), com quantos itens cada um pode ter. */
export interface BrawlerDoJogo {
	id: number;
	nome: string;
	estelares: number;
	acessorios: number;
	hipercargas: number;
	engrenagens: number;
}

const numero = (v: unknown, padrao = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : padrao);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const textoDe = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** "EL PRIMO" → "El Primo", "8-BIT" → "8-Bit", "MR. P" → "Mr. P" (a API manda os nomes em maiúsculas). */
export const nomeDoBrawler = (nome: string) => nome.toLowerCase().replace(/(^|[\s\-.&])(\p{L})/gu, (_, antes: string, letra: string) => antes + letra.toUpperCase());

function lerBrawler(b: unknown): BrawlerDoPerfil | null {
	if (!b || typeof b !== 'object') return null;
	const o = b as Record<string, unknown>;
	if (typeof o.id !== 'number' || !Number.isFinite(o.id)) return null;
	const trofeus = numero(o.trophies);
	return {
		id: o.id,
		nome: nomeDoBrawler(textoDe(o.name, 40)) || `Brawler ${o.id}`,
		nivel: Math.min(11, Math.max(1, numero(o.power, 1))),
		trofeus,
		maxTrofeus: Math.max(trofeus, numero(o.highestTrophies)),
		prestigio: numero(o.prestigeLevel, Math.floor(trofeus / 1000)),
		estelares: Math.min(2, lista(o.starPowers).length),
		acessorios: Math.min(2, lista(o.gadgets).length),
		hipercarga: lista(o.hyperCharges).length > 0,
		engrenagens: lista(o.gears).length,
	};
}

/** O jogador como a API manda, só com o que as imagens usam. null se não parece um jogador. */
export function lerJogador(j: unknown, agora = Date.now()): PerfilBrawl | null {
	if (!j || typeof j !== 'object') return null;
	const o = j as Record<string, unknown>;
	const tag = normalizarTag(textoDe(o.tag, 20));
	if (!tag) return null;
	const brawlers = lista(o.brawlers)
		.map(lerBrawler)
		.filter((b): b is BrawlerDoPerfil => !!b);
	const icone = numero((o.icon as Record<string, unknown> | undefined)?.id);
	return {
		tag,
		nome: textoDe(o.name, 40) || tag,
		icone: icone || null,
		clube: textoDe((o.club as Record<string, unknown> | undefined)?.name, 40) || null,
		trofeus: numero(o.trophies),
		maxTrofeus: Math.max(numero(o.trophies), numero(o.highestTrophies)),
		nivel: numero(o.expLevel),
		vitorias3v3: numero(o['3vs3Victories']),
		vitoriasSolo: numero(o.soloVictories),
		vitoriasDupla: numero(o.duoVictories),
		prestigioTotal: numero(o.totalPrestigeLevel, brawlers.reduce((s, b) => s + b.prestigio, 0)),
		brawlers,
		em: agora,
	};
}

function lerBrawlersDoJogo(j: unknown): BrawlerDoJogo[] {
	const itens = lista((j as Record<string, unknown> | null)?.items);
	return itens
		.map((b): BrawlerDoJogo | null => {
			const o = (b ?? {}) as Record<string, unknown>;
			if (typeof o.id !== 'number' || !Number.isFinite(o.id)) return null;
			return {
				id: o.id,
				nome: nomeDoBrawler(textoDe(o.name, 40)) || `Brawler ${o.id}`,
				estelares: lista(o.starPowers).length,
				acessorios: lista(o.gadgets).length,
				hipercargas: lista(o.hyperCharges).length,
				engrenagens: lista(o.gears).length,
			};
		})
		.filter((b): b is BrawlerDoJogo => !!b);
}

// ---------- Guardados (o perfil por tag e a lista de brawlers) ----------

const PASTA = naPastaDeDados('brawl');
const ARQUIVO_DE_PERFIS = path.join(PASTA, 'perfis.json');
const ARQUIVO_DA_LISTA = path.join(PASTA, 'brawlers.json');
/** Um perfil vale por 6 horas; se a API não responder, o guardado serve por até uma semana. */
const PERFIL_NOVO = 6 * 60 * 60_000;
const PERFIL_VELHO = 7 * 24 * 60 * 60_000;
/** Tag que não existe: não pergunta de novo por uma hora. */
const SEM_PERFIL = 60 * 60_000;
const MAX_PERFIS = 300;
/** A lista de brawlers muda só quando sai um novo: vale por um dia (e serve velha por um mês). */
const LISTA_NOVA = 24 * 60 * 60_000;
const LISTA_VELHA = 30 * 24 * 60 * 60_000;
/** Depois de uma falha, espera um minuto para perguntar de novo pela mesma coisa. */
const ESPERA_DEPOIS_DE_FALHA = 60_000;

type Guardado = PerfilBrawl | { semPerfil: true; em: number };
let perfis: Map<string, Guardado> | null = null;
let listaGuardada: { brawlers: BrawlerDoJogo[]; em: number } | null | undefined;

function lerArquivo<T>(arquivo: string): T | null {
	try {
		return JSON.parse(fs.readFileSync(arquivo, 'utf8')) as T;
	} catch {
		return null;
	}
}

function gravarArquivo(arquivo: string, valor: unknown) {
	try {
		fs.mkdirSync(PASTA, { recursive: true });
		const temporario = `${arquivo}.${process.pid}.parte`;
		fs.writeFileSync(temporario, JSON.stringify(valor));
		fs.renameSync(temporario, arquivo);
	} catch {
		// Sem disco: fica só na memória
	}
}

function lerPerfis(): Map<string, Guardado> {
	if (perfis) return perfis;
	perfis = new Map();
	for (const [tag, p] of lerArquivo<[string, PerfilBrawl][]>(ARQUIVO_DE_PERFIS) ?? []) {
		if (p && typeof p.tag === 'string' && typeof p.em === 'number' && Array.isArray(p.brawlers)) perfis.set(tag, p);
	}
	return perfis;
}

const falhouEm = new Map<string, number>();
const perguntando = new Map<string, Promise<unknown>>();

/** A mesma pergunta feita duas vezes ao mesmo tempo (os dois botões) vai uma vez só. */
function umaVez<T>(chave: string, fazer: () => Promise<T>): Promise<T> {
	let p = perguntando.get(chave) as Promise<T> | undefined;
	if (!p) {
		p = fazer().finally(() => perguntando.delete(chave));
		perguntando.set(chave, p);
	}
	return p;
}

export type ResultadoDoPerfil = { perfil: PerfilBrawl; motivo?: undefined } | { perfil: null; motivo: string };

/**
 * O perfil da tag: o guardado, se for recente; senão pergunta à API (e, se ela não responder, usa o
 * guardado de até uma semana). Sem perfil, o motivo para mostrar a quem tocou no botão.
 */
export async function perfilDaTag(tag: string): Promise<ResultadoDoPerfil> {
	if (!brawlConfigurado()) return { perfil: null, motivo: 'o bot ainda não tem a chave da API do Brawl Stars' };
	const guardados = lerPerfis();
	const g = guardados.get(tag);
	const naoExiste = { perfil: null, motivo: `não achei a tag ${tag} no Brawl Stars` } as const;
	if (g && 'semPerfil' in g && Date.now() - g.em < SEM_PERFIL) return naoExiste;
	if (g && !('semPerfil' in g) && Date.now() - g.em < PERFIL_NOVO) return { perfil: g };
	const velho = g && !('semPerfil' in g) && Date.now() - g.em < PERFIL_VELHO ? g : null;
	if (Date.now() - (falhouEm.get(tag) ?? 0) < ESPERA_DEPOIS_DE_FALHA) return velho ? { perfil: velho } : { perfil: null, motivo: 'a API do Brawl Stars falhou há pouco: tente de novo em um minuto' };
	try {
		const p = await umaVez(`perfil:${tag}`, async () => lerJogador(await pedir(`/players/${encodeURIComponent(tag)}`)));
		falhouEm.delete(tag);
		guardados.delete(tag);
		guardados.set(tag, p ?? { semPerfil: true, em: Date.now() });
		while (guardados.size > MAX_PERFIS) guardados.delete(guardados.keys().next().value!);
		if (p) gravarArquivo(ARQUIVO_DE_PERFIS, [...guardados].filter((e): e is [string, PerfilBrawl] => !('semPerfil' in e[1])));
		return p ? { perfil: p } : naoExiste;
	} catch (e) {
		falhouEm.set(tag, Date.now());
		if (falhouEm.size > MAX_PERFIS) falhouEm.delete(falhouEm.keys().next().value!);
		if (velho) return { perfil: velho };
		return { perfil: null, motivo: e instanceof ErroDoBrawl ? e.message : 'a API do Brawl Stars não respondeu' };
	}
}

/** Todos os brawlers do jogo (a lista guardada vale por um dia); null se nunca deu para saber. */
export async function brawlersDoJogo(): Promise<BrawlerDoJogo[] | null> {
	if (listaGuardada === undefined) {
		const doDisco = lerArquivo<{ brawlers: BrawlerDoJogo[]; em: number }>(ARQUIVO_DA_LISTA);
		listaGuardada = doDisco && Array.isArray(doDisco.brawlers) && typeof doDisco.em === 'number' ? doDisco : null;
	}
	const g = listaGuardada;
	if (g && Date.now() - g.em < LISTA_NOVA) return g.brawlers;
	const velha = g && Date.now() - g.em < LISTA_VELHA ? g.brawlers : null;
	if (!brawlConfigurado() || Date.now() - (falhouEm.get('lista') ?? 0) < ESPERA_DEPOIS_DE_FALHA) return velha;
	try {
		const brawlers = await umaVez('lista', async () => lerBrawlersDoJogo(await pedir('/brawlers')));
		if (!brawlers.length) return velha;
		listaGuardada = { brawlers, em: Date.now() };
		gravarArquivo(ARQUIVO_DA_LISTA, listaGuardada);
		falhouEm.delete('lista');
		return brawlers;
	} catch {
		falhouEm.set('lista', Date.now());
		return velha;
	}
}

/** Esquece o que está na memória (os arquivos ficam): a próxima pergunta lê o disco de novo. */
export function esquecerBrawl() {
	perfis = null;
	listaGuardada = undefined;
	falhouEm.clear();
}

// ---------- As abas Brawlers e Classes ----------

export const CHAVE_BRAWLERS = 'bs-brawlers';
export const CHAVE_CLASSES = 'bs-classes';
export type VisaoDoBrawl = 'brawlers' | 'classes';
export const visaoDaAba = (aba: Pick<AbaDaConta, 'chave'>): VisaoDoBrawl | null => (aba.chave === CHAVE_BRAWLERS ? 'brawlers' : aba.chave === CHAVE_CLASSES ? 'classes' : null);

export const retratoDoBrawler = (id: number) => `https://cdn.brawlify.com/brawlers/borderless/${id}.png`;
export const iconeDoJogador = (id: number | null) => (id ? `https://cdn.brawlify.com/profile-icons/regular/${id}.png` : null);

/**
 * As abas do post de uma conta: nas de Brawl Stars com a tag (e a chave do bot), os botões
 * Brawlers e Classes no lugar da lista de brawlers da descrição; nas outras, as da descrição.
 */
export function abasDaConta(conta: { jogo: string; tag?: string | null; abas: AbaDaConta[] }): AbaDaConta[] {
	if (conta.jogo !== 'brawl' || !conta.tag || !brawlConfigurado()) return conta.abas;
	return [abaDaVisao('brawlers'), abaDaVisao('classes'), ...conta.abas.filter((a) => !ehListaDeBrawlers(a))];
}

/** A aba Brawlers ou Classes antes de o perfil chegar (sem os brawlers). */
export const abaDaVisao = (visao: VisaoDoBrawl): AbaDaConta => ({
	chave: visao === 'brawlers' ? CHAVE_BRAWLERS : CHAVE_CLASSES,
	nome: visao === 'brawlers' ? 'Brawlers' : 'Classes',
	total: 0,
	itens: [],
	jogo: 'brawl',
});

/** A lista de brawlers da descrição (os botões Brawlers e Classes ficam no lugar dela; ela é a reserva quando o perfil não abre). */
export const ehListaDeBrawlers = (a: Pick<AbaDaConta, 'chave' | 'nome'>) => /brawler/i.test(`${a.chave} ${a.nome}`);

const BLOQUEADO: DadosDoBrawler = { bloqueado: true, nivel: 0, trofeus: 0, maxTrofeus: 0, prestigio: 0, estelares: 0, acessorios: 0, hipercarga: false, engrenagens: 0 };
const dadosDe = (b: BrawlerDoPerfil): DadosDoBrawler => ({
	nivel: b.nivel,
	trofeus: b.trofeus,
	maxTrofeus: b.maxTrofeus,
	prestigio: b.prestigio,
	estelares: b.estelares,
	acessorios: b.acessorios,
	hipercarga: b.hipercarga,
	engrenagens: b.engrenagens,
});

/**
 * A aba com os brawlers do perfil, na ordem da imagem: em Brawlers, do nível mais alto (e mais
 * itens) para o mais baixo; em Classes, dos mais troféus para os menos. Depois, os bloqueados.
 */
export function abaDoPerfil(visao: VisaoDoBrawl, perfil: PerfilBrawl, jogo: BrawlerDoJogo[] | null): AbaDaConta {
	const donos = [...perfil.brawlers].sort(
		visao === 'brawlers'
			? (a, b) => b.nivel - a.nivel || b.estelares + b.acessorios - (a.estelares + a.acessorios) || b.trofeus - a.trofeus || a.id - b.id
			: (a, b) => b.trofeus - a.trofeus || b.nivel - a.nivel || a.id - b.id,
	);
	const tem = new Set(donos.map((b) => b.id));
	const bloqueados = (jogo ?? []).filter((b) => !tem.has(b.id)).sort((a, b) => a.id - b.id);
	const itens: ItemDoVestiario[] = [
		...donos.map((b) => ({ nome: b.nome, imagem: retratoDoBrawler(b.id), brawl: dadosDe(b) })),
		...bloqueados.map((b) => ({ nome: b.nome, imagem: retratoDoBrawler(b.id), brawl: BLOQUEADO })),
	];
	return { ...abaDaVisao(visao), total: itens.length, itens };
}

/** O que vai no topo das imagens: o jogador e os números da conta. */
export interface ResumoDoPerfil {
	visao: VisaoDoBrawl;
	tag: string;
	nome: string;
	icone: string | null;
	clube: string | null;
	trofeus: number;
	maxTrofeus: number;
	nivel: number;
	vitorias3v3: number;
	vitoriasSolo: number;
	vitoriasDupla: number;
	prestigioTotal: number;
	comPrestigio: number;
	brawlers: number;
	/** Os totais do jogo (null sem a lista de brawlers). */
	totalDeBrawlers: number | null;
	nivel11: number;
	estelares: [number, number | null];
	acessorios: [number, number | null];
	hipercargas: [number, number | null];
	engrenagens: [number, number | null];
	/** O dia da consulta, como "15/12/2026". */
	data: string;
}

const DIA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });

export function resumoDoPerfil(visao: VisaoDoBrawl, perfil: PerfilBrawl, jogo: BrawlerDoJogo[] | null): ResumoDoPerfil {
	const soma = (f: (b: BrawlerDoPerfil) => number) => perfil.brawlers.reduce((s, b) => s + f(b), 0);
	const doJogo = (f: (b: BrawlerDoJogo) => number) => (jogo?.length ? jogo.reduce((s, b) => s + f(b), 0) : null);
	const tem = new Set(perfil.brawlers.map((b) => b.id));
	const faltam = (jogo ?? []).filter((b) => !tem.has(b.id)).length;
	return {
		visao,
		tag: perfil.tag,
		nome: perfil.nome,
		icone: iconeDoJogador(perfil.icone),
		clube: perfil.clube,
		trofeus: perfil.trofeus,
		maxTrofeus: perfil.maxTrofeus,
		nivel: perfil.nivel,
		vitorias3v3: perfil.vitorias3v3,
		vitoriasSolo: perfil.vitoriasSolo,
		vitoriasDupla: perfil.vitoriasDupla,
		prestigioTotal: perfil.prestigioTotal,
		comPrestigio: perfil.brawlers.filter((b) => b.prestigio > 0).length,
		brawlers: perfil.brawlers.length,
		totalDeBrawlers: jogo?.length ? perfil.brawlers.length + faltam : null,
		nivel11: perfil.brawlers.filter((b) => b.nivel >= 11).length,
		estelares: [soma((b) => b.estelares), doJogo((b) => b.estelares)],
		acessorios: [soma((b) => b.acessorios), doJogo((b) => b.acessorios)],
		hipercargas: [soma((b) => (b.hipercarga ? 1 : 0)), doJogo((b) => b.hipercargas)],
		engrenagens: [soma((b) => b.engrenagens), doJogo((b) => b.engrenagens)],
		data: DIA.format(perfil.em),
	};
}
