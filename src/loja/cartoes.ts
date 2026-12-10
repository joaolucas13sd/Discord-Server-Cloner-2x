import { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MessageFlags, type MediaGalleryItemBuilder } from 'discord.js';
import { icone } from '../emojis';
import { botao, container, linha, separador, texto, trecho, type ItemDoContainer } from '../util/ui';
import { formatarPreco } from './ereemby';
import { ID_LOJA } from './ids';
import { iconeDoDado, type AbaDaConta, type Conta, type ItemDaLoja } from './itens';
import { dataPorExtenso, type Novidade } from './novidades';

/**
 * Os posts dos produtos: o do jogo novo (estilo vitrine: título com link, capa grande e rodapé)
 * e o da conta nova no estoque (dados da conta, imagens, código e os botões Comprar e preço).
 */

export const COR_JOGOS = 0x895cf5;
export const COR_CONTAS = 0xe0262e;
/** Laranja, como os botões do site. */
export const COR_ATUALIZACOES = 0xf59e0b;

export interface DadosDoPost {
	/** Nome da loja. */
	loja: string;
	cor: number;
	cargoId: string | null;
}

export type EstadoDaConta = 'venda' | 'vendido' | 'indisponivel';

/** Texto dentro de [link](url): sem colchetes, para não quebrar o link. */
const rotuloDeLink = (t: string, max = 200) => trecho(t.replace(/[[\]]/g, ''), max);

const galeria = (urls: string[], descricao?: string) =>
	new MediaGalleryBuilder().addItems(...urls.map((url) => (m: MediaGalleryItemBuilder) => (descricao ? m.setURL(url).setDescription(descricao) : m.setURL(url))));

/** Põe a menção do cargo (se tiver) em cima do post, deixando só esse cargo ser marcado. */
function comCargo(components: (ReturnType<typeof container> | ReturnType<typeof texto> | ReturnType<typeof linha>)[], cargoId: string | null) {
	return {
		components: cargoId ? [texto(`<@&${cargoId}>`), ...components] : components,
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: cargoId ? { roles: [cargoId] } : { parse: [] },
	};
}

const unidades = (qtd: number) => `${qtd} ${qtd === 1 ? 'unidade disponível' : 'unidades disponíveis'}`;

/** O post de um jogo novo na loja. */
export function mensagemDoJogo(item: ItemDaLoja, capa: string | null, d: DadosDoPost) {
	const linhas = [
		`### [${rotuloDeLink(item.nome)}](${item.url})`,
		`${icone('sucesso')} **Já disponível na ${trecho(d.loja, 80)}!**`,
		'',
		...(item.qtd !== null ? [`${icone('chave')} [${item.qtd}] ${item.qtd === 1 ? 'unidade disponível' : 'unidades disponíveis'}`] : []),
		item.automatica ? `${icone('raio')} Entrega imediata` : `${icone('suporte')} Entrega pelo atendimento`,
		`${icone('cadeado')} Compra 100% segura`,
		'',
		`${icone('link')} [Confira o jogo e compre aqui](${item.url})`,
	];
	const itens: ItemDoContainer[] = [texto(linhas.join('\n'))];
	if (capa) itens.push(galeria([capa], trecho(item.nome, 200)));
	itens.push(texto(`-# ${trecho(d.loja.toUpperCase(), 80)} • NOVO NO CATÁLOGO`));
	return comCargo([container(itens, d.cor)], d.cargoId);
}

/** A página inicial da loja, pelo endereço de um produto dela. */
const paginaDaLoja = (url: string) => {
	try {
		return new URL(url).origin;
	} catch {
		return url;
	}
};

