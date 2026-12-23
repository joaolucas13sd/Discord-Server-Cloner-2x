import { montarVitrine, type ProdutoDaVitrine, type Vitrine } from '../loja/divulgacao';
import { buscarLoja, formatarPreco, variacoesDoProduto, type Catalogo, type Loja, type Produto, type Variante } from '../loja/ereemby';
import { itensDoProduto, temEstoque, type ItemDaLoja } from '../loja/itens';
import { motivoDasRegras, textoSeguro } from '../loja/regras-do-discord';
import { plural } from '../util/texto';
import { trecho } from '../util/ui';
import type { ConfigVendas } from './dados';

/**
 * O que está à venda no Discord: os produtos ativos da loja, com os mesmos cuidados da Divulgação
 * (as regras do Discord e os produtos que quem cuida da loja tirou), e as opções de cada um com o
 * estoque exato.
 */

export type { ProdutoDaVitrine, Vitrine };

/**
 * As opções (variações) que as regras do Discord deixam mostrar: num produto que pode aparecer, as
 * com um nome barrado (ex.: "Steam Key +18") ficam só no site. Um produto barrado inteiro fica com
 * todas: ele só aparece se quem cuida da loja colocar de volta (e aí volta inteiro).
 */
function variacoesPermitidas(cat: Catalogo, p: Produto, lista: Variante[]): Variante[] {
	if (motivoDasRegras(p.name, p.category_id ? cat.categorias.get(p.category_id) : null)) return lista;
	return lista.filter((v) => !motivoDasRegras(v.name));
}

/** O catálogo só com as opções que podem aparecer no Discord (o preço "a partir de" e o estoque contam só elas). */
function catalogoDasVendas(cat: Catalogo): Catalogo {
	const porProduto = new Map(cat.porProduto);
	for (const p of cat.produtos) {
		const lista = cat.porProduto.get(p.id);
		if (lista) porProduto.set(p.id, variacoesPermitidas(cat, p, lista));
	}
	return { ...cat, porProduto };
}

/** A vitrine das vendas (as categorias com os produtos que aparecem). */
export const vitrineDasVendas = (cat: Catalogo, cfg: Pick<ConfigVendas, 'tirados' | 'liberados' | 'esgotados'>): Vitrine => montarVitrine(catalogoDasVendas(cat), cfg);

/** Um produto que dá para abrir no Discord (mesmo esgotado: o cliente pode pedir o aviso). */
export function produtoAVenda(v: Vitrine, id: string): ProdutoDaVitrine | null {
	return v.produtos.find((p) => p.id === id && p.escolhido) ?? null;
}

/** As opções que podem aparecer de um produto, com as variações dadas (as de agora, da loja) ou as do catálogo. */
export function itensComAsVariacoes(cat: Catalogo, p: Produto, variacoes?: Variante[]): ItemDaLoja[] {
	if (!p.has_variants) return itensDoProduto(cat, p);
	const lista = variacoes ?? cat.porProduto.get(p.id) ?? [];
	return itensDoProduto({ ...cat, porProduto: new Map([[p.id, variacoesPermitidas(cat, p, lista)]]) }, p);
}

/**
 * As opções à venda de um produto com o estoque de agora. Se a loja não responder, ficam as do
 * catálogo (que podem estar um pouco atrasadas). `exato` diz se o estoque veio agora da loja.
 */
export async function opcoesDeAgora(cat: Catalogo, p: Produto): Promise<{ itens: ItemDaLoja[]; exato: boolean }> {
	if (!p.has_variants) return { itens: itensDoProduto(cat, p), exato: true };
	try {
		return { itens: itensComAsVariacoes(cat, p, await variacoesDoProduto(p.id)), exato: true };
	} catch {
		return { itens: itensComAsVariacoes(cat, p, variacoesDoProduto.agora(p.id)), exato: false };
	}
}

/** A categoria do produto e as de cima dela (para os cupons de uma categoria inteira). */
export function categoriasDoProduto(cat: Catalogo, p: Pick<Produto, 'category_id'>): string[] {
	const lista: string[] = [];
	let id = p.category_id;
	while (id && !lista.includes(id) && lista.length < 10) {
		lista.push(id);
		id = cat.paisDasCategorias.get(id) ?? null;
	}
	return lista;
}

// ---------- Textos ----------

export { plural };

/**
 * "~~R$ 30,00~~ **R$ 20,00**" (o preço antigo só quando é maior). `simples`: sem markdown, para os
 * menus (que mostram o texto como está): "R$ 20,00 (de R$ 30,00)".
 */
export function precoEmTexto(i: Pick<ItemDaLoja, 'preco' | 'precoAntigo' | 'moeda' | 'aPartirDe'>, { simples = false } = {}): string {
	const atual = formatarPreco(i.preco, i.moeda);
	const temAntigo = !!i.precoAntigo && i.precoAntigo > i.preco && !i.aPartirDe;
	const de = i.aPartirDe ? 'a partir de ' : '';
	if (simples) return `${de}${atual}${temAntigo ? ` (de ${formatarPreco(i.precoAntigo!, i.moeda)})` : ''}`;
	return `${de}${temAntigo ? `~~${formatarPreco(i.precoAntigo!, i.moeda)}~~ ` : ''}**${atual}**`;
}

/** Texto curto sem markdown, para os menus (que mostram o texto como está, sem formatar). */
export function curto(t: string, max = 100): string {
	const limpo = t.replace(/\s+/g, ' ').trim();
	return limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo;
}

