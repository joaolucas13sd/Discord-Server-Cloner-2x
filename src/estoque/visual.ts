import { ButtonBuilder, ButtonStyle, type Guild } from 'discord.js';
import { caminhoImagem, imagemExiste } from '../armazenamento';
import { emojiDoBotao } from '../emojis';
import { corDaCapa, corDoArquivo } from '../loja/cor-da-capa';
import type { IconeDoPedido, ImagemDoPedido, PainelDePedidos, VisualDoPedido } from '../tipos';
import { lerLink } from '../util/links';
import { lerEmoji } from '../util/validacao';

/**
 * O visual da mensagem de pedidos: os ícones, as imagens, os botões, a caixa e a mensagem escrita
 * livremente (que substitui as seções).
 */

/** O ícone de cada parte, com o de fábrica. */
export const ICONES_DO_PEDIDO: Record<IconeDoPedido, { nome: string; padrao: string }> = {
	topo: { nome: 'Título', padrao: ':estoque:' },
	como: { nome: 'Como funciona?', padrao: ':regras:' },
	incluir: { nome: 'O que incluir', padrao: ':importante:' },
	itens: { nome: 'Itens da lista', padrao: ':setas:' },
	atencao: { nome: 'Atenção', padrao: ':notificar:' },
	pronto: { nome: 'Pronto para solicitar?', padrao: ':presente:' },
	botao: { nome: 'Botão', padrao: ':carrinho:' },
	rodape: { nome: 'Rodapé', padrao: ':carrinho:' },
};
export const ehIconeDoPedido = (x: string): x is IconeDoPedido => Object.hasOwn(ICONES_DO_PEDIDO, x);

export const CORES_DO_BOTAO: Record<VisualDoPedido['corDoBotao'], { nome: string; estilo: ButtonStyle.Primary | ButtonStyle.Secondary | ButtonStyle.Success | ButtonStyle.Danger }> = {
	azul: { nome: 'Azul', estilo: ButtonStyle.Primary },
	cinza: { nome: 'Cinza', estilo: ButtonStyle.Secondary },
	verde: { nome: 'Verde', estilo: ButtonStyle.Success },
	vermelho: { nome: 'Vermelho', estilo: ButtonStyle.Danger },
};
export const ehCorDoBotao = (x: string): x is VisualDoPedido['corDoBotao'] => Object.hasOwn(CORES_DO_BOTAO, x);

/** O que dá para ligar e desligar. */
export const OPCOES_DO_ESTILO = {
	caixa: { nome: 'Dentro da caixa', explicacao: 'Desligado: os textos ficam soltos no canal.' },
	divisores: { nome: 'Linhas divisórias', explicacao: 'As linhas entre as partes da mensagem.' },
	corDaImagem: { nome: 'Barra com a cor da imagem', explicacao: 'A barra usa a cor que mais aparece na imagem da mensagem.' },
	imagemEmbaixo: { nome: 'Imagem embaixo do texto', explicacao: 'Desligado: a imagem fica no topo.' },
	botaoEmbaixo: { nome: 'Botão embaixo do texto', explicacao: 'Desligado: o botão fica do lado do último texto.' },
} as const satisfies Partial<Record<keyof VisualDoPedido, { nome: string; explicacao: string }>>;
export type OpcaoDoEstilo = keyof typeof OPCOES_DO_ESTILO;

export const MAX_LIVRE = 3000;
export const MAX_LINKS = 4;

/** A aparência de fábrica de agora: o texto, a imagem, uma linha e o botão cinza, sem a barra de cor. */
export const MODELO_ATUAL = 2;

export const visualPadrao = (): VisualDoPedido => ({
	livre: '',
	icones: {},
	imagem: null,
	miniatura: null,
	corDoBotao: 'cinza',
	links: [],
	caixa: true,
	divisores: true,
	corDaImagem: false,
	imagemEmbaixo: true,
	botaoEmbaixo: true,
	modelo: MODELO_ATUAL,
});

/** A de antes: a imagem no topo, o botão azul do lado do texto e a barra branca. */
export const visualDeAntes = (): VisualDoPedido => ({ ...visualPadrao(), corDoBotao: 'azul', imagemEmbaixo: false, botaoEmbaixo: false });

/** O ícone como foi guardado (":estoque:", um emoji ou vazio = sem ícone). */
export const iconeGuardado = (v: VisualDoPedido, qual: IconeDoPedido) => v.icones[qual] ?? ICONES_DO_PEDIDO[qual].padrao;
/** O ícone pronto para a mensagem (vazio = sem ícone, ou um emoji que não existe mais). */
export const iconeDoPedido = (v: VisualDoPedido, qual: IconeDoPedido, guild: Guild) => emojiDoBotao(iconeGuardado(v, qual) || undefined, guild) ?? '';

/** A mensagem de agora (as seções) escrita como texto livre, para começar a editar por ela. */
export function comoTextoLivre(p: PainelDePedidos): string {
	const t = p.textos;
	const com = (qual: IconeDoPedido, resto: string) => [iconeGuardado(p.visual, qual), resto].filter(Boolean).join(' ');
	const secao = (qual: IconeDoPedido, titulo: string, corpo: string) => [titulo.trim() && com(qual, `**${titulo.trim()}**`), corpo.trim()].filter(Boolean).join('\n');
	const lista = t.incluirLista
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean)
		.map((l) => com('itens', l))
		.join('\n');
	const blocos = [
		[t.titulo.trim() && `### ${com('topo', t.titulo.trim())}`, t.descricao.trim()].filter(Boolean).join('\n'),
		[secao('como', t.comoTitulo, t.comoTexto), secao('incluir', t.incluirTitulo, lista), secao('atencao', t.atencaoTitulo, t.atencaoTexto)].filter(Boolean).join('\n\n'),
		[secao('pronto', t.prontoTitulo, t.prontoTexto), '{botao}'].filter(Boolean).join('\n'),
		t.rodape.trim() && `-# ${com('rodape', t.rodape.trim())}`,
	].filter(Boolean);
	return blocos.join(p.visual.divisores ? '\n---\n' : '\n\n').slice(0, MAX_LIVRE);
}