/** O post de uma conta: dados, banner, código e os botões (Comprar, preço, abas do vestiário e link da loja). */
export function mensagemDaConta(item: ItemDaLoja, conta: Conta, codigo: string, estado: EstadoDaConta, d: DadosDoPost) {
	const itens: ItemDoContainer[] = [texto(`### ${trecho(conta.nome, 200)}`)];
	if (conta.dados.length) {
		itens.push(texto(conta.dados.map((x) => `${icone(x.icone)} **${trecho(x.rotulo, 40)}**\n\`${x.valor.replace(/`/g, '').slice(0, 40)}\``).join('\n')));
	}
	// O banner da conta, o mesmo do site; sem ele, a grade do vestiário (ou as fotos do produto)
	if (conta.banner) itens.push(galeria([conta.banner], trecho(conta.nome, 200)));
	else if (conta.imagens.length) itens.push(galeria(conta.imagens));
	const rodape = [`Código de Identificação: ${codigo}`];
	if (estado === 'venda') {
		if (item.qtd !== null && item.qtd > 1) rodape.push(unidades(item.qtd));
		rodape.push(item.automatica ? 'Entrega automática' : 'Entrega pelo atendimento');
	}
	itens.push(texto(`-# ${rodape.join(' · ')}`));

	// Comprar leva direto para a página da conta no site (botão de link: o Discord sempre mostra esses em cinza)
	const principal =
		estado === 'venda'
			? new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(item.url).setLabel('Comprar').setEmoji(icone('carrinho'))
			: estado === 'vendido'
				? botao(`${ID_LOJA.comprar}:${item.id}`, 'Vendido', { estilo: ButtonStyle.Success, emoji: icone('cadeado'), desativado: true })
				: botao(`${ID_LOJA.comprar}:${item.id}`, 'Indisponível', { estilo: ButtonStyle.Danger, emoji: icone('cadeado'), desativado: true });
	// O preço é só para mostrar (botão desativado, como etiqueta)
	const preco = botao(`${ID_LOJA.preco}:${item.id}`, formatarPreco(item.preco, item.moeda), { estilo: ButtonStyle.Primary, emoji: icone('moedas'), desativado: true });
	const abas = conta.abas.slice(0, 5).map((a, n) =>
		botao(`${ID_LOJA.aba}:${item.id}:${a.chave.slice(0, 30)}`, trecho(a.nome, 40) || 'Itens', {
			estilo: n === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary,
			emoji: icone(iconeDoDado(`${a.chave} ${a.nome}`)),
		}),
	);
	const links = [new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(paginaDaLoja(item.url)).setLabel('Ver na loja').setEmoji(icone('loja'))];
	if (conta.rastreador) links.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(conta.rastreador.url).setLabel(conta.rastreador.rotulo).setEmoji(icone('grafico')));
	const linhas = [linha(principal, preco, ...abas.slice(0, 1))];
	if (abas.length > 1) linhas.push(linha(...abas.slice(1)));
	linhas.push(linha(...links));
	return comCargo([container(itens, d.cor), ...linhas], d.cargoId);
}

export const PRIVADA = (MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) as MessageFlags.IsComponentsV2;

/** Resposta (só para quem tocou) com os itens de uma aba do vestiário, em grade. */
export function mensagemDaAba(aba: AbaDaConta, codigo: string, cor: number) {
	const imagens = aba.itens.flatMap((x) => (x.imagem ? [x.imagem] : [])).slice(0, 40);
	const itens: ItemDoContainer[] = [texto(`### ${icone(iconeDoDado(`${aba.chave} ${aba.nome}`))} ${trecho(aba.nome, 60)} — ${codigo}`)];
	for (let n = 0; n < imagens.length; n += 10) itens.push(galeria(imagens.slice(n, n + 10)));
	const nomes: string[] = [];
	let tamanho = 0;
	for (const x of aba.itens) {
		const nome = trecho(x.nome, 60);
		if (tamanho + nome.length > 1800) break;
		nomes.push(nome);
		tamanho += nome.length + 3;
	}
	const resto = aba.itens.length - nomes.length;
	if (nomes.length) itens.push(texto(`-# ${nomes.join(' · ')}${resto > 0 ? ` e mais ${resto}` : ''}`));
	return { components: [container(itens, cor)], flags: PRIVADA, allowedMentions: { parse: [] as never[] } };
}

