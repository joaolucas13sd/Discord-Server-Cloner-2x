import {
	ErroDaLoja,
	clientesAlterados,
	lojaConfigurada,
	pedidosAlterados,
	pedidosDoDiscord,
	type ClienteParaPontos,
	type PedidoParaPontos,
} from '../loja/ereemby';
import { configDosPontos, hashDoEmail, pontos, transacao, type LeituraDaLoja, type PedidoProcessado, type Transacao } from './banco';

/**
 * Kiro Points: a leitura dos pedidos na Ereemby (o bot pergunta à API; o site nunca manda compras).
 *
 * A cada rodada lê os pedidos pagos e reembolsados alterados desde a última marca (updated_after +
 * order_by=updated_at, a forma de sincronizar que a Ereemby documenta). Cada compra aprovada vale
 * os pontos da configuração (100), uma vez só (a chave pedido:<id> nunca é usada duas vezes);
 * reembolso tira os pontos de volta. Quem comprou é achado pelo Discord ligado à conta na loja
 * (customer.discord_id, com customers:read) ou pelo vínculo enviado pelo site; sem nenhum dos dois,
 * a compra espera o vínculo (até 90 dias). Pedidos pendentes, expirados e cancelados nunca ganham.
 */

/** As datas da Ereemby têm resolução de 1 segundo: cada leitura repete o último segundo (o que já foi feito é ignorado). */
const MARGEM_DA_MARCA = 1000;
/** Páginas de 100 lidas por rodada (o resto fica para a próxima, sem perder nada). */
export const MAX_PAGINAS_POR_RODADA = 5;
/** Sem customers:read, tenta de novo de hora em hora (a chave pode ganhar a permissão). */
const TENTAR_CLIENTES_DE_NOVO = 60 * 60_000;

/** O que aconteceu com os pontos de alguém (vira DM). */
export type Aviso =
	| { tipo: 'ganhou'; userId: string; pedidoId: string; pontos: number; saldo: number; pagouDivida: number }
	| { tipo: 'estorno'; userId: string; pedidoId: string; pontos: number; tirado: number; divida: number; saldo: number };

// ---------- Regras (dentro de uma transação) ----------

type Origem = NonNullable<PedidoProcessado['origem']>;

/** O Discord de quem comprou: o ligado à conta na loja vale mais que o vínculo do site. */
export function quemComprou(t: Transacao, p: Pick<PedidoParaPontos, 'discordId' | 'email'>): { userId: string; origem: Origem } | null {
	if (p.discordId) return { userId: p.discordId, origem: 'ereemby' };
	if (!p.email) return null;
	const h = hashDoEmail(p.email);
	const doCliente = t.e.clientes[h]?.discordId;
	if (doCliente) return { userId: doCliente, origem: 'ereemby' };
	const doSite = t.e.vinculos[h]?.discordId;
	if (doSite) return { userId: doSite, origem: 'site' };
	return null;
}

/** Dá os pontos de uma compra (uma vez só por pedido). */
function creditarPedido(
	t: Transacao,
	base: { id: string; pagoEm: number | null; total: number; emailHash: string | null; processadoEm?: number },
	userId: string,
	origem: Origem,
): Aviso | null {
	if (!t.usar(`pedido:${base.id}`)) return null;
	const valor = t.e.config.pontosPorCompra;
	const devendoAntes = t.carteira(userId).devendo;
	t.creditar(userId, valor, 'compra', { ref: base.id, nota: 'Compra aprovada na loja' });
	const c = t.carteira(userId);
	const cliente = base.emailHash ? t.e.clientes[base.emailHash]?.clienteId : null;
	if (cliente) c.clienteId = cliente;
	t.e.pedidos[base.id] = {
		id: base.id,
		status: 'creditado',
		pontos: valor,
		userId,
		emailHash: base.emailHash,
		pagoEm: base.pagoEm,
		total: base.total,
		processadoEm: base.processadoEm ?? t.agora,
		atualizadoEm: t.agora,
		motivo: null,
		origem,
	};
	return { tipo: 'ganhou', userId, pedidoId: base.id, pontos: valor, saldo: c.saldo, pagouDivida: devendoAntes - c.devendo };
}

