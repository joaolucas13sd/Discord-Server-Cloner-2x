import { ButtonStyle, MessageFlags, type ButtonInteraction, type Client, type Guild } from 'discord.js';
import { icone } from '../../emojis';
import { escrito } from '../../logs/registrar';
import { servidorPronto } from '../../util/discord';
import { mandarNaDm } from '../../util/membros';
import { bom, ruim, segundos } from '../../util/texto';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, botaoLink, container, linha, maiuscula, painel, separador, texto, type Interacao, type Painel } from '../../util/ui';
import { problemaDoBanco } from '../banco';
import { contaDe } from '../contas';
import { estaLigado } from '../dados';
import { ID_AUTDM, ID_VERIF } from '../ids';
import { paginaDeContingencia } from '../site';
import { nomeDoPrincipal, principalNoAr, registrar } from './comum';
import { autorizacaoDe, estaAutorizada, estaBanida, guardarResposta, incidenteAberto, lerReserva, migracaoAberta, migracaoDe, type Autorizacao, type Resposta } from './dados';
import { comprovante, linkDoConvite, respostaDoConvite } from './mensagens';
import { aoAutorizar, aoRevogar, conviteParaQuemPediu, type Pedido } from './motor';

/**
 * A autorização para receber o convite do servidor reserva: individual, dada pela própria conta do Discord, com data, e
 * desfeita com um clique. Dizer não não muda mais nada para a pessoa. Autorizar não coloca ninguém em servidor nenhum: só
 * permite que eu mande o convite, e quem entra é ela.
 */

export interface Resultado {
	resposta: Resposta;
	/** Já era essa a resposta: nada mudou. */
	igual: boolean;
}
/** Guarda a resposta da pessoa. Só quem confirmou a conta pode responder (null = não confirmou). */
export function responderAutorizacao(client: Client<true>, principal: string, pessoa: string, sim: boolean, { origem = 'discord', por = null }: { origem?: Autorizacao['origem']; por?: string | null } = {}): Resultado | null {
	const conta = contaDe(principal, pessoa);
	if (!conta || conta.situacao === 'desvinculada') return null;
	const antes = autorizacaoDe(principal, pessoa)?.resposta;
	if (sim ? antes === 'aceita' : antes === 'recusada' || antes === 'revogada') {
		// Autorizada, mas fora da fila de uma migração que começou agora
		if (sim) aoAutorizar(principal, pessoa);
		return { resposta: antes!, igual: true };
	}
	const resposta = guardarResposta(principal, pessoa, sim, { origem, por });
	if (sim) aoAutorizar(principal, pessoa);
	else if (resposta === 'revogada') aoRevogar(client, principal, pessoa);
	registrar(client, principal, sim ? 'autorizou' : resposta === 'revogada' ? 'revogou' : 'recusou', { pessoa, por, detalhe: sim ? `autorizou o convite do servidor reserva${origem === 'pagina' ? ' (na página de contingência)' : ''}` : resposta === 'revogada' ? 'revogou a autorização do convite' : 'não autorizou o convite do servidor reserva' });
	return { resposta, igual: false };
}

/** A conta foi desvinculada: a autorização cai junto. Chamado depois que a conta já mudou. */
export function aoDesvincular(guild: Guild, pessoa: string, por: string) {
	if (autorizacaoDe(guild.id, pessoa)?.resposta !== 'aceita') return;
	guardarResposta(guild.id, pessoa, false, { por: por === pessoa ? null : por });
	aoRevogar(guild.client, guild.id, pessoa);
	registrar(guild.client, guild.id, 'revogou', { pessoa, por, detalhe: 'a conta foi desvinculada, e a autorização do convite deixou de valer' });
}

// ---------- No servidor ----------

/** Esta parte aparece para a pessoa? Quem já respondeu sempre pode ver e mudar a resposta. */
export const mostrarAutorizacao = (guildId: string, pessoa: string): boolean => lerReserva(guildId).pedir || !!autorizacaoDe(guildId, pessoa);

