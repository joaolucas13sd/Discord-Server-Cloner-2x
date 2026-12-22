import { createHash } from 'node:crypto';
import { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MessageFlags, SectionBuilder, ThumbnailBuilder, type Guild } from 'discord.js';
import { icone } from '../emojis';
import { iconeDaCategoria } from '../loja/divulgacao';
import { formatarPreco, type Compra } from '../loja/ereemby';
import { temEstoque, type ItemDaLoja } from '../loja/itens';
import { textoSeguro } from '../loja/regras-do-discord';
import { botao, container, linha, lista, opcao, separador, texto, trecho, type ItemDoContainer } from '../util/ui';
import {
	curto,
	estoqueEmTexto,
	limitesDaCompra,
	linkValido,
	nomeDaOpcao,
	plural,
	precoEmTexto,
	resumoDoProduto,
	rotuloDaOpcao,
	vendidosEmTexto,
	type DadosDaLoja,
	type ProdutoDaVitrine,
	type Vitrine,
} from './catalogo';
import { PADRAO_TEXTOS_VENDAS, type ConfigVendas } from './dados';
import { ID_VNDC } from './ids';

/** As mensagens das vendas: a vitrine e os posts de produto (no canal) e as DMs. */

/** Categorias listadas no texto da vitrine (as outras ficam só no menu). */
const MAX_CATEGORIAS_NO_TEXTO = 15;
const MAX_DESTAQUES = 5;
/** Opções listadas no texto do post de um produto. */
const MAX_OPCOES_NO_POST = 10;
/** O valor do menu da vitrine que abre a lista de todas as categorias. */
export const MAIS_CATEGORIAS = '+';
/** O valor do menu para os produtos sem categoria. */
export const SEM_CATEGORIA = 'sem';
export const RODAPE_DAS_VENDAS = 'Preço e estoque do site, conferidos a cada 2 minutos. O pagamento e a entrega são pelo site.';

export type MensagemDasVendasNoCanal = ReturnType<typeof mensagemDaVitrine>;

/** Preenche {loja} e {qtd} e passa pelas regras do Discord. */
export function preencherTexto(modelo: string, padrao: string, loja: string, qtd: number): string {
	const t = (modelo.trim() || padrao)
		.replace(/\{LOJA\}/g, loja.toUpperCase())
		.replace(/\{loja\}/gi, loja)
		.replace(/\{qtd\}/gi, qtd.toLocaleString('pt-BR'));
	return textoSeguro(t).texto;
}

/** A cor das mensagens: a escolhida ou a do tema da loja. */
export const corDasVendas = (cfg: Pick<ConfigVendas, 'cor'>, tema: number) => cfg.cor ?? tema;

/** O id de uma categoria da vitrine (os sem categoria juntos). */
export const idDaCategoria = (c: Vitrine['categorias'][number]) => c.produtos[0]?.categoriaId ?? SEM_CATEGORIA;

/** O preço mais em conta de uma lista (só os com estoque), em texto simples. */
function aPartirDe(produtos: ProdutoDaVitrine[]): string | null {
	const comEstoque = produtos.filter((p) => !p.esgotado);
	if (!comEstoque.length) return null;
	const barato = comEstoque.reduce((a, b) => (b.item.preco < a.item.preco ? b : a));
	return formatarPreco(barato.item.preco, barato.item.moeda);
}

/** "3 produtos · a partir de R$ 10,00" (ou "esgotada"). */
export function resumoDaCategoria(produtos: ProdutoDaVitrine[]): string {
	const preco = aPartirDe(produtos);
	return `${plural(produtos.length, 'produto', 'produtos')} · ${preco ? `a partir de ${preco}` : 'esgotada'}`;
}

/** "R$ 10,00 · 5 em estoque" para os menus (sem markdown). */
export const descricaoDoProduto = (p: ProdutoDaVitrine) => (p.esgotado ? 'Esgotado' : `${precoEmTexto(p.item, { simples: true })} · ${estoqueEmTexto(p.item.qtd)}`);

