import { GLOBAL, salvarModulo } from '../armazenamento';
import { guardarSegredo, lerSegredo } from '../util/segredos';
import { decodificarEntidades, resumirDescricao, textoDaDescricao, type ResumoDaDescricao } from './descricao';

/**
 * Leitura da loja na Ereemby (API v2): dados da loja, categorias, produtos e variações.
 *
 * Só leitura, com a chave da API (v2, permissão products:read; para o canal de compras, também
 * orders:read e, se quiser mostrar quem comprou, customers:read): a do .env (EREEMBY_API_KEY) ou a
 * que o dono do bot colou no painel. As linhas de estoque são as contas e códigos entregues aos
 * clientes: só o /entregar e o Editar estoque mexem nelas (precisa de stock:write), e elas nunca ficam guardadas nem vão
 * para o console. A quantidade disponível vem do próprio produto.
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
		/** O código HTTP da resposta (quando houve resposta) e, no 429, quantos segundos esperar. */
		readonly extras: { status?: number; esperar?: number } = {},
	) {
		super(mensagem);
	}
}

/** A loja está fora do ar ou pediu para esperar: é passageiro, vale tentar de novo. */
export const lojaNaoRespondeu = (e: unknown): boolean => e instanceof ErroDaLoja && (e.tipo === 'fora' || e.tipo === 'limite');

// ---------- Chave da API ----------

const MODULO_LOJA = 'loja';
interface ConfigLoja {
	/** Cifrada (util/segredos.ts). */
	chave: string | null;
}

const chaveDoEnv = () => process.env.EREEMBY_API_KEY?.trim() ?? '';
const chaveDoPainel = () => lerSegredo(MODULO_LOJA);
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
	/** Em destaque na loja. */
	featured?: boolean;
	/** Quantos já foram vendidos (o site esconde com hide_sold_count). */
	sold_count?: number | null;
	hide_sold_count?: boolean;
	/** Quantidade mínima e máxima por compra (null = sem limite). */
	min_quantity?: number | null;
	max_quantity?: number | null;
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
	/** A categoria de cima de cada subcategoria. */
	paisDasCategorias: Map<string, string>;
	buscadoEm: number;
}

/** Só o /entregar e o Editar estoque dos alertas escrevem na loja (o estoque); o resto do bot só lê. */
interface Escrita {
	metodo: 'POST' | 'PATCH' | 'DELETE';
	corpo?: unknown;
	/** Repetir o mesmo POST com a mesma chave não duplica. */
	idempotencia?: string;
	/** A versão que eu li (ETag): se mudou de lá para cá, a loja recusa com 412 e não grava nada. */
	versao?: string | null;
}

async function pedir<T>(rota: string, params: Record<string, string | number> = {}, chave = chaveDaLoja(), permissao = 'products:read', escrita?: Escrita, aoResponder?: (cabecalhos: Headers) => void): Promise<T> {
	if (!chave) throw new ErroDaLoja('a loja não está conectada (falta a chave da API da Ereemby)', 'sem_chave');
	const url = new URL(BASE + rota);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
	let r: Response;
	try {
		r = await fetch(url, {
			...(escrita && { method: escrita.metodo, ...(escrita.corpo !== undefined && { body: JSON.stringify(escrita.corpo) }) }),
			headers: {
				Authorization: `Bearer ${chave}`,
				Accept: 'application/json',
				...(escrita?.corpo !== undefined && { 'Content-Type': 'application/json' }),
				...(escrita?.idempotencia && { 'Idempotency-Key': escrita.idempotencia }),
				...(escrita?.versao && { 'If-Match': escrita.versao }),
			},
			signal: AbortSignal.timeout(TEMPO_LIMITE),
		});
	} catch (e) {
		const motivo = e instanceof Error && e.name === 'TimeoutError' ? 'demorou demais' : e instanceof Error ? e.message : String(e);
		throw new ErroDaLoja(`não consegui falar com a Ereemby (${motivo})`, 'fora');
	}
	// 403 com uma chave que lê a loja: falta a permissão dessa rota (ex.: orders:read para os pedidos)
	if (r.status === 403 && permissao !== 'products:read') {
		throw new ErroDaLoja(`a chave da API não tem a permissão ${permissao}`, 'permissao', { status: 403 });
	}
	if (r.status === 401 || r.status === 403) {
		throw new ErroDaLoja('a Ereemby recusou a chave da API (ela precisa ser uma chave v2 com a permissão products:read)', 'chave', { status: r.status });
	}
	if (r.status === 429) {
		// A Ereemby diz quantos segundos esperar (no corpo, em error.retry_after, ou no Retry-After)
		const corpo = (await r.json().catch(() => null)) as { error?: { retry_after?: unknown } } | null;
		const esperar = Number(corpo?.error?.retry_after ?? r.headers.get('retry-after'));
		throw new ErroDaLoja('a Ereemby pediu para esperar um pouco (muitas consultas)', 'limite', { status: 429, ...(Number.isFinite(esperar) && esperar > 0 ? { esperar } : {}) });
	}
	if (!r.ok) throw new ErroDaLoja(`a Ereemby respondeu com o erro ${r.status}`, 'fora', { status: r.status });
	if (escrita) {
		// Uma escrita aceita já valeu: ninguém usa o corpo dela (que pode vir vazio ou cortado)
		await r.arrayBuffer().catch(() => {});
		return undefined as T;
	}
	aoResponder?.(r.headers);
	return lerJson<T>(r);
}

