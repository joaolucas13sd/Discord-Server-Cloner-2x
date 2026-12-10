import { ButtonBuilder, ButtonStyle, MessageFlags, SectionBuilder, ThumbnailBuilder, escapeMarkdown, type Guild, type User } from 'discord.js';
import { icone, trocarAtalhos } from '../emojis';
import type { ConfigEstoque, PedidoEstoque } from '../tipos';
import { botao, container, linha, secao, separador, texto, type ItemDoContainer } from '../util/ui';
import { formatarDuracao } from '../util/validacao';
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

/** A mensagem do canal com o botão "Solicitar Produto". Na prévia, o botão fica desativado. */
export function containerDePedidos(guild: Guild, c: ConfigEstoque, opcoes: { previa?: boolean; enviadaEm?: number } = {}) {
	const nomeDoBot = escapeMarkdown(guild.members.me?.displayName ?? guild.client.user.username);
	const quando = segundos(opcoes.enviadaEm ?? Date.now());
	const atencao = [`${icone('notificar')} **Atenção**`];
	if (c.cooldown > 0) atencao.push(`Há um cooldown de **${formatarCooldown(c.cooldown)}** entre solicitações.`);
	atencao.push('Detalhes claros aumentam a chance da equipe aprovar o pedido.');
	return container(
		[
			texto(`### ${icone('estoque')} ${trocarAtalhos(c.titulo, guild)}\n${trocarAtalhos(c.descricao, guild)}`),
			separador(),
			texto(
				`${icone('regras')} **Como funciona?**\nClique no botão abaixo e preencha o formulário com os detalhes do produto que gostaria de ver disponível. Sua solicitação será encaminhada para a equipe administrativa.`,
			),
			texto(
				[
					`${icone('importante')} **O que incluir**`,
					`${icone('setas')} Nome claro do produto`,
					`${icone('setas')} Descrição com características relevantes`,
					`${icone('setas')} Link de referência (opcional, mas acelera a análise)`,
				].join('\n'),
			),
			texto(atencao.join('\n')),
			separador(),
			secao(
				`${icone('presente')} **Pronto para solicitar?**\nClique no botão ao lado para abrir o formulário.`,
				botao(ID_PUBLICO_ESTOQUE.solicitar, c.botao, { estilo: ButtonStyle.Primary, emoji: icone('carrinho'), desativado: opcoes.previa }),
			),
			separador(),
			texto(`-# ${icone('carrinho')} ${nomeDoBot} / ${escapeMarkdown(guild.name)} • <t:${quando}:d> <t:${quando}:t>`),
		],
		c.cor,
	);
}

export const mensagemDePedidos = (guild: Guild, c: ConfigEstoque, enviadaEm: number) => ({
	components: [containerDePedidos(guild, c, { enviadaEm })],
	flags: MessageFlags.IsComponentsV2 as const,
	allowedMentions: { parse: [] as [] },
});

/** O pedido no canal de logs, com o botão para avisar o cliente quando o produto chegar. */
export function cartaoDoPedido(p: PedidoEstoque, cliente?: User | null) {
	const topo = `### ${icone('pedido')} Nova solicitação de estoque\n<@${p.userId}> pediu um produto para o estoque.`;
	const detalhes = [`${icone('pacote')} **Produto**`, textoDoCliente(p.produto)];
	if (p.descricao) detalhes.push('', `${icone('texto')} **Descrição**`, textoDoCliente(p.descricao));
	if (p.link) detalhes.push('', `${icone('link')} **Link de referência**`, p.link);
	const info = [
		`${icone('usuario')} **Cliente:** <@${p.userId}> · \`${p.usuario.replace(/`/g, "'")}\` · \`${p.userId}\``,
		`${icone('calendario')} **Pedido em:** <t:${segundos(p.criadoEm)}:f> (<t:${segundos(p.criadoEm)}:R>)`,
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