function guardar(t: Transacao, p: PedidoParaPontos, status: PedidoProcessado['status'], motivo: string | null, emailHash: string | null) {
	const antes = t.e.pedidos[p.id];
	t.e.pedidos[p.id] = {
		id: p.id,
		status,
		pontos: 0,
		userId: antes?.userId ?? null,
		emailHash: emailHash ?? antes?.emailHash ?? null,
		pagoEm: p.pagoEm,
		total: p.total,
		processadoEm: antes?.processadoEm ?? t.agora,
		atualizadoEm: t.agora,
		motivo,
		origem: antes?.origem ?? null,
	};
}

/**
 * Aplica um pedido lido da Ereemby. Sem mudança, a transação é descartada (nada é gravado).
 * Pedidos pagos antes de ligar os pontos nunca entram (nem ficam guardados).
 */
export function aplicarPedido(t: Transacao, p: PedidoParaPontos): Aviso[] {
	const cfg = t.e.config;
	const existente = t.e.pedidos[p.id];
	const emailHash = p.email ? hashDoEmail(p.email) : null;
	const depoisDeLigar = cfg.inicio !== null && p.pagoEm !== null && p.pagoEm >= cfg.inicio;

	if (p.status === 'paid') {
		if (existente) {
			if (existente.status !== 'aguardando') return descartar(t);
			// Esperava o vínculo: talvez agora a compra já venha com o Discord
			const quem = quemComprou(t, p);
			if (!quem) return descartar(t);
			const aviso = creditarPedido(t, { id: p.id, pagoEm: p.pagoEm, total: p.total, emailHash: existente.emailHash ?? emailHash, processadoEm: existente.processadoEm }, quem.userId, quem.origem);
			return aviso ? [aviso] : descartar(t);
		}
		if (!depoisDeLigar) return descartar(t);
		if (t.usada(`pedido:${p.id}`)) return descartar(t);
		if (p.banido) {
			guardar(t, p, 'ignorado', 'comprador na lista de banidos da loja', emailHash);
			return [];
		}
		if (p.total < cfg.valorMinimo) {
			guardar(t, p, 'ignorado', 'abaixo do valor mínimo para ganhar pontos', emailHash);
			return [];
		}
		const quem = quemComprou(t, p);
		if (!quem) {
			guardar(t, p, 'aguardando', 'sem conta do Discord ligada', emailHash);
			return [];
		}
		const aviso = creditarPedido(t, { id: p.id, pagoEm: p.pagoEm, total: p.total, emailHash }, quem.userId, quem.origem);
		return aviso ? [aviso] : descartar(t);
	}

	if (p.status === 'refunded') {
		if (!existente) {
			if (!depoisDeLigar) return descartar(t);
			guardar(t, p, 'cancelado', 'reembolsado antes de ganhar pontos', emailHash);
			return [];
		}
		if (existente.status === 'aguardando') {
			guardar(t, p, 'cancelado', 'reembolsado enquanto esperava o vínculo', null);
			return [];
		}
		if (existente.status !== 'creditado' || !existente.userId) return descartar(t);
		if (!t.usar(`estorno:${p.id}`)) return descartar(t);
		const { tirado, divida } = t.estornar(existente.userId, existente.pontos, { ref: p.id, nota: 'Compra reembolsada na loja' });
		t.e.pedidos[p.id] = { ...existente, status: 'estornado', atualizadoEm: t.agora, motivo: 'compra reembolsada' };
		return [{ tipo: 'estorno', userId: existente.userId, pedidoId: p.id, pontos: existente.pontos, tirado, divida, saldo: t.carteira(existente.userId).saldo }];
	}

	return descartar(t);
}

function descartar(t: Transacao): Aviso[] {
	t.descartar();
	return [];
}

/** Dá os pontos das compras que esperavam um vínculo desse e-mail. */
export function creditarAguardando(t: Transacao, emailHash: string, userId: string, origem: Origem): Aviso[] {
	const avisos: Aviso[] = [];
	for (const p of Object.values(t.e.pedidos)) {
		if (p.status !== 'aguardando' || p.emailHash !== emailHash) continue;
		const aviso = creditarPedido(t, { id: p.id, pagoEm: p.pagoEm, total: p.total, emailHash, processadoEm: p.processadoEm }, userId, origem);
		if (aviso) avisos.push(aviso);
	}
	return avisos;
}

