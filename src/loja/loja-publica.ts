import { createHash } from 'node:crypto';
import { GLOBAL, salvarModulo } from '../armazenamento';
import { guardarSegredo, lerSegredo } from '../util/segredos';
import { ErroDaLoja, lerJson } from './ereemby';

/**
 * A parte pública da loja na Ereemby (API v2, /public-store): o que qualquer visitante do site vê.
 * Uso para as avaliações dos clientes (os Feedbacks do site), que a chave secreta não lê.
 *
 * Pede a chave pública da loja (pk_ereemby_...): a do .env (EREEMBY_PUBLIC_KEY) ou a que o dono do
 * bot colou no painel. Ela só abre a parte pública da API: o e-mail e o pedido de quem avaliou nunca
 * vêm. Só leitura.
 *
 * Cuidado: a chave secreta (sk_) nunca vai no header Public-Key. A Ereemby trata isso como
 * vazamento (e pede para apagar a chave). Por isso só mando o que tem a cara de uma chave pública.
 */

const BASE = 'https://api.ereemby.app/api/v2/public-store';
const TEMPO_LIMITE = 15_000;
const MODULO = 'loja_publica';
/** Fotos e opiniões guardadas de cada avaliação. */
const MAX_IMAGENS = 10;
const MAX_OPINIOES = 10;

interface ConfigDaChave {
	chave: string | null;
}

// ---------- A chave pública ----------

const chaveDoEnv = () => process.env.EREEMBY_PUBLIC_KEY?.trim() ?? '';
const chaveDoPainel = () => lerSegredo(MODULO);
/** A do .env (ou das variáveis da hospedagem) vale mais que a do painel. */
export const chavePublica = () => chaveDoEnv() || chaveDoPainel();
export const temChavePublica = () => chavePublica().length > 0;
export const origemDaChavePublica = (): 'env' | 'painel' | null => (chaveDoEnv() ? 'env' : chaveDoPainel() ? 'painel' : null);

/** Uma marca curta da chave em uso, para saber quando ela mudou (sem guardar a chave de novo). */
export function marcaDaChavePublica(): string | null {
	const c = chavePublica();
	return c ? createHash('sha256').update(c).digest('hex').slice(0, 12) : null;
}

/** A chave secreta da API (sk_..., ou a da v1): nunca pode ir como chave pública. */
export const pareceChaveSecreta = (c: string) => /^(?:sk_|private_key_)/i.test(c.trim());
/** A chave pública: pk_ e depois só letras, números e _ (ex.: pk_ereemby_...). */
export const pareceChavePublica = (c: string) => /^pk_[A-Za-z0-9_]{8,200}$/.test(c.trim());

async function pedirPublico<T>(rota: string, params: Record<string, string | number> = {}, chave = chavePublica()): Promise<T> {
	if (!chave) throw new ErroDaLoja('falta a chave pública da loja', 'sem_chave');
	// Só sai daqui o que tem a cara de uma chave pública: nada de chave secreta ou token colado por engano
	if (!pareceChavePublica(chave)) throw new ErroDaLoja('a chave guardada não é uma chave pública (pk_)', 'chave');
	const url = new URL(BASE + rota);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
	let r: Response;
	try {
		r = await fetch(url, { headers: { 'Public-Key': chave, Accept: 'application/json' }, signal: AbortSignal.timeout(TEMPO_LIMITE) });
	} catch (e) {
		const motivo = e instanceof Error && e.name === 'TimeoutError' ? 'demorou demais' : e instanceof Error ? e.message : String(e);
		throw new ErroDaLoja(`não consegui falar com a Ereemby (${motivo})`, 'fora');
	}
	if (r.status === 401) throw new ErroDaLoja('a Ereemby recusou a chave pública (confira se é a pk_ da sua loja e se ela não foi apagada)', 'chave');
	if (r.status === 403) throw new ErroDaLoja('a Ereemby diz que a loja não está disponível', 'fora');
	if (r.status === 429) throw new ErroDaLoja('a Ereemby pediu para esperar um pouco (muitas consultas)', 'limite');
	if (!r.ok) throw new ErroDaLoja(`a Ereemby respondeu com o erro ${r.status}`, 'fora');
	return lerJson<T>(r);
}

/** Só endereços http(s) que abrem (o Discord recusa a mensagem inteira com um endereço quebrado). */
export function linkHttp(v: unknown): string | null {
	if (typeof v !== 'string' || !v.trim() || v.length > 2000) return null;
	try {
		const u = new URL(v.trim());
		return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
	} catch {
		return null;
	}
}

// ---------- A loja ----------

export interface LojaPublica {
	id: string;
	nome: string;
	url: string | null;
	icone: string | null;
	/** false: a loja desligou as avaliações (a lista vem vazia). */
	avaliacoesLigadas: boolean;
	/** Quando li (ms). */
	em: number;
}

let lojaPublica: LojaPublica | null = null;
/** A loja da chave pública, como li da última vez (sem pedir de novo). */
export const lojaPublicaAgora = () => lojaPublica;

function lerLojaPublica(d: unknown): LojaPublica {
	const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
	return {
		id: typeof o.id === 'string' ? o.id : '',
		nome: typeof o.name === 'string' ? o.name.trim() : '',
		url: linkHttp(o.url),
		icone: linkHttp(o.icon),
		avaliacoesLigadas: o.reviews_enabled !== false,
		em: Date.now(),
	};
}

