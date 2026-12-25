import type { Guild, GuildMember } from 'discord.js';
import { identifica } from '../identificacao/dados';
import { iniciarIdentificacao } from '../identificacao/fluxo';
import { abrirTicket, problemaParaAbrir } from '../tickets/atendimento';
import { verTickets, type DadosTickets, type OpcaoDeTicket, type PainelDeTicket, type Ticket } from '../tickets/dados';
import { lerEntregas } from './dados';

/** Os botões das DMs que abrem um ticket de verdade, já com o motivo escrito, no assunto que a equipe escolheu. */

interface Assunto {
	painel: PainelDeTicket;
	opcao: OpcaoDeTicket;
}
/** Os assuntos que servem (o de Gamepass pede outro caminho). */
export function assuntosDoAtendimento(guild: Guild): Assunto[] {
	const d = verTickets(guild.id) as DadosTickets | undefined;
	return (d?.paineis ?? []).flatMap((painel) => painel.opcoes.filter((o) => !o.gamepass).map((opcao) => ({ painel, opcao })));
}
/** O assunto escolhido; sem escolha (ou se ele sumiu), o que combina com `preferir`, o que trata de compras ou o primeiro. */
export function escolherAssunto(guild: Guild, ticket: { painelId: string; opcaoId: string } | null, preferir?: RegExp): Assunto | null {
	const todos = assuntosDoAtendimento(guild);
	const certo = ticket && todos.find((x) => x.painel.id === ticket.painelId && x.opcao.id === ticket.opcaoId);
	return certo || (preferir && todos.find((x) => preferir.test(x.opcao.nome))) || (todos.find((x) => x.opcao.compras) ?? todos[0] ?? null);
}
export const opcaoDoAtendimento = (guild: Guild) => escolherAssunto(guild, lerEntregas(guild.id).ticket);

/** Abre um ticket já com as respostas escritas e devolve o link do canal, ou por que não deu. */
export async function abrirComRespostas(membro: GuildMember, assunto: Assunto | null, respostas: Ticket['respostas']): Promise<{ link: string } | { erro: string }> {
	const { guild } = membro;
	if (!assunto) return { erro: 'o atendimento não está disponível agora' };
	const problema = problemaParaAbrir(guild, membro.id);
	if (problema) return { erro: problema };
	const r = await abrirTicket(membro, assunto.painel.id, assunto.opcao.id, respostas);
	if ('erro' in r) return r;
	if (identifica(guild.id, assunto.opcao)) void iniciarIdentificacao(guild, r.canal.id, null);
	return { link: `https://discord.com/channels/${guild.id}/${r.canal.id}` };
}

/** O botão da entrega: abre o ticket do pedido. */
export const abrirAtendimento = (membro: GuildMember, pedido: { id: string; nome: string }) =>
	abrirComRespostas(membro, opcaoDoAtendimento(membro.guild), [{ pergunta: 'Pedido', resposta: `${pedido.nome.slice(0, 150)} (${pedido.id})` }]);
