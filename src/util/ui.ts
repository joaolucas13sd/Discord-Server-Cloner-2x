import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	ContainerBuilder,
	FileBuilder,
	LabelBuilder,
	MediaGalleryBuilder,
	MessageFlags,
	SectionBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextDisplayBuilder,
	TextInputBuilder,
	TextInputStyle,
	ThumbnailBuilder,
	escapeMarkdown,
	type ButtonInteraction,
	type ChannelSelectMenuInteraction,
	type Guild,
	type MessageActionRowComponentBuilder,
	type ModalSubmitInteraction,
	type NewsChannel,
	type RoleSelectMenuInteraction,
	type StringSelectMenuInteraction,
	type TextChannel,
	type UserSelectMenuInteraction,
} from 'discord.js';

/** Peças usadas para montar os painéis (Components V2) e os formulários. */

export const texto = (conteudo: string) => new TextDisplayBuilder().setContent(conteudo);

export const separador = () =>
	new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

/** Os valores que estavam no menu em que a pessoa clicou: a lista pode ter mudado depois que ela abriu a página. */
export const opcoesDoMenu = (i: Pick<StringSelectMenuInteraction, 'component'>): string[] => i.component.options.map((o) => o.value);

export function botao(
	customId: string,
	rotulo: string,
	opcoes: { estilo?: ButtonStyle; emoji?: string; desativado?: boolean } = {},
) {
	const b = new ButtonBuilder()
		.setCustomId(customId)
		.setLabel(rotulo)
		.setStyle(opcoes.estilo ?? ButtonStyle.Secondary)
		.setDisabled(opcoes.desativado ?? false);
	if (opcoes.emoji) b.setEmoji(opcoes.emoji);
	return b;
}

export function botaoLink(rotulo: string, url: string, emoji?: string) {
	const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(rotulo).setURL(url);
	if (emoji) b.setEmoji(emoji);
	return b;
}

export const linha = (...componentes: MessageActionRowComponentBuilder[]) =>
	new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(componentes);

/** Texto à esquerda com um botão à direita, como "Imagem ........ [🖼️ Imagem]". */
export const secao = (conteudo: string, acessorio: ButtonBuilder) =>
	new SectionBuilder().addTextDisplayComponents(texto(conteudo)).setButtonAccessory(acessorio);

/** Um texto com uma imagem pequena ao lado. Sem ela, só o texto. */
export const comMiniatura = (conteudo: string, imagem: { url: string; descricao: string } | null) =>
	imagem ? new SectionBuilder().addTextDisplayComponents(texto(conteudo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(imagem.url).setDescription(imagem.descricao)) : texto(conteudo);

export type ItemDoContainer =
	| TextDisplayBuilder
	| SeparatorBuilder
	| SectionBuilder
	| MediaGalleryBuilder
	| FileBuilder
	| ActionRowBuilder<MessageActionRowComponentBuilder>;

export function container(itens: ItemDoContainer[], cor?: number | null) {
	const c = new ContainerBuilder();
	if (cor !== null && cor !== undefined) c.setAccentColor(cor);
	for (const item of itens) {
		if (item instanceof TextDisplayBuilder) c.addTextDisplayComponents(item);
		else if (item instanceof SeparatorBuilder) c.addSeparatorComponents(item);
		else if (item instanceof SectionBuilder) c.addSectionComponents(item);
		else if (item instanceof MediaGalleryBuilder) c.addMediaGalleryComponents(item);
		else if (item instanceof FileBuilder) c.addFileComponents(item);
		else c.addActionRowComponents(item);
	}
	return c;
}

export type Painel = {
	components: (ContainerBuilder | ActionRowBuilder<MessageActionRowComponentBuilder> | TextDisplayBuilder)[];
	allowedMentions: { parse: [] };
};

/** Os painéis nunca notificam ninguém, mesmo mostrando menções. */
export const painel = (...components: Painel['components']): Painel => ({
	components,
	allowedMentions: { parse: [] },
});

export const FLAGS_PAINEL = MessageFlags.IsComponentsV2;
/** Um texto de fora entre crases: tocar nele copia, e nada dele vira formatação. */
export const emCodigo = (t: string, max: number) => `\`${t.replace(/[`\s]+/g, ' ').trim().slice(0, max) || '?'}\``;

export const FLAGS_PAINEL_NOVO = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

/** Botões e menus de um painel. */
export type Componente =
	| ButtonInteraction<'cached'>
	| StringSelectMenuInteraction<'cached'>
	| ChannelSelectMenuInteraction<'cached'>
	| RoleSelectMenuInteraction<'cached'>
	| UserSelectMenuInteraction<'cached'>;
export type Interacao = Componente | ModalSubmitInteraction<'cached'>;

/**
 * Troca o painel atual por outro. Formulários (enviados a partir do painel) primeiro avisam o
 * Discord que vão editar a mensagem; botões e menus atualizam direto.
 */
export async function mostrar(i: Interacao, p: Painel) {
	if (i.deferred || i.replied) return i.editReply({ ...p, flags: FLAGS_PAINEL });
	if (i.isModalSubmit()) {
		await i.deferUpdate();
		return i.editReply({ ...p, flags: FLAGS_PAINEL });
	}
	return i.update({ ...p, flags: FLAGS_PAINEL });
}