/** Os dados públicos da loja da chave (nome, ícone, endereço e se as avaliações estão ligadas). */
export async function buscarLojaPublica(): Promise<LojaPublica> {
	const chave = chavePublica();
	const loja = lerLojaPublica(await pedirPublico('/store', {}, chave));
	// Se a chave mudou enquanto eu perguntava, essa resposta é da antiga
	if (chave === chavePublica()) lojaPublica = loja;
	return loja;
}

/** Confere a chave na Ereemby e guarda. Devolve a loja dela. */
export async function conectarChavePublica(chave: string): Promise<LojaPublica> {
	const limpa = chave.trim();
	if (pareceChaveSecreta(limpa)) throw new ErroDaLoja('essa é a chave secreta da API (sk_), que não pode ir aqui. Cole a chave pública, que começa com pk_', 'chave');
	if (!pareceChavePublica(limpa)) throw new ErroDaLoja('a chave pública começa com pk_ (como pk_ereemby_...) e tem só letras, números e _', 'chave');
	const loja = lerLojaPublica(await pedirPublico('/store', {}, limpa));
	salvarModulo(GLOBAL, MODULO, { chave: guardarSegredo(MODULO, limpa) } satisfies ConfigDaChave);
	lojaPublica = loja;
	return loja;
}

/** Apaga a chave guardada pelo painel (a do .env continua valendo). */
export function desconectarChavePublica() {
	salvarModulo(GLOBAL, MODULO, { chave: null } satisfies ConfigDaChave);
	lojaPublica = null;
}

// ---------- As avaliações ----------

/** Uma avaliação aprovada, só com o que o post mostra. O e-mail e o pedido nunca vêm da Ereemby. */
export interface Avaliacao {
	id: string;
	produtoId: string | null;
	varianteId: string | null;
	/** De 1 a 5 estrelas. */
	nota: number;
	comentario: string | null;
	anonima: boolean;
	/** Nome e foto públicos de quem avaliou (null nas anônimas). */
	autor: { nome: string; avatar: string | null } | null;
	/** As fotos que o cliente mandou com a avaliação. */
	imagens: string[];
	/** As opiniões prontas que o cliente marcou (como "Entrega rápida"). */
	opinioes: string[];
	/** A resposta da loja, quando já tem. */
	resposta: string | null;
	/** Quando foi enviada (ms). */
	criadaEm: number;
	/** Pelo webhook: o nome e a imagem do produto e da opção na compra (para quando não estão mais no catálogo). */
	produtoNome?: string | null;
	varianteNome?: string | null;
	imagemDoProduto?: string | null;
}

const textoOuNulo = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Uma avaliação como a Ereemby manda; null se faltar o essencial (id, nota de 1 a 5 e data). */
export function lerAvaliacao(x: unknown): Avaliacao | null {
	if (!x || typeof x !== 'object') return null;
	const o = x as Record<string, unknown>;
	const id = textoOuNulo(o.id);
	const nota = typeof o.rating === 'number' ? Math.round(o.rating) : Number.NaN;
	const criadaEm = typeof o.created_at === 'string' ? Date.parse(o.created_at) : Number.NaN;
	if (!id || !(nota >= 1 && nota <= 5) || !Number.isFinite(criadaEm)) return null;
	const anonima = o.anonymous === true;
	const autor = o.author && typeof o.author === 'object' ? (o.author as Record<string, unknown>) : null;
	const nome = textoOuNulo(autor?.name);
	return {
		id,
		produtoId: textoOuNulo(o.product_id),
		varianteId: textoOuNulo(o.variant_id),
		nota,
		comentario: textoOuNulo(o.comment),
		anonima,
		// Anônima nunca mostra quem foi, mesmo se o nome vier
		autor: !anonima && nome ? { nome, avatar: linkHttp(autor?.avatar) } : null,
		imagens: Array.isArray(o.images) ? [...new Set(o.images.map(linkHttp).filter((u): u is string => u !== null))].slice(0, MAX_IMAGENS) : [],
		opinioes: Array.isArray(o.tags) ? o.tags.flatMap((t) => textoOuNulo(t) ?? []).slice(0, MAX_OPINIOES) : [],
		resposta: textoOuNulo(o.staff_response),
		criadaEm,
	};
}

/**
 * As avaliações aprovadas mais novas, da mais nova para a mais velha: até a primeira criada antes de
 * `desde` (ms) ou até `maxPaginas` páginas.
 */
export async function buscarAvaliacoes({ desde = 0, maxPaginas = 3, porPagina = 100 } = {}): Promise<Avaliacao[]> {
	const chave = chavePublica();
	const lista: Avaliacao[] = [];
	let cursor: string | undefined;
	for (let n = 0; n < maxPaginas; n++) {
		const pagina = await pedirPublico<{ items?: unknown; next_cursor?: unknown }>(
			'/reviews',
			{ page_size: porPagina, order_by: '-created_at', ...(cursor ? { cursor } : {}) },
			chave,
		);
		const itens = Array.isArray(pagina.items) ? pagina.items : [];
		let chegouNasVelhas = false;
		for (const item of itens) {
			const a = lerAvaliacao(item);
			if (!a) continue;
			if (a.criadaEm < desde) {
				chegouNasVelhas = true;
				continue;
			}
			lista.push(a);
		}
		cursor = typeof pagina.next_cursor === 'string' && pagina.next_cursor ? pagina.next_cursor : undefined;
		if (chegouNasVelhas || !cursor || !itens.length) break;
	}
	return lista;
}
