import { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MessageFlags, SectionBuilder, ThumbnailBuilder, escapeMarkdown, type Guild, type User } from 'discord.js';
import { icone, trocarAtalhos } from '../emojis';
import type { IconeDoPedido, PainelDePedidos, PedidoEstoque } from '../tipos';
import { escreverData } from '../util/tempo';
import { botao, container, linha, secao, separador, texto, type ItemDoContainer } from '../util/ui';
import { formatarDuracao } from '../util/validacao';
import { PADRAO_TEXTOS_PEDIDO } from './dados';
import { ID_LOG_ESTOQUE, ID_PUBLICO_ESTOQUE } from './ids';
import { CORES_DO_BOTAO, arquivosDoVisual, botoesDeLink, enderecoDaImagem, iconeDoPedido, pedacosDaLivre, type PedacoLivre } from './visual';

const segundos = (ms: number) => Math.floor(ms / 1000);
const COR_AGUARDANDO = 0xfee75c;
const COR_AVISADO = 0x57f287;

/** Mensagem pronta para enviar: Components V2 e sem notificar ninguém. */
const mensagem = (itens: ItemDoContainer[], cor: number | null) => ({
	components: [container(itens, cor)],
	flags: MessageFlags.IsComponentsV2 as const,
	allowedMentions: { parse: [] as [] },
});

/** Título com uma imagem pequena à direita (avatar do cliente ou ícone do servidor). */
const comMiniatura = (conteudo: string, imagem?: string | null) =>
	imagem ? new SectionBuilder().addTextDisplayComponents(texto(conteudo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(imagem)) : texto(conteudo);

/**
 * O que o cliente escreveu aparece como texto puro: sem títulos, listas ou links escondidos,
 * e sem linhas em branco demais.
 */
export function textoDoCliente(valor: string): string {
	return escapeMarkdown(valor.replace(/\n{3,}/g, '\n\n'), { heading: true, bulletedList: true, numberedList: true, maskedLink: true })
		.split('\n')
		.map((l) => (l.startsWith('-#') ? `\\${l}` : l))
		.join('\n');
}

export const formatarCooldown = (minutos: number) => formatarDuracao(minutos * 60);

/**
 * Troca {servidor}, {bot}, {espera} e {data} e os :ícones:. Linhas com {espera} somem quando não há
 * espera. `rotulo`: para o texto do botão (sem markdown, sem emojis e numa linha só).
 */
export function preencherTextoDoPedido(modelo: string, guild: Guild, c: Pick<PainelDePedidos, 'cooldown'>, quando: number, rotulo = false): string {
	const nomeDoBot = guild.members.me?.displayName ?? guild.client.user.username;
	const valores: Record<string, string> = {
		servidor: rotulo ? guild.name : escapeMarkdown(guild.name),
		bot: rotulo ? nomeDoBot : escapeMarkdown(nomeDoBot),
		espera: formatarCooldown(c.cooldown),
		data: rotulo ? escreverData(quando * 1000) : `<t:${quando}:d> <t:${quando}:t>`,
	};
	const linhas = (rotulo ? modelo : trocarAtalhos(modelo, guild))
		.split('\n')
		.filter((l) => c.cooldown > 0 || !/\{espera\}/i.test(l))
		.map((l) => l.replace(/\{(servidor|bot|espera|data)\}/gi, (_, k: string) => valores[k.toLowerCase()]));
	return rotulo ? linhas.join(' ').replace(/\s+/g, ' ').trim() : linhas.join('\n');
}

/** Uma seção (título em negrito com ícone e o texto embaixo); null quando as duas partes estão vazias. */
function secaoDeTexto(icone_: string, titulo: string, corpo: string): string | null {
	const t = titulo.trim();
	const c = corpo.trim();
	if (!t && !c) return null;
	return [t && comIcone(icone_, `**${t}**`), c].filter(Boolean).join('\n');
}

const comIcone = (icone_: string, resto: string) => (icone_ ? `${icone_} ${resto}` : resto);

/** As partes da mensagem, na ordem: pelas seções ou pela mensagem livre. */
function pedacosDaMensagem(guild: Guild, c: PainelDePedidos, quando: number): PedacoLivre[] {
	const p = (modelo: string) => preencherTextoDoPedido(modelo, guild, c, quando);
	if (c.visual.livre.trim()) return pedacosDaLivre(p(c.visual.livre));
	const t = c.textos;
	const ic = (qual: IconeDoPedido) => iconeDoPedido(c.visual, qual, guild);
	const textos = (...x: (string | null)[]): PedacoLivre[] => x.filter((y): y is string => !!y).map((y) => ({ tipo: 'texto', texto: y }));
	const titulo = p(t.titulo).trim();
	const lista = p(t.incluirLista)
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean)
		.slice(0, 15)
		.map((l) => comIcone(ic('itens'), l))
		.join('\n');
	const rodape = p(t.rodape).replace(/\s*\n\s*/g, ' ').trim();
	const partes: PedacoLivre[][] = [
		textos([titulo && `### ${comIcone(ic('topo'), titulo)}`, p(t.descricao).trim()].filter(Boolean).join('\n')),
		textos(
			secaoDeTexto(ic('como'), p(t.comoTitulo), p(t.comoTexto)),
			secaoDeTexto(ic('incluir'), p(t.incluirTitulo), lista),
			secaoDeTexto(ic('atencao'), p(t.atencaoTitulo), p(t.atencaoTexto)),
		),
		[...textos(secaoDeTexto(ic('pronto'), p(t.prontoTitulo), p(t.prontoTexto))), { tipo: 'botao' }],
		textos(rodape && `-# ${comIcone(ic('rodape'), rodape)}`),
	];
	return partes.filter((x) => x.length).flatMap((x, k) => (k && c.visual.divisores ? [{ tipo: 'linha' } as const, ...x] : x));
}

