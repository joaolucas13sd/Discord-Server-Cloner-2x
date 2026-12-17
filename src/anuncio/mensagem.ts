import path from 'node:path';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MediaGalleryBuilder,
	type FileBuilder,
	MessageFlags,
	SectionBuilder,
	ThumbnailBuilder,
	type ContainerBuilder,
	type Guild,
	type MessageActionRowComponentBuilder,
	type MessageMentionOptions,
	type SeparatorBuilder,
	type TextDisplayBuilder,
} from 'discord.js';
import { caminhoImagem, caminhoVideo } from '../armazenamento';
import { emojiDoBotao, icone, trocarAtalhos } from '../emojis';
import type { AnuncioComEnvio, VideoDoYoutube } from '../tipos';
import { container, separador, texto, type ItemDoContainer } from '../util/ui';
import { soVideo, temDivisoria } from './base';
import { TIPO_DA_EXTENSAO } from './video';

/** Nos formatos novos (Container, Texto simples e Só vídeo) a mensagem toda pode ter até 4.000 caracteres. */
export const LIMITE_TEXTO_V2 = 4000;
/** Cada linha "---" vira uma linha divisória, até este número (o Discord limita os componentes). */
export const MAX_DIVISORIAS = 10;
const LINHA_DIVISORIA = /^\s*(?:-{3,}|_{3,}|—{2,}|–{2,}|─{3,}|━{3,})\s*$/;

const avisoPrevia = () => `-# ${icone('olho')} Pré-visualização · só você está vendo isto`;

const TIPO_IMAGEM: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** Arquivo que vai junto com a mensagem. É lido do disco só na hora do envio, aos poucos. */
export interface Anexo {
	caminho: string;
	/** Nome com que aparece no Discord (e no attachment://). */
	nome: string;
	tipo: string;
}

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
		| FileBuilder
	)[];
	/** Envie com enviarNoCanal / enviarPrevia (envio.ts), que mandam os arquivos sem lotar a memória. */
	arquivos: Anexo[];
	allowedMentions: MessageMentionOptions;
	/** Presente nos formatos Container e Texto simples. */
	flags?: MessageFlags.IsComponentsV2;
}

interface Opcoes {
	previa?: boolean;
	/** Para trocar :nome: pelos emojis do servidor e conferir os emojis dos botões. */
	guild?: Guild;
}

export function textoDaMencao(m: AnuncioComEnvio): string | null {
	if (m.mencao === 'everyone') return '@everyone';
	if (m.mencao === 'here') return '@here';
	if (m.mencao === 'cargo' && m.cargoId) return `<@&${m.cargoId}>`;
	return null;
}

/** Só a menção escolhida notifica; menções escritas no texto não avisam ninguém. */
function mencoesPermitidas(m: AnuncioComEnvio): MessageMentionOptions {
	if (m.mencao === 'everyone' || m.mencao === 'here') return { parse: ['everyone'] };
	if (m.mencao === 'cargo' && m.cargoId) return { parse: [], roles: [m.cargoId] };
	return { parse: [] };
}

const textoPrincipal = (m: AnuncioComEnvio, guild?: Guild) =>
	trocarAtalhos([m.titulo && `## ${m.titulo}`, m.descricao].filter(Boolean).join('\n'), guild);

const textoRodape = (m: AnuncioComEnvio, guild?: Guild) =>
	[m.rodape && trocarAtalhos(m.rodape, guild), m.mostrarData && `<t:${Math.floor(Date.now() / 1000)}:f>`]
		.filter(Boolean)
		.join(' · ');

