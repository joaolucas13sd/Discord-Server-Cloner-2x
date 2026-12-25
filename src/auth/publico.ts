import { ButtonStyle, InteractionContextType, MessageFlags, SlashCommandBuilder, type ButtonInteraction, type ChatInputCommandInteraction, type Guild, type User } from 'discord.js';
import { buscarFicha } from '../clientes/api';
import { integracaoAqui, lerIntegracao } from '../clientes/dados';
import { icone } from '../emojis';
import { escrito } from '../logs/registrar';
import { podeUsar, type Funcao } from '../permissoes';
import { bom, ruim, segundos } from '../util/texto';
import { COR_ATENCAO, FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, botaoLink, container, linha, painel, painelConfirmar, separador, texto, type Interacao, type Painel } from '../util/ui';
import { desvincular, faltaNoLogin } from './acoes';
import { problemaDoBanco } from './banco';
import { acertarCargos } from './cargos';
import { contaDe, type Conta } from './contas';
import { estaLigado, lerConfig, preencher } from './dados';
import { ID_VERIF } from './ids';
import { autorizacaoNaConta, botaoDaAutorizacao } from './migracao/autorizacao';
import { estaPedindo } from './migracao/dados';
import { abrirSessao, aoTerminar, desenharCom, mensagemDeCerto, type Desfecho } from './sessoes';

/** O que qualquer pessoa usa: o botão do painel de verificação, a própria conta e o /verificar. Só ela vê as respostas. */

const VERDE = 0x57f287;
const DIA = 24 * 60 * 60_000;
/** Perto de vencer, a tela da conta oferece renovar. */
const PERTO_DE_VENCER = 7 * DIA;
export const pertoDeVencer = (c: Conta | null): boolean => c?.situacao === 'ativa' && c.vale_ate !== null && c.vale_ate - Date.now() < PERTO_DE_VENCER;

/** O fim de um login, no Discord. */
desenharCom((d: Desfecho, guild) =>
	painel(
		container([texto(`## ${icone(d.certo ? 'verificado' : 'aviso')} ${d.titulo}\n${d.texto}`)], d.certo ? VERDE : COR_ATENCAO),
		...(d.certo || d.deNovo
			? [
					linha(
						...(d.deNovo ? [botao(ID_VERIF.renovar, 'Gerar outro link', { estilo: ButtonStyle.Primary, emoji: icone('repetir') })] : []),
						...(d.certo ? [botao(ID_VERIF.conta, 'Minha conta', { emoji: icone('usuario') }), ...(guild && estaPedindo(guild.id) ? [botaoDaAutorizacao()] : [])] : []),
					),
				]
			: []),
	),
);

const recado = (t: string, cor: number | null = null): Painel => painel(container([texto(t)], cor));

const painelDoLogin = (link: string, ate: number): Painel =>
	painel(
		container([
			texto(
				[
					`## ${icone('link')} Entre com o Discord`,
					'1. Toque em **Entrar com o Discord** e autorize na página do Discord.',
					'2. Volte para cá: esta mensagem muda sozinha quando terminar.',
					`-# O link é só seu e vale até <t:${segundos(ate)}:t>. Só vejo o seu nome e o seu ID: nada de senha, e-mail ou mensagens.`,
				].join('\n'),
			),
			separador(),
			linha(botaoLink('Entrar com o Discord', link, icone('verificado'))),
		]),
	);

/** A pessoa toca no botão: quem já está verificado não faz o login de novo, a menos que queira renovar. */
async function comecar(i: ButtonInteraction<'cached'>, renovar: boolean) {
	const { guild, user } = i;
	const naPrivada = i.message.flags.has(MessageFlags.Ephemeral);
	const responder = (p: Painel) => (i.deferred || i.replied ? i.editReply({ ...p, flags: FLAGS_PAINEL }) : naPrivada ? i.update({ ...p, flags: FLAGS_PAINEL }) : i.reply({ ...p, flags: FLAGS_PAINEL_NOVO }));
	if (!estaLigado(guild.id)) return responder(recado(`${icone('pausar')} A verificação está desligada agora.`));
	if (!problemaDoBanco() && !renovar && contaDe(guild.id, user.id)?.situacao === 'ativa') {
		await (naPrivada ? i.deferUpdate() : i.deferReply({ flags: MessageFlags.Ephemeral }));
		const a = await acertarCargos(guild, user.id, { membro: i.member });
		return responder(await painelDaConta(guild, user, a.falhas.length || a.dados.length || a.tirados.length ? mensagemDeCerto(guild, { id: user.id, nome: user.username, apelido: user.globalName }, a).texto : bom('Você já está verificado.')));
	}
	const s = abrirSessao(guild, user.id, i.channelId);
	if ('recusa' in s) {
		if (s.recusa === 'conferindo') return responder(recado(`${icone('ampulheta')} Já estou conferindo o seu login. Espere alguns segundos.`));
		if (s.recusa === 'muitas') return responder(recado(ruim(`você pediu muitos links seguidos. Tente de novo <t:${segundos(s.ate)}:R>`), COR_ATENCAO));
		const falta = podeUsar(i.member, 'auth', i.memberPermissions) ? faltaNoLogin(i.client.user.id) : [];
		return responder(recado([ruim('a verificação está fora do ar agora. Não é nada com a sua conta: tente mais tarde'), ...falta.map((f) => `-# ${icone('coroa')} Só a equipe vê isto. Falta ${f}.`)].join('\n'), COR_ATENCAO));
	}
	await responder(painelDoLogin(s.link, s.ate));
	aoTerminar(s.id, (p) => i.editReply({ ...p, flags: FLAGS_PAINEL }));
}

