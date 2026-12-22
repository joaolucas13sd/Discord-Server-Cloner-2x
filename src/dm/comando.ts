import {
	ButtonStyle,
	CheckboxBuilder,
	InteractionContextType,
	MessageFlags,
	ModalBuilder,
	SectionBuilder,
	SlashCommandBuilder,
	ThumbnailBuilder,
	UserSelectMenuBuilder,
	escapeMarkdown,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type Guild,
	type GuildMember,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction,
	type User,
} from 'discord.js';
import { LIMITE_TEXTO_V2, blocosDeTexto } from '../anuncio/mensagem';
import { icone, trocarAtalhos } from '../emojis';
import { escrito, registrarEvento } from '../logs/registrar';
import { botaoPainel } from '../painel/ids';
import type { Funcao } from '../permissoes';
import { buscarMembro } from '../util/membros';
import {
	FLAGS_PAINEL,
	FLAGS_PAINEL_NOVO,
	botao,
	campo,
	container,
	linha,
	painel,
	rotulo,
	separador,
	texto,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { ErroDeUsuario, explicarErro } from '../util/validacao';

export const data = new SlashCommandBuilder()
	.setName('dm')
	.setDescription('Envia uma mensagem no privado (DM) de alguém do servidor')
	.setContexts(InteractionContextType.Guild)
	.addUserOption((o) => o.setName('user').setDescription('Quem vai receber a mensagem').setRequired(true));

export const funcao: Funcao = 'dm';

/** Todos os customIds do /dm começam com "dm:". */
const ID_DM = {
	/** + ":<id de quem recebe>" */
	outra: 'dm:outra',
} as const;
export const MODAL_DM = 'dm:m:enviar';

export interface DadosDm {
	titulo: string;
	mensagem: string;
	assinar: boolean;
}

/** O que a pessoa escreveu numa DM que não foi enviada (para não precisar escrever de novo). */
const tentativas = new Map<string, DadosDm>();
type Qualquer = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'> | ModalSubmitInteraction<'cached'>;
const chaveTentativa = (i: Qualquer | ChatInputCommandInteraction<'cached'>, paraId: string) => `${i.guildId}:${i.user.id}:${paraId}`;
function pegarTentativa(chave: string) {
	const t = tentativas.get(chave);
	tentativas.delete(chave);
	return t;
}

export function modalDm(paraId?: string, t?: DadosDm) {
	const para = new UserSelectMenuBuilder().setCustomId('para').setPlaceholder('Escolha quem vai receber').setRequired(true).setMaxValues(1);
	if (paraId) para.setDefaultUsers(paraId);
	return new ModalBuilder()
		.setCustomId(MODAL_DM)
		.setTitle('Mensagem na DM')
		.addTextDisplayComponents(
			texto(
				'A mensagem chega no privado da pessoa, numa caixa com o nome e o ícone do servidor.\n-# Aceita **negrito**, *itálico*, links, `---` para uma linha divisória e ícones como `:sino:`.',
			),
		)
		.addLabelComponents(
			rotulo('Para quem').setUserSelectMenuComponent(para),
			rotulo('Título', 'Opcional. Aparece em destaque no topo.').setTextInputComponent(
				campo('titulo', { dica: 'Ex: Aviso importante', max: 256, valor: t?.titulo }),
			),
			rotulo('Mensagem', 'Até 3.000 caracteres.').setTextInputComponent(
				campo('mensagem', { longo: true, obrigatorio: true, max: 3000, dica: 'Escreva a mensagem aqui...', valor: t?.mensagem }),
			),
			rotulo('Mostrar quem enviou', 'Aparece “enviada por” com o seu nome no fim da mensagem.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('assinar').setDefault(t?.assinar ?? false),
			),
		);
}

/** Por que não dá para mandar DM para essa pessoa (ou null se dá). */
function motivoParaNaoEnviar(u: User): string | null {
	if (u.id === u.client.user.id) return 'eu não consigo mandar mensagem para mim mesmo';
	if (u.bot) return 'bots não recebem mensagens na DM';
	return null;
}

/** A mensagem como ela chega na DM: uma caixa com o ícone do servidor. */
export function montarDm(d: DadosDm, guild: Guild, autor: GuildMember) {
	const blocos = blocosDeTexto(trocarAtalhos(d.mensagem, guild));
	if (!blocos.length) throw new ErroDeUsuario('escreva a mensagem');
	const primeiro = [d.titulo && `## ${trocarAtalhos(d.titulo, guild)}`, blocos[0]].filter(Boolean).join('\n');
	const assinatura = d.assinar ? ` · enviada por ${escapeMarkdown(autor.displayName)}` : '';
	const rodape = `-# ${icone('chat')} Mensagem da equipe de **${escapeMarkdown(guild.name)}**${assinatura}`;
	const tamanho = primeiro.length + blocos.slice(1).reduce((n, b) => n + b.length, 0) + rodape.length;
	if (tamanho > LIMITE_TEXTO_V2) throw new ErroDeUsuario('a mensagem ficou grande demais (cabem 4.000 caracteres, contando os emojis)');

	const icon = guild.iconURL({ size: 256 });
	const itens: ItemDoContainer[] = [
		icon
			? new SectionBuilder().addTextDisplayComponents(texto(primeiro)).setThumbnailAccessory(new ThumbnailBuilder().setURL(icon))
			: texto(primeiro),
	];
	for (const bloco of blocos.slice(1)) itens.push(separador(), texto(bloco));
	itens.push(separador(), texto(rodape));
	return {
		components: [container(itens)],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

const agora = () => Math.floor(Date.now() / 1000);

const painelEnviando = (u: User) => painel(container([texto(`${icone('enviar')} Enviando a mensagem para ${u}…`)]));

function painelEnviada(u: User): Painel {
	return painel(
		container([texto(`## ${icone('sucesso')} Mensagem enviada\n-# para ${u} (\`${u.username}\`) no privado · <t:${agora()}:R>`)], 0x57f287),
		linha(botao(`${ID_DM.outra}:${u.id}`, 'Enviar outra', { estilo: ButtonStyle.Primary, emoji: icone('email') }), botaoPainel()),
	);
}

function painelFalhou(u: User, motivo: string): Painel {
	return painel(
		container([texto(`## ${icone('aviso')} Não consegui enviar\n-# para ${u}: ${motivo}.`)], 0xed4245),
		linha(botao(`${ID_DM.outra}:${u.id}`, 'Tentar de novo', { estilo: ButtonStyle.Primary, emoji: icone('editar') }), botaoPainel()),
	);
}

// ---------- Interações ----------

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	const alvo = i.options.getUser('user', true);
	const motivo = motivoParaNaoEnviar(alvo);
	if (motivo) return i.reply({ ...painelFalhou(alvo, motivo), flags: FLAGS_PAINEL_NOVO });
	await i.showModal(modalDm(alvo.id, pegarTentativa(chaveTentativa(i, alvo.id))));
}

/** Abre o formulário a partir do painel (sem ninguém escolhido). */
export const abrirFormulario = (i: ButtonInteraction<'cached'>) => i.showModal(modalDm());

/** Trata os botões e o formulário do /dm. Devolve false se a interação não for daqui. */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('dm:')) return false;
	if (i.isButton() && i.customId.startsWith(`${ID_DM.outra}:`)) {
		const paraId = i.customId.split(':')[2];
		await i.showModal(modalDm(paraId, pegarTentativa(chaveTentativa(i, paraId))));
	} else if (i.isModalSubmit() && i.customId === MODAL_DM) {
		await enviarDm(i);
	}
	return true;
}

