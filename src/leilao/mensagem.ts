import {
	ButtonBuilder,
	ButtonStyle,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	MessageFlags,
	escapeMarkdown,
	type AttachmentPayload,
	type Guild,
} from 'discord.js';
import { caminhoImagem, imagemExiste } from '../armazenamento';
import { corDoTema, icone, trocarAtalhos } from '../emojis';
import { botao, container, linha, painel, separador, texto, trecho, type ItemDoContainer, type Painel } from '../util/ui';
import {
	CHAMADAS,
	brl,
	fimDoDole,
	lider,
	linkDoLeilao,
	participantes,
	proximoMinimo,
	taxaDoMM,
	valorAtual,
	type ConfigLeiloes,
	type Lance,
	type Leilao,
} from './dados';
import { ID_LEILAO } from './ids';

/** As mensagens que todo mundo vê: o leilão no canal, o histórico, o resultado, o tópico e as DMs. */

const COR_CANCELADO = 0x80848e;
const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/** A cor do leilão acompanha o Tema da loja (cancelado fica cinza). */
export const corDoLeilao = (l: Leilao) => (l.status === 'cancelado' ? COR_CANCELADO : corDoTema());

// ---------- Imagem ----------

const extensao = (nome: string) => /\.(png|jpe?g|gif|webp)$/i.exec(nome)?.[1].toLowerCase() ?? 'png';
const nomeDoAnexo = (arquivo: string) => `leilao.${extensao(arquivo)}`;

/** O endereço da imagem na mensagem (um link, ou o arquivo anexado à mensagem). */
export function urlDaImagem(l: Leilao): string | null {
	if (!l.imagem) return null;
	if ('url' in l.imagem) return l.imagem.url;
	return imagemExiste(l.imagem.arquivo) ? `attachment://${nomeDoAnexo(l.imagem.arquivo)}` : null;
}

/** O arquivo da imagem, para ir junto quando a mensagem é enviada. */
export function anexosDoLeilao(l: Leilao): AttachmentPayload[] {
	if (!l.imagem || !('arquivo' in l.imagem) || !imagemExiste(l.imagem.arquivo)) return [];
	return [{ attachment: caminhoImagem(l.imagem.arquivo), name: nomeDoAnexo(l.imagem.arquivo) }];
}

// ---------- A mensagem no canal ----------

/** O leilão no canal, no estilo de sempre: item, lance atual, líder, fim, botões e o próximo mínimo. */
export function mensagemDoLeilao(l: Leilao, guild: Guild, c: ConfigLeiloes) {
	const ativo = l.status === 'ativo';
	const frente = lider(l);
	const itens: ItemDoContainer[] = [texto(`## ${trocarAtalhos(l.titulo, guild)}`)];
	const imagem = urlDaImagem(l);
	if (imagem) itens.push(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(imagem).setDescription(l.titulo.slice(0, 200))));
	if (l.descricao) itens.push(texto(trocarAtalhos(l.descricao, guild)));

	const situacao: string[] = [];
	if (ativo) {
		situacao.push(
			frente ? `## Lance atual: ${brl(frente.valor)}` : `## Lance inicial: ${brl(l.inicial)}`,
			`Líder: ${frente ? `<@${frente.userId}>` : 'ninguém deu lance ainda'} · Encerra <t:${segundos(l.terminaEm ?? Date.now())}:R>`,
		);
		const fim = fimDoDole(l, c);
		if (l.dole && fim) situacao.push(`### ${icone('martelo')} ${CHAMADAS[l.dole.etapa]}`, `-# Se ninguém cobrir, vendido <t:${segundos(fim)}:R>`);
	} else if (l.status === 'encerrado') {
		const quando = `<t:${segundos(l.encerradoEm ?? Date.now())}:R>`;
		if (l.vencedor) situacao.push(`## Vendido por ${brl(l.vencedor.valor)}`, `Vencedor: <@${l.vencedor.userId}> · Encerrou ${quando}`);
		else if (l.lances.length) situacao.push('## Encerrado sem vencedor', `Quem deu lance saiu do servidor · Encerrou ${quando}`);
		else situacao.push('## Encerrado sem lances', `Ninguém deu lance · Encerrou ${quando}`);
	} else {
		situacao.push('## Leilão cancelado', `Cancelado pela equipe <t:${segundos(l.encerradoEm ?? Date.now())}:R>`);
	}
	itens.push(texto(situacao.join('\n')));
	if (ativo) itens.push(linha(botao(`${ID_LEILAO.lance}:${l.id}`, 'Dar lance', { estilo: ButtonStyle.Success, emoji: icone('lance') })));
	itens.push(separador());

	const info: string[] = [];
	if (ativo) info.push(`· Próximo mínimo: \`${brl(proximoMinimo(l))}\``);
	const taxa = l.status === 'cancelado' ? null : taxaDoMM(l.vencedor?.valor ?? valorAtual(l), c);
	if (taxa !== null) info.push(`· Taxa estimada de MM: \`${brl(taxa)}\``);
	if (ativo && c.prorrogar) info.push(`· Lance nos últimos \`${c.prorrogar} min\` adia o fim`);
	if (ativo && l.cargos.length) info.push(`· Quem pode dar lance: ${l.cargos.map((id) => `<@&${id}>`).join(', ')}`);
	if (!ativo) info.push(`· Lances: \`${l.totalDeLances.toLocaleString('pt-BR')}\` · Participantes: \`${participantes(l)}\``);
	if (info.length) itens.push(texto(info.join('\n')));

	const historico = botao(`${ID_LEILAO.historico}:${l.id}`, 'Histórico', { emoji: icone('historico') });
	const configuracoes = botao(`${ID_LEILAO.config}:${l.id}`, 'Configurações', { emoji: icone('configuracoes') });
	itens.push(
		ativo
			? linha(botao(`${ID_LEILAO.dole}:${l.id}`, l.dole ? 'Parar dole' : 'Dar dole', { emoji: icone('martelo') }), historico, configuracoes)
			: linha(historico, configuracoes),
	);
	itens.push(texto(`-# leiloado por <@${l.vendedorId}> · ID \`${l.id}\``));

	return {
		components: [container(itens, corDoLeilao(l))],
		flags: MessageFlags.IsComponentsV2 as const,
		// Mostra o líder e os cargos sem notificar ninguém
		allowedMentions: { parse: [] as [] },
	};
}

