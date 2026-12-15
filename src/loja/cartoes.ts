import { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MessageFlags, escapeMarkdown, type Guild, type MediaGalleryItemBuilder } from 'discord.js';
import { FUSO, partesNoFuso } from '../agendamentos/tempo';
import { emojiDoBotao, emojiPorNome, icone, trocarAtalhos } from '../emojis';
import type { TextosDaAtualizacao, TextosDoJogo } from '../tipos';
import { botao, container, linha, separador, texto, trecho, type ItemDoContainer } from '../util/ui';
import { formatarPreco } from './ereemby';
import { ID_LOJA } from './ids';
import { iconeDoDado, type AbaDaConta, type Conta, type ItemDaLoja } from './itens';
import { infoDoMinecraft, type CartaoGerado, type PedidoDoCartao } from './minecraft';
import { dataPorExtenso, type Novidade } from './novidades';
import { abasDaConta, visaoDaAba } from './brawl';
import { itensDaPagina, paginaValida, paginasDaAba, type BannerGerado } from './vestiario-banner';

/**
 * Os posts dos produtos: o do jogo novo (estilo vitrine: título com link, capa grande, o botão
 * Comprar Agora e rodapé) e o da conta nova no estoque (dados da conta, imagens, código e os
 * botões Comprar e preço).
 */

export const COR_JOGOS = 0x895cf5;
/** Verde: produto novo à venda. */
export const COR_PRODUTOS = 0x22c55e;
export const COR_CONTAS = 0xe0262e;
/** Laranja, como os botões do site. */
export const COR_ATUALIZACOES = 0xf59e0b;

export interface DadosDoPost {
	/** Nome da loja. */
	loja: string;
	cor: number;
	cargoId: string | null;
}