/** Guarda o Discord ligado à conta de um cliente na loja (só dos que têm Discord). */
export function aplicarCliente(t: Transacao, c: ClienteParaPontos): Aviso[] {
	if (!c.email) return descartar(t);
	const h = hashDoEmail(c.email);
	const antes = t.e.clientes[h];
	if (!c.discordId) {
		if (!antes) return descartar(t);
		delete t.e.clientes[h];
		return [];
	}
	if (antes?.discordId === c.discordId && antes.clienteId === c.id) return descartar(t);
	t.e.clientes[h] = { clienteId: c.id, discordId: c.discordId, atualizadoEm: t.agora };
	const carteira = t.e.carteiras[c.discordId];
	if (carteira) carteira.clienteId = c.id;
	return creditarAguardando(t, h, c.discordId, 'ereemby');
}

/** As compras que esperaram demais pelo vínculo saem da fila. */
export function expirarAguardando(t: Transacao): number {
	const limite = t.agora - t.e.config.diasAguardando * 86_400_000;
	let n = 0;
	for (const p of Object.values(t.e.pedidos)) {
		if (p.status !== 'aguardando' || p.processadoEm > limite) continue;
		p.status = 'expirado';
		p.motivo = `ninguém ligou o Discord em ${t.e.config.diasAguardando} dias`;
		p.atualizadoEm = t.agora;
		n++;
	}
	if (!n) t.descartar();
	return n;
}

// ---------- Leitura ----------

/** A última leitura (na memória; o painel mostra). */
let ultima: LeituraDaLoja | null = null;
let ultimaDosClientes: LeituraDaLoja | null = null;
let clientesSemPermissaoAte = 0;
/** A Ereemby pediu para esperar: nenhuma leitura antes disso. */
let esperarAte = 0;
let lendo: Promise<ResultadoDaLeitura> | null = null;

export interface ResultadoDaLeitura {
	ok: boolean;
	motivo: string | null;
	lidos: number;
	clientes: number;
	avisos: Aviso[];
}

export const leituraDosPedidos = () => ultima ?? configDosPontos().ultimaLeitura;
export const leituraDosClientes = () => ultimaDosClientes;
/** Quando a próxima leitura pode acontecer (depois de um "espere" da Ereemby). */
export const esperandoAte = () => esperarAte;

const marcaMenosMargem = (marca: string | null) => (marca ? new Date(Date.parse(marca) - MARGEM_DA_MARCA).toISOString() : null);
const maisNova = (a: string | null, b: string) => (!a || Date.parse(b) > Date.parse(a) ? b : a);

async function lerPedidos(avisos: Aviso[]): Promise<number> {
	const marca = pontos().config.marcas.pedidos;
	const depois = marcaMenosMargem(marca);
	let novaMarca = marca;
	let cursor: string | null = null;
	let lidos = 0;
	try {
		for (let n = 0; n < MAX_PAGINAS_POR_RODADA; n++) {
			const pagina = await pedidosAlterados(depois, cursor);
			for (const p of pagina.itens) {
				lidos++;
				avisos.push(...transacao((t) => aplicarPedido(t, p)));
				novaMarca = maisNova(novaMarca, p.alteradoEm);
			}
			cursor = pagina.proxima;
			if (!cursor) break;
		}
	} finally {
		// Guarda até onde leu, mesmo se uma página no meio falhar
		if (novaMarca !== marca) {
			const ate = novaMarca;
			transacao((t) => {
				t.e.config.marcas.pedidos = ate;
			});
		}
	}
	return lidos;
}

async function lerClientes(avisos: Aviso[]): Promise<number> {
	if (Date.now() < clientesSemPermissaoAte) return 0;
	const marca = pontos().config.marcas.clientes;
	const depois = marcaMenosMargem(marca);
	let novaMarca = marca;
	let cursor: string | null = null;
	let lidos = 0;
	try {
		for (let n = 0; n < MAX_PAGINAS_POR_RODADA; n++) {
			const pagina = await clientesAlterados(depois, cursor);
			for (const c of pagina.itens) {
				lidos++;
				avisos.push(...transacao((t) => aplicarCliente(t, c)));
				novaMarca = maisNova(novaMarca, c.alteradoEm);
			}
			cursor = pagina.proxima;
			if (!cursor) break;
		}
		if (pontos().config.semClientes) transacao((t) => void (t.e.config.semClientes = false));
		ultimaDosClientes = { em: Date.now(), ok: true, motivo: null, lidos };
	} catch (e) {
		if (e instanceof ErroDaLoja && e.tipo === 'permissao') {
			// Sem customers:read: segue só com os pedidos (e os vínculos do site)
			clientesSemPermissaoAte = Date.now() + TENTAR_CLIENTES_DE_NOVO;
			if (!pontos().config.semClientes) transacao((t) => void (t.e.config.semClientes = true));
			ultimaDosClientes = { em: Date.now(), ok: false, motivo: 'a chave da loja não tem a permissão customers:read', lidos };
			return lidos;
		}
		throw e;
	} finally {
		if (novaMarca !== marca) {
			const ate = novaMarca;
			transacao((t) => {
				t.e.config.marcas.clientes = ate;
			});
		}
	}
	return lidos;
}