/** Separa o texto nas linhas "---" (fora de blocos de código). Blocos vazios são ignorados. */
export function blocosDeTexto(conteudo: string): string[] {
	const blocos: string[][] = [[]];
	let emCodigo = false;
	for (const linha of conteudo.split('\n')) {
		if (!emCodigo && LINHA_DIVISORIA.test(linha) && blocos.length <= MAX_DIVISORIAS) {
			blocos.push([]);
			continue;
		}
		if ((linha.match(/```/g)?.length ?? 0) % 2) emCodigo = !emCodigo;
		blocos.at(-1)!.push(linha);
	}
	return blocos
		.map((b) => b.join('\n').replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, ''))
		.filter((b) => b.trim().length > 0);
}

/** Quantos caracteres o anúncio ocupa nos formatos novos (com os emojis já trocados). */
export function tamanhoTextoV2(m: AnuncioComEnvio, guild?: Guild): number {
	const rodape = textoRodape(m, guild);
	return (textoDaMencao(m)?.length ?? 0) + textoPrincipal(m, guild).length + (rodape ? rodape.length + 3 : 0);
}

/** Usa o texto com os emojis trocados só se ele ainda couber no limite do campo. */
const seCouber = (original: string, trocado: string, limite: number) => (trocado.length <= limite ? trocado : original);

/** O vídeo nos formatos novos: o arquivo toca na mensagem; do YouTube vão a capa e um botão para assistir. */
function componentesDoVideo(urlVideo: string | null, youtube: VideoDoYoutube | undefined, guild?: Guild) {
	if (urlVideo) return [new MediaGalleryBuilder().addItems((item) => item.setURL(urlVideo))];
	if (!youtube) return [];
	// Mensagens com os componentes novos não mostram o player do YouTube: vai a capa e um botão para assistir
	const assistir = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Assistir no YouTube').setURL(youtube.link);
	const emoji = emojiDoBotao(':play:', guild);
	if (emoji) assistir.setEmoji(emoji);
	return [
		new MediaGalleryBuilder().addItems((item) => item.setURL(youtube.capa).setDescription((youtube.titulo ?? 'Vídeo do YouTube').slice(0, 1024))),
		new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(assistir),
	];
}

/** Monta o anúncio exatamente como ele vai aparecer no canal (ou na pré-visualização). */
export function montarMensagem(m: AnuncioComEnvio, opcoes: Opcoes = {}): MensagemPronta {
	const { guild } = opcoes;
	const arquivos: Anexo[] = [];
	// No formato Só vídeo e botões a imagem fica guardada no rascunho, mas não vai na mensagem
	const imagem = soVideo(m) ? null : m.imagem;
	let urlImagem: string | null = null;
	if (imagem?.arquivo) {
		const extensao = path.extname(imagem.arquivo).slice(1);
		const nome = `imagem.${extensao}`;
		arquivos.push({ caminho: caminhoImagem(imagem.arquivo), nome, tipo: TIPO_IMAGEM[extensao] ?? 'application/octet-stream' });
		urlImagem = `attachment://${nome}`;
	} else if (imagem?.url) {
		urlImagem = imagem.url;
	}
	const miniatura = urlImagem !== null && imagem?.posicao === 'miniatura';

	let urlVideo: string | null = null;
	if (m.video?.arquivo) {
		const extensao = path.extname(m.video.arquivo).slice(1);
		const nome = `video.${extensao}`;
		arquivos.push({ caminho: caminhoVideo(m.video.arquivo), nome, tipo: TIPO_DA_EXTENSAO[extensao] ?? 'application/octet-stream' });
		urlVideo = `attachment://${nome}`;
	}
	const youtube = m.video?.youtube;

	const botoes = m.botoes.length
		? [
				new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
					m.botoes.map((b) => {
						const botao = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(b.texto).setURL(b.url);
						const emoji = emojiDoBotao(b.emoji, guild);
						if (emoji) botao.setEmoji(emoji);
						return botao;
					}),
				),
			]
		: [];

	const mencao = textoDaMencao(m);
	const allowedMentions = opcoes.previa ? { parse: [] } : mencoesPermitidas(m);
	// O aviso da prévia só entra se couber no limite de texto
	const aviso =
		opcoes.previa &&
		(m.formato === 'embed' || soVideo(m) || tamanhoTextoV2(m, guild) + avisoPrevia().length <= LIMITE_TEXTO_V2)
			? avisoPrevia()
			: null;

	if (m.formato === 'embed') {
		const embed = new EmbedBuilder();
		if (m.titulo) embed.setTitle(seCouber(m.titulo, trocarAtalhos(m.titulo, guild), 256));
		if (m.descricao) embed.setDescription(seCouber(m.descricao, trocarAtalhos(m.descricao, guild), 4096));
		if (m.cor !== null) embed.setColor(m.cor);
		if (urlImagem) {
			if (miniatura) embed.setThumbnail(urlImagem);
			else embed.setImage(urlImagem);
		}
		// O rodapé do embed não mostra emojis personalizados, então fica como foi escrito
		if (m.rodape) embed.setFooter({ text: m.rodape });
		if (m.mostrarData) embed.setTimestamp();
		// O embed não toca vídeo: o arquivo vai junto, fora da caixa, e o link do YouTube vira o player do Discord
		const content = [aviso, mencao, youtube?.link].filter(Boolean).join('\n');
		return {
			...(content ? { content } : {}),
			embeds: [embed],
			components: botoes,
			arquivos,
			allowedMentions,
		};
	}

	if (soVideo(m)) {
		// Só o vídeo e os botões: sem título, descrição, imagem, rodapé nem caixa em volta
		const components: MensagemPronta['components'] = [];
		if (aviso) components.push(texto(aviso));
		if (mencao) components.push(texto(mencao));
		components.push(...componentesDoVideo(urlVideo, youtube, guild));
		if (botoes.length && temDivisoria(m) && components.length) components.push(separador());
		components.push(...botoes);
		// Nunca vai vazia (para enviar, o painel exige o vídeo)
		if (!components.length) components.push(texto('\u200b'));
		return { components, arquivos, allowedMentions, flags: MessageFlags.IsComponentsV2 };
	}

	// Container e Texto simples usam os componentes novos do Discord (Components V2)
	const principal = textoPrincipal(m, guild);
	const blocos = blocosDeTexto(principal);
	if (!blocos.length) blocos.push(principal || '​');

	const corpo: ItemDoContainer[] = [];
	blocos.forEach((bloco, i) => {
		if (i > 0) corpo.push(separador());
		if (i === 0 && miniatura) {
			corpo.push(
				new SectionBuilder()
					.addTextDisplayComponents(texto(bloco))
					.setThumbnailAccessory(new ThumbnailBuilder().setURL(urlImagem!)),
			);
		} else corpo.push(texto(bloco));
	});
	if (urlImagem && !miniatura) corpo.push(new MediaGalleryBuilder().addItems((item) => item.setURL(urlImagem!)));
	corpo.push(...componentesDoVideo(urlVideo, youtube, guild));
	const rodape = textoRodape(m, guild);
	if (rodape) corpo.push(texto(`-# ${rodape}`));
	if (botoes.length && temDivisoria(m)) corpo.push(separador());
	corpo.push(...botoes);

	const components: MensagemPronta['components'] = [];
	if (aviso) components.push(texto(aviso));
	if (mencao) components.push(texto(mencao));
	if (m.formato === 'container') components.push(container(corpo, m.cor));
	else components.push(...corpo);

	return { components, arquivos, allowedMentions, flags: MessageFlags.IsComponentsV2 };
}
