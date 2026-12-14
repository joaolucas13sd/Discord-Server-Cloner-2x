import { GLOBAL, salvarModulo, verModulo } from '../armazenamento';
import { decodificarEntidades, resumirDescricao, textoDaDescricao, type ResumoDaDescricao } from './descricao';

/**
 * Leitura da loja na Ereemby (API v2): dados da loja, categorias, produtos e variações.
 *
 * Só leitura, com a chave da API (v2, permissão products:read; para o canal de compras, também
 * orders:read e, se quiser mostrar quem comprou, customers:read): a do .env (EREEMBY_API_KEY) ou a
 * que o dono do bot colou no painel. Nunca lê o estoque: as linhas de estoque são as contas e
 * códigos entregues aos clientes. A quantidade disponível vem do próprio produto.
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

/** permissao: a chave vale, mas não tem a permissão de uma rota (ex.: orders:read). */
export type TipoDeErro = 'sem_chave' | 'chave' | 'permissao' | 'limite' | 'fora';

export class ErroDaLoja extends Error {
	constructor(
		mensagem: string,
		readonly tipo: TipoDeErro,
	) {
		super(mensagem);
	}
}

// ---------- Chave da API ----------

const MODULO_LOJA = 'loja';
interface ConfigLoja {
	chave: string | null;
}

const chaveDoEnv = () => process.env.EREEMBY_API_KEY?.trim() ?? '';
const chaveDoPainel = () => verModulo<ConfigLoja>(GLOBAL, MODULO_LOJA)?.chave?.trim() ?? '';
/** A do .env (ou das variáveis da hospedagem) vale mais que a do painel. */
export const chaveDaLoja = () => chaveDoEnv() || chaveDoPainel();
export const lojaConfigurada = () => chaveDaLoja().length > 0;
/** De onde vem a chave em uso. */
export const origemDaChave = (): 'env' | 'painel' | null => (chaveDoEnv() ? 'env' : chaveDoPainel() ? 'painel' : null);

/** O que fazer quando a loja ainda não está conectada. */
export const comoConectarALoja = () =>
	'A loja ainda não está conectada: o dono do bot conecta em **/painel → Produtos → Conectar loja**, com a chave da API v2 da Ereemby (ou coloca a chave em EREEMBY_API_KEY no .env).';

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
	/** Endereço da página da categoria no site. */
	url?: string | null;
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
	/** Endereço da página de cada categoria no site. */
	paginasDasCategorias: Map<string, string>;
	buscadoEm: number;
}