// ---------- Histórico (só para quem tocou) ----------

const MOSTRAR_LANCES = 15;

export function painelHistorico(l: Leilao): Painel {
	const linhas = [
		`## ${icone('historico')} Histórico de lances`,
		`**${trecho(l.titulo, 80)}** · ${plural(l.totalDeLances, 'lance', 'lances')} · ${plural(participantes(l), 'participante', 'participantes')}`,
	];
	const ganhou = l.vencedor ?? (l.status === 'ativo' ? lider(l) : null);
	const recentes = [...l.lances].reverse().slice(0, MOSTRAR_LANCES);
	if (!recentes.length) linhas.push(`${icone('info')} Ninguém deu lance ainda.`);
	let marcado = false;
	recentes.forEach((x, n) => {
		const destaque = !marcado && ganhou && x.userId === ganhou.userId && x.valor === ganhou.valor;
		if (destaque) marcado = true;
		linhas.push(`${destaque ? icone('trofeu') : `\`${n + 1}.\``} <@${x.userId}> · \`${brl(x.valor)}\` · <t:${segundos(x.em)}:R>`);
	});
	const rodape = [`Lance inicial ${brl(l.inicial)}`, `incremento ${brl(l.incremento)}`];
	if (l.totalDeLances > recentes.length) rodape.push(`mostrando os ${recentes.length} mais recentes`);
	linhas.push(`-# ${rodape.join(' · ')}`);
	return painel(container([texto(linhas.join('\n'))], corDoLeilao(l)));
}

// ---------- Resultado no canal ----------

export function mensagemDoResultado(l: Leilao, guildId: string) {
	const link = linkDoLeilao(guildId, l);
	const titulo = escapeMarkdown(l.titulo);
	const linhas = l.vencedor
		? [
				`### ${icone('trofeu')} Leilão encerrado`,
				`Parabéns <@${l.vencedor.userId}>! Você arrematou **${titulo}** por **${brl(l.vencedor.valor)}**.`,
				`-# Leiloado por <@${l.vendedorId}> · ${plural(l.totalDeLances, 'lance', 'lances')}${link ? ` · [Ver leilão](${link})` : ''}`,
			]
		: [
				`### ${icone('info')} Leilão encerrado sem vencedor`,
				l.lances.length ? `Quem deu lance em **${titulo}** saiu do servidor.` : `Ninguém deu lance em **${titulo}**.`,
				`-# Leiloado por <@${l.vendedorId}>${link ? ` · [Ver leilão](${link})` : ''}`,
			];
	return {
		components: [container([texto(linhas.join('\n'))], corDoLeilao(l))],
		flags: MessageFlags.IsComponentsV2 as const,
		// Só o resultado notifica: quem ganhou e quem vendeu
		allowedMentions: { users: l.vencedor ? [...new Set([l.vencedor.userId, l.vendedorId])] : [] },
	};
}