/** O menu da vitrine: as categorias, ou os produtos direto quando a loja tem poucos e uma categoria só. */
export function menuDaVitrine(v: Vitrine, pausado: boolean) {
	const produtos = v.categorias.flatMap((c) => c.produtos);
	const direto = v.categorias.length <= 1 && produtos.length <= 25;
	const menu = lista(
		ID_VNDC.categoria,
		...(direto
			? produtos.map((p) => opcao(`p:${p.id}`, curto(p.nome), { emoji: icone(p.esgotado ? 'cor_vermelho' : 'cor_verde'), descricao: descricaoDoProduto(p) }))
			: [
					...v.categorias
						.slice(0, v.categorias.length > 25 ? 24 : 25)
						.map((c) => opcao(idDaCategoria(c), curto(c.nome), { emoji: icone(iconeDaCategoria(c.nome)), descricao: resumoDaCategoria(c.produtos) })),
					...(v.categorias.length > 25 ? [opcao(MAIS_CATEGORIAS, 'Ver todas as categorias', { emoji: icone('mais'), descricao: `Mais ${v.categorias.length - 24} categorias` })] : []),
				]),
	).setPlaceholder(pausado ? 'Vendas pausadas no momento' : direto ? 'Escolha um produto' : 'Escolha uma categoria');
	if (pausado) menu.setDisabled(true);
	return menu;
}

/** A vitrine no canal (Components V2). */
export function mensagemDaVitrine(v: Vitrine, d: DadosDaLoja, cfg: ConfigVendas, tema: number) {
	const titulo = trecho(preencherTexto(cfg.textos.titulo, PADRAO_TEXTOS_VENDAS.titulo, d.loja, v.naMensagem), 150);
	const descricao = preencherTexto(cfg.textos.descricao, PADRAO_TEXTOS_VENDAS.descricao, d.loja, v.naMensagem).slice(0, 600);
	const itens: ItemDoContainer[] = [];
	if (d.banner) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL(d.banner!).setDescription(trecho(d.loja, 100))));
	itens.push(texto(`## ${icone('sacola')} ${titulo}${descricao ? `\n${descricao}` : ''}`), separador());
	if (!v.naMensagem) {
		itens.push(texto(`${icone('info')} Nenhum produto à venda por aqui agora. Confira o site da loja.`));
	} else {
		const linhas = v.categorias
			.slice(0, MAX_CATEGORIAS_NO_TEXTO)
			.map((c) => `${icone(iconeDaCategoria(c.nome))} **${trecho(c.nome.replace(/[[\]]/g, ''), 60)}** · ${resumoDaCategoria(c.produtos)}`);
		if (v.categorias.length > MAX_CATEGORIAS_NO_TEXTO) linhas.push(`-# ${icone('mais')} E mais ${plural(v.categorias.length - MAX_CATEGORIAS_NO_TEXTO, 'categoria', 'categorias')} no menu abaixo.`);
		itens.push(texto(linhas.join('\n')));
		const destaques = v.categorias
			.flatMap((c) => c.produtos)
			.filter((p) => p.item.produto.featured && !p.esgotado)
			.slice(0, MAX_DESTAQUES);
		if (destaques.length) itens.push(texto([`### ${icone('estrela')} Destaques`, ...destaques.map((p) => `• **${trecho(p.nome, 60)}** — ${precoEmTexto(p.item)}`)].join('\n')));
	}
	if (cfg.pausado) itens.push(texto(`-# ${icone('pausar')} As vendas pelo Discord estão pausadas. Você ainda pode comprar direto no site.`));
	itens.push(separador());
	if (v.naMensagem) itens.push(linha(menuDaVitrine(v, cfg.pausado)));
	const botoes: ButtonBuilder[] = [botao(ID_VNDC.compras, 'Minhas compras', { emoji: icone('pedido') })];
	if (cfg.avisos) botoes.push(botao(ID_VNDC.avisos, 'Meus avisos', { emoji: icone('sino') }));
	if (d.site) botoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(d.site).setLabel('Ver loja').setEmoji(icone('loja')));
	itens.push(linha(...botoes), texto(`-# ${icone('relogio')} ${RODAPE_DAS_VENDAS}`));
	return { components: [container(itens, corDasVendas(cfg, tema))], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
}

