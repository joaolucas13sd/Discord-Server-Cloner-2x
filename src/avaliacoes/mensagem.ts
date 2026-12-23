import fs from 'node:fs';
import path from 'node:path';
import { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MessageFlags, SectionBuilder, ThumbnailBuilder, escapeMarkdown } from 'discord.js';
import { icone } from '../emojis';
import type { Catalogo, Produto, Variante } from '../loja/ereemby';
import { linkHttp, type Avaliacao } from '../loja/loja-publica';
import { motivoDasRegras, textoSeguro } from '../loja/regras-do-discord';
import { FUSO_BRASILIA, escreverData } from '../util/tempo';
import { container, linha, separador, texto, type ItemDoContainer } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { NOME_DA_ARTE, PASTA_DA_ARTE, ROXO_DA_ARTE, arteDaAvaliacao, type ArteDaAvaliacao } from './arte';
import { BOTAO_DA_LOJA, PADRAO_TEXTOS_FEEDBACKS, visualDe, type ConfigAvaliacoes, type TextosDosFeedbacks, type VisualDosFeedbacks } from './dados';

/**
 * O post de uma avaliação do site (Components V2): o banner de feedback, a nota em estrelas com quem
 * avaliou e o produto (e a foto da pessoa ao lado), o comentário em citação, as fotos do cliente e, no
 * fim, o botão que leva para o mesmo produto. As cores são sempre as da marca. Nada do pedido ou do
 * e-mail (a Ereemby nem manda).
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
/** Um comentário curto, de uma linha, sai em letras maiores. */
const COMENTARIO_CURTO = 90;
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
function citar(t: string, max: number, limite: number, destacar = false): string {
	const limpo = t
		.replace(/\r\n?/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
	const curto = limpo.length > max ? `${limpo.slice(0, max - 1).trimEnd()}…` : limpo;
	const linhas = curto.split('\n');
	const marca = destacar && linhas.length === 1 && curto.length <= COMENTARIO_CURTO ? '> ### ' : '> ';
	const citadas = linhas.slice(0, MAX_LINHAS).map((l) => `${marca}${escapar(l.trim())}`);
	if (linhas.length > MAX_LINHAS) citadas[MAX_LINHAS - 1] += ' …';
	const tudo = citadas.join('\n');
	// Uma barra solta no fim do corte escaparia o "…"
	return tudo.length <= limite ? tudo : `${tudo.slice(0, limite - 1).replace(/\\+$/, '')}…`;
}

/** Parênteses no endereço quebrariam o link em markdown. */
const paraLink = (u: string) => u.replace(/\(/g, '%28').replace(/\)/g, '%29');

/** ★★★★☆ com as estrelas amarelas da marca; sem os ícones, com as do teclado. */
export function estrelas(nota: number): string {
	const n = Math.min(5, Math.max(0, Math.round(nota)));
	const cheia = icone('estrela_nota');
	const vazia = icone('estrela_apagada');
	// Antes dos ícones chegarem ao Discord, os dois seriam o mesmo emoji: a nota ficaria errada
	if (!cheia.startsWith('<') || !vazia.startsWith('<')) return `${'★'.repeat(n)}${'☆'.repeat(5 - n)}`;
	return `${cheia.repeat(n)}${vazia.repeat(5 - n)}`;
}

/** O que a nota quer dizer, em palavras. */
const AVALIACAO_DA_NOTA = ['', 'Experiência ruim', 'Experiência regular', 'Boa experiência', 'Experiência muito boa!', 'Experiência excelente!'] as const;

/** A nota em corações: cheios (do roxo ao dourado) e vazios (só o contorno); sem os ícones, com os do teclado. */
export function coracoes(nota: number): string {
	const n = Math.min(5, Math.max(0, Math.round(nota)));
	const cheio = icone('coracao_cheio');
	const vazio = icone('coracao_contorno');
	if (!cheio.startsWith('<') || !vazio.startsWith('<')) return `${'💜'.repeat(n)}${'🤍'.repeat(5 - n)}`;
	return `${cheio.repeat(n)}${vazio.repeat(5 - n)}`;
}

/** A data no horário de Brasília: 16/12/2026. */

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
	// Fora do catálogo (pelo webhook): confiro o nome que veio na compra
	if (!produto) return a.produtoNome ? (motivoDasRegras(a.produtoNome, null) ?? (a.varianteNome ? motivoDasRegras(a.varianteNome) : null)) : null;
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
	components: (ItemDoContainer | ReturnType<typeof container>)[];
	flags: MessageFlags.IsComponentsV2;
	allowedMentions: { parse: never[] };
	/** O banner de feedback ou a arte, quando a mensagem tem um. */
	files: { attachment: Buffer; name: string }[];
}