/** A conta dela no site da loja (a ligação feita pelo próprio site). null = esta parte não aparece. */
export async function contaNoSite(guild: Guild, pessoa: string): Promise<{ texto: string; conectar: boolean } | null> {
	if (!integracaoAqui(guild.id)) return null;
	try {
		const { cliente } = await buscarFicha(guild, pessoa);
		return cliente ? { texto: `conectada${cliente.conectadoEm ? ` desde <t:${segundos(cliente.conectadoEm)}:D>` : ''}`, conectar: false } : { texto: 'ainda não conectada', conectar: true };
	} catch {
		return { texto: 'não consegui ver agora', conectar: false };
	}
}

const SITUACAO: Record<Conta['situacao'], string> = { ativa: 'verificada', expirada: 'a verificação venceu', desvinculada: 'desvinculada' };

export async function painelDaConta(guild: Guild, pessoa: User, aviso?: string): Promise<Painel> {
	const c = problemaDoBanco() ? null : contaDe(guild.id, pessoa.id);
	const cargos = lerConfig(guild.id).dar.filter((id) => guild.roles.cache.has(id));
	const site = await contaNoSite(guild, pessoa.id);
	const pagina = lerIntegracao().paginaDeConexao;
	const ativa = c?.situacao === 'ativa';
	const reserva = c && c.situacao !== 'desvinculada' ? autorizacaoNaConta(guild.id, pessoa.id) : null;
	const renovar = pertoDeVencer(c);
	return painel(
		container([
			texto([`## ${icone('usuario')} A sua conta em ${escrito(guild.name, 60)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(ativa ? 'verificado' : 'info')} **Situação** · ${c ? SITUACAO[c.situacao] : 'ainda não verificada'}`,
					...(c && c.situacao !== 'desvinculada' ? [`${icone('calendario')} **Última verificação** · <t:${segundos(c.ultima)}:f>`] : []),
					...(ativa && c.vale_ate !== null ? [`${icone('relogio')} **Vale até** · <t:${segundos(c.vale_ate)}:D> (<t:${segundos(c.vale_ate)}:R>)`] : []),
					...(ativa && cargos.length ? [`${icone('cargo')} **Cargos** · ${cargos.map((id) => `<@&${id}>`).join(' ')}`] : []),
					...(site ? [`${icone('globo')} **Conta do site** · ${site.texto}`] : []),
					...(reserva ? [reserva.linha] : []),
				].join('\n'),
			),
			texto('-# Do login do Discord eu guardo só o seu nome, o seu ID e quando você se verificou.'),
		]),
		linha(
			...(ativa ? (renovar ? [botao(ID_VERIF.renovar, 'Renovar', { estilo: ButtonStyle.Success, emoji: icone('repetir') })] : []) : [botao(ID_VERIF.comecar, c?.situacao === 'expirada' ? 'Verificar de novo' : 'Verificar minha conta', { estilo: ButtonStyle.Success, emoji: icone('verificado'), desativado: !estaLigado(guild.id) })]),
			...(reserva ? [reserva.botao] : []),
			...(site?.conectar && pagina ? [botaoLink('Conectar ao site', pagina, icone('link'))] : []),
			...(c && c.situacao !== 'desvinculada' ? [botao(ID_VERIF.sair, 'Desvincular', { emoji: icone('sem_link') })] : []),
		),
	);
}

// ---------- /verificar ----------

export const data = new SlashCommandBuilder().setName('verificar').setDescription('Verifica a sua conta do Discord neste servidor ou mostra como ela está').setContexts(InteractionContextType.Guild);
export const funcao: Funcao | null = null;

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	if (!estaLigado(i.guildId) && !(!problemaDoBanco() && contaDe(i.guildId, i.user.id))) return i.reply({ ...recado(`${icone('info')} Este servidor não usa a verificação.`), flags: FLAGS_PAINEL_NOVO });
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	return i.editReply({ ...(await painelDaConta(i.guild, i.user)), flags: FLAGS_PAINEL });
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('verif:') || !i.isButton()) return false;
	const { guild, user } = i;
	switch (i.customId) {
		case ID_VERIF.comecar:
			await comecar(i, false);
			break;
		case ID_VERIF.renovar:
			await comecar(i, true);
			break;
		case ID_VERIF.porque:
			await i.reply({ ...recado(`## ${icone('ajuda')} Por que verificar?\n${preencher(lerConfig(guild.id).aparencia.porque || 'A verificação protege o servidor de contas falsas.', { servidor: escrito(guild.name, 80) })}`.slice(0, 3900)), flags: FLAGS_PAINEL_NOVO });
			break;
		case ID_VERIF.conta:
			await i.deferUpdate();
			await i.editReply({ ...(await painelDaConta(guild, user)), flags: FLAGS_PAINEL });
			break;
		case ID_VERIF.sair:
			await i.update({
				...painelConfirmar({
					titulo: 'Desvincular a sua conta?',
					linhas: ['Você perde os cargos da verificação neste servidor, e pode se verificar de novo quando quiser.', 'As suas compras e a sua conta no site não mudam.'],
					sim: { id: ID_VERIF.sairSim, rotulo: 'Sim, desvincular', emoji: icone('sem_link') },
					nao: { id: ID_VERIF.conta },
					emoji: icone('sem_link'),
					emojiVoltar: icone('voltar'),
				}),
				flags: FLAGS_PAINEL,
			});
			break;
		case ID_VERIF.sairSim: {
			await i.deferUpdate();
			const a = problemaDoBanco() ? null : await desvincular(guild, user.id, user.id);
			await i.editReply({ ...(await painelDaConta(guild, user, a ? bom('Conta desvinculada.') : ruim('a sua conta não estava vinculada'))), flags: FLAGS_PAINEL });
			break;
		}
		default:
			return false;
	}
	return true;
}
