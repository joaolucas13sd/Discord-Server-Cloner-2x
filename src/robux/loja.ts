import { api } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui } from '../pedidos/dados';
import { numeroDaCompra, type Evento, type Pedido } from '../pedidos/evento';
import { idDoSite } from '../pedidos/site';
import { explicarErro } from '../util/validacao';
import { problema, transacao } from './banco';
import { robuxDoNome, semAConta, userIdDe, viaDe } from './campos';
import { anotarEvento, guardarDaLoja, procurarAntes, type Entrega, type Pagamento, type PedidoDaLoja } from './compras';
import { MINUTO, avisoInicial, lerConfig } from './dados';

/**
 * As compras vêm dos Pedidos do site, um pedido por conta do Roblox: o aviso do pagamento abre a compra, e só o da entrega muda a
 * entrega. O contrato está em docs/robux-site.md.
 */

const PAGAMENTOS = new Map<string, Pagamento>([['pago', 'aprovado'], ['reembolsado', 'reembolsado'], ['cancelado', 'cancelado']]);
const ENTREGAS = new Map<string, Entrega>([['aguardando_entrega', 'aguardando'], ['em_entrega', 'em_entrega'], ['entregue', 'entregue'], ['cancelado', 'cancelada'], ['reembolsado', 'cancelada']]);

/** `contaEntrega`: este aviso é da entrega. O de um pagamento aprovado nunca muda ela. */
function lerPedidoDeRobux(p: Pedido, em: number, contaEntrega: boolean): PedidoDaLoja {
	const { usuario, id, exibicao, avatar, rosto } = p.roblox;
	const produto = p.produto.nome && semAConta(p.produto.nome);
	const robux = p.robux?.quantidade ?? robuxDoNome(produto, p.produto.quantidade);
	return {
		numero: p.numero,
		sequencia: p.sequencia,
		compra: {
			id: idDoSite(p.idLoja) ?? numeroDaCompra(p.numero),
			cliente: p.cliente.nome,
			pessoa: p.cliente.discordId,
			total: p.compra?.total ?? null,
			moeda: p.moeda ?? 'BRL',
			metodo: p.compra?.metodo ?? null,
			via: viaDe(p.produto.metodo),
			aprovado: p.pagoEm ?? em,
			quantas: p.robux?.contas ?? 1,
		},
		conta: { usuario, userId: userIdDe(id), exibicao, avatar, rosto, robux, valor: p.centavos, produto: robux ? null : produto },
		n: p.robux?.conta ?? null,
		pagamento: PAGAMENTOS.get(p.pagamento ?? '') ?? null,
		entrega: contaEntrega ? (ENTREGAS.get(p.status) ?? null) : null,
		entregue: p.entregueEm ?? em,
	};
}
/** Só uma conta paga depois de as mensagens serem ligadas abre uma linha nova. */
const novaDe = (guildId: string, p: PedidoDaLoja) => (p.pagamento === 'aprovado' && p.compra.aprovado >= (lerConfig(guildId).desde ?? Infinity) ? avisoInicial(guildId, p.compra.aprovado) : null);

/** Hora de pedir a lista de pedidos ao site: ao ligar, de hora em hora e logo depois de uma falha para guardar. */
let conferirEm = 0;
export const conferirPedidosJa = () => void (conferirEm = 0);

/** Os eventos que os Pedidos do site acabaram de ler. Um erro daqui nunca segura os outros pedidos: a lista do site acha depois o que faltou. */
export function receberDaLoja(guildId: string, eventos: readonly Evento[]) {
	const dela = eventos.filter((e) => e.pedido.categoria === 'robux' && !e.teste);
	if (!dela.length || lerConfig(guildId).desde === null) return;
	try {
		if (problema()) return conferirPedidosJa();
		transacao(() => {
			for (const e of dela) {
				const p = lerPedidoDeRobux(e.pedido, e.em, e.tipo.endsWith('_DELIVERY_UPDATED'));
				const r = guardarDaLoja(guildId, p, e.tipo.endsWith('_PURCHASE_CREATED') ? null : novaDe(guildId, p));
				if (r) anotarEvento(guildId, e.id, e.tipo, r.compra, r.resultado);
			}
		});
	} catch (e) {
		conferirPedidosJa();
		console.error('Compras de Robux: não guardei os pedidos do site:', explicarErro(e));
	}
}

/** Confere a lista de pedidos de Robux do site com o banco: acha a compra ou a entrega que não ficou guardada aqui. */
export async function conferirPedidos(guildId: string) {
	const c = conexaoDosPedidos();
	if (Date.now() < conferirEm || !c || !recebeAqui(guildId)) return;
	// Sem resposta, quem conta à equipe é a leitura dos pedidos: aqui só tento de novo daqui a pouco
	conferirEm = Date.now() + 5 * MINUTO;
	const lista = await api.pedidos(c, { categoria: 'robux' }).catch(() => null);
	if (!lista) return;
	transacao(() => {
		for (const x of lista) {
			if (x.categoria !== 'robux' || !x.pagoEm) continue;
			const p = lerPedidoDeRobux(x, Date.now(), true);
			const r = guardarDaLoja(guildId, p, novaDe(guildId, p));
			// Uma que eu não tinha pode já ter mensagem, se o banco voltou de uma cópia antiga antes de eu reiniciar
			if (r && r.resultado !== 'repetida') procurarAntes(guildId, r.compra);
		}
	});
	conferirEm = Date.now() + 60 * MINUTO;
}