/** As variáveis dos textos, para o painel explicar. */
export const VARIAVEIS_DOS_FEEDBACKS = ['coracoes', 'estrelas', 'nota', 'avaliacao', 'cliente', 'loja', 'produto', 'nome_produto', 'data', 'comentario', 'icone_data', 'icone_produto', 'icone_loja', 'icone_comentario'] as const;
type Valores = Record<(typeof VARIAVEIS_DOS_FEEDBACKS)[number], string>;

/** Numa passada só: um valor que tenha "{loja}" escrito dentro não é trocado de novo. */
const preencher = (modelo: string, v: Valores) => modelo.replace(/\{([a-z_]+)\}/g, (tudo, nome: string) => (Object.hasOwn(v, nome) ? v[nome as keyof Valores] : tudo)).trim();

/** O banner do produto avaliado: o da opção comprada, o primeiro do produto ou o que veio na compra. */
export function bannerDaAvaliacao(a: Avaliacao, cat: Catalogo | undefined): string | null {
	const { produto, variante } = produtoDaAvaliacao(a, cat);
	return linkHttp(variante?.image) ?? linkHttp([...(produto?.images ?? [])].sort((x, y) => x.position - y.position)[0]?.url) ?? linkHttp(a.imagemDoProduto);
}

/** Os textos de uma mensagem que já está no canal, juntos. */
export function textosDaMensagem(componentes: readonly unknown[]): string {
	const achados: string[] = [];
	const olhar = (x: unknown) => {
		const c = (x && typeof (x as { toJSON?: unknown }).toJSON === 'function' ? (x as { toJSON: () => unknown }).toJSON() : x) as { content?: unknown; components?: unknown[] } | null;
		if (typeof c?.content === 'string') achados.push(c.content);
		for (const filho of c?.components ?? []) olhar(filho);
	};
	for (const c of componentes) olhar(c);
	return achados.join('\n');
}

/**
 * Esses textos (de uma mensagem que eu postei antes de guardar o id dela) são dessa avaliação? Só com
 * tudo igual: a nota (em estrelas ou, nas antigas, em corações), quem avaliou, a data, o produto e o começo do comentário.
 */
export function pareceDaAvaliacao(escrito: string, a: Avaliacao, cat: Catalogo | undefined): boolean {
	const { produto } = produtoDaAvaliacao(a, cat);
	const nome = produto?.name.trim() ?? a.produtoNome?.trim();
	const comentario = a.comentario ? escapar(textoSeguro(textoDoCliente(a.comentario)).texto.split('\n')[0].trim().slice(0, 40)) : '';
	return (
		(escrito.match(/<a?:(?:coracao_nota|coracao_cheio|estrela_nota|estrela_cheia)\w*:\d+>|💜|★/gu)?.length ?? 0) === a.nota &&
		// As mais antigas saíram com a data no horário de Brasília, qualquer que fosse o fuso do bot
		(escrito.includes(escreverData(a.criadaEm)) || escrito.includes(escreverData(a.criadaEm, 'data', FUSO_BRASILIA))) &&
		(!a.autor || escrito.includes(escapar(corte(textoSeguro(a.autor.nome).texto, 80)))) &&
		!!nome &&
		escrito.includes(escapar(corte(textoSeguro(nome).texto, 60).replace(/…$/, ''))) &&
		escrito.includes(comentario)
	);
}

type CfgDaMensagem = Pick<ConfigAvaliacoes, 'mostrarFotos' | 'mostrarCliente' | 'visual'>;