/** Explica um erro da leitura em português. */
function motivoDoErro(e: unknown): string {
	if (e instanceof ErroDaLoja) {
		if (e.tipo === 'permissao') return 'a chave da loja não tem a permissão orders:read';
		if (e.tipo === 'sem_chave') return 'a loja não está conectada';
		return e.message;
	}
	return e instanceof Error ? e.message : String(e);
}

/**
 * Uma rodada de leitura (pedidos e clientes). Duas ao mesmo tempo viram uma só. Não lê se os
 * pontos estão desligados, se a loja não está conectada ou se a Ereemby pediu para esperar.
 */
export function lerAgora(): Promise<ResultadoDaLeitura> {
	lendo ??= rodada().finally(() => {
		lendo = null;
	});
	return lendo;
}

async function rodada(): Promise<ResultadoDaLeitura> {
	const avisos: Aviso[] = [];
	const cfg = configDosPontos();
	if (!cfg.ativo) return { ok: false, motivo: 'os Kiro Points estão desligados', lidos: 0, clientes: 0, avisos };
	if (!lojaConfigurada()) {
		ultima = { em: Date.now(), ok: false, motivo: 'a loja não está conectada', lidos: 0 };
		return { ok: false, motivo: ultima.motivo, lidos: 0, clientes: 0, avisos };
	}
	if (Date.now() < esperarAte) {
		return { ok: false, motivo: 'a Ereemby pediu para esperar um pouco', lidos: 0, clientes: 0, avisos };
	}
	let lidos = 0;
	let clientes = 0;
	try {
		// Clientes primeiro: um Discord ligado agora já vale para os pedidos desta rodada
		clientes = await lerClientes(avisos);
		lidos = await lerPedidos(avisos);
		transacao((t) => expirarAguardando(t));
		ultima = { em: Date.now(), ok: true, motivo: null, lidos };
		if (!cfg.ultimaLeitura?.ok || Date.now() - cfg.ultimaLeitura.em > 60 * 60_000) {
			const guardada = ultima;
			transacao((t) => void (t.e.config.ultimaLeitura = guardada));
		}
		return { ok: true, motivo: null, lidos, clientes, avisos };
	} catch (e) {
		if (e instanceof ErroDaLoja && e.tipo === 'limite') esperarAte = Date.now() + Math.max(60, e.extras.esperar ?? 60) * 1000;
		const motivo = motivoDoErro(e);
		ultima = { em: Date.now(), ok: false, motivo, lidos };
		if (cfg.ultimaLeitura?.motivo !== motivo) {
			const guardada = ultima;
			transacao((t) => void (t.e.config.ultimaLeitura = guardada));
		}
		console.warn(`⚠️ Kiro Points: não consegui ler os pedidos (${motivo}).`);
		return { ok: false, motivo, lidos, clientes, avisos };
	}
}

/**
 * O botão "Atualizar meus pontos": procura as compras pagas de quem ligou essa conta do Discord à
 * loja e dá os pontos das que estavam esperando o vínculo (ou que a leitura ainda não viu).
 */
export async function atualizarPontosDoCliente(userId: string): Promise<{ creditados: Aviso[]; achados: number }> {
	const pedidos = await pedidosDoDiscord(userId, 50);
	const creditados: Aviso[] = [];
	for (const p of pedidos) {
		if (p.discordId !== userId) continue;
		creditados.push(...transacao((t) => aplicarPedido(t, p)));
	}
	return { creditados: creditados.filter((a) => a.userId === userId), achados: pedidos.length };
}

// ---------- Testes ----------

export function _esquecerLeitura() {
	ultima = null;
	ultimaDosClientes = null;
	clientesSemPermissaoAte = 0;
	esperarAte = 0;
	lendo = null;
}
