import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	ContainerBuilder,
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
	escapeMarkdown,
	type Guild,
	type MessageActionRowComponentBuilder,
	type NewsChannel,
	type TextChannel,
} from 'discord.js';

/** Peças usadas para montar os painéis (Components V2) e os formulários. */

export const texto = (conteudo: string) => new TextDisplayBuilder().setContent(conteudo);

export const separador = () =>
	new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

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

export const linha = (...componentes: MessageActionRowComponentBuilder[]) =>
	new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(componentes);

/** Texto à esquerda com um botão à direita, como "Imagem ........ [🖼️ Imagem]". */
export const secao = (conteudo: string, acessorio: ButtonBuilder) =>
	new SectionBuilder().addTextDisplayComponents(texto(conteudo)).setButtonAccessory(acessorio);

export type ItemDoContainer =
	| TextDisplayBuilder
	| SeparatorBuilder
	| SectionBuilder
	| MediaGalleryBuilder
	| ActionRowBuilder<MessageActionRowComponentBuilder>;

export function container(itens: ItemDoContainer[], cor?: number | null) {
	const c = new ContainerBuilder();
	if (cor !== null && cor !== undefined) c.setAccentColor(cor);
	for (const item of itens) {
		if (item instanceof TextDisplayBuilder) c.addTextDisplayComponents(item);
		else if (item instanceof SeparatorBuilder) c.addSeparatorComponents(item);
		else if (item instanceof SectionBuilder) c.addSectionComponents(item);
		else if (item instanceof MediaGalleryBuilder) c.addMediaGalleryComponents(item);
		else c.addActionRowComponents(item);
	}
	return c;
}

export type Painel = {
	components: (ContainerBuilder | ActionRowBuilder<MessageActionRowComponentBuilder>)[];
	allowedMentions: { parse: [] };
};

/** Os painéis nunca notificam ninguém, mesmo mostrando menções. */
export const painel = (...components: Painel['components']): Painel => ({
	components,
	allowedMentions: { parse: [] },
});

export const FLAGS_PAINEL = MessageFlags.IsComponentsV2;
export const FLAGS_PAINEL_NOVO = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

/** Resumo de uma linha para mostrar no painel: sem quebras de linha e sem markdown. */
export function trecho(valor: string, max = 60): string {
	const limpo = valor.replace(/\s+/g, ' ').trim();
	return escapeMarkdown(limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo);
}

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
