import { GLOBAL, mudarModulo, verModulo } from '../armazenamento';
import { canaisDosPremios, definirCanal as definirCanalDosPremios, premios } from '../premios/banco';
import { cifrar, decifrar } from '../util/cofre';
import type { ConexaoDaLoja } from './api';
import { ehFinal, ehPremio, type CanalDePedido, type Categoria, type Evento, type Pedido } from './evento';

/**
 * O que o bot guarda dos pedidos do site: a conexão, os eventos já vistos, os avisos que faltam sair e o
 * status de cada pedido. Quem manda é a loja: os dados do cliente são pedidos a ela na hora de mostrar, e
 * aqui só ficam (cifrados) enquanto o aviso não sai no canal.
 */

const MODULO = 'pedidos_da_loja';
export const MODULO_DOS_CANAIS = 'logs_de_produtos';
const USO_DO_SEGREDO = 'pedidos_da_loja:segredo';
const MAX_VISTOS = 4000;
const MAX_PEDIDOS = 2000;
const MAX_AVISOS = 1000;

/** O ticket de Gamepass, com o cartão do pedido. */
export interface TicketDoPedido {
	canalId: string;
	mensagemId: string | null;
	donoId: string;
	/** A loja já sabe do ticket. */
	ligado: boolean;
	/** O cartão está desatualizado (ou ainda não saiu). */
	velho: boolean;
}

export interface PedidoGuardado {
	categoria: Categoria;
	sequencia: number;
	status: string;
	mudouEm: number;
	ticket: TicketDoPedido | null;
	/** "PIX", "SALDO + PIX": só o aviso do pagamento diz. */
	pagoCom?: string;
}

export interface Aviso {
	id: string;
	canal: CanalDePedido;
	/** O evento, cifrado. */
	dados: string;
}

interface DadosDosPedidos {
	url: string | null;
	segredo: string | null;
	/** O servidor que recebe: os dados dos clientes não vão para nenhum outro. */
	guildId: string | null;
	ultimoEvento: number | null;
	vistos: string[];
	avisos: Aviso[];
	pedidos: Record<string, PedidoGuardado>;
	/** Quantas mensagens festivas já saíram, por tipo (festas.ts): cada uma usa uma frase diferente da anterior. */
	falas: Record<string, number>;
}
const padrao = (): DadosDosPedidos => ({ url: null, segredo: null, guildId: null, ultimoEvento: null, vistos: [], avisos: [], pedidos: {}, falas: {} });
export const verPedidos = (): Readonly<DadosDosPedidos> => verModulo<DadosDosPedidos>(GLOBAL, MODULO) ?? padrao();
export const mudarPedidos = (f: (d: DadosDosPedidos) => void) => mudarModulo(GLOBAL, MODULO, padrao, f);

// ---------- Conexão ----------

/** O serviço de pedidos da Rei dos Nitros (LOJA_URL troca). O endereço é público; o segredo nunca fica no código. */
export const ENDERECO_DA_LOJA = 'https://pedidos-loja.reidosnitros.workers.dev';

export function conexaoDosPedidos(): (ConexaoDaLoja & { origem: 'env' | 'painel' }) | null {
	const url = process.env.LOJA_URL?.trim().replace(/\/+$/, '') || ENDERECO_DA_LOJA;
	const segredo = (process.env.BOT_SEGREDO || process.env.LOJA_SEGREDO)?.trim();
	if (segredo) return { url, segredo, origem: 'env' };
	const d = verPedidos();
	const aberto = decifrar(d.segredo, USO_DO_SEGREDO);
	return d.url && aberto ? { url: d.url, segredo: aberto, origem: 'painel' } : null;
}
export const servidorDosPedidos = () => verPedidos().guildId;
export const recebeAqui = (guildId: string) => !!conexaoDosPedidos() && servidorDosPedidos() === guildId;
export const salvarConexao = (c: ConexaoDaLoja | null, guildId: string | null) =>
	mudarPedidos((d) => {
		d.url = c?.url ?? null;
		d.segredo = c ? cifrar(c.segredo, USO_DO_SEGREDO) : null;
		d.guildId = guildId;
	});
