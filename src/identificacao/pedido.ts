import type { Guild } from 'discord.js';
import { buscarFicha, type PedidoDoSite } from '../clientes/api';
import { integracaoAqui } from '../clientes/dados';
import { buscarCompraDetalhada, formatarPreco, lojaConfigurada, type CompraDetalhada, type ItemDaCompra } from '../loja/ereemby';
import { api } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui } from '../pedidos/dados';
import { ehConclusao, ehFinal } from '../pedidos/evento';
import { semAConta } from '../robux/campos';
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
	/** O número que o cliente vê no site, quando a API dele informou. */
	numero: string | null;
	/** De onde veio: a loja (Ereemby) ou a API do site. Só a loja mostra o conteúdo entregue. */
	fonte: 'loja' | 'site';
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
	const pedidos = (await api.pedido(conexao, c.id)).filter((p) => p.idLoja === c.id && (c.itens.length === 1 || semAConta(p.produto.nome ?? '') === item.nome));
	if (!pedidos.length) return null;
	const faltando = pedidos.find((p) => !ehFinal(p.status));
	const p = faltando ?? pedidos[0];
	const prontos = pedidos.filter((x) => ehConclusao(x.status)).length;
	// Uma compra de Robux tem um pedido por conta: o primeiro que falta, e quantos já foram
	const detalhe = `${pedidos.length > 1 ? `${prontos} de ${pedidos.length} pedidos entregues. ` : ''}Pedido #${p.numero}: ${escrito(p.statusTexto, 80)}.`;
	if (faltando) return { status: prontos ? 'pendencia' : 'aguardando', detalhe };
	return { status: ehConclusao(p.status) ? 'entregue' : 'cancelado', detalhe };
}

export const daEreemby = (pedidoId: string) => /^ord_[A-Za-z0-9]{1,64}$/.test(pedidoId);

/** O pedido da API do site, no mesmo formato da loja. */
function comoDaLoja(p: PedidoDoSite, discordId: string): CompraDetalhada {
	return {
		id: p.id,
		pagamento: p.pagamento,
		entrega: p.entrega,
		criadaEm: p.criadoEm,
		total: p.total,
		itens: p.itens.map((i) => ({ id: i.id, produtoId: i.produtoId, nome: i.nome, valor: i.valor, quantidade: i.quantidade, entregas: i.entrega === 'fulfilled' ? 1 : 0, entregueEm: i.entregueEm })),
		discordId,
	};
}

/** De quem é a compra, quando ela veio da API do site: o nome do item acha ele na loja, onde o número é outro. */
export interface DoCliente {
	guild: Guild;
	donoId: string;
	nome?: string;
}

const igual = (t: string) => t.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 150);
function acharItem(c: CompraDetalhada, itemId: string | undefined, nome?: string): ItemDaCompra | undefined {
	if (itemId === undefined) return c.itens[0];
	return c.itens.find((x) => x.id === itemId) ?? (nome === undefined ? undefined : c.itens.length === 1 ? c.itens[0] : c.itens.find((x) => igual(x.nome) === igual(nome)));
}

interface Achada {
	compra: CompraDetalhada;
	numero: string | null;
	fonte: 'loja' | 'site';
}

/** O pedido na API do site. O status decide o atendimento: nunca uso o que estava na memória. */
async function procurarNoSite(pedidoId: string, de: DoCliente): Promise<Achada | null> {
	const p = (await buscarFicha(de.guild, de.donoId, { fresco: true })).pedidos.find((x) => x.id === pedidoId);
	return p ? { compra: comoDaLoja(p, de.donoId), numero: p.numero, fonte: 'site' } : null;
}

async function procurar(pedidoId: string, de: DoCliente | undefined): Promise<Achada | null> {
	const noSite = de && integracaoAqui(de.guild.id) ? de : null;
	let falhaDaLoja: unknown = null;
	if (!noSite || (lojaConfigurada() && daEreemby(pedidoId))) {
		try {
			const compra = await buscarCompraDetalhada(pedidoId);
			if (compra) return { compra, numero: null, fonte: 'loja' };
		} catch (e) {
			// A loja está fora, mas o site ainda pode saber deste pedido
			if (!noSite) throw e;
			falhaDaLoja = e;
		}
	}
	if (!noSite) return null;
	try {
		return await procurarNoSite(pedidoId, noSite);
	} catch (e) {
		throw falhaDaLoja ?? e;
	}
}

/**
 * A compra como está agora; null se ela (ou o item) não existe mais. Lança quando ninguém respondeu. Com `de`, vale
 * também a API do site: para os pedidos que a loja não conhece e para quando ela está fora.
 */
export async function carregarCompra(guildId: string, pedidoId: string, itemId?: string, de?: DoCliente): Promise<SituacaoDaCompra | null> {
	let achada = await procurar(pedidoId, de);
	let item = achada ? acharItem(achada.compra, itemId, de?.nome) : undefined;
	// O site junta num item só o que a loja vendeu em pacotes ("140 Robux" são 1× 100 e 2× 20 na loja): vale o item do
	// site, com o pagamento que a loja registrou
	if (achada?.fonte === 'loja' && !item && de && integracaoAqui(de.guild.id)) {
		const doSite = await procurarNoSite(pedidoId, de);
		item = doSite ? acharItem(doSite.compra, itemId, de.nome) : undefined;
		if (doSite && item) achada = { ...doSite, compra: { ...doSite.compra, pagamento: achada.compra.pagamento } };
	}
	const compra = achada?.compra;
	if (!achada || !compra || !item) return null;
	const daLoja = situacaoDaEntrega(compra, item);
	const doServico = await noServicoDePedidos(guildId, compra, item).catch(() => null);
	return { compra, item, numero: achada.numero, fonte: achada.fonte, valor: compra.itens.length === 1 ? compra.total : item.valor, ...daLoja, ...doServico, ...(doServico && doServico.status !== 'entregue' ? { entregueEm: null } : {}) };
}

/** Há algo que a loja entregou para mostrar aos administradores? (vale também depois de um reembolso) */
export const temConteudo = (s: SituacaoDaCompra) => s.fonte === 'loja' && s.item.entregas > 0;

export const preco = (centavos: number) => formatarPreco(centavos);