const SITUACAO: Record<Resposta, (a: Autorizacao) => string> = {
	aceita: (a) => `você autorizou em <t:${segundos(a.aceita_em ?? a.em)}:D>`,
	recusada: () => 'você preferiu não autorizar',
	revogada: (a) => `você revogou em <t:${segundos(a.em)}:D>`,
};
/** A linha e o botão da tela da conta (null = não aparece). */
export function autorizacaoNaConta(guildId: string, pessoa: string) {
	if (!mostrarAutorizacao(guildId, pessoa)) return null;
	const a = autorizacaoDe(guildId, pessoa);
	return { linha: `${icone('escudo')} **Servidor reserva** · ${a ? SITUACAO[a.resposta](a) : 'você ainda não respondeu'}`, botao: botaoDaAutorizacao() };
}
export const botaoDaAutorizacao = () => botao(ID_VERIF.reserva, 'Servidor reserva', { emoji: icone('escudo') });

/** Para a equipe, na ficha da pessoa. */
export function autorizacaoParaAEquipe(guildId: string, pessoa: string): string {
	const a = autorizacaoDe(guildId, pessoa);
	const como = `${a?.origem === 'pagina' ? ', na página de contingência' : ''}${estaBanida(guildId, pessoa) ? ', mas foi banida do servidor e fica sem o convite' : ''}`;
	return `${icone('escudo')} **Convite do servidor reserva** · ${!a ? 'ainda não respondeu' : a.resposta === 'aceita' ? `autorizou em <t:${segundos(a.aceita_em ?? a.em)}:f>${como}` : a.resposta === 'revogada' ? `revogou em <t:${segundos(a.em)}:f>${a.por ? ` (por <@${a.por}>)` : ''}` : `não autorizou, em <t:${segundos(a.em)}:f>`}`;
}

function telaDaAutorizacao(guild: Guild, pessoa: string, aviso?: string): Painel {
	const conta = contaDe(guild.id, pessoa);
	const nome = escrito(guild.name, 60);
	const topo = `## ${icone('escudo')} Convite do servidor reserva`;
	if (!conta || conta.situacao === 'desvinculada')
		return painel(
			container([texto(`${topo}\nPrimeiro confirme a sua conta: a autorização fica ligada à sua conta do Discord, e a mais ninguém.`)]),
			linha(botao(ID_VERIF.comecar, 'Verificar minha conta', { estilo: ButtonStyle.Success, emoji: icone('verificado'), desativado: !estaLigado(guild.id) })),
		);
	const c = lerReserva(guild.id);
	const a = autorizacaoDe(guild.id, pessoa);
	const sim = a?.resposta === 'aceita';
	return painel(
		container([
			texto([topo, ...(aviso ? [aviso] : []), `Se ${nome} cair, for invadido ou precisar ser trocado, a loja continua em um servidor reserva. Com a sua autorização, eu te mando o convite para ele.`].join('\n')),
			separador(),
			texto(
				[
					'### O que você autoriza',
					`${icone('email')} Receber na sua DM o convite do servidor reserva, **só** se houver uma emergência como essas.`,
					`${icone('verificado')} Quando você entrar lá, a sua verificação daqui já vale.`,
					'### O que não acontece',
					`${icone('proibido')} Ninguém entra no servidor por você: eu mando o convite, e só você decide entrar.`,
					`${icone('proibido')} Não uso a sua conta, e não mando propaganda por aqui.`,
				].join('\n'),
			),
			...(c.nota ? [texto(`${icone('info')} **A loja diz:** ${escrito(c.nota, 500)}`)] : []),
			separador(),
			texto(`${icone(sim ? 'sucesso' : 'info')} ${a ? maiuscula(SITUACAO[a.resposta](a)) : 'Você ainda não respondeu'}.\n-# Não autorizar não muda nada: você continua usando o servidor normalmente. E dá para mudar de ideia quando quiser.`),
		]),
		linha(
			...(sim ? [botao(ID_VERIF.reservaNao, 'Revogar autorização', { estilo: ButtonStyle.Danger, emoji: icone('sem_link') })] : [botao(ID_VERIF.reservaSim, 'Autorizar', { estilo: ButtonStyle.Success, emoji: icone('sucesso'), desativado: !c.pedir }), ...(a ? [] : [botao(ID_VERIF.reservaNao, 'Não autorizar', { emoji: icone('fechar') })])]),
			botao(ID_VERIF.conta, 'Minha conta', { emoji: icone('usuario') }),
		),
	);
}