/** O post de jogo também leva os textos escolhidos no painel (a cor já vem resolvida: a da capa ou a escolhida). */
export interface DadosDoJogo extends DadosDoPost {
	textos: TextosDoJogo;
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

/** Os textos do post de jogo quando ninguém mudou nada no painel. */
export const PADRAO_TEXTOS_JOGO: Readonly<TextosDoJogo> = {
	destaque: ':sucesso: **Já disponível na {loja}!**',
	lista: ':chave: {unidades}\n:raio: {entrega}\n:cadeado: Compra 100% segura',
	rodape: '{LOJA} • NOVO NO CATÁLOGO',
	botao: 'Comprar Agora',
};

/** Os textos do post de produto novo quando ninguém mudou nada no painel. */
export const PADRAO_TEXTOS_PRODUTO: Readonly<TextosDoJogo> = {
	destaque: ':sucesso: **Novo na {loja}!**',
	lista: ':moedas: **Preço:** {preco}\n:chave: {unidades}\n:raio: {entrega}\n:cadeado: Compra 100% segura',
	rodape: '{LOJA} • NOVO NA LOJA',
	botao: 'Comprar Agora',
};

/** As palavras que os textos do post de jogo aceitam, com o que cada uma vira. */
export const PALAVRAS_DO_JOGO = [
	['{jogo}', 'nome do jogo'],
	['{loja}', 'nome da loja'],
	['{preco}', 'preço'],
	['{qtd}', 'só o número de unidades'],
	['{unidades}', '[10] unidades disponíveis'],
	['{entrega}', 'Entrega imediata ou pelo atendimento'],
] as const;

/** As do post de produto novo: as mesmas, com {produto} no lugar de {jogo} (o preço pode ser "a partir de"). */
export const PALAVRAS_DO_PRODUTO = [
	['{produto}', 'nome do produto'],
	['{loja}', 'nome da loja'],
	['{preco}', 'preço (a partir de R$ X, se as variações têm preços diferentes)'],
	['{qtd}', 'só o número de unidades'],
	['{unidades}', '[10] unidades disponíveis'],
	['{entrega}', 'Entrega imediata ou pelo atendimento'],
] as const;

const PALAVRA = /\{(\w{1,20})\}/g;
const QUANTIDADE = /\{(qtd|unidades)\}/i;
const encurtar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
/** O Discord só aceita botão de link com endereço http(s) de até 512 caracteres. */
const linkDeBotao = (url: string) => /^https?:\/\/\S+$/i.test(url) && url.length <= 512;

/**
 * Troca as palavras ({jogo} ou {produto}, {loja}...) pelos dados do item e os :ícones: pelos emojis. Em
 * maiúsculas ({LOJA}), o valor sai em maiúsculas. Linhas com {qtd} ou {unidades} somem quando a
 * loja não controla o estoque. `rotulo`: para o texto de um botão (sem markdown e sem emojis).
 */
export function preencherTextoDoJogo(modelo: string, item: ItemDaLoja, loja: string, opcoes: { guild?: Guild; rotulo?: boolean } = {}): string {
	const bruto = (t: string) => t.replace(/\s+/g, ' ').trim();
	const valor = (t: string, max: number) => (opcoes.rotulo ? encurtar(bruto(t), max) : trecho(t, max));
	const preco = formatarPreco(item.preco, item.moeda);
	const valores: Record<string, string> = {
		jogo: valor(item.nome, 150),
		produto: valor(item.nome, 150),
		loja: valor(loja, 80),
		preco: item.aPartirDe ? `a partir de ${preco}` : preco,
		qtd: item.qtd === null ? '' : String(item.qtd),
		unidades: item.qtd === null ? '' : `[${item.qtd}] ${item.qtd === 1 ? 'unidade disponível' : 'unidades disponíveis'}`,
		entrega: item.automatica ? 'Entrega imediata' : 'Entrega pelo atendimento',
	};
	const trocar = (linha: string) =>
		linha.replace(PALAVRA, (original, nome: string) => {
			if (nome in valores) return valores[nome];
			const minusculo = nome.toLowerCase();
			return minusculo in valores && nome === nome.toUpperCase() ? valores[minusculo].toUpperCase() : original;
		});
	return modelo
		.split('\n')
		.flatMap((linha) => {
			if (item.qtd === null && QUANTIDADE.test(linha)) return [];
			if (opcoes.rotulo) return [trocar(linha)];
			// O raio do padrão vira o fone quando a entrega é pelo atendimento
			const comIcone = !item.automatica && /\{entrega\}/i.test(linha) ? linha.replace(/^(\s*):raio:/, '$1:suporte:') : linha;
			// Os ícones antes das palavras: assim um ":" no nome do jogo não vira emoji
			return [trocar(trocarAtalhos(comIcone, opcoes.guild))];
		})
		.join('\n');
}

/**
 * O post de um jogo novo na loja (e o de um produto novo, com o produto inteiro como item): nome
 * com link, destaque, lista, capa, o botão Comprar Agora e o rodapé.
 */
export function mensagemDoJogo(item: ItemDaLoja, capa: string | null, d: DadosDoJogo, guild?: Guild) {
	const preencher = (modelo: string, max: number) => encurtar(preencherTextoDoJogo(modelo, item, d.loja, { guild }).trim(), max);
	const destaque = preencher(d.textos.destaque, 400);
	const lista = preencher(d.textos.lista, 2000);
	const rodape = preencher(d.textos.rodape, 400).replace(/\s*\n\s*/g, ' ');
	const topo = [linkDeBotao(item.url) ? `### [${rotuloDeLink(item.nome)}](${item.url})` : `### ${trecho(item.nome, 200)}`];
	if (destaque) topo.push(destaque);
	if (lista) topo.push('', lista);
	const itens: ItemDoContainer[] = [texto(topo.join('\n'))];
	if (capa) itens.push(galeria([capa], trecho(item.nome, 200)));
	// Comprar Agora leva direto para a página do jogo no site (botão de link: o Discord mostra esses em cinza)
	if (linkDeBotao(item.url)) {
		const rotulo = encurtar(preencherTextoDoJogo(d.textos.botao, item, d.loja, { rotulo: true }).replace(/\s+/g, ' ').trim(), 80) || PADRAO_TEXTOS_JOGO.botao;
		itens.push(linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(item.url).setLabel(rotulo).setEmoji(icone('carrinho'))));
	}
	if (rodape) itens.push(texto(`-# ${rodape}`));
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

/** Respostas só para quem tocou (Components V2). */
export const PRIVADA = (MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) as MessageFlags.IsComponentsV2;

/** O valor de uma informação da conta, destacado como `código` (sem crases, que fechariam o destaque). */
const valorEmCodigo = (valor: string, max: number) => `\`${valor.replace(/`/g, '').trim().slice(0, max) || '—'}\``;

