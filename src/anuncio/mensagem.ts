import path from 'node:path';
import {
	ActionRowBuilder,
	AttachmentBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MediaGalleryBuilder,
	MessageFlags,
	SectionBuilder,
	ThumbnailBuilder,
	type ContainerBuilder,
	type MessageActionRowComponentBuilder,
	type MessageMentionOptions,
	type SeparatorBuilder,
	type TextDisplayBuilder,
} from 'discord.js';
import { caminhoImagem } from '../armazenamento';
import type { Rascunho } from '../tipos';
import { container, texto, type ItemDoContainer } from '../util/ui';

/** Nos formatos novos (Container e Texto simples) a mensagem toda pode ter até 4.000 caracteres. */
export const LIMITE_TEXTO_V2 = 4000;
const AVISO_PREVIA = '-# 👀 Pré-visualização · só você está vendo isto';

export interface MensagemPronta {
	content?: string;
	/** Só no formato Embed: mensagens com componentes novos não aceitam content nem embeds. */
	embeds?: EmbedBuilder[];
	components: (
		| ActionRowBuilder<MessageActionRowComponentBuilder>
		| TextDisplayBuilder
		| ContainerBuilder
		| SectionBuilder
		| MediaGalleryBuilder
		| SeparatorBuilder
	)[];
	files: AttachmentBuilder[];
	allowedMentions: MessageMentionOptions;
	/** Presente nos formatos Container e Texto simples. */
	flags?: MessageFlags.IsComponentsV2;
}

export function textoDaMencao(r: Rascunho): string | null {
	if (r.mencao === 'everyone') return '@everyone';
	if (r.mencao === 'here') return '@here';
	if (r.mencao === 'cargo' && r.cargoId) return `<@&${r.cargoId}>`;
	return null;
}

/** Só a menção escolhida notifica; menções escritas no texto não avisam ninguém. */
function mencoesPermitidas(r: Rascunho): MessageMentionOptions {
	if (r.mencao === 'everyone' || r.mencao === 'here') return { parse: ['everyone'] };
	if (r.mencao === 'cargo' && r.cargoId) return { parse: [], roles: [r.cargoId] };
	return { parse: [] };
}

const textoPrincipal = (r: Rascunho) =>
	[r.titulo && `## ${r.titulo}`, r.descricao].filter(Boolean).join('\n');

const textoRodape = (r: Rascunho) =>
	[r.rodape, r.mostrarData && `<t:${Math.floor(Date.now() / 1000)}:f>`].filter(Boolean).join(' · ');

/** Quantos caracteres o anúncio ocupa nos formatos novos. */
export function tamanhoTextoV2(r: Rascunho): number {
	const rodape = textoRodape(r);
	return (textoDaMencao(r)?.length ?? 0) + textoPrincipal(r).length + (rodape ? rodape.length + 3 : 0);
}

/** Monta o anúncio exatamente como ele vai aparecer no canal (ou na pré-visualização). */
export function montarMensagem(r: Rascunho, opcoes: { previa?: boolean } = {}): MensagemPronta {
	const files: AttachmentBuilder[] = [];
	let urlImagem: string | null = null;
	if (r.imagem?.arquivo) {
		const nome = `imagem${path.extname(r.imagem.arquivo)}`;
		files.push(new AttachmentBuilder(caminhoImagem(r.imagem.arquivo), { name: nome }));
		urlImagem = `attachment://${nome}`;
	} else if (r.imagem?.url) {
		urlImagem = r.imagem.url;
	}
	const miniatura = urlImagem !== null && r.imagem?.posicao === 'miniatura';

	const botoes = r.botoes.length
		? [
				new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
					r.botoes.map((b) => {
						const botao = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(b.texto).setURL(b.url);
						if (b.emoji) botao.setEmoji(b.emoji);
						return botao;
					}),
				),
			]
		: [];

	const mencao = textoDaMencao(r);
	const allowedMentions = opcoes.previa ? { parse: [] } : mencoesPermitidas(r);
	// O aviso da prévia só entra se couber no limite de texto
	const aviso =
		opcoes.previa &&
		(r.formato === 'embed' || tamanhoTextoV2(r) + AVISO_PREVIA.length <= LIMITE_TEXTO_V2)
			? AVISO_PREVIA
			: null;

	if (r.formato === 'embed') {
		const embed = new EmbedBuilder();
		if (r.titulo) embed.setTitle(r.titulo);
		if (r.descricao) embed.setDescription(r.descricao);
		if (r.cor !== null) embed.setColor(r.cor);
		if (urlImagem) {
			if (miniatura) embed.setThumbnail(urlImagem);
			else embed.setImage(urlImagem);
		}
		if (r.rodape) embed.setFooter({ text: r.rodape });
		if (r.mostrarData) embed.setTimestamp();
		const content = [aviso, mencao].filter(Boolean).join('\n');
		return {
			...(content ? { content } : {}),
			embeds: [embed],
			components: botoes,
			files,
			allowedMentions,
		};
	}

	// Container e Texto simples usam os componentes novos do Discord (Components V2)
	const corpo: ItemDoContainer[] = [];
	if (miniatura) {
		corpo.push(
			new SectionBuilder()
				.addTextDisplayComponents(texto(textoPrincipal(r)))
				.setThumbnailAccessory(new ThumbnailBuilder().setURL(urlImagem!)),
		);
	} else {
		corpo.push(texto(textoPrincipal(r)));
		if (urlImagem) corpo.push(new MediaGalleryBuilder().addItems((item) => item.setURL(urlImagem!)));
	}
	const rodape = textoRodape(r);
	if (rodape) corpo.push(texto(`-# ${rodape}`));
	corpo.push(...botoes);

	const components: MensagemPronta['components'] = [];
	if (aviso) components.push(texto(aviso));
	if (mencao) components.push(texto(mencao));
	if (r.formato === 'container') components.push(container(corpo, r.cor));
	else components.push(...corpo);

	return { components, files, allowedMentions, flags: MessageFlags.IsComponentsV2 };
}