export const receberNesteServidor = (guildId: string) => mudarPedidos((d) => void (d.guildId = guildId));

// ---------- Canais ----------

type CanalProprio = 'robux' | 'gamepass' | 'entregas';
interface CanaisDosPedidos {
	canais: Record<CanalProprio, string | null>;
	desligados: CanalDePedido[];
	/** As mensagens da compra e da entrega mudam de título e de frase a cada vez? */
	variar?: boolean;
}
const semCanais = (): CanaisDosPedidos => ({ canais: { robux: null, gamepass: null, entregas: null }, desligados: [] });
const verCanais = (guildId: string): Readonly<CanaisDosPedidos> => ({ ...semCanais(), ...verModulo<CanaisDosPedidos>(guildId, MODULO_DOS_CANAIS) });

/** Os canais da Roleta e da Raspadinha são os mesmos dos Prêmios: uma escolha, um lugar. */
const DOS_PREMIOS = { roleta: 'robux', raspadinha: 'pix' } as const;
const ehDosPremios = (q: CanalDePedido): q is 'roleta' | 'raspadinha' => q === 'roleta' || q === 'raspadinha';
export const canalDe = (guildId: string, qual: CanalDePedido): string | null => (ehDosPremios(qual) ? canaisDosPremios(guildId)[DOS_PREMIOS[qual]] : verCanais(guildId).canais[qual]);
export function salvarCanal(guildId: string, qual: CanalDePedido, id: string | null) {
	if (ehDosPremios(qual)) definirCanalDosPremios(guildId, DOS_PREMIOS[qual], id);
	else mudarModulo(guildId, MODULO_DOS_CANAIS, semCanais, (d) => void (d.canais[qual] = id));
}
export const estaLigado = (guildId: string, qual: CanalDePedido) => !verCanais(guildId).desligados.includes(qual);
export const usaFrasesVariadas = (guildId: string) => !!verCanais(guildId).variar;
export const mudarFrasesVariadas = (guildId: string, variar: boolean) => mudarModulo(guildId, MODULO_DOS_CANAIS, semCanais, (d) => void (d.variar = variar));
export const ligarCanal = (guildId: string, qual: CanalDePedido, ligado: boolean) =>
	mudarModulo(guildId, MODULO_DOS_CANAIS, semCanais, (d) => void (d.desligados = [...d.desligados.filter((x) => x !== qual), ...(ligado ? [] : [qual])]));

/**
 * O módulo Prêmios está reconhecendo as compras sozinho? Então ele cuida da Roleta e da Raspadinha: dois
 * controles do mesmo prêmio fariam a equipe pagar duas vezes.
 */
export function premiosCuidam(c: Categoria): boolean {
	if (!ehPremio(c)) return false;
	try {
		const { config } = premios();
		return config.ativo && config.produtos[DOS_PREMIOS[c as 'roleta' | 'raspadinha']].length > 0;
	} catch {
		return false;
	}
}

// ---------- Eventos e pedidos ----------

const usoDoAviso = (id: string) => `pedidos_da_loja:aviso:${id}`;
export function eventoDoAviso(a: Readonly<Aviso>): Evento | null {
	const aberto = decifrar(a.dados, usoDoAviso(a.id));
	return aberto ? (JSON.parse(aberto) as Evento) : null;
}

