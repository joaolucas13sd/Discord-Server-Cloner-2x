import type { Guild } from 'discord.js';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ehInterno, lerAte } from '../util/baixar';
import { conexao, integracaoAqui, lerIntegracao, type ConexaoDoSite } from './dados';

/**
 * A API de clientes do site: GET /api/integrations/discord/customers/{discord_id} e .../orders, com a chave do bot em
 * "Authorization: Bearer". O formato que o bot espera está em docs/integracao-clientes.md. Só leitura. Cada cliente
 * fica na memória pelo tempo do cache; o que depende do status de agora pede com `fresco`.
 */

const ROTA = '/api/integrations/discord/customers';
const MAX_RESPOSTA = 2 * 1024 * 1024;
const MAX_PAGINAS = 20;
const MAX_NA_MEMORIA = 300;
/** Quem não ligou o Discord pode ligar a qualquer momento: guardo por pouco tempo. */
const CACHE_SEM_CONTA = 60_000;
/** Com a API fora, ainda uso o que sabia até esta idade. */
const MAX_VELHO = 12 * 60 * 60_000;
const MESMA_FALHA = 10 * 60_000;
/** As esperas (os testes encurtam). */
export const ritmo = { entreTentativas: 500, depoisDeCair: 20_000, maiorEspera: 5000, repetida: 3000 };

export const ID_VALIDO = /^\d{17,20}$/;

export type TipoDeFalha = 'config' | 'chave' | 'limite' | 'fora' | 'resposta';
export class ErroDoSite extends Error {
	constructor(
		mensagem: string,
		readonly tipo: TipoDeFalha,
	) {
		super(mensagem);
	}
}

export interface ItemDoPedido {
	id: string;
	produtoId: string | null;
	nome: string;
	quantidade: number;
	/** Centavos, de todas as unidades. */
	valor: number;
	entrega: string;
	entregueEm: number | null;
}
export interface PedidoDoSite {
	id: string;
	/** Como o cliente vê ("1001"); null se o site não mandou. */
	numero: string | null;
	criadoEm: number;
	pagamento: string;
	entrega: string;
	entregueEm: number | null;
	total: number;
	itens: ItemDoPedido[];
}
export interface ClienteDoSite {
	discordId: string;
	nome: string | null;
	email: string | null;
	conectadoEm: number | null;
}
export interface Ficha {
	/** null = este Discord não está ligado a nenhuma conta do site. */
	cliente: ClienteDoSite | null;
	pedidos: PedidoDoSite[];
	em: number;
	/** Há mais pedidos do que eu leio: estes são só os mais novos. */
	cortada?: boolean;
	/** A API não respondeu: isto é o que eu sabia antes. */
	velha: boolean;
}

// ---------- Leitura das respostas ----------