/** Resposta do botão Comprar: preço, estoque e o link para comprar no site. */
export function mensagemDeCompra(item: ItemDaLoja, nome: string, loja: string, cor: number) {
	const preco =
		item.precoAntigo && item.precoAntigo > item.preco
			? `~~${formatarPreco(item.precoAntigo, item.moeda)}~~ **${formatarPreco(item.preco, item.moeda)}**`
			: `**${formatarPreco(item.preco, item.moeda)}**`;
	const partes = [preco, ...(item.qtd !== null ? [unidades(item.qtd)] : [])];
	const entrega = item.automatica
		? 'A entrega é automática: os dados chegam assim que o pagamento é aprovado.'
		: 'Depois do pagamento, a entrega é feita pelo atendimento da loja.';
	return {
		components: [
			container([texto([`### ${icone('carrinho')} ${trecho(nome, 150)}`, partes.join(' · '), `-# A compra é feita no site da ${trecho(loja, 60)}. ${entrega}`].join('\n'))], cor),
			linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(item.url).setLabel('Comprar no site').setEmoji(icone('carrinho'))),
		],
		flags: PRIVADA,
		allowedMentions: { parse: [] as never[] },
	};
}

// ---------- Atualizações do site ----------

/** A imagem grande do post: um link, ou um arquivo guardado no bot (enviado junto, como attachment://). */
export interface BannerDoPost {
	url: string;
	arquivo?: { caminho: string; nome: string };
}

/** Uma linha em destaque (código): sem quebras de linha e sem crases, que fechariam o destaque. */
function emCodigo(valor: string, max = 500) {
	const limpo = valor.replace(/\s+/g, ' ').replace(/`/g, "'").trim();
	return limpo ? `\`${limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo}\`` : '';
}

/** Espaço do texto do post (o Discord aceita 4000 caracteres por mensagem). */
const LIMITE_DO_TEXTO = 3600;

/**
 * O post de uma atualização do site, no estilo dos change-logs: título, a atualização em negrito
 * com cada detalhe em destaque, o resumo, o banner e o botão Conferir Atualização (que leva para
 * onde a atualização aconteceu no site).
 */
export function mensagemDaNovidade(n: Novidade, endereco: string, banner: BannerDoPost | null, d: Pick<DadosDoPost, 'cor' | 'cargoId'>) {
	const topo = [`## ${icone('brilho')} Novas Atualizações ${icone('brilho')}`];
	const sobre = [n.tag ? trecho(n.tag, 40) : null, n.data ? dataPorExtenso(n.data) : null].filter((x): x is string => !!x);
	if (sobre.length) topo.push(`-# ${sobre.join(' · ')}`);
	const resumo = n.resumo ? trecho(n.resumo, 700) : '';
	const corpo = [`**• ${trecho(n.titulo, 200)}**`];
	let tamanho = topo.join('\n').length + corpo[0].length + resumo.length;
	for (const [k, item] of n.itens.entries()) {
		const destaque = emCodigo(item);
		if (!destaque) continue;
		if (tamanho + destaque.length + 1 > LIMITE_DO_TEXTO) {
			corpo.push(`-# e mais ${n.itens.length - k} no site`);
			break;
		}
		corpo.push(destaque);
		tamanho += destaque.length + 1;
	}
	const partes = [topo.join('\n'), corpo.join('\n')];
	if (resumo) partes.push(resumo);
	const itens: ItemDoContainer[] = [texto(partes.join('\n\n'))];
	if (banner) itens.push(galeria([banner.url], trecho(n.titulo, 200)));
	itens.push(separador(), linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(endereco).setLabel('Conferir Atualização')));
	return { ...comCargo([container(itens, d.cor)], d.cargoId), files: banner?.arquivo ? [{ attachment: banner.arquivo.caminho, name: banner.arquivo.nome }] : [] };
}

/** Resposta de um botão de post que não vale mais. */
export const mensagemExpirada = (motivo: string) => ({
	components: [container([texto(`${icone('aviso')} Esse botão expirou: ${motivo}`)])],
	flags: PRIVADA,
	allowedMentions: { parse: [] as never[] },
});