/** O nome exato do que foi comprado: o produto e a opção escolhida (fora do catálogo, os que vieram na compra). */
function nomeDoAvaliado(a: Avaliacao, cat: Catalogo | undefined): string {
	const { produto, variante } = produtoDaAvaliacao(a, cat);
	const doProduto = produto ? textoSeguro(produto.name.trim()).texto || 'Produto' : (a.produtoNome && textoSeguro(a.produtoNome.trim()).texto) || 'Produto da loja';
	const daVariacao = produto && variante ? textoSeguro(variante.name.trim()).texto : !produto && a.varianteNome ? textoSeguro(a.varianteNome.trim()).texto : '';
	return corte(daVariacao && daVariacao !== doProduto ? `${doProduto} | ${daVariacao}` : doProduto, 200);
}

/** Quem avaliou, sem formatação: o nome público, ou "Cliente anônimo", ou "Cliente da loja". */
const quemAvaliou = (a: Avaliacao, cfg: CfgDaMensagem) =>
	cfg.mostrarCliente && a.autor ? corte(textoSeguro(a.autor.nome).texto || 'Cliente', 80) : cfg.mostrarCliente && a.anonima ? 'Cliente anônimo' : 'Cliente da loja';

const comentarioSeguro = (a: Avaliacao) => (a.comentario ? textoSeguro(textoDoCliente(a.comentario)).texto.trim() : '');

/**
 * A mensagem pronta para o canal, com o que o servidor escolheu para o topo. Sem poder anexar arquivos
 * (ou se a imagem falhar), ela sai com o banner do produto.
 */
export async function mensagemPronta(a: Avaliacao, ctx: ContextoDaAvaliacao, cfg: CfgDaMensagem, podeAnexar = true): Promise<MensagemDaAvaliacao> {
	const { topo } = visualDe(cfg);
	const semNada: Topo = { arte: null, arquivo: null };
	if (!podeAnexar) return mensagemDaAvaliacao(a, ctx, cfg, semNada);
	if (topo === 'feedback' || topo === 'parado') return mensagemDaAvaliacao(a, ctx, cfg, { arte: null, arquivo: await bannerDeFeedback(topo) });
	if (topo !== 'arte') return mensagemDaAvaliacao(a, ctx, cfg, semNada);
	const arte = await arteDaAvaliacao({ nome: quemAvaliou(a, cfg), nota: a.nota, produto: nomeDoAvaliado(a, ctx.catalogo), comentario: comentarioSeguro(a) || null, criadaEm: a.criadaEm });
	return mensagemDaAvaliacao(a, ctx, cfg, arte ? { arte, arquivo: { attachment: arte.imagem, name: NOME_DA_ARTE } } : { arte: null, arquivo: await bannerDeFeedback('feedback') });
}

/** Todos os textos de uma mensagem (V2) juntos: o Discord aceita até 4000. */
const MAX_TEXTO_DA_MENSAGEM = 4000;
/** Um texto editado que fica maior que isso depois de preenchido volta ao padrão. */
const MAX_TEXTO_PREENCHIDO = 900;

/** A mensagem da avaliação, pronta para o canal. */
export function mensagemDaAvaliacao(a: Avaliacao, ctx: ContextoDaAvaliacao, cfg: CfgDaMensagem, topo: Topo = { arte: null, arquivo: null }): MensagemDaAvaliacao {
	const visual = visualDe(cfg);
	const itens = (() => {
		// Textos editados compridos com um comentário comprido: o comentário encurta; em último caso, os textos do padrão
		for (const limite of [LIMITE_COMENTARIO, 900, 300]) {
			const r = montar(a, ctx, cfg, visual, limite, topo);
			if (r.tamanho <= MAX_TEXTO_DA_MENSAGEM) return r.itens;
		}
		return montar(a, ctx, cfg, { ...visual, textos: { ...PADRAO_TEXTOS_FEEDBACKS } }, LIMITE_COMENTARIO, topo).itens;
	})();
	return {
		components: visual.formato === 'simples' ? itens : [container(itens, ROXO_DA_ARTE)],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
		files: topo.arquivo ? [topo.arquivo] : [],
	};
}

/**
 * A página do produto que o cliente comprou. Se ele saiu do site (ou foi desativado), a do produto à
 * venda com o mesmo nome, se houver um só (a loja recriou o cadastro). null = não está mais no site.
 */
