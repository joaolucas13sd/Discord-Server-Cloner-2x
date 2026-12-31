import type { Guild } from 'discord.js';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { comoConectarALoja, lojaConfigurada } from '../loja/ereemby';
import { MAX_VINCULOS, acharConta, auditar, mudarEmails, nomeDoServico, novoId, verEmails, vinculoVale, type DadosDosEmails, type Vinculo } from './dados';
import { recusaDoPedido } from './entrega';

/** Ligar e desligar o pedido de um cliente de uma conta: é isso que dá direito aos códigos dela. */

export interface PedidoParaLigar {
	contaId: string;
	clienteId: string;
	pedidoId: string;
	/** O pedido é deste cliente, mesmo sem o Discord dele na loja. */
	confirmado: boolean;
	/** Quando a loja entregou a conta (ou a compra foi paga): os códigos valem desde então. */
	desde?: number;
	/** O prazo também conta daí, e não de agora. */
	contaODesde?: boolean;
	/** O que provou que a conta é dele: a entrega na loja, os dois e-mails que ele disse ou os que a equipe escreveu. */
	como?: 'entrega' | 'emails' | 'equipe';
}

const PROVA = { entrega: ': a loja entregou essa conta neste pedido', emails: ', pelo e-mail da compra e o da conta que o cliente disse', equipe: ', pelo e-mail da compra e o da conta' };

export const chaveDoLigamento = (pedidoId: string, contaId: string) => `${pedidoId}:${contaId}`;
/** Até quando um pedido que começou em `inicio` dá direito aos códigos (null = sem prazo). */
export const prazoDoPedido = (d: Readonly<DadosDosEmails>, inicio: number) => (d.regras.dias ? inicio + d.regras.dias * 86_400_000 : null);

/** Liga o pedido de um cliente a uma conta, depois de conferir o pedido na loja. */
export async function ligarPedido(guild: Guild, por: string, o: PedidoParaLigar): Promise<{ vinculo: Vinculo } | { erro: string }> {
	const pedidoId = o.pedidoId.trim();
	if (!/^ord_[A-Za-z0-9]{1,64}$/.test(pedidoId)) return { erro: 'o ID do pedido começa com ord_ e tem só letras e números' };
	if (!lojaConfigurada()) return { erro: comoConectarALoja() };
	const recusa = await recusaDoPedido({ pedidoId, clienteId: o.clienteId, confirmadoPelaEquipe: o.confirmado, ...(o.como === 'equipe' ? { porEmails: true } : {}) });
	if (recusa) return { erro: `não liguei: ${recusa.replace('o seu pedido', 'o pedido').replace('à sua conta do Discord', 'ao Discord deste cliente (use os e-mails)')}` };
	// Daqui para baixo não há espera: a conta e o limite são os de agora
	const d = verEmails(guild.id);
	const achada = acharConta(d, o.contaId);
	if (!d || !achada) return { erro: 'essa conta foi removida' };
	if (d.vinculos.some((v) => v.pedidoId === pedidoId && v.clienteId !== o.clienteId && vinculoVale(v))) return { erro: 'esse pedido já está ligado a outro cliente' };
	const agora = Date.now();
	const vinculo: Vinculo = {
		id: novoId(),
		caixaId: achada.caixa.id,
		contaId: o.contaId,
		clienteId: o.clienteId,
		pedidoId,
		confirmadoPelaEquipe: o.confirmado,
		...(o.como === 'equipe' ? { porEmails: true as const } : {}),
		criadoPor: por,
		criadoEm: agora,
		...(o.desde ? { desde: o.desde } : {}),
		venceEm: prazoDoPedido(d, (o.contaODesde && o.desde) || agora),
	};
	const servico = nomeDoServico(d, achada.conta.servicoId);
	mudarEmails(guild.id, (x) => {
		// O mesmo pedido na mesma conta: renova o prazo. Os vencidos saem quando a lista enche
		x.vinculos = x.vinculos.filter((v) => !(v.pedidoId === pedidoId && v.contaId === o.contaId));
		if (x.vinculos.length >= MAX_VINCULOS) x.vinculos = x.vinculos.filter((v) => vinculoVale(v, agora)).slice(-(MAX_VINCULOS - 1));
		x.vinculos.push(vinculo);
		x.desligados = (x.desligados ?? []).filter((k) => k !== chaveDoLigamento(pedidoId, o.contaId));
		auditar(x, por, `Ligou o pedido ${pedidoId} de ${o.clienteId} à conta ${servico} (${achada.conta.endereco})${o.como ? PROVA[o.como] : ''}`);
	});
	void registrarEvento(guild, 'emails.vinculo', { cor: COR_DO_LOG.bom, por, linhas: [['O que mudou', 'pedido ligado'], ['Cliente', `<@${o.clienteId}>`], ['Pedido', `\`${pedidoId}\``], ['Conta', escrito(servico, 40)]] });
	return { vinculo };
}

export function desligarPedido(guild: Guild, por: string, id: string): boolean {
	const v = verEmails(guild.id)?.vinculos.find((x) => x.id === id);
	if (!v) return false;
	const { clienteId, pedidoId, contaId } = v;
	mudarEmails(guild.id, (x) => {
		x.vinculos = x.vinculos.filter((k) => k.id !== id);
		x.desligados = [...(x.desligados ?? []), chaveDoLigamento(pedidoId, contaId)].slice(-500);
		auditar(x, por, `Desligou o pedido ${pedidoId} de ${clienteId}`);
	});
	void registrarEvento(guild, 'emails.vinculo', { cor: COR_DO_LOG.atencao, por, linhas: [['O que mudou', 'pedido desligado'], ['Cliente', `<@${clienteId}>`], ['Pedido', `\`${pedidoId}\``]] });
	return true;
}