const mensagemDoClique = (i: Interacao) => (i.isModalSubmit() ? (i.isFromMessage() ? i.message : null) : i.message);
const naMinhaTela = (i: Interacao) => !!mensagemDoClique(i)?.flags.has(MessageFlags.Ephemeral);
/** O clique pode vir de uma mensagem do canal: respondo numa mensagem só de quem clicou e, dentro dela, troco a tela. */
export const responder = (i: Interacao, p: Painel) => (i.deferred || i.replied || naMinhaTela(i) ? mostrar(i, p) : i.reply({ ...p, flags: FLAGS_PAINEL_NOVO }));
/** O mesmo, para o que demora mais do que os 3 segundos do Discord. */
export const segurar = (i: Interacao) => (naMinhaTela(i) ? i.deferUpdate() : i.deferReply({ flags: MessageFlags.Ephemeral }));

/** Vermelho dos avisos e das ações sem volta. */
export const COR_PERIGO = 0xed4245;
/** Amarelo do que pede atenção, mas não apaga nada. */
export const COR_ATENCAO = 0xfee75c;

/**
 * "Tem certeza?" antes de uma ação sem volta. `linhas` conta o que acontece; o primeiro botão faz e
 * o segundo volta para onde a pessoa estava.
 */
export function painelConfirmar(o: {
	titulo: string;
	linhas: string[];
	sim: { id: string; rotulo: string; emoji?: string; estilo?: ButtonStyle };
	nao: { id: string; rotulo?: string };
	/** O ícone do título. */
	emoji: string;
	/** O ícone do botão de voltar. */
	emojiVoltar?: string;
	/** Vermelho, se não vier nada (null = sem cor). */
	cor?: number | null;
}): Painel {
	return painel(
		container(
			[
				texto([`## ${o.emoji} ${o.titulo}`, ...o.linhas].join('\n')),
				linha(
					botao(o.sim.id, o.sim.rotulo, { estilo: o.sim.estilo ?? ButtonStyle.Danger, emoji: o.sim.emoji ?? o.emoji }),
					botao(o.nao.id, o.nao.rotulo ?? 'Não, voltar', { emoji: o.emojiVoltar }),
				),
			],
			o.cor === undefined ? COR_PERIGO : o.cor,
		),
	);
}

/** Lê um número inteiro digitado (aceita "1.000"); null se não for um número entre min e max. */
export function lerInteiro(valor: string, min: number, max: number): number | null {
	const limpo = valor.trim().replace(/[.\s]/g, '');
	if (!/^\d{1,9}$/.test(limpo)) return null;
	const n = Number(limpo);
	return n >= min && n <= max ? n : null;
}

/** Uma linha só, com no máximo `max` caracteres (sem escapar o markdown: para menus e nomes que ainda passam por `trecho`). */
export function encurtar(valor: string, max = 60): string {
	const limpo = valor.replace(/\s+/g, ' ').trim();
	return limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo;
}

/** Resumo de uma linha para mostrar no painel: sem quebras de linha e sem markdown. */
export const trecho = (valor: string, max = 60): string => escapeMarkdown(encurtar(valor, max));

/** "falta o canal" → "Falta o canal". */
export const maiuscula = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

export function opcao(valor: string, rotulo: string, extras: { emoji?: string; descricao?: string; padrao?: boolean } = {}) {
	const o = new StringSelectMenuOptionBuilder().setValue(valor).setLabel(rotulo.slice(0, 100));
	if (extras.emoji) o.setEmoji(extras.emoji);
	if (extras.descricao) o.setDescription(extras.descricao.slice(0, 100));
	if (extras.padrao) o.setDefault(true);
	return o;
}

export const lista = (customId: string, ...opcoes: StringSelectMenuOptionBuilder[]) =>
	new StringSelectMenuBuilder().setCustomId(customId).addOptions(opcoes);

// ---------- Formulários (modais) ----------

export function rotulo(titulo: string, descricao?: string) {
	const l = new LabelBuilder().setLabel(titulo);
	if (descricao) l.setDescription(descricao);
	return l;
}

export function campo(
	customId: string,
	opcoes: { longo?: boolean; dica?: string; max?: number; obrigatorio?: boolean; valor?: string } = {},
) {
	const t = new TextInputBuilder()
		.setCustomId(customId)
		.setStyle(opcoes.longo ? TextInputStyle.Paragraph : TextInputStyle.Short)
		.setRequired(opcoes.obrigatorio ?? false);
	if (opcoes.dica) t.setPlaceholder(opcoes.dica);
	if (opcoes.max) t.setMaxLength(opcoes.max);
	if (opcoes.valor) t.setValue(opcoes.max ? opcoes.valor.slice(0, opcoes.max) : opcoes.valor);
	return t;
}

/** Lê uma caixa de marcar que pode não estar no formulário (aí conta como desmarcada). */
export function marcado(i: ModalSubmitInteraction, customId: string): boolean {
	try {
		return i.fields.getCheckbox(customId);
	} catch {
		return false;
	}
}

/** Um campo do formulário (vazio se o campo não existe mais: o formulário mudou enquanto estava aberto). */
export function valorDoCampo(i: ModalSubmitInteraction, id: string): string {
	try {
		return i.fields.getTextInputValue(id) ?? '';
	} catch {
		return '';
	}
}

// ---------- Canais ----------

export const TIPOS_DE_CANAL = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;

/** Canal de texto ou de anúncios do servidor, se ainda existir. */
export function canalDeTexto(guild: Guild, id: string | null): TextChannel | NewsChannel | undefined {
	if (!id) return undefined;
	const canal = guild.channels.cache.get(id);
	return canal?.type === ChannelType.GuildText || canal?.type === ChannelType.GuildAnnouncement
		? canal
		: undefined;
}