/** As opções de um produto no menu (no post e no cartão). */
export function opcoesNoMenu(itens: ItemDaLoja[], escolhida?: string | null) {
	return itens.slice(0, 25).map((x) =>
		opcao(x.id, rotuloDaOpcao(x), {
			emoji: icone(temEstoque(x) ? 'cor_verde' : 'cor_vermelho'),
			descricao: `${precoEmTexto(x, { simples: true })} · ${estoqueEmTexto(x.qtd)}`,
			padrao: x.id === escolhida,
		}),
	);
}

/** O botão que leva à página do produto no site. */
export function botaoDoSite(url: string | null, rotulo: string) {
	return linkValido(url) ? new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel(trecho(rotulo, 80) || 'Comprar no site').setEmoji(icone('carrinho')) : null;
}

/** O post de um produto só, no canal. `itens`: as opções com o estoque de agora. */
export function mensagemDoPost(p: ProdutoDaVitrine, itens: ItemDaLoja[], cfg: ConfigVendas, tema: number) {
	const resumo = resumoDoProduto(p.item.produto, 400);
	const somados = itens.length ? itens : [p.item];
	const qtd = somados.some((x) => x.qtd === null) ? null : somados.reduce((n, x) => n + (x.qtd ?? 0), 0);
	const esgotado = !somados.some(temEstoque);
	const detalhes = [
		`${icone('dinheiro')} ${precoEmTexto(p.item)}`,
		`${icone('estoque')} ${estoqueEmTexto(qtd)}`,
		p.item.automatica ? `${icone('entrega')} entrega automática` : '',
		vendidosEmTexto(p.item.produto),
	].filter(Boolean);
	const itensDoPost: ItemDoContainer[] = [];
	if (linkValido(p.item.imagem)) itensDoPost.push(new MediaGalleryBuilder().addItems((m) => m.setURL(p.item.imagem!).setDescription(trecho(p.nome, 100))));
	itensDoPost.push(texto(`## ${trecho(p.nome, 120)}${resumo ? `\n${resumo}` : ''}`), texto(detalhes.join(' · ')));
	if (itens.length > 1) {
		const linhas = itens
			.slice(0, MAX_OPCOES_NO_POST)
			.map((x) => `${icone(temEstoque(x) ? 'cor_verde' : 'cor_vermelho')} ${nomeDaOpcao(x, 60)} — ${temEstoque(x) ? `${precoEmTexto(x)} · ${estoqueEmTexto(x.qtd)}` : 'esgotado'}`);
		if (itens.length > MAX_OPCOES_NO_POST) linhas.push(`-# ${icone('mais')} E mais ${plural(itens.length - MAX_OPCOES_NO_POST, 'opção', 'opções')} no menu.`);
		itensDoPost.push(texto(`### Opções\n${linhas.join('\n')}`));
	}
	const limites = limitesDaCompra(p.item.produto);
	if (limites) itensDoPost.push(texto(`-# ${icone('info')} ${limites[0].toUpperCase()}${limites.slice(1)}.`));
	if (cfg.pausado) itensDoPost.push(texto(`-# ${icone('pausar')} As vendas pelo Discord estão pausadas. Você ainda pode comprar direto no site.`));
	itensDoPost.push(separador());
	if (itens.length > 1 && !cfg.pausado) {
		itensDoPost.push(linha(lista(`${ID_VNDC.variante}:${p.id}`, ...opcoesNoMenu(itens)).setPlaceholder('Escolha uma opção para ver os detalhes')));
	}
	const botoes: ButtonBuilder[] = [botao(`${ID_VNDC.produto}:${p.id}`, 'Detalhes e cupom', { estilo: ButtonStyle.Primary, emoji: icone('sacola'), desativado: cfg.pausado })];
	const site = botaoDoSite(p.item.url, cfg.textos.botao || PADRAO_TEXTOS_VENDAS.botao);
	if (site) botoes.push(site);
	if (esgotado && cfg.avisos && !cfg.pausado) botoes.push(botao(`${ID_VNDC.avisar}:${p.id}:-`, 'Avisar quando chegar', { emoji: icone('sino') }));
	itensDoPost.push(linha(...botoes), texto(`-# ${icone('relogio')} ${RODAPE_DAS_VENDAS}`));
	return { components: [container(itensDoPost, corDasVendas(cfg, tema))], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
}

/** A marca do conteúdo: só edito a mensagem quando ela muda. */
export function assinaturaDe(m: { components: { toJSON(): unknown }[] }): string {
	return createHash('sha1')
		.update(JSON.stringify(m.components.map((c) => c.toJSON())))
		.digest('hex');
}

// ---------- DMs ----------

/** Texto com a imagem do lado (quando ela existe). */
export function comImagem(conteudo: string, imagem: string | null): ItemDoContainer {
	if (!linkValido(imagem)) return texto(conteudo);
	return new SectionBuilder().addTextDisplayComponents(texto(conteudo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(imagem));
}

/** A DM de "chegou ao estoque". */
export function dmDeReestoque(guild: Guild, item: ItemDaLoja, nome: string, pedidoEm: number, d: DadosDaLoja, cor: number, rotulo: string) {
	const itens: ItemDoContainer[] = [
		comImagem(`## ${icone('reestoque')} Chegou ao estoque!\n**${trecho(nome, 120)}** voltou ao estoque na **${trecho(d.loja, 60)}**.`, item.imagem),
		texto(`${icone('dinheiro')} ${precoEmTexto(item)} · ${icone('estoque')} ${estoqueEmTexto(item.qtd)}`),
		separador(),
	];
	const site = botaoDoSite(item.url, rotulo);
	if (site) itens.push(linha(site));
	itens.push(texto(`-# Você pediu esse aviso no servidor **${trecho(guild.name, 60)}** <t:${Math.floor(pedidoEm / 1000)}:R>. Era um aviso só: para outro, peça de novo.`));
	return { components: [container(itens, cor)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
}

const NOMES_DOS_METODOS: Record<string, string> = { pix: 'Pix', card: 'cartão', ltc: 'Litecoin', other: 'outra forma' };

/** A DM de "compra aprovada" (nunca com o que foi entregue: isso fica no site). */
export function dmDaCompra(c: Compra, guild: Guild, d: DadosDaLoja, cor: number, cargos: string[]) {
	const linhas = c.itens.slice(0, 10).map((x) => `• ${x.quantidade > 1 ? `${x.quantidade}× ` : ''}**${trecho(textoSeguro(x.nome).texto || 'Produto', 70)}** — ${formatarPreco(x.preco * x.quantidade, c.moeda)}`);
	if (c.itens.length > 10) linhas.push(`-# E mais ${plural(c.itens.length - 10, 'item', 'itens')}.`);
	const metodo = c.metodo ? ` · ${NOMES_DOS_METODOS[c.metodo] ?? c.metodo}` : '';
	const itens: ItemDoContainer[] = [
		texto(`## ${icone('sucesso')} Compra aprovada!\nObrigado por comprar na **${trecho(d.loja, 60)}**.`),
		texto(linhas.join('\n') || '• Sua compra'),
		texto(`${icone('dinheiro')} **Total:** ${formatarPreco(c.total, c.moeda)}${metodo}\n${icone('calendario')} <t:${Math.floor(c.pagoEm / 1000)}:f>`),
	];
	if (cargos.length) itens.push(texto(`${icone('cargo')} Você ganhou ${cargos.length > 1 ? 'os cargos' : 'o cargo'} ${cargos.map((x) => `**${trecho(x, 60)}**`).join(' e ')} no servidor **${trecho(guild.name, 60)}**.`));
	itens.push(separador(), texto('-# A entrega e o suporte da compra são pelo site da loja.'));
	if (d.site) itens.push(linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(d.site).setLabel('Ir para a loja').setEmoji(icone('loja'))));
	return { components: [container(itens, cor)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
}
