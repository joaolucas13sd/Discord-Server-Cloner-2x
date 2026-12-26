import type { Guild } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { ErroDosPedidos } from '../pedidos/api';
import { criarLeitorDeAvisos, ritmo } from '../pedidos/avisos-do-site';
import { servidorDosPedidos } from '../pedidos/dados';
import { chamarRota, dataDe, escrita, faltaDoSite, idDoSite, objeto, objetos, pessoaDe } from '../pedidos/site';
import { esperaDaTentativa } from '../util/discord';
import { plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { problemaDoBanco, transacao } from './banco';
import { DIA, lerConfig } from './dados';
import { SITUACOES, anotar, proximoAviso, quantosNaSaida, receber, tirarDaSaida, verPedido, type ItemNitro, type PedidoDoSite, type Situacao } from './pedidos';
import { registrar } from './registros';

/**
 * A conversa com o site, pela conexão assinada dos Pedidos do site: os pedidos de Nitro que ele manda e as mudanças que o
 * bot conta de volta. As respostas também são assinadas. O contrato está em docs/fila-de-nitro-site.md.
 */

/** Os testes encurtam. */
export const ritmoDaFila = { avisos: 10_000 };

// ---------- O que o site manda ----------

type Recusa = 'tipo_invalido' | 'formato' | 'pedido_invalido' | 'pagamento_invalido' | 'pedido_antigo' | 'discord_invalido' | 'item_invalido' | 'nao_e_nitro' | 'valor_invalido';
const PAGOS = ['pago', 'reembolso_parcial'];
const DEVOLVIDOS: Record<string, string> = { reembolsado: 'pagamento reembolsado', cancelado: 'pedido cancelado', pago_apos_cancelar: 'pedido cancelado' };
/** Cada evento só vale com o pagamento que combina com ele. */
const EVENTOS: Record<string, readonly string[]> = {
	NITRO_ORDER_PAID: ['pago'],
	NITRO_ORDER_UPDATED: [...PAGOS, ...Object.keys(DEVOLVIDOS)],
	NITRO_ORDER_CANCELLED: Object.keys(DEVOLVIDOS),
};
/** O que o site marca nos itens que são de Nitro. */
const TIPO_NITRO = 'discord_nitro';
/** Quanto antes de a fila ser ligada um pedido pode ter sido aprovado e ainda estar esperando. */
const FOLGA = 7 * DIA;
const MAX_CENTAVOS = 100_000_000;
const inteiroEntre = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function lerItem(v: Record<string, unknown>): ItemNitro | null {
	const produto = typeof v.produto === 'string' ? escrita(100, v.produto) : null;
	return produto && inteiroEntre(v.quantidade, 1, 100) ? { produto, opcao: escrita(80, v.opcao), quantidade: v.quantidade } : null;
}

/** Confere cada campo do aviso: o que não serve volta para o site com o motivo, e nunca abre um canal. */
export function lerAviso(e: Record<string, unknown>): PedidoDoSite | Recusa {
	const combina = Object.hasOwn(EVENTOS, String(e.tipo)) ? EVENTOS[String(e.tipo)] : null;
	if (!combina) return 'tipo_invalido';
	const [pedido, cliente] = [objeto(e.pedido), objeto(e.cliente)];
	if (!Object.keys(pedido).length || !Object.keys(cliente).length || !Array.isArray(e.itens) || !e.itens.length || e.itens.length > 50 || objetos(e.itens).length !== e.itens.length) return 'formato';
	const id = idDoSite(pedido.id);
	if (!id || !inteiroEntre(e.sequencia, 0, Number.MAX_SAFE_INTEGER)) return 'pedido_invalido';
	const pagamento = String(pedido.pagamento);
	const pago = PAGOS.includes(pagamento);
	const aprovado = dataDe(pedido.aprovado_em);
	if (!combina.includes(pagamento) || (pago && (!aprovado || aprovado > Date.now() + DIA))) return 'pagamento_invalido';
	const { desde } = lerConfig(servidorDosPedidos() ?? '');
	if (pago && desde && aprovado! < desde - FOLGA) return 'pedido_antigo';
	const pessoa = pessoaDe(cliente.discord_id);
	if ((cliente.discord_id ?? null) !== null && !pessoa) return 'discord_invalido';
	const deNitro = objetos(e.itens).filter((x) => x.tipo === TIPO_NITRO);
	if (!deNitro.length) return 'nao_e_nitro';
	const itens = deNitro.map(lerItem);
	if (itens.some((x) => !x)) return 'item_invalido';
	const total = pedido.total_centavos ?? null;
	const moeda = pedido.moeda ?? 'BRL';
	if ((total !== null && !inteiroEntre(total, 0, MAX_CENTAVOS)) || typeof moeda !== 'string' || !/^[A-Z]{3}$/.test(moeda)) return 'valor_invalido';
	return {
		id,
		sequencia: e.sequencia,
		pago,
		motivo: DEVOLVIDOS[pagamento] ?? null,
		aprovado: aprovado ?? 0,
		// Só a conta que o site conferiu. Um ID que o cliente digitou não abre canal para ninguém
		pessoa: cliente.vinculado === false ? null : pessoa,
		cliente: escrita(80, cliente.nome),
		itens: itens as ItemNitro[],
		total,
		moeda,
	};
}

function guardar(guild: Guild, pedidos: PedidoDoSite[]) {
	const recebidos = transacao(() => pedidos.map((x) => ({ x, r: receber(guild.id, x) })));
	for (const { x, r } of recebidos) {
		const p = r === 'cancelado' || r === 'depois' ? verPedido(guild.id, x.id) : null;
		if (p) void registrar(guild, 'status', p, { titulo: r === 'depois' ? 'Devolvido depois da entrega' : 'Cancelado pelo site', cor: COR_DO_LOG.ruim, linhas: [['Motivo', x.motivo]] });
	}
}

const leitor = criarLeitorDeAvisos<PedidoDoSite>({ rota: 'nitro', evento: 'nitro.integracao', nome: '🚚 Fila de Nitro', ler: lerAviso, guardar, ritmo: ritmoDaFila, respostaAssinada: true });
export const { buscar: lerDoSite, estado: estadoDoSite } = leitor;

// ---------- O que conto para o site ----------

const saida = { vezes: 0, proxima: 0, falha: null as { em: number; motivo: string } | null };
export const falhaDosAvisos = () => saida.falha;
let mandando = false;

/** O site entendeu e não aceitou: mandar igual de novo dá no mesmo. Um 404 sem esse código é a rota que ainda não existe. */
const recusou = (e: unknown): e is ErroDosPedidos => e instanceof ErroDosPedidos && (e.codigo === 'pedido_nao_encontrado' || [400, 409, 410, 422].includes(e.status ?? 0));

/** Manda as mudanças que faltam, na ordem em que aconteceram. O que não chegar continua na fila, com o mesmo ID. */
export async function mandarAvisos(guild: Guild): Promise<void> {
	if (mandando || Date.now() < saida.proxima || faltaDoSite(guild.id).length) return;
	mandando = true;
	const log = (r: Parameters<typeof registrarEvento>[2]) => void registrarEvento(guild, 'nitro.integracao', r);
	try {
		for (let a = proximoAviso(guild.id); a; a = proximoAviso(guild.id)) {
			const dados = JSON.parse(a.dados) as Record<string, unknown>;
			try {
				await chamarRota('POST', 'nitro/status', dados, { respostaAssinada: true });
			} catch (e) {
				if (!recusou(e)) throw e;
				const qual = SITUACOES[dados.situacao as Situacao].nome;
				anotar({ guild: guild.id, id: a.pedido }, 'falha', `O site recusou o aviso “${qual}”: ${e.message}`);
				log({ titulo: 'O site recusou uma mudança', cor: COR_DO_LOG.ruim, linhas: [['Pedido', `\`#${a.pedido}\``], ['Situação', qual], ['Motivo', trecho(e.message, 300)]] });
			}
			tirarDaSaida(a.n);
		}
		if (saida.falha) log({ titulo: 'O site voltou a receber as mudanças', cor: COR_DO_LOG.bom });
		Object.assign(saida, { vezes: 0, proxima: 0, falha: null });
	} catch (e) {
		const semRota = e instanceof ErroDosPedidos && e.status === 404;
		const motivo = semRota ? 'o site ainda não recebe as mudanças dos pedidos' : explicarErro(e);
		if (saida.falha?.motivo !== motivo) {
			console.warn(`🚚 Fila de Nitro: ${motivo.replace(/\.$/, '')}. As mudanças esperam aqui.`);
			if (!semRota) log({ titulo: 'Não consegui contar uma mudança ao site', cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo], ['Esperando', plural(quantosNaSaida(guild.id), 'mudança', 'mudanças')]] });
		}
		saida.vezes++;
		Object.assign(saida, { proxima: Date.now() + (semRota ? ritmo.semRota : esperaDaTentativa(saida.vezes)), falha: { em: saida.falha?.em ?? Date.now(), motivo } });
	} finally {
		mandando = false;
	}
}

/** A próxima volta do relógio fala com o site de qualquer jeito. */
export function buscarJa() {
	leitor.buscarJa();
	saida.proxima = 0;
}

/** O que o site está respondendo, numa frase. */
export function situacaoDoSite(guildId: string): { bom: boolean; texto: string } {
	const leitura = leitor.situacao(guildId, 'o site ainda não manda os pedidos de Nitro. Confiro de novo a cada 10 minutos');
	const n = problemaDoBanco() ? 0 : quantosNaSaida(guildId);
	const { semRota, falha } = leitor.estado();
	// Sem conseguir nem ler, o motivo é o mesmo
	if (semRota || falha || faltaDoSite(guildId).length || !saida.falha || !n) return leitura;
	return { bom: false, texto: `${leitura.texto}\n-# ${plural(n, 'mudança espera', 'mudanças esperam')} o site: ${trecho(saida.falha.motivo, 200)} · <t:${segundos(saida.falha.em)}:R>` };
}
