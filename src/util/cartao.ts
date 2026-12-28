import { MediaGalleryBuilder, MediaGalleryItemBuilder, SectionBuilder, ThumbnailBuilder, type ActionRowBuilder, type ButtonBuilder, type ContainerBuilder, type MessageActionRowComponentBuilder } from 'discord.js';
import { container, linha, separador, texto, type ItemDoContainer } from './ui';

/**
 * O cartão das compras e das entregas: título grande, destaque, imagem do cliente ao lado, a frase em citação, os dados em
 * lista e os botões. Uma peça só, para todas as mensagens parecerem do mesmo sistema.
 */

export interface ImagemDoCartao {
	url: string;
	legenda: string;
}
export interface BlocoDoCartao {
	titulo: string;
	/** Nome e valor, já prontos para mostrar. */
	linhas: readonly (readonly [nome: string, valor: string])[];
	/** Linhas soltas no fim do bloco. */
	extras?: readonly string[];
}
export interface Cartao {
	/** Uma linha pequena acima do título. */
	topo?: string | null;
	titulo: string;
	/** As linhas em destaque logo abaixo do título. */
	destaque: string;
	/** Ao lado do título. */
	imagem?: ImagemDoCartao | null;
	citacao: readonly string[];
	/** A imagem grande, embaixo da citação. */
	grande?: ImagemDoCartao | null;
	/** A imagem grande vem logo depois do título. */
	grandeNoTopo?: boolean;
	blocos: readonly BlocoDoCartao[];
	/** As fileiras de botões. */
	botoes?: readonly (readonly ButtonBuilder[])[];
	rodape?: readonly string[];
	cor?: number | null;
	marca?: number;
}

const galeria = (i: ImagemDoCartao) => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(i.url).setDescription(i.legenda));

export function montarCartao(c: Cartao): ContainerBuilder {
	const topo = [texto(`${c.topo ? `-# ${c.topo}\n` : ''}## ${c.titulo}`), texto(c.destaque)];
	const fileiras = (c.botoes ?? []).filter((f) => f.length).map((f): ActionRowBuilder<MessageActionRowComponentBuilder> => linha(...f));
	const blocos = c.blocos.filter((b) => b.linhas.length || b.extras?.length);
	const itens: ItemDoContainer[] = [
		...(c.imagem ? [new SectionBuilder().addTextDisplayComponents(topo).setThumbnailAccessory(new ThumbnailBuilder().setURL(c.imagem.url).setDescription(c.imagem.legenda))] : topo),
		...(c.grande && c.grandeNoTopo ? [galeria(c.grande)] : []),
		...(c.citacao.length ? [texto(c.citacao.map((l) => `> ${l}`).join('\n'))] : []),
		...blocos.flatMap((b) => [separador(), texto([`- **${b.titulo}:**`, ...b.linhas.map(([nome, valor]) => `  - **${nome}:** ${valor}`), ...(b.extras ?? []).map((x) => `  - ${x}`)].join('\n'))]),
		...(c.grande && !c.grandeNoTopo ? [galeria(c.grande)] : []),
		...(fileiras.length ? [separador(), ...fileiras] : []),
		...(c.rodape?.length ? [texto(c.rodape.map((l) => `-# ${l}`).join('\n'))] : []),
	];
	const pronto = container(itens, c.cor);
	return c.marca === undefined ? pronto : pronto.setId(c.marca);
}