// ---------- Tópico "Discussão" ----------

export const nomeDoTopico = (l: Leilao) => `Discussão · ${l.titulo.replace(/\s+/g, ' ')}`.slice(0, 100);

export const textoDoTopico = (l: Leilao) =>
	`${icone('chat')} Converse sobre **${escapeMarkdown(l.titulo)}** aqui.\n-# Para dar lance, use o botão **Dar lance** na mensagem do leilão.`;

export function textoDoDole(l: Leilao, c: ConfigLeiloes): string {
	const frente = lider(l);
	const fim = fimDoDole(l, c);
	return [
		`### ${icone('martelo')} ${l.dole ? CHAMADAS[l.dole.etapa] : ''}`,
		`${frente ? `**${brl(frente.valor)}** para <@${frente.userId}>.` : ''}${fim ? ` Se ninguém cobrir, vendido <t:${segundos(fim)}:R>.` : ''}`,
	].join('\n');
}

/** Uma mensagem curta no tópico (sem notificar ninguém). */
export const avisoNoTopico = (conteudo: string) => ({
	components: [texto(conteudo)],
	flags: MessageFlags.IsComponentsV2 as const,
	allowedMentions: { parse: [] as [] },
});

// ---------- DMs ----------

const irParaOLeilao = (link: string | null, rotulo = 'Ir para o leilão') =>
	link ? [linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(link).setLabel(rotulo).setEmoji(icone('martelo')))] : [];

/** Para quem teve o lance coberto. */
export function mensagemSuperado(l: Leilao, guild: Guild, seu: Lance) {
	const link = linkDoLeilao(guild.id, l);
	const frente = lider(l);
	const linhas = [
		`## ${icone('lance')} Seu lance foi coberto`,
		`Alguém deu **${brl(frente?.valor ?? 0)}** em **${escapeMarkdown(l.titulo)}** (o seu era ${brl(seu.valor)}).`,
		`-# Próximo mínimo: ${brl(proximoMinimo(l))} · termina <t:${segundos(l.terminaEm ?? Date.now())}:R> · em **${escapeMarkdown(guild.name)}**`,
	];
	return {
		components: [container([texto(linhas.join('\n')), ...irParaOLeilao(link)], corDoLeilao(l))],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

/** Para quem ganhou: quanto deu, a taxa e com quem falar. */
export function mensagemParaOVencedor(l: Leilao, guild: Guild, c: ConfigLeiloes, vendedor: string) {
	const v = l.vencedor!;
	const taxa = taxaDoMM(v.valor, c);
	const linhas = [
		`## ${icone('trofeu')} Você venceu o leilão!`,
		`Você arrematou **${escapeMarkdown(l.titulo)}** por **${brl(v.valor)}** em **${escapeMarkdown(guild.name)}**.`,
	];
	if (taxa !== null) linhas.push(`· Taxa estimada de MM: \`${brl(taxa)}\``);
	linhas.push(`-# Fale com ${vendedor} ou com a equipe do servidor para combinar o pagamento e a entrega.`);
	return {
		components: [container([texto(linhas.join('\n')), ...irParaOLeilao(linkDoLeilao(guild.id, l), 'Ver leilão')], corDoLeilao(l))],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

/** Para quem vendeu: como terminou. */
export function mensagemParaOVendedor(l: Leilao, guild: Guild, vencedor: string | null) {
	const linhas = [`## ${icone('martelo')} Seu leilão terminou`];
	if (l.vencedor && vencedor) linhas.push(`**${escapeMarkdown(l.titulo)}** foi arrematado por ${vencedor} por **${brl(l.vencedor.valor)}**.`);
	else linhas.push(`**${escapeMarkdown(l.titulo)}** terminou sem vencedor.`);
	linhas.push(`-# Em **${escapeMarkdown(guild.name)}** · ${plural(l.totalDeLances, 'lance', 'lances')}`);
	return {
		components: [container([texto(linhas.join('\n')), ...irParaOLeilao(linkDoLeilao(guild.id, l), 'Ver leilão')], corDoLeilao(l))],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}
