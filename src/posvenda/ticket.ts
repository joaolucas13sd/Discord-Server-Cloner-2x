import type { Guild, GuildMember } from 'discord.js';
import { identifica } from '../identificacao/dados';
import { iniciarIdentificacao } from '../identificacao/fluxo';
import { abrirTicket, problemaParaAbrir } from '../tickets/atendimento';
import { acharOpcao, acharPainel, verTickets, type DadosTickets, type OpcaoDeTicket, type PainelDeTicket } from '../tickets/dados';
import { lerEntregas } from './dados';

/** O botão Atendimento da entrega: abre um ticket de verdade, já com o pedido escrito, no assunto que a equipe escolheu. */

interface Assunto {
	painel: PainelDeTicket;
	opcao: OpcaoDeTicket;
}
/** Os assuntos que servem (o de Gamepass pede outro caminho). */
export function assuntosDoAtendimento(guild: Guild): Assunto[] {
	const d = verTickets(guild.id) as DadosTickets | undefined;
	return (d?.paineis ?? []).flatMap((painel) => painel.opcoes.filter((o) => !o.gamepass).map((opcao) => ({ painel, opcao })));
}
export function opcaoDoAtendimento(guild: Guild): Assunto | null {
	const todos = assuntosDoAtendimento(guild);
	const { ticket } = lerEntregas(guild.id);
	if (ticket) {
		const d = verTickets(guild.id) as DadosTickets | undefined;
		const painel = d && acharPainel(d, ticket.painelId);
		const opcao = acharOpcao(painel, ticket.opcaoId);
		if (painel && opcao && !opcao.gamepass) return { painel, opcao };
	}
	// Sem escolha: de preferência o assunto que já trata de compras
	return todos.find((x) => x.opcao.compras) ?? todos[0] ?? null;
}

/** Abre o ticket do pedido e devolve o link do canal, ou por que não deu. */
export async function abrirAtendimento(membro: GuildMember, pedido: { id: string; nome: string }): Promise<{ link: string } | { erro: string }> {
	const { guild } = membro;
	const assunto = opcaoDoAtendimento(guild);
	if (!assunto) return { erro: 'o atendimento não está disponível agora' };
	const problema = problemaParaAbrir(guild, membro.id);
	if (problema) return { erro: problema };
	const r = await abrirTicket(membro, assunto.painel.id, assunto.opcao.id, [{ pergunta: 'Pedido', resposta: `${pedido.nome.slice(0, 150)} (${pedido.id})` }]);
	if ('erro' in r) return r;
	if (identifica(guild.id, assunto.opcao)) void iniciarIdentificacao(guild, r.canal.id, null);
	return { link: `https://discord.com/channels/${guild.id}/${r.canal.id}` };
}