/** Também serve de teste: se a DM está fechada agora, o convite não chegaria numa emergência. */
async function mandarComprovante(client: Client<true>, principal: string, pessoa: string): Promise<'ok' | 'fechada' | 'falhou'> {
	const a = autorizacaoDe(principal, pessoa);
	return mandarNaDm(client, pessoa, comprovante({ principalId: principal, servidor: nomeDoPrincipal(client, principal), em: a?.aceita_em ?? Date.now(), pagina: lerReserva(principal).pagina ? paginaDeContingencia() : null }));
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	const { reserva, reservaSim, reservaNao } = ID_VERIF;
	if (!i.isButton() || ![reserva, reservaSim, reservaNao].includes(i.customId as typeof reserva)) return false;
	const { guild, user } = i;
	if (problemaDoBanco()) {
		await i.reply({ ...painel(container([texto(ruim('não consigo ver a sua conta agora. Tente mais tarde'))])), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	if (i.customId === reserva) {
		const p = telaDaAutorizacao(guild, user.id);
		await (i.message.flags.has(MessageFlags.Ephemeral) ? i.update({ ...p, flags: FLAGS_PAINEL }) : i.reply({ ...p, flags: FLAGS_PAINEL_NOVO }));
		return true;
	}
	await i.deferUpdate();
	const sim = i.customId === reservaSim;
	// O botão de uma tela antiga: a equipe parou de pedir, e ninguém autoriza algo que não está mais explicado
	const r = sim && !lerReserva(guild.id).pedir ? null : responderAutorizacao(i.client, guild.id, user.id, sim);
	let aviso: string;
	if (!r) aviso = ruim('não registrei: a loja não está pedindo essa autorização agora');
	else if (!sim) aviso = bom(r.resposta === 'revogada' ? 'Autorização revogada: não te mando mais o convite.' : 'Tudo bem, não te mando nada. Anotei a sua resposta.');
	else {
		const dm = r.igual ? 'ok' : await mandarComprovante(i.client, guild.id, user.id);
		aviso = dm === 'ok' ? bom(r.igual ? 'Você já tinha autorizado.' : 'Autorizado! Mandei um comprovante na sua DM.') : `${bom('Autorizado, e guardado.')}\n${ruim(dm === 'fechada' ? 'mas a sua DM está fechada para mim, e o convite não chegaria. Abra em Configurações de privacidade do servidor → Mensagens diretas' : 'não consegui te mandar o comprovante agora, mas a autorização vale')}`;
	}
	await i.editReply({ ...telaDaAutorizacao(guild, user.id, aviso), flags: FLAGS_PAINEL });
	return true;
}

// ---------- Na DM ----------

/** O que responder a quem pediu o convite. */
export function explicarPedido(client: Client, principal: string, r: Pedido): string {
	if ('convite' in r) return respostaDoConvite(r);
	switch (r.recusa) {
		case 'ja_esta':
			return bom('Você já está no servidor reserva.');
		case 'banida':
			return ruim(`esta conta foi banida de **${escrito(nomeDoPrincipal(client, principal), 80)}**, e por isso não recebe o convite do servidor reserva. Se foi engano, fale com a loja pelo site`);
		case 'enviando':
			return `${icone('ampulheta')} O seu convite já está a caminho: espere alguns segundos.`;
		case 'espere':
			return `${icone('ampulheta')} Espere um minuto antes de pedir outro convite.`;
		case 'pausada':
			return `${icone('pausar')} A equipe pausou a mudança por um momento. Tente de novo mais tarde.`;
		case 'falhou':
			return ruim('não consegui criar o seu convite agora, e já avisei a equipe. Tente de novo daqui a alguns minutos');
		default:
			return principalNoAr(client, principal) && !incidenteAberto(principal)
				? `${icone('info')} **${escrito(nomeDoPrincipal(client, principal), 80)}** está funcionando normalmente: você não precisa de convite nenhum.`
				: `${icone('info')} O servidor principal está fora do ar, e a equipe ainda não começou a mudança. Quando ela começar, eu te mando o convite por aqui.`;
	}
}

const ID = /^\d{1,22}$/;
/** Os botões que ficam na DM. Funcionam mesmo que a pessoa não tenha mais nenhum servidor em comum comigo. */
export async function tratarDm(i: ButtonInteraction): Promise<void> {
	const [, , alvo = ''] = i.customId.split(':');
	const acao = i.customId.split(':').slice(0, 2).join(':');
	await (acao === ID_AUTDM.revogarSim ? i.deferUpdate() : i.deferReply({ flags: MessageFlags.Ephemeral }));
	const responder = (t: string, ...linhas: ReturnType<typeof linha>[]) => i.editReply({ ...painel(container([texto(t)]), ...linhas), flags: FLAGS_PAINEL });
	const client = i.client;
	const pessoa = i.user.id;
	if (problemaDoBanco() || !ID.test(alvo)) return void (await responder(ruim('não consigo ver a sua autorização agora. Tente mais tarde')));
	const principal = acao === ID_AUTDM.novo ? migracaoDe(Number(alvo))?.guild : alvo;
	const a = principal ? autorizacaoDe(principal, pessoa) : null;
	if (!principal || !a) return void (await responder(ruim('não encontrei a sua autorização: ela pode ter sido apagada junto com a sua conta')));
	const nome = escrito(nomeDoPrincipal(client, principal), 80);
	switch (acao) {
		case ID_AUTDM.novo:
		case ID_AUTDM.preciso: {
			if (!estaAutorizada(principal, pessoa) && !estaBanida(principal, pessoa)) return void (await responder(ruim('você revogou esta autorização, e por isso não mando mais o convite. Se mudou de ideia, autorize de novo no botão do painel de verificação, no servidor')));
			const r = await conviteParaQuemPediu(client, principal, pessoa);
			await responder(explicarPedido(client, principal, r), ...('convite' in r ? [linha(botaoLink('Entrar no servidor', linkDoConvite(r.convite.codigo), icone('entrada')))] : []));
			break;
		}
		case ID_AUTDM.revogar:
			if (a.resposta !== 'aceita') return void (await responder(`${icone('info')} Esta autorização já não vale. Você não recebe mais nada de **${nome}** por aqui.`));
			await responder(
				`## ${icone('sem_link')} Revogar a autorização?\nEu não te mando mais o convite do servidor reserva de **${nome}**${migracaoAberta(principal) ? ', e o que você recebeu deixa de valer' : ''}. O resto da sua conta não muda.`,
				linha(botao(`${ID_AUTDM.revogarSim}:${principal}`, 'Sim, revogar', { estilo: ButtonStyle.Danger, emoji: icone('sem_link') })),
			);
			break;
		case ID_AUTDM.revogarSim: {
			const r = responderAutorizacao(client, principal, pessoa, false);
			await responder(r ? bom(`Autorização revogada. ${servidorPronto(client, principal) ? 'Se mudar de ideia, toque no botão do painel de verificação, no servidor.' : ''}`.trim()) : ruim('esta autorização já não valia'));
			break;
		}
	}
}