type Objeto = Record<string, unknown>;
const objeto = (v: unknown): Objeto | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Objeto) : null);
const texto = (v: unknown, max = 200): string | null => {
	const t = typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
	return t.replace(/[\s\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, max) || null;
};
const data = (v: unknown): number | null => {
	const t = typeof v === 'string' ? Date.parse(v) : NaN;
	return Number.isFinite(t) && t > 0 ? t : null;
};
const centavos = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);
const IDENTIFICADOR = /^[\w.:#-]{1,80}$/;

/** Outros nomes do mesmo status. O que não conheço fica como veio: nunca vira "pago" nem "entregue". */
const PAGAMENTO: Record<string, string> = { approved: 'paid', aprovado: 'paid', pago: 'paid', completed: 'paid', pendente: 'pending', cancelled: 'canceled', cancelado: 'canceled', reembolsado: 'refunded' };
const ENTREGA: Record<string, string> = { delivered: 'fulfilled', entregue: 'fulfilled', partial: 'partially_fulfilled', partially_delivered: 'partially_fulfilled', pending: 'unfulfilled', pendente: 'unfulfilled', processing: 'unfulfilled' };
const status = (v: unknown, nomes: Record<string, string>): string | null => {
	const t = texto(v, 40)?.toLowerCase().replace(/[\s-]+/g, '_') ?? null;
	return t && (Object.hasOwn(nomes, t) ? nomes[t] : t);
};

export function lerPedidoDoSite(bruto: unknown): PedidoDoSite | null {
	const p = objeto(bruto);
	const id = texto(p?.id, 100);
	const criadoEm = data(p?.created_at);
	const pagamento = status(p?.payment_status, PAGAMENTO);
	const total = centavos(p?.total_cents);
	if (!p || !id || !IDENTIFICADOR.test(id) || criadoEm === null || !pagamento || total === null) return null;
	const entrega = status(p.delivery_status, ENTREGA) ?? 'unfulfilled';
	const entregueEm = data(p.delivered_at);
	const itens = (Array.isArray(p.items) ? p.items : []).slice(0, 50).flatMap((x, n): ItemDoPedido[] => {
		const i = objeto(x);
		const nome = texto(i?.name, 150);
		if (!i || !nome) return [];
		const idDoItem = texto(i.id, 100);
		const quantidade = Math.max(1, centavos(i.quantity) ?? 1);
		return [
			{
				id: idDoItem && IDENTIFICADOR.test(idDoItem) ? idDoItem : String(n),
				produtoId: texto(i.product_id, 100),
				nome,
				quantidade,
				valor: centavos(i.total_cents) ?? (centavos(i.unit_price_cents) ?? 0) * quantidade,
				// Numa entrega em parte, sem dizer qual item, nenhum conta como entregue
				entrega: status(i.delivery_status, ENTREGA) ?? (entrega === 'partially_fulfilled' ? 'unfulfilled' : entrega),
				entregueEm: data(i.delivered_at) ?? entregueEm,
			},
		];
	});
	if (!itens.length) itens.push({ id: '0', produtoId: null, nome: 'Compra no site', quantidade: 1, valor: total, entrega, entregueEm });
	return { id, numero: texto(p.number, 30)?.replace(/^#/, '') || null, criadoEm, pagamento, entrega, entregueEm, total, itens };
}

const CANCELADOS = new Set(['canceled', 'refunded', 'expired', 'canceled_paid']);
export type Situacao = 'entregue' | 'pendente' | 'cancelado';
export const situacaoDoPedido = (p: PedidoDoSite): Situacao => (CANCELADOS.has(p.pagamento) ? 'cancelado' : p.entrega === 'fulfilled' ? 'entregue' : 'pendente');

// ---------- Chamadas ----------

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Até quando nem tento: a API caiu ou pediu para esperar. */
let pausa: { ate: number; motivo: ErroDoSite } | null = null;

const limiteDaEspera = (r: Response): number => {
	const s = Number(r.headers.get('retry-after'));
	return Number.isFinite(s) && s > 0 ? Math.min(s * 1000, 10 * 60_000) : 30_000;
};

/** Uma chamada. null = a API disse que não existe (404 em JSON). */
async function chamar(c: ConexaoDoSite, rota: string): Promise<unknown> {
	const url = new URL(c.url + rota);
	if (await ehInterno(url)) throw new ErroDoSite('o endereço da API não é da internet', 'config');
	let r: Response;
	try {
		// Nunca sigo um redirecionamento: a chave iria junto
		r = await fetch(url, { headers: { Authorization: `Bearer ${c.chave}`, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(lerIntegracao().espera * 1000) });
	} catch (e) {
		throw new ErroDoSite((e as Error).name === 'TimeoutError' ? 'a API do site demorou demais' : 'a API do site não respondeu', 'fora');
	}
	const largar = async (mensagem: string, tipo: TipoDeFalha): Promise<never> => {
		await r.body?.cancel().catch(() => {});
		throw new ErroDoSite(mensagem, tipo);
	};
	if (r.status === 401 || r.status === 403) return largar(`o site recusou a credencial do bot (erro ${r.status})`, 'chave');
	if (r.status === 429) {
		const espera = limiteDaEspera(r);
		const erro = new ErroDoSite('o site pediu para esperar (muitas consultas)', 'limite');
		pausa = { ate: Date.now() + espera, motivo: erro };
		await r.body?.cancel().catch(() => {});
		throw erro;
	}
	if (r.status >= 500) return largar(`a API do site está com problema (erro ${r.status})`, 'fora');
	if (r.status >= 300 && r.status < 400) return largar('o endereço da API redireciona para outro: use o endereço final', 'config');
	const json = /\bjson\b/i.test(r.headers.get('content-type') ?? '');
	// Um 404 em HTML é endereço errado, e não um cliente sem conta
	if (!json) return largar(r.status === 404 ? 'o endereço da API não existe no site' : 'o site respondeu com uma página, e não com dados', 'config');
	if (r.status !== 404 && !r.ok) return largar(`a API do site recusou a consulta (erro ${r.status})`, 'resposta');
	let dados: Buffer | null;
	try {
		dados = await lerAte(r, MAX_RESPOSTA);
	} catch {
		throw new ErroDoSite('a resposta do site chegou incompleta', 'fora');
	}
	if (!dados) throw new ErroDoSite('a resposta do site é grande demais', 'resposta');
	let corpo: unknown;
	try {
		corpo = JSON.parse(dados.toString('utf8'));
	} catch {
		if (r.status !== 404) throw new ErroDoSite('a resposta do site chegou incompleta', 'fora');
	}
	if (r.status !== 404) return corpo;
	// "Essa rota não existe" é endereço errado, e não um cliente sem conta
	const o = objeto(corpo);
	if (/\b(rota|route|path|endpoint|url)\b/i.test([o?.erro, o?.error, o?.code].map((v) => texto(v)?.replace(/_/g, ' ') ?? '').join(' '))) throw new ErroDoSite('o endereço da API não existe no site', 'config');
	return null;
}

/** Tenta de novo o que pode passar sozinho (sem resposta, erro 5xx). */
async function pedir(guild: Guild, rota: string): Promise<unknown> {
	const c = conexao();
	if (!c) throw new ErroDoSite('a API do site não está conectada', 'config');
	if (pausa && pausa.ate > Date.now()) throw pausa.motivo;
	const { tentativas } = lerIntegracao();
	const inicio = Date.now();
	for (let n = 1; ; n++) {
		try {
			const r = await chamar(c, rota);
			void registrarEvento(guild, 'clientes.comunicacao', { linhas: [['Consulta', rota.includes('/orders') ? 'pedidos' : 'cadastro'], ['Resposta', r === null ? 'não encontrado' : 'certa'], ['Tentativas', n], ['Tempo', `${Date.now() - inicio} ms`]] });
			pausa = null;
			return r;
		} catch (e) {
			const erro = e instanceof ErroDoSite ? e : new ErroDoSite('erro inesperado ao falar com o site', 'fora');
			if (erro.tipo !== 'fora' || n >= tentativas) {
				if (erro.tipo === 'fora') pausa = { ate: Date.now() + ritmo.depoisDeCair, motivo: erro };
				throw erro;
			}
			await dormir(Math.min(ritmo.entreTentativas * 2 ** (n - 1), ritmo.maiorEspera));
		}
	}
}

async function buscar(guild: Guild, discordId: string): Promise<Ficha> {
	const bruto = await pedir(guild, `${ROTA}/${discordId}`);
	const vazia = (): Ficha => ({ cliente: null, pedidos: [], em: Date.now(), velha: false });
	if (bruto === null) return vazia();
	const resposta = objeto(bruto);
	if (resposta?.linked === false || resposta?.customer === null) return vazia();
	const c = objeto(resposta?.customer);
	const dono = texto(c?.discord_id, 30);
	if (!c || !dono) throw new ErroDoSite('o site respondeu o cadastro num formato que não entendi', 'resposta');
	// Nunca mostro a conta de outra pessoa
	if (dono !== discordId) throw new ErroDoSite('o site respondeu com o cadastro de outra pessoa: ignorei', 'resposta');
	const email = texto(c.email, 254);
	const cliente: ClienteDoSite = { discordId, nome: texto(c.name, 80), email: email?.includes('@') ? email : null, conectadoEm: data(c.connected_at) };

	const pedidos = new Map<string, PedidoDoSite>();
	let ruins = 0;
	let cursor: string | null = null;
	let cortada = true;
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const pagina = objeto(await pedir(guild, `${ROTA}/${discordId}/orders${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`));
		// Desligou a conta entre uma consulta e a outra
		if (!pagina && n === 0) return vazia();
		if (!Array.isArray(pagina?.orders)) throw new ErroDoSite('o site respondeu os pedidos num formato que não entendi', 'resposta');
		for (const x of pagina.orders) {
			const deQuem = texto(objeto(x)?.discord_id, 30);
			const p = deQuem && deQuem !== discordId ? null : lerPedidoDoSite(x);
			if (p) pedidos.set(p.id, p);
			else ruins++;
		}
		const proximo = texto(pagina.next_cursor, 300);
		if (!proximo || proximo === cursor) {
			cortada = false;
			break;
		}
		cursor = proximo;
	}
	if (ruins) avisarFalha(guild, new ErroDoSite(`${ruins} pedido(s) de um cliente vieram incompletos e não aparecem`, 'resposta'));
	return { cliente, pedidos: [...pedidos.values()].sort((a, b) => b.criadoEm - a.criadoEm), ...((cortada || ruins > 0) && { cortada: true }), em: Date.now(), velha: false };
}

// ---------- Falhas ----------

let ultima: { em: number; motivo: string; tipo: TipoDeFalha } | null = null;
const avisadas = new Map<string, number>();
export const falhaDoSite = () => ultima;

/** A mesma falha entra nos registros uma vez a cada 10 minutos, não a cada ticket. */
function avisarFalha(guild: Guild, e: ErroDoSite) {
	const agora = Date.now();
	ultima = { em: agora, motivo: e.message, tipo: e.tipo };
	const chave = `${e.tipo}:${e.message.replace(/\d+/g, '')}`;
	if (agora - (avisadas.get(chave) ?? 0) < MESMA_FALHA) return;
	avisadas.set(chave, agora);
	const evento = e.tipo === 'chave' ? 'autenticacao' : e.tipo === 'resposta' ? 'sincronizacao' : 'falha';
	void registrarEvento(guild, `clientes.${evento}`, { cor: COR_DO_LOG.ruim, linhas: [['Motivo', escrito(e.message, 300)]] });
}
function funcionou(guild: Guild) {
	// Pedidos incompletos não param a integração: o aviso deles continua no Diagnóstico
	if (!ultima || ultima.tipo === 'resposta') return;
	ultima = null;
	avisadas.clear();
	void registrarEvento(guild, 'clientes.falha', { titulo: 'A API do site voltou', cor: COR_DO_LOG.bom });
}

// ---------- Cache ----------

const fichas = new Map<string, Ficha>();
const buscando = new Map<string, Promise<Ficha>>();
/** Muda quando a conexão muda: o que ainda estava sendo buscado não é guardado. */
let geracao = 0;

export function esquecerClientes() {
	geracao++;
	fichas.clear();
	buscando.clear();
	avisadas.clear();
	pausa = null;
	ultima = null;
}
export const clientesNaMemoria = () => fichas.size;

function guardar(discordId: string, f: Ficha) {
	fichas.delete(discordId);
	fichas.set(discordId, f);
	for (const [id, x] of fichas) {
		if (fichas.size <= MAX_NA_MEMORIA && Date.now() - x.em < MAX_VELHO) break;
		fichas.delete(id);
	}
}

/**
 * O cadastro e os pedidos de quem tem este Discord. `fresco`: pergunta ao site agora (para o que depende do status
 * atual), e sem resposta lança. Sem ele, usa o cache e, com a API fora, o que sabia antes (`velha`). Lança ErroDoSite.
 */
export async function buscarFicha(guild: Guild, discordId: string, { fresco = false } = {}): Promise<Ficha> {
	if (!integracaoAqui(guild.id)) throw new ErroDoSite('a integração com o site está desligada', 'config');
	if (!ID_VALIDO.test(discordId)) throw new ErroDoSite('esse Discord ID não é válido', 'config');
	const guardada = fichas.get(discordId);
	const { cache, semApi } = lerIntegracao();
	// Vários cliques seguidos não viram várias consultas
	if (fresco && guardada && Date.now() - guardada.em < ritmo.repetida) return guardada;
	if (!fresco && guardada && Date.now() - guardada.em < (guardada.cliente ? cache * 60_000 : CACHE_SEM_CONTA)) return guardada;
	// Dois tickets ao mesmo tempo fazem uma consulta só
	const daVez = geracao;
	let consulta = buscando.get(discordId);
	if (!consulta) {
		consulta = buscar(guild, discordId)
			.then((f) => {
				if (daVez === geracao) {
					guardar(discordId, f);
					funcionou(guild);
				}
				return f;
			})
			.finally(() => {
				if (buscando.get(discordId) === consulta) buscando.delete(discordId);
			});
		buscando.set(discordId, consulta);
	}
	try {
		return await consulta;
	} catch (e) {
		const erro = e instanceof ErroDoSite ? e : new ErroDoSite('erro inesperado ao falar com o site', 'fora');
		if (daVez === geracao) avisarFalha(guild, erro);
		if (!fresco && guardada?.cliente && semApi === 'email' && (erro.tipo === 'fora' || erro.tipo === 'limite') && Date.now() - guardada.em < MAX_VELHO) return { ...guardada, velha: true };
		throw erro;
	}
}

/** Confere o endereço e a credencial com uma consulta de verdade. Lança ErroDoSite. */
export async function testarConexao(c: ConexaoDoSite, discordId: string): Promise<'com conta' | 'sem conta'> {
	const r = await chamar(c, `${ROTA}/${discordId}`);
	pausa = null;
	ultima = null;
	return r === null || !objeto(objeto(r)?.customer) ? 'sem conta' : 'com conta';
}
