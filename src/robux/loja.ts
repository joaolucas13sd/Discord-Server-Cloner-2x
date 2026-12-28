import { api } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui } from '../pedidos/dados';
import type { Evento, Pedido } from '../pedidos/evento';
import { explicarErro } from '../util/validacao';
import { problema, transacao } from './banco';
import { robuxDoNome, userIdDe, viaDe } from './campos';
import { anotarEvento, guardarDaLoja, procurarAntes, type Entrega, type Pagamento, type PedidoDaLoja } from './compras';
import { MINUTO, avisoInicial, lerConfig } from './dados';

/**
 * As compras que os Pedidos do site já contam, uma conta do Roblox por pedido. Com isto a mensagem sai mesmo que o site ainda
 * não mande o aviso completo (site.ts), e é só por aqui que uma entrega muda.
 */

const PAGAMENTOS = new Map<string, Pagamento>([['pago', 'aprovado'], ['reembolsado', 'reembolsado'], ['cancelado', 'cancelado']]);
const ENTREGAS = new Map<string, Entrega>([['aguardando_entrega', 'aguardando'], ['em_entrega', 'em_entrega'], ['entregue', 'entregue'], ['cancelado', 'cancelada'], ['reembolsado', 'cancelada']]);

/** `contaEntrega`: este aviso é da entrega. O de um pagamento aprovado nunca muda ela. */
function lerPedidoDeRobux(p: Pedido, em: number, contaEntrega: boolean): PedidoDaLoja {
	const robux = robuxDoNome(p.produto.nome, p.produto.quantidade);
	return {
		numero: p.numero,
		sequencia: p.sequencia,
		compra: { id: p.idLoja ?? p.numero, numero: p.numero, cliente: p.cliente.nome, pessoa: p.cliente.discordId, total: null, moeda: p.moeda ?? 'BRL', metodo: null, via: viaDe(p.produto.metodo), aprovado: p.pagoEm ?? em, teste: false },
		conta: { numero: p.numero, usuario: p.roblox.usuario, userId: userIdDe(p.roblox.id), exibicao: null, avatar: null, rosto: null, robux, valor: p.centavos, produto: robux ? null : p.produto.nome },
		pagamento: PAGAMENTOS.get(p.pagamento ?? '') ?? null,
		entrega: contaEntrega ? (ENTREGAS.get(p.status) ?? null) : null,
		entregue: p.entregueEm ?? em,
	};
}
/** Só uma compra paga depois de o aviso ser ligado abre uma linha nova. */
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