export function paginaDoProduto(a: Avaliacao, cat: Catalogo | undefined): string | null {
	const { produto } = produtoDaAvaliacao(a, cat);
	if (produto && produto.active !== false) return linkHttp(produto.url);
	const igual = (t: string | null | undefined) => t?.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
	const nome = igual(produto?.name ?? a.produtoNome);
	const outros = nome ? (cat?.produtos ?? []).filter((p) => p.active !== false && igual(p.name) === nome) : [];
	return outros.length === 1 ? linkHttp(outros[0].url) : null;
}

/** O que vai em cima: um arquivo do bot ou nada (null = o topo escolhido não é um arquivo). */
interface Topo {
	arte: ArteDaAvaliacao | null;
	arquivo: { attachment: Buffer; name: string } | null;
}

/** Os banners de feedback, lidos do disco uma vez só. */
const banners = new Map<string, Promise<Buffer>>();
export async function bannerDeFeedback(qual: 'feedback' | 'parado'): Promise<Topo['arquivo']> {
	const nome = qual === 'feedback' ? 'banner.gif' : 'banner.png';
	try {
		if (!banners.has(nome)) banners.set(nome, fs.promises.readFile(path.join(PASTA_DA_ARTE, nome)));
		return { attachment: await banners.get(nome)!, name: `feedback-${nome}` };
	} catch (e) {
		banners.delete(nome);
		console.warn(`Feedbacks do site: não consegui ler o banner: ${explicarErro(e)}`);
		return null;
	}
}

