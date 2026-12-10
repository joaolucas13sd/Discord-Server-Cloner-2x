/**
 * Leitura da loja na Ereemby (API v2): dados da loja, categorias, produtos e variações.
 *
 * Só leitura, com a chave EREEMBY_API_KEY do .env. Nunca lê o estoque: as linhas de estoque são
 * as contas e códigos entregues aos clientes. A quantidade disponível vem do próprio produto.
 */

const BASE = 'https://api.ereemby.app/api/v2';
const TEMPO_LIMITE = 15_000;
/** Por quanto tempo reaproveito o catálogo (vários painéis e o monitor usam o mesmo). */
const VALIDADE_CATALOGO = 90_000;
const VALIDADE_LOJA = 60 * 60_000;
const MAX_PAGINAS = 20;

export type TipoDeErro = 'sem_chave' | 'chave' | 'limite' | 'fora';

export class ErroDaLoja extends Error {
	constructor(
		mensagem: string,
		readonly tipo: TipoDeErro,
	) {
		super(mensagem);
	}
}

export const chaveDaLoja = () => process.env.EREEMBY_API_KEY?.trim() ?? '';
export const lojaConfigurada = () => chaveDaLoja().length > 0;

/** O que fazer quando a loja ainda não está conectada. */
export const comoConectarALoja = () =>
	'Para usar os produtos da loja, coloque a chave da API da Ereemby em **EREEMBY_API_KEY** no arquivo .env (ou nas variáveis da hospedagem) e reinicie o bot.';

export interface Loja {
	id: string;
	name: string;
	url: string;
	icon: string | null;
	banner_url: string | null;
	currency: string;
}

export interface Categoria {
	id: string;
	name: string;
	subcategories?: Categoria[];
}

export interface Imagem {
	url: string;
	position: number;
}

export interface Entrega {
	type: string;
	automatic: boolean;
}

export interface Produto {
	id: string;
	name: string;
	url: string;
	description: string | null;
	category_id: string | null;
	/** Preço em centavos. */
	unit_amount: number;
	compare_at_amount: number | null;
	currency: string;
	active: boolean;
	has_variants: boolean;
	available_quantity: number | null;
	inventory_tracked: boolean;
	delivery: Entrega | null;
	images: Imagem[] | null;
	created_at: string;
}

export interface Variante {
	id: string;
	product_id: string;
	name: string;
	unit_amount: number;
	compare_at_amount: number | null;
	currency: string;
	active: boolean;
	available_quantity: number | null;
	inventory_tracked: boolean;
	delivery: Entrega | null;
	image: string | null;
	position: number | null;
	created_at: string;
}

export interface Catalogo {
	produtos: Produto[];
	variantes: Variante[];
	/** Variações de cada produto, na ordem da loja. */
	porProduto: Map<string, Variante[]>;
	/** Nome de cada categoria (com as subcategorias). */
	categorias: Map<string, string>;
	buscadoEm: number;
}

async function pedir<T>(rota: string, params: Record<string, string | number> = {}): Promise<T> {
	const chave = chaveDaLoja();
	if (!chave) throw new ErroDaLoja('falta a chave da API da Ereemby (EREEMBY_API_KEY no arquivo .env)', 'sem_chave');
	const url = new URL(BASE + rota);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
	let r: Response;
	try {
		r = await fetch(url, { headers: { Authorization: `Bearer ${chave}`, Accept: 'application/json' }, signal: AbortSignal.timeout(TEMPO_LIMITE) });
	} catch (e) {
		const motivo = e instanceof Error && e.name === 'TimeoutError' ? 'demorou demais' : e instanceof Error ? e.message : String(e);
		throw new ErroDaLoja(`não consegui falar com a Ereemby (${motivo})`, 'fora');
	}
	if (r.status === 401 || r.status === 403) {
		throw new ErroDaLoja('a Ereemby recusou a chave da API: confira EREEMBY_API_KEY no .env (ela precisa ler produtos)', 'chave');
	}
	if (r.status === 429) throw new ErroDaLoja('a Ereemby pediu para esperar um pouco (muitas consultas)', 'limite');
	if (!r.ok) throw new ErroDaLoja(`a Ereemby respondeu com o erro ${r.status}`, 'fora');
	return (await r.json()) as T;
}

