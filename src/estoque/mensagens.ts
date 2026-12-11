import { ButtonBuilder, ButtonStyle, MessageFlags, SectionBuilder, ThumbnailBuilder, escapeMarkdown, type Guild, type User } from 'discord.js';
import { icone, trocarAtalhos } from '../emojis';
import type { PainelDePedidos, PedidoEstoque } from '../tipos';
import { botao, container, linha, secao, separador, texto, type ItemDoContainer } from '../util/ui';
import { formatarDuracao } from '../util/validacao';
import { PADRAO_TEXTOS_PEDIDO } from './dados';
import { ID_LOG_ESTOQUE, ID_PUBLICO_ESTOQUE } from './ids';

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
		data: rotulo ? new Date(quando * 1000).toLocaleDateString('pt-BR') : `<t:${quando}:d> <t:${quando}:t>`,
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
	return [t && `${icone_} **${t}**`, c].filter(Boolean).join('\n');
}

/** A mensagem do canal com o botão de pedir. Na prévia, o botão fica desativado. */
export function containerDePedidos(guild: Guild, c: PainelDePedidos, opcoes: { previa?: boolean; enviadaEm?: number } = {}) {
	const quando = segundos(opcoes.enviadaEm ?? Date.now());
	const t = c.textos;
	const p = (modelo: string) => preencherTextoDoPedido(modelo, guild, c, quando);
	const itens: ItemDoContainer[] = [];
	const titulo = p(t.titulo).trim();
	const topo = [titulo && `### ${icone('estoque')} ${titulo}`, p(t.descricao).trim()].filter(Boolean).join('\n');
	if (topo) itens.push(texto(topo));
	const lista = p(t.incluirLista)
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean)
		.slice(0, 15)
		.map((l) => `${icone('setas')} ${l}`)
		.join('\n');
	const meio = [
		secaoDeTexto(icone('regras'), p(t.comoTitulo), p(t.comoTexto)),
		secaoDeTexto(icone('importante'), p(t.incluirTitulo), lista),
		secaoDeTexto(icone('notificar'), p(t.atencaoTitulo), p(t.atencaoTexto)),
	].filter((x): x is string => !!x);
	if (meio.length) {
		if (itens.length) itens.push(separador());
		itens.push(...meio.map((m) => texto(m)));
	}
	if (itens.length) itens.push(separador());
	const rotulo = preencherTextoDoPedido(t.botao, guild, c, quando, true).slice(0, 80) || PADRAO_TEXTOS_PEDIDO.botao;
	const acao = botao(`${ID_PUBLICO_ESTOQUE.solicitar}:${c.id}`, rotulo, {
		estilo: ButtonStyle.Primary,
		emoji: icone('carrinho'),
		desativado: opcoes.previa,
	});
	const pronto = secaoDeTexto(icone('presente'), p(t.prontoTitulo), p(t.prontoTexto));
	itens.push(pronto ? secao(pronto, acao) : linha(acao));
	const rodape = p(t.rodape).replace(/\s*\n\s*/g, ' ').trim();
	if (rodape) itens.push(separador(), texto(`-# ${icone('carrinho')} ${rodape}`));
	return container(itens, c.cor);
}

export const mensagemDePedidos = (guild: Guild, c: PainelDePedidos, enviadaEm: number) => ({
	components: [containerDePedidos(guild, c, { enviadaEm })],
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