function montar(a: Avaliacao, ctx: ContextoDaAvaliacao, cfg: CfgDaMensagem, visual: VisualDosFeedbacks, limiteDoComentario: number, { arte, arquivo }: Topo): { itens: ItemDoContainer[]; tamanho: number } {
	const nomeDoProduto = nomeDoAvaliado(a, ctx.catalogo);
	const nomeDaLoja = ctx.loja?.nome ? corte(textoSeguro(ctx.loja.nome).texto, 80) : '';
	const mostraQuem = cfg.mostrarCliente && a.autor;
	const quem = `**${escapar(quemAvaliou(a, cfg))}**`;
	const pagina = paginaDoProduto(a, ctx.catalogo);
	const comentario = comentarioSeguro(a);
	const valores: Valores = {
		coracoes: coracoes(a.nota),
		estrelas: estrelas(a.nota),
		nota: String(a.nota),
		avaliacao: AVALIACAO_DA_NOTA[a.nota] ?? '',
		cliente: quem,
		loja: escapar(nomeDaLoja || 'a loja'),
		produto: pagina ? `[${escapar(nomeDoProduto)}](${paraLink(pagina)})` : escapar(nomeDoProduto),
		nome_produto: escapar(nomeDoProduto),
		data: escreverData(a.criadaEm),
		comentario: comentario ? citar(comentario, MAX_COMENTARIO, limiteDoComentario, true) : '',
		icone_data: icone('calendario'),
		icone_produto: icone('pacote'),
		icone_loja: icone('loja'),
		icone_comentario: icone('chat'),
	};
	const parte = (nome: keyof TextosDosFeedbacks, extra = 0) => {
		const pronto = preencher(visual.textos[nome], valores);
		return pronto.length > MAX_TEXTO_PREENCHIDO + extra ? preencher(PADRAO_TEXTOS_FEEDBACKS[nome], valores) : pronto;
	};
	const itens: ItemDoContainer[] = [];
	let tamanho = 0;
	const escrever = (t: string) => {
		tamanho += t.length;
		return texto(t);
	};
	/** Uma parte nova da mensagem: com a linha antes, se não for a primeira. */
	const nova = (...partes: ItemDoContainer[]) => {
		if (itens.length && visual.divisores) itens.push(separador());
		itens.push(...partes);
	};

	// 1. O banner de feedback, a arte ou o banner do produto
	if (arquivo) {
		const descricao = corte([`Feedback de ${quemAvaliou(a, cfg)}: ${a.nota} de 5 estrelas para ${nomeDoProduto}.`, comentario].filter(Boolean).join(' '), 1000);
		nova(new MediaGalleryBuilder().addItems((m) => m.setURL(`attachment://${arquivo.name}`).setDescription(arte ? descricao : 'Mais um feedback da Rei dos Nitros')));
	}
	// Sem poder anexar o banner de feedback (ou a arte), o do produto fica no lugar
	const banner = visual.topo !== 'nenhum' && !arquivo ? bannerDaAvaliacao(a, ctx.catalogo) : null;
	if (banner) nova(new MediaGalleryBuilder().addItems((m) => m.setURL(banner).setDescription(corte(nomeDoProduto, 100))));

	// 2. A nota, quem avaliou (com a foto ao lado) e o produto
	// Na arte já estão o nome, a nota e o comentário: aqui fica só o que alguém editou no painel, ou o que não coube nela
	const naArte = (nome: 'cabecalho' | 'comentario', inteiro: boolean | undefined) => !!inteiro && visual.textos[nome] === PADRAO_TEXTOS_FEEDBACKS[nome];
	const cabeca = naArte('cabecalho', arte?.nomeInteiro) ? '' : parte('cabecalho');
	// Quem não tem foto (ou não quer aparecer) fica com o ícone da loja: todas têm o mesmo desenho
	const foto = (mostraQuem ? a.autor!.avatar : null) ?? ctx.loja?.icone ?? null;
	if (cabeca) nova(foto ? new SectionBuilder().addTextDisplayComponents(escrever(cabeca)).setThumbnailAccessory(new ThumbnailBuilder().setURL(foto)) : escrever(cabeca));

	// 3. O comentário (e o que mais o cliente marcou), as fotos e a resposta da loja
	const corpo: string[] = [];
	const doCliente = comentario && !naArte('comentario', arte?.comentarioInteiro) ? parte('comentario', limiteDoComentario) : '';
	if (doCliente) corpo.push(doCliente);
	if (a.opinioes.length) {
		const opinioes = a.opinioes.map((t) => escapar(corte(textoSeguro(textoDoCliente(nomeDaOpiniao(t))).texto, 60))).filter(Boolean);
		if (opinioes.length) corpo.push(`-# ${corte(opinioes.join(' · '), LIMITE_OPINIOES).replace(/\\+…$/, '…')}`);
	}
	if (!cfg.mostrarFotos && a.imagens.length) corpo.push(`-# ${icone('imagem')} Com ${plural(a.imagens.length, 'foto', 'fotos')} no site.`);
	if (corpo.length) nova(escrever(corpo.join('\n')));
	const fotos = cfg.mostrarFotos ? a.imagens : [];
	const naGrade = fotos.slice(0, FOTOS_NA_GRADE);
	if (naGrade.length) itens.push(new MediaGalleryBuilder().addItems(naGrade.map((f, k) => ({ media: { url: f }, description: `Foto ${k + 1} do cliente` }))));
	const sobraram = fotos.slice(naGrade.length);
	if (sobraram.length) itens.push(escrever(`-# ${icone('imagem')} Mais fotos: ${linksDasFotos(sobraram, naGrade.length + 1)}`));
	// A resposta é da loja: os links dela continuam abrindo
	const resposta = visual.mostrarResposta && a.resposta ? textoSeguro(semMencoes(a.resposta)).texto : '';
	if (resposta) itens.push(escrever([parte('resposta'), citar(resposta, MAX_RESPOSTA, LIMITE_RESPOSTA)].filter(Boolean).join('\n')));

	// 4. O rodapé e o texto a mais (de fábrica, nenhum dos dois), e o botão para o mesmo produto
	const fim = [parte('rodape'), parte('extra')].filter(Boolean).join('\n');
	if (fim) nova(escrever(fim));
	// Tudo apagado nos textos e sem comentário: a mensagem não pode sair vazia (nem só com o botão)
	if (!itens.length) itens.push(escrever(valores.estrelas));
	// O produto saiu do site: o botão leva para a loja e diz isso, em vez de um link que não abre
	const destino = pagina ?? linkHttp(ctx.loja?.url);
	const doBotao = visual.botao && !pagina ? BOTAO_DA_LOJA : visual.botao;
	const rotulo = corte(preencher(doBotao, { ...valores, produto: nomeDoProduto, nome_produto: nomeDoProduto, loja: nomeDaLoja || 'a loja', cliente: mostraQuem ? a.autor!.nome : 'cliente' }), 80);
	if (rotulo && destino && destino.length <= 512) nova(linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(destino).setLabel(rotulo).setEmoji(icone(pagina ? 'carrinho' : 'loja'))));
	return { itens, tamanho };
}