/** Junta todas as páginas de uma lista (100 itens por página). */
async function todasAsPaginas<T>(rota: string, params: Record<string, string | number> = {}): Promise<T[]> {
	const itens: T[] = [];
	let cursor: string | undefined;
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const pagina = await pedir<{ items?: T[]; next_cursor?: string | null }>(rota, { page_size: 100, ...params, ...(cursor ? { cursor } : {}) });
		itens.push(...(pagina.items ?? []));
		cursor = pagina.next_cursor ?? undefined;
		if (!cursor || !pagina.items?.length) break;
	}
	return itens;
}

/** Guarda o resultado por um tempo e junta pedidos feitos ao mesmo tempo num só. */
function lembrar<T>(validade: number, buscar: () => Promise<T>) {
	let valor: { dados: T; em: number } | undefined;
	let buscando: Promise<T> | undefined;
	const obter = async ({ atualizar = false } = {}): Promise<T> => {
		if (!atualizar && valor && Date.now() - valor.em < validade) return valor.dados;
		buscando ??= buscar()
			.then((dados) => {
				valor = { dados, em: Date.now() };
				return dados;
			})
			.finally(() => {
				buscando = undefined;
			});
		return buscando;
	};
	obter.esquecer = () => {
		valor = undefined;
	};
	return obter;
}

export const buscarLoja = lembrar(VALIDADE_LOJA, () => pedir<Loja>('/store'));

export const buscarCatalogo = lembrar(VALIDADE_CATALOGO, async (): Promise<Catalogo> => {
	const [produtos, variantes, arvore] = await Promise.all([
		todasAsPaginas<Produto>('/products'),
		todasAsPaginas<Variante>('/variants'),
		pedir<{ items?: Categoria[] }>('/categories').then((r) => r.items ?? []),
	]);
	const porProduto = new Map<string, Variante[]>();
	for (const v of variantes) {
		const lista = porProduto.get(v.product_id) ?? [];
		lista.push(v);
		porProduto.set(v.product_id, lista);
	}
	for (const lista of porProduto.values()) lista.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
	const categorias = new Map<string, string>();
	const percorrer = (lista: Categoria[], pai?: string) => {
		for (const c of lista) {
			const nome = c.name.trim();
			categorias.set(c.id, pai ? `${pai} › ${nome}` : nome);
			if (c.subcategories?.length) percorrer(c.subcategories, nome);
		}
	};
	percorrer(arvore);
	return { produtos, variantes, porProduto, categorias, buscadoEm: Date.now() };
});

/** Esquece o que foi buscado (ex.: depois de trocar a chave). */
export function esquecerLoja() {
	buscarLoja.esquecer();
	buscarCatalogo.esquecer();
}

// ---------- Formatação ----------

/** 1599 → "R$ 15,99". */
export function formatarPreco(centavos: number, moeda = 'BRL'): string {
	try {
		return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(centavos / 100).replace(/ /g, ' ');
	} catch {
		return `${moeda} ${(centavos / 100).toFixed(2)}`;
	}
}

/** Quantas unidades estão à venda, ou null quando a loja não controla o estoque desse item. */
export const disponivel = (item: { available_quantity: number | null; inventory_tracked: boolean }) =>
	item.inventory_tracked ? Math.max(0, item.available_quantity ?? 0) : null;

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** A descrição da loja (HTML) como texto simples, uma ideia por linha. */
export function textoDaDescricao(html: string | null): string {
	if (!html) return '';
	return html
		.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|h\d|tr|section|article)>/gi, '\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (m, e: string) => {
			if (e[0] === '#') {
				const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
				return Number.isFinite(n) ? String.fromCodePoint(n) : m;
			}
			return ENTIDADES[e.toLowerCase()] ?? m;
		})
		.split('\n')
		.map((l) => l.replace(/[ \t]+/g, ' ').trim())
		.filter(Boolean)
		.join('\n');
}