export type PedacoLivre = { tipo: 'texto'; texto: string } | { tipo: 'linha' } | { tipo: 'botao' } | { tipo: 'imagem' };
const DIVISORIA = /^\s*(?:-{3,}|_{3,}|—{2,}|─{3,})\s*$/;

/** Separa a mensagem livre: textos, linhas divisórias (---) e os lugares do {botao} e da {imagem} (um de cada). */
export function pedacosDaLivre(conteudo: string): PedacoLivre[] {
	const pedacos: PedacoLivre[] = [];
	let linhas: string[] = [];
	let emCodigo = false;
	const usados = new Set<string>();
	const fechar = () => {
		const texto = linhas.join('\n').replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, '');
		if (texto.trim()) pedacos.push({ tipo: 'texto', texto });
		linhas = [];
	};
	for (const l of conteudo.split('\n')) {
		const marca = /^\s*\{(botao|botão|imagem)\}\s*$/i.exec(l)?.[1].toLowerCase().replace('ã', 'a') as 'botao' | 'imagem' | undefined;
		if (!emCodigo && DIVISORIA.test(l)) {
			fechar();
			// Duas linhas seguidas (ou uma no começo) não dizem nada
			if (pedacos.length && pedacos.at(-1)!.tipo !== 'linha') pedacos.push({ tipo: 'linha' });
		} else if (!emCodigo && marca) {
			fechar();
			if (!usados.has(marca)) pedacos.push({ tipo: marca });
			usados.add(marca);
		} else {
			if ((l.match(/```/g)?.length ?? 0) % 2) emCodigo = !emCodigo;
			linhas.push(l);
		}
	}
	fechar();
	while (pedacos.at(-1)?.tipo === 'linha') pedacos.pop();
	return pedacos;
}

const nomeDoAnexo = (qual: 'imagem' | 'miniatura', arquivo: string) => `${qual}.${arquivo.split('.').pop()}`;

/** O endereço de uma imagem na mensagem: o link, ou o arquivo que vai junto (null se ele sumiu). */
export function enderecoDaImagem(v: VisualDoPedido, qual: 'imagem' | 'miniatura'): string | null {
	const img = v[qual];
	if (!img) return null;
	if ('url' in img) return img.url;
	return imagemExiste(img.arquivo) ? `attachment://${nomeDoAnexo(qual, img.arquivo)}` : null;
}

/** Os arquivos que vão junto da mensagem. */
export const arquivosDoVisual = (v: VisualDoPedido) =>
	(['imagem', 'miniatura'] as const).flatMap((qual) => {
		const img = v[qual];
		return img && 'arquivo' in img && imagemExiste(img.arquivo) ? [{ attachment: caminhoImagem(img.arquivo), name: nomeDoAnexo(qual, img.arquivo) }] : [];
	});

/** A cor que mais aparece na imagem (ou na miniatura); null se não der para ler. */
export async function corDoVisual(v: VisualDoPedido): Promise<number | null> {
	const img: ImagemDoPedido = v.imagem ?? v.miniatura;
	if (!img) return null;
	if ('url' in img) return corDaCapa(img.url);
	return imagemExiste(img.arquivo) ? corDoArquivo(caminhoImagem(img.arquivo)) : null;
}

/** Um link por linha: "Texto | https://...", com um emoji antes do texto se quiser. */
export function lerLinks(escrito: string, guild: Guild): { links: VisualDoPedido['links'] } | { erro: string } {
	const linhas = escrito
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);
	if (linhas.length > MAX_LINKS) return { erro: `dá para ter até ${MAX_LINKS} botões de link` };
	const links: VisualDoPedido['links'] = [];
	for (const [k, l] of linhas.entries()) {
		const corte = l.lastIndexOf('|');
		const url = corte > 0 ? lerLink(l.slice(corte + 1).trim()) : null;
		if (!url || url.href.length > 500) return { erro: `na linha ${k + 1}, use \`Texto | https://site.com\`` };
		let nome = l.slice(0, corte).replace(/\s+/g, ' ').trim();
		let emoji: string | undefined;
		const [primeiro, ...resto] = nome.split(' ');
		// Só conta como emoji o que tem cara de um (":loja:", "<:nome:id>" ou 🛒), não a primeira palavra
		if (/^(?::|<a?:)|\p{Extended_Pictographic}/u.test(primeiro)) {
			const lido = lerEmoji(primeiro, guild);
			if ('erro' in lido) return { erro: `na linha ${k + 1}, ${lido.erro}` };
			emoji = lido.emoji;
			nome = resto.join(' ');
		}
		if (!nome && !emoji) return { erro: `escreva o texto do botão na linha ${k + 1}` };
		links.push({ nome: nome.slice(0, 80), url: url.href, ...(emoji && { emoji }) });
	}
	return { links };
}

export const linksEscritos = (links: VisualDoPedido['links']) => links.map((l) => `${[l.emoji, l.nome].filter(Boolean).join(' ')} | ${l.url}`).join('\n');

export const botoesDeLink = (v: VisualDoPedido, guild: Guild) =>
	v.links.map((l) => {
		const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(l.url);
		const emoji = emojiDoBotao(l.emoji, guild);
		if (emoji) b.setEmoji(emoji);
		// O botão precisa de um texto ou de um emoji
		if (l.nome || !emoji) b.setLabel(l.nome || 'Abrir');
		return b;
	});
