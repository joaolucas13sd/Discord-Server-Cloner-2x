import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { dataDe, escrita, idDoSite, objeto, objetos, pessoaDe } from '../pedidos/site';
import { aplicarPedido, type ItemDoPedido, type PedidoDeStreaming } from './assinaturas';
import { DIAS_PADRAO, DIA, LIMITES, mudarDados } from './dados';

/** Os avisos de compra que o site manda, pela conexão assinada dos Pedidos do site. O contrato está em docs/streamings-site.md. */

type Recusa = 'formato' | 'pedido_invalido' | 'pagamento_invalido' | 'discord_invalido' | 'item_invalido';
const VALEM = new Set(['pago', 'reembolso_parcial']);
const NAO_VALEM: Record<string, string> = { reembolsado: 'compra reembolsada', cancelado: 'compra cancelada', pago_apos_cancelar: 'compra cancelada' };

const inteiroEntre = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function lerItem(v: Record<string, unknown>): ItemDoPedido | null {
	const id = idDoSite(v.id);
	const produtoId = idDoSite(v.produto_id);
	const produto = typeof v.produto === 'string' ? escrita(100, v.produto) : null;
	const dias = v.duracao_dias ?? DIAS_PADRAO;
	if (!id || !produtoId || !produto || !inteiroEntre(v.quantidade, 1, 20) || !inteiroEntre(dias, ...LIMITES.dias)) return null;
	return { id, produtoId, produto, opcao: escrita(80, v.opcao), quantidade: v.quantidade as number, dias: dias as number };
}

/** Confere cada campo do aviso: o que não serve volta para o site com o motivo. */
export function lerAviso(e: Record<string, unknown>): PedidoDeStreaming | Recusa {
	const [pedido, cliente] = [objeto(e.pedido), objeto(e.cliente)];
	if (!Object.keys(pedido).length || !Object.keys(cliente).length || !Array.isArray(e.itens) || !e.itens.length || e.itens.length > 50 || objetos(e.itens).length !== e.itens.length) return 'formato';
	const id = idDoSite(pedido.id);
	if (!id || !inteiroEntre(e.sequencia, 0, Number.MAX_SAFE_INTEGER)) return 'pedido_invalido';
	const pagamento = String(pedido.pagamento);
	const vale = VALEM.has(pagamento);
	const aprovadoEm = dataDe(pedido.aprovado_em);
	if ((!vale && !Object.hasOwn(NAO_VALEM, pagamento)) || (vale && (!aprovadoEm || aprovadoEm > Date.now() + DIA))) return 'pagamento_invalido';
	const pessoa = pessoaDe(cliente.discord_id);
	if ((cliente.discord_id ?? null) !== null && !pessoa) return 'discord_invalido';
	const itens = objetos(e.itens).map(lerItem);
	if (itens.some((x) => !x)) return 'item_invalido';
	return {
		id,
		sequencia: e.sequencia as number,
		vale,
		motivo: NAO_VALEM[pagamento] ?? '',
		aprovadoEm: aprovadoEm ?? 0,
		pessoa: cliente.vinculado === false ? null : pessoa,
		cliente: { nome: escrita(80, cliente.nome), email: escrita(120, cliente.email) },
		itens: itens as ItemDoPedido[],
	};
}

// ---------- A busca ----------

const leitor = criarLeitorDeAvisos<PedidoDeStreaming>({
	rota: 'streamings',
	evento: 'streamings.integracao',
	nome: '📺 Streamings',
	ler: lerAviso,
	guardar: (guild, pedidos) => void mudarDados(guild.id, (d) => pedidos.forEach((p) => aplicarPedido(d, p))),
});
export const { buscar: lerDoSite, estado: estadoDoSite, buscarJa } = leitor;
export const situacaoDoSite = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda as compras de streaming. Confiro de novo a cada 10 minutos; até lá, use **/streaming adicionar**');