async function enviarDm(i: ModalSubmitInteraction<'cached'>) {
	const usuario = i.fields.getSelectedUsers('para', true).first()!;
	const dados: DadosDm = {
		titulo: i.fields.getTextInputValue('titulo').trim(),
		mensagem: i.fields.getTextInputValue('mensagem').trim(),
		assinar: i.fields.getCheckbox('assinar'),
	};
	// Do painel: troca o painel pelo resultado. Do /dm: responde numa mensagem nova, só para quem enviou
	if (i.isFromMessage()) await i.deferUpdate();
	else await i.reply({ ...painelEnviando(usuario), flags: FLAGS_PAINEL_NOVO });
	const responder = (p: Painel) => i.editReply({ ...p, attachments: [], flags: FLAGS_PAINEL });

	try {
		const motivo = motivoParaNaoEnviar(usuario);
		if (motivo) throw new ErroDeUsuario(motivo);
		if (!(await buscarMembro(i.guild, usuario.id))) throw new ErroDeUsuario('essa pessoa não está no servidor');
		await usuario.send(montarDm(dados, i.guild, i.member));
		void registrarEvento(i.guild, 'dm.enviada', { por: i.user.id, pessoa: usuario, linhas: [['Título', escrito(dados.titulo)], ['Mensagem', escrito(dados.mensagem)], ['Assinada', dados.assinar ? 'sim' : 'não']] });
		console.log(`DM enviada para ${usuario.tag} por ${i.user.tag} em "${i.guild.name}".`);
		await responder(painelEnviada(usuario));
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.warn('Erro ao enviar DM:', e instanceof Error ? e.message : e);
		tentativas.set(chaveTentativa(i, usuario.id), dados);
		await responder(painelFalhou(usuario, explicarErro(e)));
	}
}