/**
 * O post de uma conta: dados, banner, código e os botões (Comprar, preço, abas do vestiário e
 * link da loja). As de Minecraft têm a ficha com as informações da loja, o cartão da skin em 3D
 * (quando ele fica pronto) e o botão Ver Capa.
 */
export function mensagemDaConta(item: ItemDaLoja, conta: Conta, codigo: string, estado: EstadoDaConta, d: DadosDoPost, cartao: CartaoGerado | null = null) {
	const minecraft = conta.jogo === 'minecraft' ? infoDoMinecraft(conta.campos) : null;
	const itens: ItemDoContainer[] = [texto(`### ${minecraft ? `${icone('bloco')} ` : ''}${trecho(conta.nome, 200)}`)];
	if (minecraft?.campos.length) {
		// A ficha: cada informação que a loja escreveu, com o valor destacado (sem ícones, como no jogo)
		itens.push(texto(minecraft.campos.map((x) => `**${trecho(x.rotulo, 40)}**\n${valorEmCodigo(x.valor, 60)}`).join('\n')));
	} else if (conta.dados.length) {
		itens.push(texto(conta.dados.map((x) => `${icone(x.icone)} **${trecho(x.rotulo, 40)}**\n${valorEmCodigo(x.valor, 40)}`).join('\n')));
	}
	// O cartão da skin (Minecraft); senão o banner da conta, o mesmo do site; sem ele, a grade do vestiário (ou as fotos do produto)
	if (cartao) itens.push(galeria([`attachment://${cartao.nome}`], trecho(minecraft?.nick ?? conta.nome, 200)));
	else if (conta.banner) itens.push(galeria([conta.banner], trecho(conta.nome, 200)));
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
	// Ver Capa: o jogador de costas, quando a conta tem capa (no perfil ou no que a loja escreveu)
	const capa = minecraft?.nick && (cartao?.temCapa || minecraft.capa) ? [botao(`${ID_LOJA.capa}:${item.id}`, 'Ver Capa', { emoji: icone('capa') })] : [];
	// Nas contas de Brawl Stars com a tag do jogador, os botões Brawlers e Classes (o perfil no jogo) vêm primeiro
	const abas = abasDaConta(conta)
		.slice(0, 5)
		.map((a, n) =>
		botao(`${ID_LOJA.aba}:${item.id}:${a.chave.slice(0, 30)}`, trecho(a.nome, 40) || 'Itens', {
			estilo: n === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary,
			emoji: icone(iconeDoDado(`${a.chave} ${a.nome}`)),
		}),
	);
	const extras = [...capa, ...abas];
	const links = [new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(paginaDaLoja(item.url)).setLabel('Ver na loja').setEmoji(icone('loja'))];
	if (conta.rastreador) links.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(conta.rastreador.url).setLabel(conta.rastreador.rotulo).setEmoji(icone('grafico')));
	// Os botões ficam dentro do quadro do post, depois de uma linha
	itens.push(separador(), linha(principal, preco, ...extras.slice(0, 1)));
	if (extras.length > 1) itens.push(linha(...extras.slice(1, 6)));
	itens.push(linha(...links));
	// O cartão vai junto, como anexo (numa edição, files substitui os anexos antigos: sem cartão, o antigo sai)
	return { ...comCargo([container(itens, d.cor)], d.cargoId), files: cartao ? [{ attachment: cartao.caminho, name: cartao.nome }] : [] };
}

