import { MediaGalleryBuilder, MessageFlags, SectionBuilder, ThumbnailBuilder, escapeMarkdown } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import type { Catalogo, Produto, Variante } from '../loja/ereemby';
import { linkHttp, type Avaliacao } from '../loja/loja-publica';
import { motivoDasRegras, textoSeguro } from '../loja/regras-do-discord';
import { container, separador, texto, type ItemDoContainer } from '../util/ui';
import type { ConfigAvaliacoes } from './dados';

/**
 * O post de uma avaliação do site (Components V2): o banner do produto, a nota em corações, quem
 * avaliou (com a foto ao lado) e a loja, o comentário, as fotos do cliente e, no fim, a data e o
 * nome exato do produto. Nada do pedido ou do e-mail (a Ereemby nem manda).
 */

export interface ContextoDaAvaliacao {
	/** O catálogo da loja (nome, link e imagem do produto avaliado). */
	catalogo: Catalogo | undefined;
	/** A loja (nome e ícone no rodapé, e o link quando o produto não tem página). */
	loja: { nome: string; icone: string | null; url: string | null } | null;
}

/** Fotos do cliente na galeria da mensagem (o Discord aceita até 10; as outras vão como link). */
export const FOTOS_NA_GRADE = 4;
/**
 * Tamanho do comentário e da resposta e do texto pronto, com as marcações. Todos os textos da
 * mensagem juntos vão até 4000 caracteres no Discord: a soma dos limites daqui fica abaixo disso.
 */
const MAX_COMENTARIO = 1300;
const LIMITE_COMENTARIO = 1700;
const MAX_RESPOSTA = 600;
const LIMITE_RESPOSTA = 700;
const MAX_LINHAS = 15;
const LIMITE_OPINIOES = 300;
/** Os links das fotos que não couberam na galeria. */
const MAX_CAMPO = 600;

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/** Corta sem escapar nada (para o autor, o título e o rodapé, que o Discord mostra como texto puro). */
function corte(t: string, max: number): string {
	const limpo = t.replace(/\s+/g, ' ').trim();
	return limpo.length > max ? `${limpo.slice(0, max - 1).trimEnd()}…` : limpo;
}