/** A mensagem do canal com o botão de pedir (na caixa ou solta). Na prévia, o botão fica desativado. */
export function componentesDePedidos(guild: Guild, c: PainelDePedidos, opcoes: { previa?: boolean; enviadaEm?: number } = {}) {
	const quando = segundos(opcoes.enviadaEm ?? Date.now());
	const v = c.visual;
	const pedacos = pedacosDaMensagem(guild, c, quando);
	// Sem lugar marcado, o botão vai no fim e a imagem no topo, embaixo do texto (em cima do botão) ou no fim
	if (!pedacos.some((x) => x.tipo === 'botao')) pedacos.push({ tipo: 'botao' });
	const imagem = enderecoDaImagem(v, 'imagem');
	if (imagem && !pedacos.some((x) => x.tipo === 'imagem')) {
		if (v.imagemEmbaixo && v.botaoEmbaixo) {
			const lugar = pedacos.findIndex((x) => x.tipo === 'botao');
			const temLinha = pedacos[lugar - 1]?.tipo === 'linha';
			pedacos.splice(temLinha ? lugar - 1 : lugar, 0, { tipo: 'imagem' }, ...(v.divisores && !temLinha ? [{ tipo: 'linha' } as const] : []));
		} else if (v.imagemEmbaixo) pedacos.push({ tipo: 'imagem' });
		else pedacos.unshift({ tipo: 'imagem' });
	}

	const rotulo = preencherTextoDoPedido(c.textos.botao, guild, c, quando, true).slice(0, 80) || PADRAO_TEXTOS_PEDIDO.botao;
	const acao = botao(`${ID_PUBLICO_ESTOQUE.solicitar}:${c.id}`, rotulo, {
		estilo: CORES_DO_BOTAO[v.corDoBotao].estilo,
		emoji: iconeDoPedido(v, 'botao', guild) || undefined,
		desativado: opcoes.previa,
	});
	const links = botoesDeLink(v, guild);
	const miniatura = enderecoDaImagem(v, 'miniatura');
	const itens: ItemDoContainer[] = [];
	let primeiroTexto = true;
	for (let k = 0; k < pedacos.length; k++) {
		const x = pedacos[k];
		if (x.tipo === 'linha') itens.push(separador());
		else if (x.tipo === 'imagem') {
			if (imagem) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL(imagem)));
		} else if (x.tipo === 'botao') itens.push(linha(acao, ...links));
		else {
			const comFoto = primeiroTexto && miniatura;
			primeiroTexto = false;
			if (comFoto) itens.push(comMiniatura(x.texto, miniatura));
			else if (pedacos[k + 1]?.tipo === 'botao' && !v.botaoEmbaixo) {
				// O texto logo antes do botão fica do lado dele
				itens.push(secao(x.texto, acao));
				if (links.length) itens.push(linha(...links));
				k++;
			} else itens.push(texto(x.texto));
		}
	}
	return v.caixa ? [container(itens, c.cor)] : itens;
}

/** O Discord aceita até 4000 letras e 40 peças numa mensagem; a prévia tem um aviso e botões a mais. */
export const MAX_LETRAS = 3850;
export const MAX_PECAS = 34;