const tituloDaCapa = (p: PedidoDoCartao) => texto(`### ${icone('capa')} Capa — ${p.codigo}`);

/** Enquanto o cartão da capa é montado (leva um ou dois segundos na primeira vez). */
export function mensagemMontandoCapa(p: PedidoDoCartao) {
	return { components: [container([tituloDaCapa(p), texto(`-# ${icone('ampulheta')} Montando a imagem da capa…`)], p.cor)], flags: PRIVADA, allowedMentions: { parse: [] as never[] } };
}

/** Resposta (só para quem tocou) do botão Ver Capa: o jogador de costas, com a capa, e os nomes das capas da conta. */
export function mensagemDaCapa(p: PedidoDoCartao, cartao: CartaoGerado | null) {
	const nomes = p.capas.length ? p.capas : p.capa ? [p.capa] : [];
	const legenda = nomes.length ? trecho(nomes.join(', '), 300) : cartao?.temCapa ? 'A capa equipada no perfil do jogador' : 'Essa conta não tem capa.';
	if (!cartao) {
		const aviso = `${icone('aviso')} Não consegui montar a imagem da capa agora. Tente de novo em alguns minutos.`;
		return {
			components: [container([tituloDaCapa(p), texto(nomes.length ? `${aviso}\n-# ${legenda}` : aviso)], p.cor)],
			flags: PRIVADA,
			allowedMentions: { parse: [] as never[] },
		};
	}
	return {
		components: [container([tituloDaCapa(p), galeria([`attachment://${cartao.nome}`], trecho(`${p.nick} (capa)`, 200)), texto(`-# ${legenda}`)], p.cor)],
		files: [{ attachment: cartao.caminho, name: cartao.nome }],
		flags: PRIVADA,
		allowedMentions: { parse: [] as never[] },
	};
}

/** Para os botões ◀ ▶ de uma aba com várias páginas: qual conta e qual página está aberta. */
export interface PaginaDaAba {
	itemId: string;
	pagina: number;
}

const linhaDoTitulo = (aba: AbaDaConta, codigo: string, pagina = 1) => {
	const paginas = paginasDaAba(aba);
	const qual = paginas > 1 ? ` (${paginaValida(aba, pagina)}/${paginas})` : '';
	return `### ${icone(iconeDoDado(`${aba.chave} ${aba.nome}`))} ${trecho(aba.nome, 60)} — ${codigo}${qual}`;
};
const tituloDaAba = (aba: AbaDaConta, codigo: string, pagina = 1) => texto(linhaDoTitulo(aba, codigo, pagina));
const totalDaAba = (aba: AbaDaConta) => Math.max(aba.total, aba.itens.length);
const itensNaAba = (aba: AbaDaConta) => {
	const n = totalDaAba(aba);
	return `${n} ${n === 1 ? 'item' : 'itens'}`;
};
/** "itens 25–48 de 130": o pedaço da aba que a página mostra. */
const faixaDaPagina = (aba: AbaDaConta, pagina: number) => {
	const { inicio, itens } = itensDaPagina(aba, pagina);
	return `itens ${inicio + 1}–${inicio + itens.length} de ${totalDaAba(aba)}`;
};

/** Os botões ◀ ▶ (dentro do quadro, depois da linha), só nas abas com mais de uma página. */
function botoesDaPagina(aba: AbaDaConta, nav: PaginaDaAba | undefined, desativar = false): ItemDoContainer[] {
	const paginas = paginasDaAba(aba);
	if (!nav || paginas <= 1) return [];
	const p = paginaValida(aba, nav.pagina);
	const seta = (alvo: number, emoji: string, ligado: boolean) =>
		new ButtonBuilder()
			.setCustomId(`${ID_LOJA.pagina}:${nav.itemId}:${alvo}:${aba.chave.slice(0, 30)}`)
			.setStyle(ButtonStyle.Secondary)
			.setEmoji(emoji)
			.setDisabled(desativar || !ligado);
	return [separador(), linha(seta(p - 1, icone('voltar'), p > 1), seta(p + 1, icone('seta_direita'), p < paginas))];
}

