import { resumirDescricao, type ResumoDaDescricao } from './descricao';

/**
 * Leitura da loja na Ereemby (API v2): dados da loja, categorias, produtos e variações.
 *
 * Só leitura, com a chave EREEMBY_API_KEY do .env. Nunca lê o estoque: as linhas de estoque são
 * as contas e códigos entregues aos clientes. A quantidade disponível vem do próprio produto.
 *
 * As variações (com descrições enormes) não são baixadas inteiras a cada consulta: guardo uma
 * cópia e peço só as que mudaram desde a última vez. A cada hora, e para os produtos que
 * precisam do estoque exato (as contas acompanhadas), elas vêm inteiras.
 */

const BASE = 'https://api.ereemby.app/api/v2';
const TEMPO_LIMITE = 15_000;
/** Por quanto tempo reaproveito o catálogo (vários painéis e o monitor usam o mesmo). */
const VALIDADE_CATALOGO = 90_000;
const VALIDADE_LOJA = 60 * 60_000;
/** De quanto em quanto tempo as variações vêm inteiras (pega as apagadas e o estoque de todas). */
const COMPLETO_A_CADA = 60 * 60_000;
/** Itens por página: poucos, para cada página (com as descrições) ocupar pouca memória. */
const POR_PAGINA = 50;
const MAX_PAGINAS = 60;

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
	/** O que interessa da descrição (ela mesma não fica guardada). */
	resumo: ResumoDaDescricao | null;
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
	updated_at?: string;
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
	/** O que interessa da descrição da variação, quando ela tem uma. */
	resumo: ResumoDaDescricao | null;
	created_at: string;
	updated_at?: string;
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

/** Junta todas as páginas de uma lista, já trocando cada item pela versão guardada (sem a descrição). */
async function todasAsPaginas<T, R>(rota: string, params: Record<string, string | number>, guardar: (item: T) => R): Promise<R[]> {
	const itens: R[] = [];
	let cursor: string | undefined;
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const pagina = await pedir<{ items?: T[]; next_cursor?: string | null }>(rota, { page_size: POR_PAGINA, ...params, ...(cursor ? { cursor } : {}) });
		for (const item of pagina.items ?? []) itens.push(guardar(item));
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
	/** O que já foi buscado (mesmo vencido), sem pedir de novo. */
	obter.agora = (): T | undefined => valor?.dados;
	return obter;
}

export const buscarLoja = lembrar(VALIDADE_LOJA, () => pedir<Loja>('/store'));

// ---------- Catálogo ----------

type ComDescricao<T> = Omit<T, 'resumo'> & { description?: string | null };

function guardarProduto({ description, ...p }: ComDescricao<Produto>): Produto {
	return { ...p, resumo: resumirDescricao(description) };
}

function guardarVariante({ description, ...v }: ComDescricao<Variante>): Variante {
	return { ...v, resumo: resumirDescricao(description) };
}

/** A cópia das variações e até quando ela vale. */
interface Espelho {
	variantes: Map<string, Variante>;
	/** A mudança mais recente já lida (updated_at): a próxima consulta pede só o que veio depois. */
	marca: string | null;
	completoEm: number;
}

let espelho: Espelho | null = null;
let catalogo: Catalogo | undefined;
let fila: Promise<unknown> = Promise.resolve();

const maisRecente = (lista: { updated_at?: string }[], atual: string | null) =>
	lista.reduce<string | null>((m, v) => (v.updated_at && (!m || Date.parse(v.updated_at) > Date.parse(m)) ? v.updated_at : m), atual);

/** A marca menos 1 segundo: a Ereemby guarda o horário das mudanças por segundo. */
const umSegundoAntes = (iso: string) => new Date(Date.parse(iso) - 1000).toISOString();

async function sincronizar(conferir: Set<string>): Promise<Catalogo> {
	const [produtos, arvore] = await Promise.all([
		todasAsPaginas('/products', {}, guardarProduto),
		pedir<{ items?: Categoria[] }>('/categories').then((r) => r.items ?? []),
	]);
	let novo: Espelho;
	if (!espelho || Date.now() - espelho.completoEm >= COMPLETO_A_CADA) {
		const lista = await todasAsPaginas('/variants', {}, guardarVariante);
		novo = { variantes: new Map(lista.map((v) => [v.id, v])), marca: maisRecente(lista, null), completoEm: Date.now() };
	} else {
		const params: Record<string, string> = espelho.marca ? { updated_after: umSegundoAntes(espelho.marca), order_by: 'updated_at' } : {};
		const mudaram = await todasAsPaginas('/variants', params, guardarVariante);
		const variantes = new Map(espelho.variantes);
		for (const v of mudaram) variantes.set(v.id, v);
		novo = { variantes, marca: maisRecente(mudaram, espelho.marca), completoEm: espelho.completoEm };
		// O estoque muda sem mexer no updated_at: esses produtos vêm inteiros (e saem as variações apagadas)
		const comVariacoes = new Set(produtos.filter((p) => p.has_variants).map((p) => p.id));
		for (const id of conferir) {
			if (!comVariacoes.has(id)) continue;
			const delas = await todasAsPaginas('/variants', { product: id }, guardarVariante);
			for (const [vid, v] of variantes) if (v.product_id === id) variantes.delete(vid);
			for (const v of delas) variantes.set(v.id, v);
		}
	}
	espelho = novo;

	const variantes = [...novo.variantes.values()];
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
}

/**
 * Os produtos e variações da loja. Reaproveita o último catálogo por 90 segundos, a não ser com
 * `atualizar`. Os produtos em `conferir` vêm com o estoque exato de cada variação.
 */
export function buscarCatalogo({ atualizar = false, conferir = [] }: { atualizar?: boolean; conferir?: Iterable<string> } = {}): Promise<Catalogo> {
	const fresco = () => !atualizar && catalogo && Date.now() - catalogo.buscadoEm < VALIDADE_CATALOGO;
	if (fresco()) return Promise.resolve(catalogo!);
	const ids = new Set(conferir);
	// Uma consulta por vez: quem chega durante uma consulta espera e, sem pressa, usa o resultado dela
	const vez = fila.then(async () => {
		if (fresco()) return catalogo!;
		catalogo = await sincronizar(ids);
		return catalogo;
	});
	fila = vez.catch(() => undefined);
	return vez;
}

/** O último catálogo buscado (mesmo vencido), sem pedir de novo. */
buscarCatalogo.agora = (): Catalogo | undefined => catalogo;

/** Esquece o que foi buscado (ex.: depois de trocar a chave). */
export function esquecerLoja() {
	buscarLoja.esquecer();
	catalogo = undefined;
	espelho = null;
}

// ---------- Formatação ----------

/** 1599 → "R$ 15,99". */
export function formatarPreco(centavos: number, moeda = 'BRL'): string {
	try {
		return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(centavos / 100).replace(/\u00a0/g, ' ');
	} catch {
		return `${moeda} ${(centavos / 100).toFixed(2)}`;
	}
}

/** Quantas unidades estão à venda, ou null quando a loja não controla o estoque desse item. */
export const disponivel = (item: { available_quantity: number | null; inventory_tracked: boolean }) =>
	item.inventory_tracked ? Math.max(0, item.available_quantity ?? 0) : null;