/** "12 em estoque", "esgotado" ou "disponível" (quando a loja não conta o estoque). */
export function estoqueEmTexto(qtd: number | null): string {
	if (qtd === null) return 'disponível';
	return qtd > 0 ? `${qtd.toLocaleString('pt-BR')} em estoque` : 'esgotado';
}

/** Um nome pronto para o texto das mensagens (seguindo as regras do Discord). */
export const nomeSeguro = (nome: string, max = 80) => trecho(textoSeguro(nome).texto || 'Opção', max);
/** Um nome pronto para os menus. */
export const rotuloSeguro = (nome: string, max = 100) => curto(textoSeguro(nome).texto || 'Opção', max);

/** O nome da opção sem o nome do produto repetido na frente ("Conta Steam - Nível 10" → "Nível 10"). */
export function semONomeDoProduto(produto: string, opcao: string): string {
	const p = produto.trim();
	const nome = opcao.trim();
	if (p && nome.toLowerCase().startsWith(p.toLowerCase())) {
		const resto = nome.slice(p.length).replace(/^[\s\-–—:|·]+/, '');
		if (resto) return resto;
	}
	return nome;
}

/** O nome de uma opção (sem o nome do produto na frente), seguindo as regras. */
function nomeCruDaOpcao(item: ItemDaLoja): string {
	const nome = item.variante ? semONomeDoProduto(item.produto.name, item.nome) : item.nome.trim();
	return textoSeguro(nome).texto || 'Opção';
}

/** O nome de uma opção para o texto das mensagens. */
export const nomeDaOpcao = (item: ItemDaLoja, max = 80) => trecho(nomeCruDaOpcao(item), max);
/** O nome de uma opção para os menus. */
export const rotuloDaOpcao = (item: ItemDaLoja, max = 100) => curto(nomeCruDaOpcao(item), max);

/** O começo da descrição do produto, pronto para o Discord (vazio quando não tem). */
export function resumoDoProduto(p: Produto, max = 280): string {
	const t = p.resumo?.texto?.trim();
	return t ? trecho(textoSeguro(t).texto, max) : '';
}

/** "Mínimo 2 por compra · máximo 5 por compra" (vazio sem limites). */
export function limitesDaCompra(p: Produto): string {
	const min = typeof p.min_quantity === 'number' && p.min_quantity > 1 ? p.min_quantity : null;
	const max = typeof p.max_quantity === 'number' && p.max_quantity > 0 ? p.max_quantity : null;
	return [min && `mínimo ${min} por compra`, max && `máximo ${max} por compra`].filter(Boolean).join(' · ');
}

/** "123 vendidos" quando o site mostra (vazio quando esconde). */
export function vendidosEmTexto(p: Produto): string {
	return !p.hide_sold_count && typeof p.sold_count === 'number' && p.sold_count > 0 ? plural(p.sold_count, 'vendido', 'vendidos') : '';
}

/** O item mais em conta com estoque (ou o primeiro, se tudo acabou). */
export function opcaoPadrao(itens: ItemDaLoja[]): ItemDaLoja | null {
	const comEstoque = itens.filter(temEstoque);
	const base = comEstoque.length ? comEstoque : itens;
	return base.length ? base.reduce((a, b) => (b.preco < a.preco ? b : a)) : null;
}

export const linkValido = (url: string | null | undefined): url is string => !!url && /^https?:\/\/[^\s()<>]+$/i.test(url) && url.length <= 512;

const paraMostrar = (loja: Loja | undefined) => ({
	loja: loja?.name.trim() || 'Loja',
	site: linkValido(loja?.url) ? loja!.url : null,
	banner: linkValido(loja?.banner_url) ? loja!.banner_url : null,
	icone: linkValido(loja?.icon) ? loja!.icon : null,
});
export type DadosDaLoja = ReturnType<typeof paraMostrar>;

/** O nome, o site, o banner e o ícone da loja (os já buscados, se a Ereemby não responder agora). */
export const dadosDaLoja = async (): Promise<DadosDaLoja> => paraMostrar(await buscarLoja().catch(() => buscarLoja.agora()));

/** O Discord espera 3 segundos por uma resposta: sem nada guardado, espero a loja só por este tempo. */
const ESPERA_CURTA = 1500;

/**
 * O mesmo, para responder na hora a quem tocou num botão: uso o que já tenho guardado (e renovo por
 * trás), sem fazer a pessoa esperar a Ereemby.
 */
export async function dadosDaLojaJa(): Promise<DadosDaLoja> {
	const buscando = buscarLoja().catch(() => undefined);
	const guardado = buscarLoja.agora();
	if (guardado) return paraMostrar(guardado);
	return paraMostrar(await Promise.race([buscando, new Promise<undefined>((r) => setTimeout(() => r(undefined), ESPERA_CURTA).unref?.())]));
}

/** O link é https:// e leva para a loja (ou para um destes outros sites)? Lança quando não sei o endereço da loja agora. */
export async function linkDaLoja(link: string, outros: readonly string[] = []): Promise<boolean> {
	let u: URL;
	try {
		u = new URL(link);
	} catch {
		return false;
	}
	if (u.protocol !== 'https:' || u.username || u.password || !linkValido(u.href)) return false;
	const { site } = await dadosDaLoja();
	if ([...(site ? [new URL(site).hostname] : []), ...outros].some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`))) return true;
	if (!site) throw new Error('não consegui conferir o endereço da loja');
	return false;
}