/** Por que o Discord recusaria a mensagem (null = cabe). */
export function problemaDaMensagem(guild: Guild, c: PainelDePedidos): string | null {
	// As letras primeiro: um texto grande demais não dá nem para montar
	const letras = pedacosDaMensagem(guild, c, segundos(Date.now())).reduce((n, x) => n + (x.tipo === 'texto' ? x.texto.length : 0), 0);
	if (letras > MAX_LETRAS) return `a mensagem ficou com ${letras} letras e o máximo é ${MAX_LETRAS} (cada ícone conta umas 30)`;
	const contar = (x: { components?: unknown[]; accessory?: unknown }): number =>
		[...(x.components ?? []), ...(x.accessory ? [x.accessory] : [])].reduce<number>((n, y) => n + contar(y as typeof x), 1);
	const pecas = componentesDePedidos(guild, c).reduce((n, x) => n + contar(x.toJSON() as Parameters<typeof contar>[0]), 0);
	return pecas > MAX_PECAS ? 'a mensagem ficou com partes demais: use menos linhas divisórias' : null;
}

export const mensagemDePedidos = (guild: Guild, c: PainelDePedidos, enviadaEm: number) => ({
	components: componentesDePedidos(guild, c, { enviadaEm }),
	files: arquivosDoVisual(c.visual),
	flags: MessageFlags.IsComponentsV2 as const,
	allowedMentions: { parse: [] as [] },
});

/** O pedido no canal de logs, com o botão para avisar o cliente quando o produto chegar. `origem`: o painel. */
export function cartaoDoPedido(p: PedidoEstoque, cliente?: User | null, origem?: string) {
	const topo = `### ${icone('pedido')} Nova solicitação de estoque\n<@${p.userId}> pediu um produto para o estoque.`;
	const detalhes = [`${icone('pacote')} **Produto**`, textoDoCliente(p.produto)];
	if (p.descricao) detalhes.push('', `${icone('texto')} **Descrição**`, textoDoCliente(p.descricao));
	if (p.link) detalhes.push('', `${icone('link')} **Link de referência**`, p.link);
	const info = [
		`${icone('usuario')} **Cliente:** <@${p.userId}> · \`${p.usuario.replace(/`/g, "'")}\` · \`${p.userId}\``,
		`${icone('calendario')} **Pedido em:** <t:${segundos(p.criadoEm)}:f> (<t:${segundos(p.criadoEm)}:R>)`,
		// Com mais de um painel: por qual painel o pedido veio (o nome já vem sem markdown)
		...(origem ? [`${icone('estoque')} **Painel:** ${origem}`] : []),
		p.avisadoEm
			? `${icone('reestoque')} **Status:** cliente avisado na DM por <@${p.avisadoPor}> <t:${segundos(p.avisadoEm)}:R>`
			: `${icone('ampulheta')} **Status:** aguardando reestoque`,
	];
	const acao = p.avisadoEm
		? botao(`${ID_LOG_ESTOQUE.avisar}:${p.id}`, 'Cliente avisado', { estilo: ButtonStyle.Success, emoji: icone('check'), desativado: true })
		: botao(`${ID_LOG_ESTOQUE.avisar}:${p.id}`, 'Notificar reestoque', { estilo: ButtonStyle.Success, emoji: icone('notificar') });
	return mensagem(
		[
			comMiniatura(topo, cliente?.displayAvatarURL({ size: 256 })),
			separador(),
			texto(detalhes.join('\n')),
			separador(),
			texto(info.join('\n')),
			separador(),
			linha(acao),
		],
		p.avisadoEm ? COR_AVISADO : COR_AGUARDANDO,
	);
}

/** O aviso na DM do cliente: o produto que ele pediu chegou. */
export function avisoDeReestoque(p: PedidoEstoque, guild: Guild, recado: string, link: string | null) {
	const topo = `## ${icone('reestoque')} Chegou no estoque!\nO produto que você pediu em **${escapeMarkdown(guild.name)}** já está disponível.`;
	const corpo = [`${icone('pacote')} **Produto**`, textoDoCliente(p.produto)];
	if (recado) corpo.push('', `${icone('chat')} **Recado da equipe**`, trocarAtalhos(recado, guild));
	const itens: ItemDoContainer[] = [
		comMiniatura(topo, guild.iconURL({ size: 256 })),
		separador(),
		texto(corpo.join('\n')),
		separador(),
		texto(`-# ${icone('carrinho')} ${escapeMarkdown(guild.name)} · você pediu <t:${segundos(p.criadoEm)}:R>`),
	];
	if (link) itens.push(linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(link).setLabel('Ver produto').setEmoji(icone('carrinho'))));
	return mensagem(itens, COR_AVISADO);
}
