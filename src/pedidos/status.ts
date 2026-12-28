import type { Guild, GuildMember } from 'discord.js';
import { ehEntregador } from '../entregues/equipe';
import { cartoesMudaram } from '../entregues/registro';
import { escrito, registrarEvento } from '../logs/registrar';
import { ehSuporte, podeUsar } from '../permissoes';
import { podePagar } from '../premios/pagamentos';
import { assumirTicket, ehDaEquipe } from '../tickets/atendimento';
import { acharOpcao, acharPainel, verTickets, type DadosTickets } from '../tickets/dados';
import { explicarErro } from '../util/validacao';
import { api, type ConexaoDaLoja } from './api';
import { registrarEntregue } from './central';
import { guardarPedido, lerGuardado, pedidoDoTicket, premiosCuidam } from './dados';
import { ehConclusao, ehPremio, proximosStatus, type Categoria, type Pedido } from './evento';
import { atualizarCartao } from './ticket';

/**
 * Mudar o status de um pedido na loja. Ela confia em quem o bot diz que é o atendente, então o cargo é conferido aqui antes de
 * cada chamada. Nada se conclui sozinho.
 */

export const SEM_O_CARGO = 'você não tem o cargo para mexer nesse pedido';

/** Os entregadores da Central entregam tudo. Fora eles, Robux e Gamepass são da equipe; prêmio, só de quem cuida dos pagamentos. */
export function podeMexer(member: GuildMember, categoria: Categoria, canalId: string | null): boolean {
	if (ehEntregador(member)) return true;
	if (ehPremio(categoria)) return podePagar(member);
	if (podeUsar(member, 'pedidos') || ehSuporte(member)) return true;
	if (categoria !== 'gamepass' || !canalId || !pedidoDoTicket(canalId)) return false;
	const d = verTickets(member.guild.id) as DadosTickets | undefined;
	const t = d?.abertos[canalId];
	return !!t && ehDaEquipe(member, acharOpcao(acharPainel(d!, t.painelId), t.opcaoId));
}

/** O pedido como está agora na loja, pelo número ou pelo ID dela. */
export const daLoja = async (c: ConexaoDaLoja, numero: string): Promise<Pedido | null> => (await api.pedido(c, numero)).find((p) => p.numero === numero || p.idLoja === numero) ?? null;

/** Dois cliques juntos no mesmo pedido: só o primeiro vale. */
export const OCUPADO = 'alguém está mudando esse pedido agora mesmo';
const mudando = new Set<string>();
export type Mudou = { pedido: Pedido; mudou: boolean } | { motivo: string };
export interface Conclusao {
	comprovante?: string;
	nota?: string;
}

/** Guarda a versão nova e põe em dia o que mostra o pedido. */
async function guardar(guild: Guild, p: Pedido): Promise<Pedido> {
	guardarPedido(p);
	cartoesMudaram(guild.id, p.numero);
	// O pedido já mudou na loja: se só o cartão ficou para trás, ele continua marcado como velho e o relógio tenta de novo
	await atualizarCartao(guild, p).catch((e) => console.warn(`Pedidos da loja: o cartão do pedido ${p.numero} fica para a próxima volta: ${explicarErro(e)}`));
	return p;
}

/**
 * A mudança, já com a permissão conferida (`pode`). Devolve o pedido como ficou, com `mudou` falso se ele já tinha saído desse
 * passo; ou o motivo de não mudar. Lança se a loja não respondeu.
 */
export async function mudarNaLoja(guild: Guild, c: ConexaoDaLoja, numero: string, para: string, quem: { id: string; nome: string }, o: Conclusao, pode: (p: Pedido) => string | null): Promise<Mudou> {
	if (mudando.has(numero)) return { motivo: OCUPADO };
	mudando.add(numero);
	try {
		// A categoria e o status vêm da loja, na hora: o botão pode ser velho
		const antes = await daLoja(c, numero);
		if (!antes) return { motivo: 'a loja não encontrou esse pedido' };
		const motivo = pode(antes) ?? (premiosCuidam(antes.categoria) ? 'o módulo Prêmios está ligado e cuida deste prêmio: mude o status por lá' : null);
		if (motivo) return { motivo };
		if (!proximosStatus(antes).includes(para)) return { pedido: await guardar(guild, antes), mudou: false };
		const depois = (await api.status(c, numero, para, { id: quem.id, nome: quem.nome.slice(0, 80) }, o)) ?? (await daLoja(c, numero)) ?? antes;
		void registrarEvento(guild, 'pedidos.status', { por: quem.id, linhas: [['Pedido', `#${numero}`], ['Antes', escrito(antes.statusTexto, 100)], ['Agora', escrito(depois.statusTexto, 100)], ['Comprovante', o.comprovante ? escrito(o.comprovante, 300) : null]] });
		if (para === 'em_atendimento') {
			const ticket = lerGuardado(numero)?.ticket?.canalId;
			if (ticket) await assumirTicket(guild, ticket, quem.id).catch((e) => console.warn(`Pedidos da loja: não assumi o ticket do pedido ${numero}: ${explicarErro(e)}`));
		}
		return { pedido: await guardar(guild, depois), mudou: true };
	} finally {
		mudando.delete(numero);
	}
}

/** Muda o status em nome de alguém, com o cargo conferido (o Kiro também usa). O que ficar entregue vai para a Central de entregas. */
export async function aplicarStatus(member: GuildMember, c: ConexaoDaLoja, numero: string, para: string, canalId: string | null, o: Conclusao = {}): Promise<Mudou> {
	const quem = { id: member.id, nome: member.displayName };
	const r = await mudarNaLoja(member.guild, c, numero, para, quem, o, (p) => (podeMexer(member, p.categoria, canalId) ? null : SEM_O_CARGO));
	if ('mudou' in r && r.mudou && ehConclusao(para)) {
		await registrarEntregue(member.guild, r.pedido, { quem, comprovante: o.comprovante, nota: o.nota }).catch((e) => console.error(`📦 Central de entregas: não registrei a entrega do pedido ${numero}: ${explicarErro(e)}`));
	}
	return r;
}