async function pedir<T>(rota: string, params: Record<string, string | number> = {}, chave = chaveDaLoja(), permissao = 'products:read'): Promise<T> {
	if (!chave) throw new ErroDaLoja('a loja não está conectada (falta a chave da API da Ereemby)', 'sem_chave');
	const url = new URL(BASE + rota);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
	let r: Response;
	try {
		r = await fetch(url, { headers: { Authorization: `Bearer ${chave}`, Accept: 'application/json' }, signal: AbortSignal.timeout(TEMPO_LIMITE) });
	} catch (e) {
		const motivo = e instanceof Error && e.name === 'TimeoutError' ? 'demorou demais' : e instanceof Error ? e.message : String(e);
		throw new ErroDaLoja(`não consegui falar com a Ereemby (${motivo})`, 'fora');
	}
	// 403 com uma chave que lê a loja: falta a permissão dessa rota (ex.: orders:read para os pedidos)
	if (r.status === 403 && permissao !== 'products:read') {
		throw new ErroDaLoja(`a chave da API não tem a permissão ${permissao}`, 'permissao');
	}
	if (r.status === 401 || r.status === 403) {
		throw new ErroDaLoja('a Ereemby recusou a chave da API (ela precisa ser uma chave v2 com a permissão products:read)', 'chave');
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
	// Muda a cada esquecer: o que ainda estava sendo buscado antes disso não é guardado
	let vez = 0;
	const obter = async ({ atualizar = false } = {}): Promise<T> => {
		if (!atualizar && valor && Date.now() - valor.em < validade) return valor.dados;
		const minha = vez;
		buscando ??= buscar()
			.then((dados) => {
				if (minha === vez) valor = { dados, em: Date.now() };
				return dados;
			})
			.finally(() => {
				if (minha === vez) buscando = undefined;
			});
		return buscando;
	};
	obter.esquecer = () => {
		vez++;
		valor = undefined;
		buscando = undefined;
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
/** Muda quando a loja é esquecida (ex.: chave nova): uma consulta que já estava em andamento não guarda nada. */
let geracao = 0;

const maisRecente = (lista: { updated_at?: string }[], atual: string | null) =>
	lista.reduce<string | null>((m, v) => (v.updated_at && (!m || Date.parse(v.updated_at) > Date.parse(m)) ? v.updated_at : m), atual);

/** A marca menos 1 segundo: a Ereemby guarda o horário das mudanças por segundo. */
const umSegundoAntes = (iso: string) => new Date(Date.parse(iso) - 1000).toISOString();

async function sincronizar(conferir: Set<string>): Promise<Catalogo> {
	const minha = geracao;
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
	// A chave mudou no meio da consulta: isso pode ser de outra loja
	if (minha !== geracao) throw new ErroDaLoja('a chave da loja mudou durante a consulta (tento de novo na próxima)', 'fora');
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
	const paginasDasCategorias = new Map<string, string>();
	const percorrer = (lista: Categoria[], pai?: string) => {
		for (const c of lista) {
			const nome = c.name.trim();
			categorias.set(c.id, pai ? `${pai} › ${nome}` : nome);
			if (typeof c.url === 'string' && /^https?:\/\//i.test(c.url)) paginasDasCategorias.set(c.id, c.url);
			if (c.subcategories?.length) percorrer(c.subcategories, nome);
		}
	};
	percorrer(arvore);
	return { produtos, variantes, porProduto, categorias, paginasDasCategorias, buscadoEm: Date.now() };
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
		const novo = await sincronizar(ids);
		catalogo = novo;
		return novo;
	});
	fila = vez.catch(() => undefined);
	return vez;
}

/** O último catálogo buscado (mesmo vencido), sem pedir de novo. */
buscarCatalogo.agora = (): Catalogo | undefined => catalogo;

/** Esquece o que foi buscado (ex.: depois de trocar a chave). */
export function esquecerLoja() {
	geracao++;
	buscarLoja.esquecer();
	catalogo = undefined;
	espelho = null;
}

/** Confere a chave na Ereemby (a loja e a leitura dos produtos) e, se funcionar, guarda para usar no lugar da do .env vazio. */
export async function conectarLoja(chave: string): Promise<Loja> {
	const loja = await pedir<Loja>('/store', {}, chave);
	await pedir('/categories', {}, chave);
	salvarModulo(GLOBAL, MODULO_LOJA, { chave } satisfies ConfigLoja);
	esquecerLoja();
	return loja;
}

/** Apaga a chave guardada pelo painel. */
export function desconectarLoja() {
	salvarModulo(GLOBAL, MODULO_LOJA, { chave: null } satisfies ConfigLoja);
	esquecerLoja();
}

// ---------- Pedidos (canal de compras) ----------

export type MetodoDePagamento = 'pix' | 'card' | 'ltc' | 'other';

/** Um item comprado. O que foi entregue (as contas e códigos) nunca é lido para cá. */
export interface ItemComprado {
	produtoId: string | null;
	varianteId: string | null;
	nome: string;
	/** Preço de uma unidade, em centavos. */
	preco: number;
	quantidade: number;
}

/** Uma compra aprovada, só com o que o canal de compras mostra. */
export interface Compra {
	id: string;
	/** Quando o pagamento foi aprovado (ms). */
	pagoEm: number;
	/** Total pago, em centavos. */
	total: number;
	moeda: string;
	metodo: MetodoDePagamento | null;
	itens: ItemComprado[];
	/**
	 * Quem comprou: só vem com a permissão customers:read. Nunca o e-mail, o CPF, o telefone, o IP,
	 * o endereço ou o código Pix (que a Ereemby também manda).
	 */
	cliente: { discordId: string | null; nome: string | null };
}

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const inteiro = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const METODOS: readonly MetodoDePagamento[] = ['pix', 'card', 'ltc', 'other'];

/**
 * Tira do pedido da Ereemby só o que o canal mostra. O resto (o e-mail, os dados pessoais, o
 * código Pix, os campos do checkout e, principalmente, o que foi entregue) fica para trás.
 */
export function lerCompra(bruto: unknown): Compra | null {
	if (!bruto || typeof bruto !== 'object') return null;
	const p = bruto as Record<string, unknown>;
	const id = texto(p.id);
	const pagoEm = Date.parse(texto(p.paid_at) ?? '');
	const total = inteiro(p.amount_total);
	if (!id || p.payment_status !== 'paid' || !Number.isFinite(pagoEm) || total === null) return null;
	const itens: ItemComprado[] = [];
	for (const i of Array.isArray(p.line_items) ? p.line_items : []) {
		if (!i || typeof i !== 'object') continue;
		const item = i as Record<string, unknown>;
		itens.push({
			produtoId: texto(item.product_id),
			varianteId: texto(item.variant_id),
			nome: texto(item.name) ?? 'Produto',
			preco: Math.max(0, inteiro(item.unit_amount) ?? 0),
			quantidade: Math.max(1, inteiro(item.quantity) ?? 1),
		});
	}
	const c = p.customer && typeof p.customer === 'object' ? (p.customer as Record<string, unknown>) : {};
	const discordId = texto(c.discord_id);
	const metodo = texto(p.payment_method);
	return {
		id,
		pagoEm,
		total: Math.max(0, total),
		moeda: texto(p.currency) ?? 'BRL',
		metodo: METODOS.includes(metodo as MetodoDePagamento) ? (metodo as MetodoDePagamento) : null,
		itens,
		cliente: { discordId: discordId && /^\d{5,25}$/.test(discordId) ? discordId : null, nome: texto(c.name) },
	};
}

/** Páginas de pedidos lidas por vez (100 em cada). */
const MAX_PAGINAS_DE_PEDIDOS = 3;

/**
 * As compras aprovadas depois de `depois` (ms), da mais antiga para a mais nova. Só leitura
 * (permissão orders:read): nunca marca pedido como pago nem mexe nas entregas.
 */
export async function buscarComprasPagas(depois: number): Promise<Compra[]> {
	const compras: Compra[] = [];
	let cursor: string | undefined;
	for (let n = 0; n < MAX_PAGINAS_DE_PEDIDOS; n++) {
		const params: Record<string, string | number> = { payment_status: 'paid', order_by: '-paid_at', paid_after: new Date(depois).toISOString(), page_size: 100 };
		if (cursor) params.cursor = cursor;
		const pagina = await pedir<{ items?: unknown[]; next_cursor?: string | null }>('/orders', params, chaveDaLoja(), 'orders:read');
		for (const bruto of pagina.items ?? []) {
			const c = lerCompra(bruto);
			if (c) compras.push(c);
		}
		cursor = pagina.next_cursor ?? undefined;
		if (!cursor || !pagina.items?.length) break;
	}
	return compras.sort((a, b) => a.pagoEm - b.pagoEm);
}

/** Confere se a chave lê os pedidos (pede um só). */
export async function conferirPedidos(): Promise<void> {
	await pedir('/orders', { page_size: 1 }, chaveDaLoja(), 'orders:read');
}

// ---------- Blog (base de conhecimento da IA de atendimento) ----------

export interface PostDoBlog {
	titulo: string;
	slug: string;
	resumo: string | null;
	/** O texto do post, sem o HTML, cortado no tamanho pedido. */
	texto: string;
}

const textoOuNada = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Os posts publicados do blog da loja, do mais novo para o mais antigo. Só leitura (permissão
 * blog:read): rascunhos e posts agendados ficam de fora.
 */
export async function buscarPostsDoBlog(max = 30, tamanho = 3000): Promise<PostDoBlog[]> {
	const pagina = await pedir<{ items?: Record<string, unknown>[] }>(
		'/blog/posts',
		{ page_size: Math.min(100, Math.max(1, max)), status: 'published', 'expand[]': 'content' },
		chaveDaLoja(),
		'blog:read',
	);
	const posts: PostDoBlog[] = [];
	for (const p of pagina.items ?? []) {
		if (posts.length >= max) break;
		if (p.status !== undefined && p.status !== 'published') continue;
		const titulo = decodificarEntidades(textoOuNada(p.title)).trim();
		if (!titulo) continue;
		const resumo = textoDaDescricao(textoOuNada(p.excerpt)).slice(0, 300).trim();
		posts.push({ titulo, slug: textoOuNada(p.slug), resumo: resumo || null, texto: textoDaDescricao(textoOuNada(p.content)).slice(0, tamanho) });
	}
	return posts;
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