/** Enquanto o perfil do jogador vem da API do Brawl Stars (os botões Brawlers e Classes). */
export function mensagemBuscandoPerfil(aba: AbaDaConta, codigo: string, cor: number, tag: string) {
	const itens = [tituloDaAba(aba, codigo), texto(`-# ${icone('ampulheta')} Buscando o perfil ${tag} no Brawl Stars…`)];
	return { components: [container(itens, cor)], flags: PRIVADA, allowedMentions: { parse: [] as never[] } };
}

/** Enquanto a imagem da aba (ou da página) é montada: leva um ou dois segundos na primeira vez. */
export function mensagemMontandoAba(aba: AbaDaConta, codigo: string, cor: number, nav?: PaginaDaAba) {
	const quais = visaoDaAba(aba) ? `com os ${aba.itens.length} brawlers` : paginasDaAba(aba) > 1 ? `dos ${faixaDaPagina(aba, nav?.pagina ?? 1)}` : `com os ${itensNaAba(aba)}`;
	const itens = [tituloDaAba(aba, codigo, nav?.pagina), texto(`-# ${icone('ampulheta')} Montando a imagem ${quais}…`), ...botoesDaPagina(aba, nav, true)];
	return { components: [container(itens, cor)], flags: PRIVADA, allowedMentions: { parse: [] as never[] } };
}

/**
 * Resposta (só para quem tocou) com os itens de uma aba do vestiário: a imagem montada pelo bot
 * (até 24 itens por imagem, como no jogo; com mais, uma página por imagem e os botões ◀ ▶) ou,
 * sem ela, as imagens do site em grade.
 */