/** O JSON de uma resposta aceita. Vazio ou cortado no meio conta como falta de resposta (dá para tentar de novo). */
export async function lerJson<T>(r: Response): Promise<T> {
	try {
		return (await r.json()) as T;
	} catch {
		throw new ErroDaLoja('a resposta da Ereemby chegou incompleta', 'fora');
	}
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
	const paisDasCategorias = new Map<string, string>();
	const percorrer = (lista: Categoria[], pai?: { id: string; nome: string }) => {
		for (const c of lista) {
			const nome = c.name.trim();
			categorias.set(c.id, pai ? `${pai.nome} › ${nome}` : nome);
			if (pai) paisDasCategorias.set(c.id, pai.id);
			if (typeof c.url === 'string' && /^https?:\/\//i.test(c.url)) paginasDasCategorias.set(c.id, c.url);
			if (c.subcategories?.length) percorrer(c.subcategories, { id: c.id, nome });
		}
	};
	percorrer(arvore);
	return { produtos, variantes, porProduto, categorias, paginasDasCategorias, paisDasCategorias, buscadoEm: Date.now() };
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
	variacoesGuardadas.clear();
	variacoesBuscando.clear();
	cuponsGuardados.clear();
}

/** Confere a chave na Ereemby (a loja e a leitura dos produtos) e, se funcionar, guarda para usar no lugar da do .env vazio. */
export async function conectarLoja(chave: string): Promise<Loja> {
	const loja = await pedir<Loja>('/store', {}, chave);
	await pedir('/categories', {}, chave);
	salvarModulo(GLOBAL, MODULO_LOJA, { chave: guardarSegredo(MODULO_LOJA, chave) } satisfies ConfigLoja);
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
const NOMES_DOS_METODOS: Record<string, string> = { pix: 'Pix', card: 'cartão', ltc: 'Litecoin', crypto: 'cripto', balance: 'saldo', saldo: 'saldo', other: 'outra forma' };
/** A forma de pagamento por extenso, para o meio de uma frase: "SALDO + PIX" é "saldo + Pix". Uma que a loja criar depois aparece como veio. */
export const nomeDoMetodo = (m: string): string =>
	m
		.split(/\s*\+\s*/)
		.map((x) => (Object.hasOwn(NOMES_DOS_METODOS, x.toLowerCase()) ? NOMES_DOS_METODOS[x.toLowerCase()] : x))
		.join(' + ');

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
export async function buscarComprasPagas(depois: number, maxPaginas = MAX_PAGINAS_DE_PEDIDOS): Promise<Compra[]> {
	const compras: Compra[] = [];
	let cursor: string | undefined;
	for (let n = 0; n < maxPaginas; n++) {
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

// ---------- Vendas no Discord: estoque exato, cupons e as compras de um cliente ----------

/** Por quanto tempo reaproveito as variações de um produto (o estoque exato). */
const VALIDADE_DAS_VARIACOES = 60_000;
/** Produtos com as variações guardadas: os mais antigos saem primeiro. */
const MAX_VARIACOES_GUARDADAS = 200;
const variacoesGuardadas = new Map<string, { lista: Variante[]; em: number }>();
const variacoesBuscando = new Map<string, Promise<Variante[]>>();

/**
 * As variações ativas e inativas de um produto, com o estoque exato e na ordem da loja. O estoque
 * muda sem mexer no updated_at, então a cópia do catálogo pode estar atrasada: aqui vem da loja
 * (um pedido por produto, reaproveitado por 1 minuto; dois pedidos juntos viram um só).
 */
export function variacoesDoProduto(produtoId: string, { atualizar = false } = {}): Promise<Variante[]> {
	const guardada = variacoesGuardadas.get(produtoId);
	if (!atualizar && guardada && Date.now() - guardada.em < VALIDADE_DAS_VARIACOES) return Promise.resolve(guardada.lista);
	const andando = variacoesBuscando.get(produtoId);
	if (andando) return andando;
	const minha = geracao;
	const busca = todasAsPaginas('/variants', { product: produtoId }, guardarVariante)
		.then((lista) => {
			const delas = lista.filter((v) => v.product_id === produtoId).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
			if (minha === geracao) {
				variacoesGuardadas.delete(produtoId);
				variacoesGuardadas.set(produtoId, { lista: delas, em: Date.now() });
				while (variacoesGuardadas.size > MAX_VARIACOES_GUARDADAS) variacoesGuardadas.delete(variacoesGuardadas.keys().next().value!);
			}
			return delas;
		})
		.finally(() => {
			if (variacoesBuscando.get(produtoId) === busca) variacoesBuscando.delete(produtoId);
		});
	variacoesBuscando.set(produtoId, busca);
	return busca;
}

/** As variações guardadas de um produto (mesmo vencidas), sem pedir de novo. */
variacoesDoProduto.agora = (produtoId: string): Variante[] | undefined => variacoesGuardadas.get(produtoId)?.lista;

// ---------- Estoque (só para o /entregar e o Editar estoque) ----------

/** Um item à venda: a variação ou, sem variações, o produto. */
export interface ItemDoEstoque {
	produtoId: string;
	varianteId: string | null;
}
/** Uma unidade do estoque: o conteúdo é o que o comprador recebe (nunca guardar nem mostrar no console). */
export interface LinhaDoEstoque {
	id: string;
	conteudo: string;
}

const ID_DA_LOJA = /^[A-Za-z0-9._+-]{1,120}$/;
const rotaDoEstoque = (x: ItemDoEstoque) => {
	const id = x.varianteId ?? x.produtoId;
	if (!ID_DA_LOJA.test(id)) throw new ErroDaLoja('o ID do produto não é válido', 'fora');
	return `/${x.varianteId ? 'variants' : 'products'}/${id}/stock`;
};

/** As próximas unidades da fila de entrega (até 100), na ordem em que a loja entregaria. */
export async function linhasDoEstoque(x: ItemDoEstoque, limite: number): Promise<LinhaDoEstoque[]> {
	const r = await pedir<{ items?: { id?: unknown; content?: unknown }[] }>(rotaDoEstoque(x), { page_size: Math.min(100, limite) }, chaveDaLoja(), 'stock:read');
	return (r.items ?? []).flatMap((l) => (typeof l.id === 'string' && ID_DA_LOJA.test(l.id) && typeof l.content === 'string' && l.content.trim() ? [{ id: l.id, conteudo: l.content }] : []));
}

/**
 * Tira uma unidade do estoque (não dá para desfazer). "tirada" = agora ela é minha; "sumiu" = outro
 * comprador levou antes; "incerta" = a loja não respondeu e não dá para saber quem ficou com ela.
 */
export async function tirarDoEstoque(id: string): Promise<'tirada' | 'sumiu' | 'incerta'> {
	const semResposta = (e: unknown) => e instanceof ErroDaLoja && e.tipo === 'fora' && (e.extras.status === undefined || e.extras.status >= 500);
	const naoExiste = (e: unknown) => e instanceof ErroDaLoja && e.extras.status === 404;
	const tirar = () => pedir(`/stock/${id}`, {}, chaveDaLoja(), 'stock:write', { metodo: 'DELETE' });
	try {
		await tirar();
		return 'tirada';
	} catch (e) {
		if (naoExiste(e)) return 'sumiu';
		if (!semResposta(e)) throw e;
	}
	// Sem resposta: se a linha ainda está lá, tento de novo; se não está, não sei se fui eu ou uma venda
	try {
		await pedir(`/stock/${id}`, {}, chaveDaLoja(), 'stock:read');
		await tirar();
		return 'tirada';
	} catch {
		return 'incerta';
	}
}

/** Devolve unidades ao estoque (vão para o fim da fila). */
export async function devolverAoEstoque(x: ItemDoEstoque, conteudos: string[], idempotencia: string): Promise<void> {
	const devolver = () => pedir(rotaDoEstoque(x), {}, chaveDaLoja(), 'stock:write', { metodo: 'POST', corpo: { lines: conteudos }, idempotencia });
	await devolver().catch(devolver);
}

// ---------- Alertas de estoque esgotado ----------

/**
 * Como o estoque de um item é mudado. 'linhas': cada unidade é um conteúdo que o comprador recebe.
 * 'quantidade': um número (entrega manual, ou um texto igual para todos com limite). 'sem_limite': nunca esgota.
 */
export type JeitoDoEstoque = 'linhas' | 'quantidade' | 'sem_limite';

/** Um item lido agora, direto da loja. */
export interface EstoqueDeAgora {
	produtoId: string;
	nome: string;
	ativo: boolean;
	/** null quando a loja não conta o estoque dele. */
	qtd: number | null;
	jeito: JeitoDoEstoque;
	/** A versão lida (ETag), para gravar só se ninguém mudou no meio. */
	versao: string | null;
}

const rotaDoItem = (x: ItemDoEstoque) => rotaDoEstoque(x).replace(/\/stock$/, '');

/** O estoque exato de um item, só com esse item na resposta. null = ele não existe mais na loja. */
export async function estoqueDeAgora(x: ItemDoEstoque): Promise<EstoqueDeAgora | null> {
	if (!ID_DA_LOJA.test(x.varianteId ?? x.produtoId)) return null;
	let versao: string | null = null;
	try {
		const r = await pedir<Variante & Partial<Produto>>(rotaDoItem(x), {}, chaveDaLoja(), 'products:read', undefined, (h) => void (versao = h.get('etag')));
		return {
			produtoId: x.varianteId ? r.product_id : r.id,
			nome: r.name.trim(),
			ativo: r.active,
			qtd: disponivel(r),
			jeito: !r.inventory_tracked || r.has_variants ? 'sem_limite' : r.delivery?.automatic && r.delivery.type === 'lines' ? 'linhas' : 'quantidade',
			versao,
		};
	} catch (e) {
		// 400 e 422: a loja não reconhece esse id. Insistir travaria os outros itens da fila
		if (e instanceof ErroDaLoja && [400, 404, 410, 422].includes(e.extras.status ?? 0)) return null;
		throw e;
	}
}

/** Muda a quantidade de um item que a loja conta por número. Com `versao`, falha com 412 se ele mudou desde a leitura. */
export const mudarQuantidade = (x: ItemDoEstoque, qtd: number, versao: string | null): Promise<void> =>
	pedir(rotaDoItem(x), {}, chaveDaLoja(), 'products:write', { metodo: 'PATCH', corpo: { manual_stock_quantity: qtd }, versao });

export interface EventoDeEsgotado {
	id: string;
	produtoId: string;
	varianteId: string | null;
	em: number;
}
const PAGINAS_DE_EVENTOS = 5;

/** Os avisos da própria loja de que um item acabou, do mais antigo para o mais novo (ela guarda 30 dias). Precisa de webhooks:read e stock:read. */
export async function eventosDeEsgotado(depois: number): Promise<EventoDeEsgotado[]> {
	const lidos: EventoDeEsgotado[] = [];
	let cursor: string | null = null;
	for (let n = 0; n < PAGINAS_DE_EVENTOS; n++) {
		type Bruto = { id?: unknown; livemode?: unknown; created_at?: unknown; data?: { object?: { product_id?: unknown; variant_id?: unknown } } };
		const r: { items?: Bruto[]; next_cursor?: string | null } = await pedir('/events', { type: 'stock_level.depleted', created_after: new Date(depois).toISOString(), page_size: 100, ...(cursor && { cursor }) }, chaveDaLoja(), 'webhooks:read');
		for (const x of r.items ?? []) {
			const [id, produtoId, varianteId] = [texto(x.id), texto(x.data?.object?.product_id), texto(x.data?.object?.variant_id)];
			const em = Date.parse(String(x.created_at));
			if (id && produtoId && Number.isFinite(em) && x.livemode !== false) lidos.push({ id, produtoId, varianteId, em });
		}
		cursor = r.next_cursor ?? null;
		if (!cursor) break;
	}
	return lidos.sort((a, b) => a.em - b.em);
}

/** Depois de mudar o estoque: quem perguntar por esse produto lê da loja de novo. */
export const esquecerVariacoes = (produtoId: string) => void variacoesGuardadas.delete(produtoId);

/** Um cupom da loja, só com o que a conferência no Discord precisa. Valores em centavos. */
export interface Cupom {
	codigo: string;
	/** Porcentagem de desconto (1 a 100), ou null quando o desconto é um valor fixo. */
	porcentagem: number | null;
	/** Valor fixo de desconto, ou null quando é porcentagem. */
	valor: number | null;
	/** Desconto máximo (null = sem teto). */
	teto: number | null;
	/** Compra mínima e máxima dos itens que o cupom aceita (null = sem limite). */
	minimo: number | null;
	maximo: number | null;
	usos: number;
	maxUsos: number | null;
	/** Vale de / até (ms; null = sem data). */
	inicio: number | null;
	fim: number | null;
	ativo: boolean;
	/** Quantas vezes cada cliente pode usar (null = sem limite). */
	porCliente: number | null;
	/** Formas de pagamento aceitas (vazio = todas). */
	metodos: string[];
	/** Onde ele vale (tudo vazio = no carrinho inteiro). */
	produtos: string[];
	categorias: string[];
	variacoes: string[];
}

/** Códigos de cupom aceitos na conferência (o resto nem vai para a loja). */
export const CODIGO_DE_CUPOM = /^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/;
const VALIDADE_DO_CUPOM = 60_000;
const MAX_CUPONS_GUARDADOS = 300;
/** Guardo também os códigos que não existem: tentar de novo logo não vai à loja. */
const cuponsGuardados = new Map<string, { cupom: Cupom | null; em: number }>();

const listaDeTextos = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : []);
const instanteOuNada = (v: unknown) => {
	const t = Date.parse(texto(v) ?? '');
	return Number.isFinite(t) ? t : null;
};

/** O cupom da loja, só com os campos que interessam (nada de quem usou). */
export function lerCupom(bruto: unknown): Cupom | null {
	if (!bruto || typeof bruto !== 'object') return null;
	const c = bruto as Record<string, unknown>;
	const codigo = texto(c.code);
	if (!codigo) return null;
	const porcentagem = inteiro(c.percent_off);
	const valor = inteiro(c.amount_off);
	if (porcentagem === null && valor === null) return null;
	return {
		codigo,
		porcentagem: porcentagem === null ? null : Math.min(100, Math.max(0, porcentagem)),
		valor: valor === null ? null : Math.max(0, valor),
		teto: inteiro(c.max_discount_amount),
		minimo: inteiro(c.min_order_amount),
		maximo: inteiro(c.max_order_amount),
		usos: Math.max(0, inteiro(c.use_count) ?? 0),
		maxUsos: inteiro(c.max_uses),
		inicio: instanteOuNada(c.starts_at),
		fim: instanteOuNada(c.ends_at),
		ativo: c.active === true,
		porCliente: inteiro(c.max_uses_per_customer),
		metodos: listaDeTextos(c.payment_methods),
		produtos: listaDeTextos(c.product_ids),
		categorias: listaDeTextos(c.category_ids),
		variacoes: listaDeTextos(c.variant_ids),
	};
}

/**
 * O cupom com esse código (sem diferença entre maiúsculas e minúsculas), ou null se ele não existe.
 * Só leitura (permissão coupons:read). Reaproveita a resposta por 1 minuto, até a de "não existe".
 */
export async function buscarCupom(codigo: string): Promise<Cupom | null> {
	const limpo = codigo.trim();
	if (!CODIGO_DE_CUPOM.test(limpo)) return null;
	const chave = limpo.toUpperCase();
	const guardado = cuponsGuardados.get(chave);
	if (guardado && Date.now() - guardado.em < VALIDADE_DO_CUPOM) return guardado.cupom;
	const minha = geracao;
	const pagina = await pedir<{ items?: unknown[] }>('/coupons', { code: limpo, page_size: 5 }, chaveDaLoja(), 'coupons:read');
	const cupom = (pagina.items ?? []).map(lerCupom).find((c) => c?.codigo.toUpperCase() === chave) ?? null;
	if (minha === geracao) {
		cuponsGuardados.delete(chave);
		cuponsGuardados.set(chave, { cupom, em: Date.now() });
		while (cuponsGuardados.size > MAX_CUPONS_GUARDADOS) cuponsGuardados.delete(cuponsGuardados.keys().next().value!);
	}
	return cupom;
}

/**
 * As últimas compras aprovadas de quem ligou essa conta do Discord à loja (pelo e-mail da conta),
 * da mais nova para a mais antiga. Só leitura (orders:read e customers:read). Como sempre, só o que
 * lerCompra guarda: nada do que foi entregue, do e-mail ou do código Pix.
 */
export async function buscarComprasDoCliente(discordId: string, max = 10): Promise<Compra[]> {
	if (!/^\d{5,25}$/.test(discordId)) return [];
	const pagina = await pedir<{ items?: unknown[] }>(
		'/orders',
		{ discord_id: discordId, payment_status: 'paid', order_by: '-paid_at', page_size: Math.min(25, Math.max(1, max)) },
		chaveDaLoja(),
		'orders:read e customers:read',
	);
	const lidas = (pagina.items ?? []).map(lerCompra).filter((c): c is Compra => !!c);
	// Sem customers:read a loja manda os pedidos sem o cliente: não dá para saber de quem são
	if (lidas.length && lidas.every((c) => !c.cliente.discordId)) throw new ErroDaLoja('a chave da loja não tem a permissão customers:read', 'permissao');
	return lidas
		.filter((c) => c.cliente.discordId === discordId)
		.sort((a, b) => b.pagoEm - a.pagoEm)
		.slice(0, max);
}

// ---------- Kiro Points: pedidos e clientes alterados ----------

/**
 * Um pedido como o Kiro Points precisa. O e-mail vem só para virar hash na hora (quem chama nunca
 * guarda o e-mail); nada do que foi entregue, do CPF, do telefone, do IP ou do endereço é lido.
 */
export interface PedidoParaPontos {
	id: string;
	/** payment_status da Ereemby (pending, paid, expired, canceled, canceled_paid, refunded...). */
	status: string;
	/** Quando o pagamento foi aprovado (ms), se foi. */
	pagoEm: number | null;
	/** updated_at como veio (marca da leitura). */
	alteradoEm: string;
	/** Total cobrado, em centavos. */
	total: number;
	email: string | null;
	/** O Discord que o comprador ligou à conta na loja (só com customers:read). */
	discordId: string | null;
	/** O e-mail ou o IP do comprador está na lista de banidos da loja. */
	banido: boolean;
}

const ID_DO_DISCORD = /^\d{5,25}$/;

export function lerPedidoParaPontos(bruto: unknown): PedidoParaPontos | null {
	if (!bruto || typeof bruto !== 'object') return null;
	const p = bruto as Record<string, unknown>;
	const id = texto(p.id);
	const status = texto(p.payment_status);
	const alteradoEm = texto(p.updated_at);
	if (!id || !status || !alteradoEm || !Number.isFinite(Date.parse(alteradoEm))) return null;
	const pagoEm = Date.parse(texto(p.paid_at) ?? '');
	const c = p.customer && typeof p.customer === 'object' ? (p.customer as Record<string, unknown>) : {};
	const email = texto(c.email);
	const discordId = texto(c.discord_id);
	return {
		id,
		status,
		pagoEm: Number.isFinite(pagoEm) ? pagoEm : null,
		alteradoEm,
		total: Math.max(0, inteiro(p.amount_total) ?? 0),
		email: email && email.includes('@') ? email : null,
		discordId: discordId && ID_DO_DISCORD.test(discordId) ? discordId : null,
		banido: p.customer_banned === true,
	};
}

/** Um cliente da loja como o Kiro Points precisa (o e-mail, de novo, só para o hash). */
export interface ClienteParaPontos {
	/** cus_... */
	id: string;
	email: string | null;
	discordId: string | null;
	alteradoEm: string;
}

export function lerClienteParaPontos(bruto: unknown): ClienteParaPontos | null {
	if (!bruto || typeof bruto !== 'object') return null;
	const c = bruto as Record<string, unknown>;
	const id = texto(c.id);
	const alteradoEm = texto(c.updated_at);
	if (!id || !alteradoEm || !Number.isFinite(Date.parse(alteradoEm))) return null;
	const email = texto(c.email);
	const discordId = texto(c.discord_id);
	return { id, email: email && email.includes('@') ? email : null, discordId: discordId && ID_DO_DISCORD.test(discordId) ? discordId : null, alteradoEm };
}

export interface PaginaDaLoja<T> {
	itens: T[];
	/** Cursor da próxima página (null = acabou). */
	proxima: string | null;
}

/**
 * Pedidos pagos e reembolsados alterados depois de `depois` (ISO; o próprio instante fica de fora),
 * do alterado há mais tempo para o mais recente: a forma de sincronizar que a Ereemby documenta
 * (updated_after + order_by=updated_at). Só leitura (orders:read).
 */
export async function pedidosAlterados(depois: string | null, cursor: string | null = null): Promise<PaginaDaLoja<PedidoParaPontos>> {
	const params: Record<string, string | number> = { payment_status: 'paid,refunded', order_by: 'updated_at', page_size: 100 };
	if (depois) params.updated_after = depois;
	if (cursor) params.cursor = cursor;
	const pagina = await pedir<{ items?: unknown[]; next_cursor?: string | null }>('/orders', params, chaveDaLoja(), 'orders:read');
	const itens = (pagina.items ?? []).map(lerPedidoParaPontos).filter((x): x is PedidoParaPontos => !!x);
	return { itens, proxima: pagina.items?.length ? (pagina.next_cursor ?? null) : null };
}

/** Clientes alterados depois de `depois`, do mais antigo para o mais recente (customers:read). */
export async function clientesAlterados(depois: string | null, cursor: string | null = null): Promise<PaginaDaLoja<ClienteParaPontos>> {
	const params: Record<string, string | number> = { order_by: 'updated_at', page_size: 100 };
	if (depois) params.updated_after = depois;
	if (cursor) params.cursor = cursor;
	const pagina = await pedir<{ items?: unknown[]; next_cursor?: string | null }>('/customers', params, chaveDaLoja(), 'customers:read');
	const itens = (pagina.items ?? []).map(lerClienteParaPontos).filter((x): x is ClienteParaPontos => !!x);
	return { itens, proxima: pagina.items?.length ? (pagina.next_cursor ?? null) : null };
}

/** Um pedido pelo id (ord_...); null se a loja não tem esse pedido. Só leitura (orders:read). */
export async function buscarPedidoParaPontos(id: string, aceitarOutrosIds = false): Promise<PedidoParaPontos | null> {
	// O webhook da Ereemby pode mandar o ID do pedido em outro formato: aí só letras, números, _ e -
	if (!(aceitarOutrosIds ? /^[A-Za-z0-9_-]{1,80}$/ : /^ord_[A-Za-z0-9]{1,64}$/).test(id)) return null;
	try {
		return lerPedidoParaPontos(await pedir<unknown>(`/orders/${id}`, {}, chaveDaLoja(), 'orders:read'));
	} catch (e) {
		if (e instanceof ErroDaLoja && (e.extras.status === 404 || e.extras.status === 400)) return null;
		throw e;
	}
}

/**
 * Os pedidos pagos de quem ligou essa conta do Discord à loja (pelo e-mail da conta), do mais novo
 * para o mais antigo: o botão "Atualizar meus pontos" do cliente. Exige orders:read e customers:read.
 */
export async function pedidosDoDiscord(discordId: string, max = 50): Promise<PedidoParaPontos[]> {
	if (!ID_DO_DISCORD.test(discordId)) return [];
	const pagina = await pedir<{ items?: unknown[] }>(
		'/orders',
		{ discord_id: discordId, payment_status: 'paid', order_by: '-paid_at', page_size: Math.min(100, Math.max(1, max)) },
		chaveDaLoja(),
		'orders:read e customers:read',
	);
	// Confiro o dono em cada pedido: se um dia a loja ignorar o filtro, ninguém soma as compras de outra pessoa
	return (pagina.items ?? []).map(lerPedidoParaPontos).filter((x): x is PedidoParaPontos => x?.status === 'paid' && x.discordId === discordId);
}

// ---------- Sistema de Compras (identificação nos tickets) ----------

/** Um item comprado, com a situação da entrega que a loja registrou. O conteúdo entregue nunca é lido para cá. */
export interface ItemDaCompra {
	id: string;
	/** O produto na loja, para achar o anúncio dele (pedidos antigos podem vir sem). */
	produtoId: string | null;
	nome: string;
	/** Preço de todas as unidades, em centavos. */
	valor: number;
	quantidade: number;
	/** Quantas entregas a loja registrou neste item, e quando foi a última (ms). */
	entregas: number;
	entregueEm: number | null;
}
export interface CompraDetalhada {
	id: string;
	/** payment_status da Ereemby (paid, refunded, canceled_paid...). */
	pagamento: string;
	/** fulfillment_status da Ereemby (fulfilled, partially_fulfilled, awaiting_stock, unfulfilled). */
	entrega: string;
	criadaEm: number;
	/** Total cobrado, em centavos. */
	total: number;
	itens: ItemDaCompra[];
	/** O Discord que o comprador ligou à conta na loja (só com customers:read). */
	discordId: string | null;
}

export function lerCompraDetalhada(bruto: unknown): CompraDetalhada | null {
	if (!bruto || typeof bruto !== 'object') return null;
	const p = bruto as Record<string, unknown>;
	const id = texto(p.id);
	const pagamento = texto(p.payment_status);
	const criadaEm = Date.parse(texto(p.paid_at) ?? texto(p.created_at) ?? '');
	if (!id || !pagamento || !Number.isFinite(criadaEm)) return null;
	const itens = objetos(p.line_items).flatMap((l, n): ItemDaCompra[] => {
		const quantidade = Math.max(1, inteiro(l.quantity) ?? 1);
		const datas = objetos(l.deliveries).map((d) => Date.parse(texto(d.created_at) ?? ''));
		const certas = datas.filter(Number.isFinite);
		return [{ id: texto(l.id) ?? String(n), produtoId: texto(l.product_id), nome: texto(l.name) ?? 'Produto', valor: Math.max(0, inteiro(l.unit_amount) ?? 0) * quantidade, quantidade, entregas: datas.length, entregueEm: certas.length ? Math.max(...certas) : null }];
	});
	const total = Math.max(0, inteiro(p.amount_total) ?? 0);
	const discordId = texto((p.customer as Record<string, unknown> | null | undefined)?.discord_id);
	return {
		id,
		pagamento,
		entrega: texto(p.fulfillment_status) ?? 'unfulfilled',
		criadaEm,
		total,
		// Pedidos anteriores à API v2 podem vir sem os itens
		itens: itens.length ? itens : [{ id: '0', produtoId: null, nome: 'Compra no site', valor: total, quantidade: 1, entregas: 0, entregueEm: null }],
		discordId: discordId && ID_DO_DISCORD.test(discordId) ? discordId : null,
	};
}

/**
 * As compras feitas com este e-mail, da mais nova para a mais antiga (pagas, devolvidas e as pagas depois do
 * cancelamento). A busca da loja também olha nomes e cupons: só fica o que tem exatamente este e-mail.
 * Só leitura (orders:read). Quem chama só mostra o resultado depois de confirmar que o e-mail é da pessoa.
 */
export async function buscarComprasPorEmail(email: string, maxPaginas = 3): Promise<CompraDetalhada[]> {
	const alvo = email.trim().toLowerCase();
	const compras: CompraDetalhada[] = [];
	let cursor: string | null = null;
	for (let n = 0; n < maxPaginas; n++) {
		const params: Record<string, string | number> = { search: alvo.slice(0, 100), payment_status: 'paid,refunded,partially_refunded,canceled_paid', page_size: 100, ...(cursor ? { cursor } : {}) };
		const pagina: { items?: unknown[]; next_cursor?: string | null } = await pedir('/orders', params, chaveDaLoja(), 'orders:read');
		for (const bruto of pagina.items ?? []) {
			const dono = texto((bruto as { customer?: { email?: unknown } } | null)?.customer?.email);
			const c = dono?.toLowerCase() === alvo ? lerCompraDetalhada(bruto) : null;
			if (c) compras.push(c);
		}
		cursor = pagina.next_cursor ?? null;
		if (!cursor || !pagina.items?.length) break;
	}
	return compras.sort((a, b) => b.criadaEm - a.criadaEm);
}

/** Uma compra pelo id (ord_...), como está agora; null se a loja não tem. Só leitura (orders:read). */
export const buscarCompraDetalhada = async (id: string): Promise<CompraDetalhada | null> => lerCompraDetalhada(await pedidoCru(id));

/**
 * O conteúdo entregue de um item (a conta, a chave, o código), para mostrar só a administradores. Quem chama não
 * guarda nem registra. Vazio = nada entregue; null = o pedido ou o item não existe.
 */
export async function buscarConteudoEntregue(pedidoId: string, itemId: string): Promise<string[] | null> {
	const linhas = objetos(((await pedidoCru(pedidoId)) as { line_items?: unknown } | null)?.line_items);
	const linha = linhas.find((l, n) => (texto(l.id) ?? String(n)) === itemId);
	return linha ? objetos(linha.deliveries).flatMap((d) => (typeof d.content === 'string' && d.content.trim() ? [d.content] : [])) : null;
}

const TEM_EMAIL = /[^\s@:|;,]+@[^\s@:|;,]+\.[a-z]{2,}/i;
/**
 * De quais destes serviços a loja entregou, neste pedido pago, a conta com este e-mail? E em `semConta`, os que ele
 * comprou sem a loja ter escrito conta nenhuma (a entrega foi feita à mão). `termos`: por serviço, como ele pode aparecer
 * (em minúsculas e sem acentos). O conteúdo entregue é só comparado aqui dentro: não sai desta função.
 */
export async function servicosEntregues(pedidoId: string, email: string, termos: Readonly<Record<string, readonly string[]>>): Promise<{ servicos: string[]; semConta: string[]; em: number } | null> {
	const p = (await pedidoCru(pedidoId)) as { payment_status?: unknown; paid_at?: unknown; line_items?: unknown } | null;
	if (texto(p?.payment_status) !== 'paid') return null;
	const inteiro = (t: string) => new RegExp(`(^|[^a-z0-9._%+-])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9_%+-])`);
	const doEmail = inteiro(email.trim().toLowerCase());
	const palavra = (t: string) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`);
	const citados = (t: string) => {
		const simples = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		return Object.keys(termos).filter((id) => termos[id].some((x) => palavra(x).test(simples)));
	};
	const pagoEm = Date.parse(texto(p?.paid_at) ?? '') || 0;
	const servicos = new Set<string>();
	const semConta = new Set<string>();
	let em = 0;
	for (const l of objetos(p?.line_items)) {
		if (!objetos(l.deliveries).some((e) => typeof e.content === 'string' && TEM_EMAIL.test(e.content))) for (const id of citados(texto(l.name) ?? '')) semConta.add(id);
		for (const entrega of objetos(l.deliveries)) {
			const conteudo = typeof entrega.content === 'string' ? entrega.content : '';
			if (!doEmail.test(conteudo.toLowerCase())) continue;
			const daqui = citados(`${texto(l.name) ?? ''}\n${conteudo}`);
			for (const id of daqui) servicos.add(id);
			if (daqui.length) em = Math.max(em, Date.parse(texto(entrega.created_at) ?? '') || pagoEm);
		}
	}
	em ||= pagoEm;
	return (servicos.size || semConta.size) && em ? { servicos: [...servicos], semConta: [...semConta], em } : null;
}

async function pedidoCru(id: string): Promise<unknown> {
	if (!/^ord_[A-Za-z0-9]{1,64}$/.test(id)) return null;
	try {
		return await pedir<unknown>(`/orders/${id}`, {}, chaveDaLoja(), 'orders:read');
	} catch (e) {
		if (e instanceof ErroDaLoja && (e.extras.status === 404 || e.extras.status === 400)) return null;
		throw e;
	}
}

/** Como este pedido foi pago: "pix", "card"... Só isso sai daqui. */
export const buscarMetodoDoPedido = async (id: string): Promise<string | null> => texto(((await pedidoCru(id)) as { payment_method?: unknown } | null)?.payment_method);

// ---------- Prêmios (Roleta Robux e Raspadinha Pix) ----------

/** Um pedido com algum dos produtos de prêmio. O que foi entregue e preenchido só vem deles, nunca dos outros itens. */
export interface PedidoDePremio {
	id: string;
	/** Pago, ou com o dinheiro devolvido (tudo ou uma parte). */
	status: 'paid' | 'refunded';
	pagoEm: number | null;
	alteradoEm: string;
	/** O nome de quem comprou (null sem customers:read). */
	nome: string | null;
	banido: boolean;
	itens: ItemDePremio[];
}
export interface ItemDePremio {
	id: string;
	produtoId: string;
	/** Quanto cada unidade custou, em centavos (com o desconto e a taxa, se o pedido só tem ela). */
	pago: number;
	quantidade: number;
	/** O que a loja entregou. É sigiloso: nunca vai para registro nenhum. */
	entregas: { id: string; conteudo: string }[];
	/** Os campos extras do checkout (valor null sem customers:read). */
	campos: { nome: string; valor: string | null }[];
}

const objetos = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);

export function lerPedidoDePremio(bruto: unknown, produtos: ReadonlySet<string>): PedidoDePremio | null {
	const [p] = objetos([bruto]);
	const id = texto(p?.id);
	const alteradoEm = texto(p?.updated_at);
	const status = p?.payment_status === 'paid' ? 'paid' : p?.payment_status === 'refunded' || p?.payment_status === 'partially_refunded' ? 'refunded' : null;
	if (!id || !status || !alteradoEm || !Number.isFinite(Date.parse(alteradoEm))) return null;
	const linhas = objetos(p.line_items);
	const total = inteiro(p.amount_total);
	const itens = linhas.flatMap((l): ItemDePremio[] => {
		const produtoId = texto(l.product_id);
		const itemId = texto(l.id);
		if (!produtoId || !itemId || !produtos.has(produtoId)) return [];
		const quantidade = Math.max(1, inteiro(l.quantity) ?? 1);
		return [
			{
				id: itemId,
				produtoId,
				pago: Math.max(0, linhas.length === 1 && quantidade === 1 && total !== null ? total : (inteiro(l.unit_amount) ?? 0)),
				quantidade,
				entregas: objetos(l.deliveries).flatMap((d) => (texto(d.id) && typeof d.content === 'string' ? [{ id: texto(d.id)!, conteudo: d.content }] : [])),
				campos: objetos(l.checkout_fields).map((c) => ({ nome: texto(c.name) ?? '', valor: texto(c.value) })),
			},
		];
	});
	const pagoEm = Date.parse(texto(p.paid_at) ?? '');
	const [cliente] = objetos([p.customer]);
	return { id, status, pagoEm: Number.isFinite(pagoEm) ? pagoEm : null, alteradoEm, nome: texto(cliente?.name), banido: p.customer_banned === true, itens };
}

/** Os pedidos pagos e reembolsados alterados depois de `depois`, do mais antigo para o mais novo. Só leitura (orders:read). */
export async function pedidosDePremios(depois: string, cursor: string | null, produtos: ReadonlySet<string>): Promise<PaginaDaLoja<PedidoDePremio>> {
	const params: Record<string, string | number> = { payment_status: 'paid,refunded,partially_refunded', order_by: 'updated_at', page_size: 100, updated_after: depois };
	if (cursor) params.cursor = cursor;
	const pagina = await pedir<{ items?: unknown[]; next_cursor?: string | null }>('/orders', params, chaveDaLoja(), 'orders:read');
	const itens = (pagina.items ?? []).map((x) => lerPedidoDePremio(x, produtos)).filter((x): x is PedidoDePremio => !!x);
	return { itens, proxima: pagina.items?.length ? (pagina.next_cursor ?? null) : null };
}

/** Um pedido pelo id; null se a loja não tem, ou se ele não foi pago. Só leitura (orders:read). */
export async function buscarPedidoDePremio(id: string, produtos: ReadonlySet<string>): Promise<PedidoDePremio | null> {
	if (!/^ord_[A-Za-z0-9]{1,64}$/.test(id)) return null;
	try {
		return lerPedidoDePremio(await pedir<unknown>(`/orders/${id}`, {}, chaveDaLoja(), 'orders:read'), produtos);
	} catch (e) {
		if (e instanceof ErroDaLoja && (e.extras.status === 404 || e.extras.status === 400)) return null;
		throw e;
	}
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