/** Guarda a versão nova. Uma sequência menor que a guardada não muda nada. */
function guardar(d: DadosDosPedidos, p: Pedido, agora: number) {
	const antes = d.pedidos[p.numero];
	const pagoCom = p.compra?.metodo ?? antes?.pagoCom;
	if (antes && p.sequencia < antes.sequencia) {
		if (pagoCom) antes.pagoCom ??= pagoCom;
		return;
	}
	const ticket = antes?.ticket ?? null;
	d.pedidos[p.numero] = {
		categoria: p.categoria,
		sequencia: p.sequencia,
		status: p.status,
		mudouEm: antes?.status === p.status ? antes.mudouEm : agora,
		ticket: ticket && { ...ticket, velho: ticket.velho || p.sequencia > antes.sequencia },
		...(pagoCom && { pagoCom }),
	};
}
/** A resposta da loja a uma ação da equipe. */
export const guardarPedido = (p: Pedido) => mudarPedidos((d) => guardar(d, p, Date.now()));

/** Guarda os eventos novos de uma leitura. `canal` diz onde cada um vai ser avisado (null = só guardar). Devolve os novos. */
export function guardarEventos(eventos: readonly Evento[], canal: (e: Evento) => CanalDePedido | null): Evento[] {
	const novos: Evento[] = [];
	const vistos = new Set(verPedidos().vistos);
	for (const e of eventos) if (!vistos.has(e.id)) vistos.add(e.id), novos.push(e);
	if (!novos.length) return novos;
	mudarPedidos((d) => {
		const agora = Date.now();
		d.ultimoEvento = agora;
		for (const e of novos) {
			d.vistos.push(e.id);
			if (!e.teste) {
				if (e.substitui && e.substitui !== e.pedido.numero && d.pedidos[e.substitui]) {
					// O pedido de verdade apareceu: o provisório sai, e o ticket dele passa para este
					const { ticket } = d.pedidos[e.substitui];
					delete d.pedidos[e.substitui];
					guardar(d, e.pedido, agora);
					if (ticket) d.pedidos[e.pedido.numero].ticket ??= { ...ticket, velho: true };
				} else guardar(d, e.pedido, agora);
			}
			const onde = canal(e);
			if (onde) d.avisos.push({ id: e.id, canal: onde, dados: cifrar(JSON.stringify(e), usoDoAviso(e.id)) });
		}
		d.vistos = d.vistos.slice(-MAX_VISTOS);
		d.avisos = d.avisos.slice(-MAX_AVISOS);
		cortar(d);
	});
	return novos;
}

/** Acima do limite, saem primeiro os concluídos mais antigos. A loja continua com tudo. */
function cortar(d: DadosDosPedidos) {
	const sobra = Object.keys(d.pedidos).length - MAX_PEDIDOS;
	if (sobra <= 0) return;
	const ordem = Object.entries(d.pedidos).sort(([, a], [, b]) => Number(ehFinal(b.status)) - Number(ehFinal(a.status)) || a.mudouEm - b.mudouEm);
	for (const [numero] of ordem.slice(0, sobra)) delete d.pedidos[numero];
}

export const lerGuardado = (numero: string): Readonly<PedidoGuardado> | undefined => verPedidos().pedidos[numero];
/** O ticket já existe: anota de quem é. O relógio avisa a loja e posta o cartão. */
export const ligarTicket = (p: Pedido, canalId: string, donoId: string) =>
	mudarPedidos((d) => {
		guardar(d, p, Date.now());
		d.pedidos[p.numero].ticket = { canalId, mensagemId: null, donoId, ligado: false, velho: true };
	});
export const mudarTicketDoPedido = (numero: string, mudar: (t: TicketDoPedido) => TicketDoPedido | null) =>
	mudarPedidos((d) => {
		const p = d.pedidos[numero];
		if (p?.ticket) p.ticket = mudar(p.ticket);
	});
export const pedidoDoTicket = (canalId: string): string | null => Object.entries(verPedidos().pedidos).find(([, p]) => p.ticket?.canalId === canalId)?.[0] ?? null;
export const emAberto = () => Object.values(verPedidos().pedidos).filter((p) => !ehFinal(p.status) && p.status !== 'aguardando_pagamento').length;