export function mensagemDaAba(aba: AbaDaConta, codigo: string, cor: number, banner?: BannerGerado | null, nav?: PaginaDaAba, extra: { nota?: string; aviso?: string } = {}) {
	const pagina = paginaValida(aba, nav?.pagina ?? 1);
	const paginas = paginasDaAba(aba);
	const titulo = texto(extra.aviso ? `${linhaDoTitulo(aba, codigo, pagina)}\n${extra.aviso}` : linhaDoTitulo(aba, codigo, pagina));
	const rodape = extra.nota ? `-# ${extra.nota}` : paginas > 1 ? `-# ${faixaDaPagina(aba, pagina).replace(/^i/, 'I')}` : `-# ${itensNaAba(aba)} nesta aba`;
	if (banner) {
		const descricao = trecho(`${aba.nome} — ${codigo}${paginas > 1 ? ` (${pagina}/${paginas})` : ''}`, 200);
		const itens = [titulo, galeria([`attachment://${banner.nome}`], descricao), texto(rodape), ...botoesDaPagina(aba, nav)];
		return {
			components: [container(itens, cor)],
			files: [{ attachment: banner.caminho, name: banner.nome }],
			flags: PRIVADA,
			allowedMentions: { parse: [] as never[] },
		};
	}
	const daPagina = itensDaPagina(aba, pagina).itens;
	const imagens = daPagina.flatMap((x) => (x.imagem ? [x.imagem] : [])).slice(0, 40);
	const itens: ItemDoContainer[] = [titulo];
	for (let n = 0; n < imagens.length; n += 10) itens.push(galeria(imagens.slice(n, n + 10)));
	const nomes: string[] = [];
	let tamanho = 0;
	for (const x of daPagina) {
		const nome = trecho(x.nome, 60);
		if (tamanho + nome.length > 1800) break;
		nomes.push(nome);
		tamanho += nome.length + 3;
	}
	const resto = daPagina.length - nomes.length;
	if (nomes.length) itens.push(texto(`-# ${nomes.join(' · ')}${resto > 0 ? ` e mais ${resto}` : ''}`));
	if (paginas > 1 || extra.nota) itens.push(texto(rodape));
	itens.push(...botoesDaPagina(aba, nav));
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

/** A imagem grande do post: um link, ou um arquivo (guardado no bot ou feito na hora) enviado junto, como attachment://. */
export interface BannerDoPost {
	url: string;
	/** `conteudo`: o caminho do arquivo ou os bytes dele. */
	arquivo?: { conteudo: string | Buffer; nome: string };
}

/** Os textos da Nota de Atualização quando ninguém mudou nada no painel. */
export const PADRAO_TEXTOS_ATUALIZACAO: Readonly<TextosDaAtualizacao> = {
	titulo: ':sino: Nota de Atualização | {titulo}',
	saudacao: '{saudacao}, {cargo}!',
	secao: '{secao}',
	fechamento: ':fixar: Essa atualização já está valendo no site da {loja}. Aproveite!',
	botao: 'Conferir Atualização',
};

/** As palavras que os textos da Nota de Atualização aceitam, com o que cada uma vira. */
export const PALAVRAS_DA_ATUALIZACAO = [
	['{titulo}', 'título da atualização'],
	['{tag}', 'Novo, Melhoria, Promoção...'],
	['{data}', 'dia da atualização'],
	['{loja}', 'nome da loja'],
	['{saudacao}', 'Bom dia, Boa tarde ou Boa noite'],
	['{cargo}', 'o cargo marcado (sem cargo: “pessoal”)'],
	['{secao}', 'Novo recurso, O que melhorou... (pela tag, com ícone)'],
] as const;

const semAcento = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase();

/** O título da lista de detalhes, pela tag da atualização (com o ícone). */
export function secaoDaTag(tag: string | null): string {
	const t = semAcento(tag ?? '');
	if (/melhoria|ajuste/.test(t)) return ':grafico: **O que melhorou**';
	if (/promo|black|cupom|desconto|natal|oferta/.test(t)) return ':desconto: **Como aproveitar**';
	if (/corre|conserto|bug/.test(t)) return ':check: **O que foi corrigido**';
	if (/novo|nova|lancamento/.test(t)) return ':foguete: **Novo recurso**';
	return ':brilho: **O que mudou**';
}

/** Bom dia, Boa tarde ou Boa noite, pela hora no fuso do bot. */
export function saudacaoDaHora(instante = Date.now()): string {
	const { hora } = partesNoFuso(instante, FUSO);
	return hora >= 5 && hora < 12 ? 'Bom dia' : hora >= 12 && hora < 18 ? 'Boa tarde' : 'Boa noite';
}

/** O que a Nota de Atualização precisa além da atualização em si. */
export interface DadosDaNovidade extends Pick<DadosDoPost, 'cor' | 'cargoId' | 'loja'> {
	textos: TextosDaAtualizacao;
	guild?: Guild;
	/** Para a saudação (o padrão é agora). */
	agora?: number;
}

/** Espaço do texto do post (o Discord aceita 4000 caracteres por mensagem). */
const LIMITE_DO_TEXTO = 3600;

/**
 * O post de uma atualização do site, no estilo das notas de atualização: título, saudação (sem
 * marcar todo mundo), o resumo, a lista de detalhes, a frase do fim, o banner e o botão Conferir
 * Atualização (que leva para onde a atualização aconteceu no site). Os textos vêm do painel.
 */
export function mensagemDaNovidade(n: Novidade, endereco: string, banner: BannerDoPost | null, d: DadosDaNovidade) {
	const t = d.textos;
	const simples = (v: string, max: number) => encurtar(v.replace(/\s+/g, ' ').trim(), max);
	// Sem markdown, para o texto do botão (que não usa markdown)
	const brutos: Record<string, string> = {
		titulo: simples(n.titulo, 200),
		tag: n.tag ? simples(n.tag, 40) : 'Novidade',
		data: (n.data && dataPorExtenso(n.data)) || '',
		loja: simples(d.loja, 80),
		saudacao: saudacaoDaHora(d.agora),
		cargo: d.cargoId ? `@${simples(d.guild?.roles.cache.get(d.cargoId)?.name ?? 'cargo', 60)}` : 'pessoal',
	};
	const valores: Record<string, string> = {
		...brutos,
		titulo: trecho(n.titulo, 200),
		tag: trecho(brutos.tag, 40),
		loja: trecho(d.loja, 80),
		cargo: d.cargoId ? `<@&${d.cargoId}>` : 'pessoal',
	};
	const palavras = (modelo: string, vals: Record<string, string>) =>
		modelo.replace(PALAVRA, (original, nome: string) => vals[nome] ?? (nome === nome.toUpperCase() ? vals[nome.toLowerCase()]?.toUpperCase() : undefined) ?? original);
	// A seção primeiro (ela tem ícones), depois os ícones e por último as palavras: assim um ":" no título não vira emoji
	const preencher = (modelo: string) => palavras(trocarAtalhos(modelo.replace(/\{secao\}/gi, secaoDaTag(n.tag)), d.guild), valores).trim();
	const titulo = preencher(t.titulo) || valores.titulo;
	const abertura = [preencher(t.saudacao), n.resumo ? trecho(n.resumo, 700) : ''].filter(Boolean).join('\n');
	const fechamento = preencher(t.fechamento);
	const secao = preencher(t.secao);
	let tamanho = titulo.length + abertura.length + fechamento.length + secao.length + 20;
	const lista: string[] = [];
	for (const [k, item] of n.itens.entries()) {
		const limpo = item.replace(/\s+/g, ' ').trim();
		if (!limpo) continue;
		const linhaDoItem = `- ${escapeMarkdown(limpo.length > 500 ? `${limpo.slice(0, 499)}…` : limpo)}`;
		if (tamanho + linhaDoItem.length + 1 > LIMITE_DO_TEXTO) {
			lista.push(`-# e mais ${n.itens.length - k} no site`);
			break;
		}
		lista.push(linhaDoItem);
		tamanho += linhaDoItem.length + 1;
	}
	const detalhes = lista.length ? [secao, ...lista].filter(Boolean).join('\n') : '';
	const partes = [`## ${titulo}`, abertura, detalhes, fechamento].filter(Boolean);
	const itens: ItemDoContainer[] = [texto(partes.join('\n\n'))];
	if (banner) itens.push(galeria([banner.url], trecho(n.titulo, 200)));
	// O botão: o primeiro ícone do texto vira o emoji do botão e o resto, o texto (sem markdown)
	let emoji: string | undefined;
	const tirarIcone = (original: string, e: string | undefined) => {
		if (!e) return original;
		emoji ??= e;
		return ' ';
	};
	const semIcones = t.botao
		.replace(/\{secao\}/gi, '')
		.replace(/(?<![\w<]):(\w{2,32}):(?!\d)/g, (original, nome: string) => tirarIcone(original, emojiPorNome(nome, d.guild)))
		.replace(/<a?:\w{2,32}:\d{17,20}>/g, (original) => tirarIcone(' ', emojiDoBotao(original, d.guild)));
	const rotulo = encurtar(palavras(semIcones, brutos).replace(/\s+/g, ' ').trim(), 80) || PADRAO_TEXTOS_ATUALIZACAO.botao;
	const conferir = new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(endereco).setLabel(rotulo);
	if (emoji) conferir.setEmoji(emoji);
	itens.push(separador(), linha(conferir));
	// O cargo vai na saudação; se os textos não usam {cargo}, a menção fica em cima do post
	const cargoNoTexto = !!d.cargoId && /\{cargo\}/i.test(`${t.titulo}\n${t.saudacao}\n${t.secao}\n${t.fechamento}`);
	return {
		...comCargo([container(itens, d.cor)], cargoNoTexto ? null : d.cargoId),
		allowedMentions: d.cargoId ? { roles: [d.cargoId] } : { parse: [] as never[] },
		files: banner?.arquivo ? [{ attachment: banner.arquivo.conteudo, name: banner.arquivo.nome }] : [],
	};
}

/** Resposta de um botão de post que não vale mais. */
export const mensagemExpirada = (motivo: string) => ({
	components: [container([texto(`${icone('aviso')} Esse botão expirou: ${motivo}`)])],
	flags: PRIVADA,
	allowedMentions: { parse: [] as never[] },
});
