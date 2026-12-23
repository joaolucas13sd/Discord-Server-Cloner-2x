import { buscarCompraDetalhada, formatarPreco, type CompraDetalhada, type ItemDaCompra } from '../loja/ereemby';
import { api } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui } from '../pedidos/dados';
import { ehConclusao, ehFinal } from '../pedidos/evento';
import { escrito } from '../logs/registrar';
import type { StatusDaEntrega } from './dados';

/**
 * A situação de uma compra, como a loja registrou. Pagamento aprovado não quer dizer produto entregue: só
 * conta como entregue o que tem uma entrega registrada na loja (ou concluída no serviço de pedidos, para
 * Robux, Gamepass e prêmios). O conteúdo entregue não passa por aqui: fluxo.ts mostra só a administradores.
 */

export interface SituacaoDaCompra {
	compra: CompraDetalhada;
	item: ItemDaCompra;
	status: StatusDaEntrega;
	/** Uma linha que explica o status. */
	detalhe: string;
	entregueEm: number | null;
	/** Cobrado por este item (o total, quando a compra só tem ele). */
	valor: number;
}

const NOME_DO_PAGAMENTO: Record<string, string> = {
	paid: 'Pago',
	pending: 'Aguardando pagamento',
	expired: 'Prazo do pagamento acabou',
	canceled: 'Cancelado antes do pagamento',
	canceled_paid: 'Cancelado, com o pagamento recebido depois',
	refunded: 'Reembolsado',
	partially_refunded: 'Reembolsado em parte',
};
export const nomeDoPagamento = (s: string) => NOME_DO_PAGAMENTO[s] ?? s.replace(/_/g, ' ').slice(0, 40);
const CANCELADOS = new Set(['refunded', 'canceled', 'canceled_paid', 'expired']);

export function situacaoDaEntrega(c: CompraDetalhada, item: ItemDaCompra): Pick<SituacaoDaCompra, 'status' | 'detalhe' | 'entregueEm'> {
	const entregueEm = item.entregas ? item.entregueEm : null;
	if (CANCELADOS.has(c.pagamento)) return { status: 'cancelado', detalhe: `${nomeDoPagamento(c.pagamento)}.${item.entregas ? ' Havia uma entrega registrada antes.' : ''}`, entregueEm };
	if (item.entregas) {
		const entregas = `${item.entregas} ${item.entregas === 1 ? 'entrega registrada' : 'entregas registradas'}`;
		return { status: 'entregue', detalhe: `${entregas} pela loja${item.quantidade > 1 ? ` para ${item.quantidade} unidades` : ''}.`, entregueEm };
	}
	if (c.pagamento === 'pending') return { status: 'aguardando', detalhe: 'O pagamento ainda não foi confirmado.', entregueEm };
	if (c.entrega === 'partially_fulfilled' || c.itens.some((x) => x.entregas)) return { status: 'pendencia', detalhe: 'Outros itens da compra já foram entregues, mas este não.', entregueEm };
	if (c.entrega === 'awaiting_stock') return { status: 'aguardando', detalhe: 'Pago, sem entrega registrada: falta estoque ou a entrega é feita pela equipe.', entregueEm };
	return { status: 'aguardando', detalhe: 'A loja ainda não registrou a entrega.', entregueEm };
}

/** O serviço de pedidos sabe se a equipe já entregou o Robux, a Gamepass ou o prêmio (a Ereemby só sabe do que ela mesma entrega). */
async function noServicoDePedidos(guildId: string, c: CompraDetalhada, item: ItemDaCompra): Promise<Pick<SituacaoDaCompra, 'status' | 'detalhe'> | null> {
	const conexao = recebeAqui(guildId) ? conexaoDosPedidos() : null;
	if (!conexao || CANCELADOS.has(c.pagamento)) return null;
	const pedidos = (await api.pedido(conexao, c.id)).filter((p) => p.idLoja === c.id && (c.itens.length === 1 || p.produto.nome === item.nome));
	if (!pedidos.length) return null;
	const faltando = pedidos.find((p) => !ehFinal(p.status));
	const p = faltando ?? pedidos[0];
	const detalhe = `Pedido #${p.numero}: ${escrito(p.statusTexto, 80)}.`;
	if (faltando) return { status: pedidos.some((x) => ehConclusao(x.status)) ? 'pendencia' : 'aguardando', detalhe };
	return { status: ehConclusao(p.status) ? 'entregue' : 'cancelado', detalhe };
}

/** A compra como está agora na loja; null se ela (ou o item) não existe mais. Lança quando a loja não respondeu. */
export async function carregarCompra(guildId: string, pedidoId: string, itemId?: string): Promise<SituacaoDaCompra | null> {
	const compra = await buscarCompraDetalhada(pedidoId);
	const item = itemId === undefined ? compra?.itens[0] : compra?.itens.find((x) => x.id === itemId);
	if (!compra || !item) return null;
	const daLoja = situacaoDaEntrega(compra, item);
	const doServico = await noServicoDePedidos(guildId, compra, item).catch(() => null);
	return { compra, item, valor: compra.itens.length === 1 ? compra.total : item.valor, ...daLoja, ...doServico, ...(doServico && doServico.status !== 'entregue' ? { entregueEm: null } : {}) };
}

/** Há algo que a loja entregou para mostrar aos administradores? (vale também depois de um reembolso) */
export const temConteudo = (s: SituacaoDaCompra) => s.item.entregas > 0;

export const preco = (centavos: number) => formatarPreco(centavos);