/** Todo o markdown do Discord escapado, títulos, listas e links com nome também (todos, não só o primeiro). */
const escapar = (t: string) => escapeMarkdown(t, { heading: true, bulletedList: true, numberedList: true }).replace(/\[/g, '\\[');

/** Sem menções (<@id>, <@&id>, <#id>, </comando:id>): o texto de fora não marca ninguém nem aponta canais. */
export const semMencoes = (t: string) => t.replace(/<(?:@[!&]?|#)\d{5,25}>|<\/[^<>:\n]{1,64}:\d{5,25}>/gu, '').replace(/[ \t]{2,}/g, ' ');

/**
 * O texto do cliente sem links que abram (o endereço fica, sem o https://) e sem menções: uma
 * avaliação não vira um link de golpe no canal.
 */
export const textoDoCliente = (t: string) => semMencoes(t).replace(/https?:\/\//giu, '');

/**
 * O texto em citação ("> "), sem virar formatação do Discord: até `max` caracteres do texto e
 * `limite` do resultado (as marcações e as barras do escape também contam).
 */
function citar(t: string, max: number, limite: number): string {
	const limpo = t
		.replace(/\r\n?/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
	const curto = limpo.length > max ? `${limpo.slice(0, max - 1).trimEnd()}…` : limpo;
	const linhas = curto.split('\n');
	const citadas = linhas.slice(0, MAX_LINHAS).map((l) => `> ${escapar(l.trim())}`);
	if (linhas.length > MAX_LINHAS) citadas[MAX_LINHAS - 1] += ' …';
	const tudo = citadas.join('\n');
	// Uma barra solta no fim do corte escaparia o "…"
	return tudo.length <= limite ? tudo : `${tudo.slice(0, limite - 1).replace(/\\+$/, '')}…`;
}

/** Parênteses no endereço quebrariam o link em markdown. */
const paraLink = (u: string) => u.replace(/\(/g, '%28').replace(/\)/g, '%29');

/** ★★★★☆ com os ícones do tema (estrela cheia e vazia); sem eles, com as estrelas do teclado. */
export function estrelas(nota: number): string {
	const n = Math.min(5, Math.max(0, Math.round(nota)));
	const cheia = icone('estrela_cheia');
	const vazia = icone('estrela');
	// Antes dos ícones chegarem ao Discord, os dois seriam o mesmo emoji: a nota ficaria errada
	if (!cheia.startsWith('<') || !vazia.startsWith('<')) return `${'★'.repeat(n)}${'☆'.repeat(5 - n)}`;
	return `${cheia.repeat(n)}${vazia.repeat(5 - n)}`;
}

/** A nota em corações: cheios (metade roxo, metade amarelo) e vazios; sem os ícones, com os do teclado. */
export function coracoes(nota: number): string {
	const n = Math.min(5, Math.max(0, Math.round(nota)));
	const cheio = icone('coracao_nota');
	const vazio = icone('coracao_vazio');
	if (!cheio.startsWith('<') || !vazio.startsWith('<')) return `${'💜'.repeat(n)}${'🤍'.repeat(5 - n)}`;
	return `${cheio.repeat(n)}${vazio.repeat(5 - n)}`;
}

/** A data no horário de Brasília: 16/12/2026. */
export const dataDaAvaliacao = (ms: number) => new Date(ms).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });

/** "entrega-rapida" → "Entrega rapida"; um nome já escrito ("Entrega rápida") fica como está. */
export function nomeDaOpiniao(t: string): string {
	const limpo = t.trim();
	if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(limpo)) return limpo;
	const comEspacos = limpo.replace(/[-_]+/g, ' ');
	return comEspacos.charAt(0).toUpperCase() + comEspacos.slice(1);
}

/** O produto e a variação avaliados, no catálogo (undefined se não estiverem lá). */
export function produtoDaAvaliacao(a: Avaliacao, cat: Catalogo | undefined): { produto?: Produto; variante?: Variante; categoria: string | null } {
	const produto = a.produtoId ? cat?.produtos.find((p) => p.id === a.produtoId) : undefined;
	const variante = a.varianteId ? cat?.variantes.find((v) => v.id === a.varianteId) : undefined;
	const categoria = produto?.category_id ? (cat?.categorias.get(produto.category_id) ?? null) : null;
	return { produto, variante, categoria };
}

/**
 * Por que a avaliação não pode ir para o Discord (null = pode): o produto é dos que as regras do
 * Discord não deixam divulgar (a não ser que tenha sido liberado no painel), ou a opção avaliada é.
 */
export function motivoParaFicarDeFora(a: Avaliacao, cat: Catalogo | undefined, liberados: ReadonlySet<string>): string | null {
	const { produto, variante, categoria } = produtoDaAvaliacao(a, cat);
	if (!produto) return null;
	const regra = motivoDasRegras(produto.name, categoria);
	// Produto liberado: todas as opções dele valem (como na Divulgação e nas Vendas)
	if (regra) return liberados.has(produto.id) ? null : regra;
	return variante ? motivoDasRegras(variante.name) : null;
}

/** A avaliação passa nos filtros do servidor (nota mínima e só com comentário)? */
export const passaNosFiltros = (a: Avaliacao, cfg: Pick<ConfigAvaliacoes, 'notaMinima' | 'soComComentario'>) =>
	a.nota >= cfg.notaMinima && (!cfg.soComComentario || a.comentario !== null);

/** Junta os links das fotos que não couberam na galeria. */
function linksDasFotos(fotos: string[], primeiraFoto: number): string {
	let valor = '';
	fotos.forEach((f, k) => {
		const link = `[Foto ${primeiraFoto + k}](${paraLink(f)})`;
		const junto = valor ? `${valor} · ${link}` : link;
		if (junto.length <= MAX_CAMPO) valor = junto;
	});
	return valor;
}

export interface MensagemDaAvaliacao {
	components: ReturnType<typeof container>[];
	flags: MessageFlags.IsComponentsV2;
	allowedMentions: { parse: never[] };
}

/** A mensagem da avaliação, pronta para o canal. */
export function mensagemDaAvaliacao(a: Avaliacao, ctx: ContextoDaAvaliacao, cfg: Pick<ConfigAvaliacoes, 'mostrarFotos' | 'mostrarCliente'>): MensagemDaAvaliacao {
	const { produto, variante } = produtoDaAvaliacao(a, ctx.catalogo);
	const doProduto = produto ? textoSeguro(produto.name.trim()).texto || 'Produto' : 'Produto da loja';
	const daVariacao = produto && variante ? textoSeguro(variante.name.trim()).texto : '';
	// O nome exato do que foi comprado: o produto e a opção escolhida
	const nomeDoProduto = corte(daVariacao && daVariacao !== doProduto ? `${doProduto} | ${daVariacao}` : doProduto, 200);
	const paginaDoProduto = linkHttp(produto?.url);
	const nomeDaLoja = ctx.loja?.nome ? corte(textoSeguro(ctx.loja.nome).texto, 80) : '';
	const itens: ItemDoContainer[] = [];

	// 1. O banner do produto
	const banner = linkHttp(variante?.image) ?? linkHttp([...(produto?.images ?? [])].sort((x, y) => x.position - y.position)[0]?.url);
	if (banner) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL(banner).setDescription(corte(nomeDoProduto, 100))), separador());

	// 2. A nota, quem avaliou (com a foto ao lado) e a loja avaliada
	const mostraQuem = cfg.mostrarCliente && a.autor;
	const quem = mostraQuem ? `**${escapar(corte(textoSeguro(a.autor!.nome).texto || 'Cliente', 80))}**` : a.anonima && cfg.mostrarCliente ? '**Cliente anônimo**' : '**Cliente da loja**';
	const avaliou = `${quem} avaliou **${escapar(nomeDaLoja || 'a loja')}**`;
	const cabeca = `## ${coracoes(a.nota)}\n${avaliou}`;
	const foto = mostraQuem ? a.autor!.avatar : null;
	if (foto) itens.push(new SectionBuilder().addTextDisplayComponents(texto(cabeca)).setThumbnailAccessory(new ThumbnailBuilder().setURL(foto)));
	else itens.push(texto(cabeca));

	// 3. O comentário (e o que mais o cliente marcou), as fotos e a resposta da loja
	const corpo: string[] = [];
	const comentario = a.comentario ? textoSeguro(textoDoCliente(a.comentario)).texto : '';
	if (comentario) corpo.push(citar(comentario, MAX_COMENTARIO, LIMITE_COMENTARIO));
	if (a.opinioes.length) {
		const opinioes = a.opinioes.map((t) => escapar(corte(textoSeguro(textoDoCliente(nomeDaOpiniao(t))).texto, 60))).filter(Boolean);
		if (opinioes.length) corpo.push(`-# ${corte(opinioes.join(' · '), LIMITE_OPINIOES).replace(/\\+…$/, '…')}`);
	}
	if (!cfg.mostrarFotos && a.imagens.length) corpo.push(`-# ${icone('imagem')} Com ${plural(a.imagens.length, 'foto', 'fotos')} no site.`);
	if (corpo.length) itens.push(separador(), texto(corpo.join('\n')));
	const fotos = cfg.mostrarFotos ? a.imagens : [];
	const naGrade = fotos.slice(0, FOTOS_NA_GRADE);
	if (naGrade.length) itens.push(new MediaGalleryBuilder().addItems(...naGrade.map((f, k) => (m: any) => m.setURL(f).setDescription(`Foto ${k + 1} do cliente`))));
	const sobraram = fotos.slice(naGrade.length);
	if (sobraram.length) itens.push(texto(`-# ${icone('imagem')} Mais fotos: ${linksDasFotos(sobraram, naGrade.length + 1)}`));
	// A resposta é da loja: os links dela continuam abrindo
	const resposta = a.resposta ? textoSeguro(semMencoes(a.resposta)).texto : '';
	if (resposta) itens.push(texto(`**${icone('loja')} Resposta da loja**\n${citar(resposta, MAX_RESPOSTA, LIMITE_RESPOSTA)}`));

	// 4. A data e o nome exato do produto (com o link da página dele, ou o da loja)
	const destino = paginaDoProduto ?? linkHttp(ctx.loja?.url);
	const produtoNoRodape = destino ? `[${escapar(nomeDoProduto)}](${paraLink(destino)})` : escapar(nomeDoProduto);
	itens.push(separador(), texto(`${icone('calendario')} ${dataDaAvaliacao(a.criadaEm)} | ${icone('pacote')} Produto: ${produtoNoRodape}`));

	return { components: [container(itens, corDoTema())], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}
