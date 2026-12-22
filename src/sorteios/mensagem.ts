import {
	ButtonBuilder,
	ButtonStyle,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	MessageFlags,
	SectionBuilder,
	ThumbnailBuilder,
	escapeMarkdown,
	type Guild,
} from 'discord.js';
import { blocosDeTexto } from '../anuncio/mensagem';
import { icone, trocarAtalhos } from '../emojis';
import { escrito, verMensagem, type Registro } from '../logs/registrar';
import type { Sorteio } from '../tipos';
import { botao, container, linha, separador, texto, type ItemDoContainer } from '../util/ui';
import { ID_PUBLICO } from './ids';

/** As mensagens que todo mundo vê: o sorteio no canal, o resultado e o prêmio na DM. */

export const COR_SORTEIO = 0xf5a623;
const COR_ENCERRADO = 0x57f287;
const COR_CANCELADO = 0xed4245;

const segundos = (ms: number) => Math.floor(ms / 1000);
const mencionar = (ids: string[], prefixo: '@' | '@&') => ids.map((id) => `<${prefixo}${id}>`).join(', ');

export const totalDeParticipantes = (s: Sorteio) => Object.keys(s.participantes).length;
export const totalDeEntradas = (s: Sorteio) => Object.values(s.participantes).reduce((n, e) => n + e, 0);

export const linkDoSorteio = (s: Sorteio) =>
	s.canalId && s.mensagemId ? `https://discord.com/channels/${s.guildId}/${s.canalId}/${s.mensagemId}` : null;

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/** A mensagem do sorteio no canal (também usada para atualizar o número de participantes e o resultado). */
export function mensagemDoSorteio(s: Sorteio, guild: Guild) {
	const ativo = s.status === 'ativo';
	const encerrado = s.status === 'encerrado';
	const blocos = blocosDeTexto(trocarAtalhos(s.descricao, guild));

	const topo = [`## ${icone('sorteio')} ${trocarAtalhos(s.titulo, guild)}`];
	if (blocos[0]) topo.push(blocos[0]);
	const itens: ItemDoContainer[] = [texto(topo.join('\n'))];
	if (s.imagem) itens.push(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(s.imagem)));
	for (const bloco of blocos.slice(1)) itens.push(separador(), texto(bloco));

	const info: string[] = [];
	if (ativo && s.terminaEm) info.push(`${icone('ampulheta')} **Termina** <t:${segundos(s.terminaEm)}:R> · <t:${segundos(s.terminaEm)}:f>`);
	if (encerrado && s.encerradoEm) info.push(`${icone('relogio')} **Terminou** <t:${segundos(s.encerradoEm)}:R>`);
	if (s.status === 'cancelado') info.push(`${icone('proibido')} **Sorteio cancelado**`);
	info.push(
		`${icone('trofeu')} **Vencedores** \`${s.vencedores}\``,
		`${icone('usuarios')} **Participantes** \`${totalDeParticipantes(s).toLocaleString('pt-BR')}\``,
	);
	if (s.cargosPermitidos.length) info.push(`${icone('cadeado')} **Quem pode participar** ${mencionar(s.cargosPermitidos, '@&')}`);
	if (s.cargosDuplos.length) info.push(`${icone('estrela')} **Entrada dupla** ${mencionar(s.cargosDuplos, '@&')} · 2 chances`);
	if (s.premio && s.status !== 'cancelado') info.push(`${icone('presente')} O prêmio chega na DM de quem ganhar`);
	itens.push(separador(), texto(info.join('\n')));

	if (encerrado) {
		const resultado = s.ganhadores.length
			? `${icone('trofeu')} **${s.ganhadores.length === 1 ? 'Ganhador' : 'Ganhadores'}:** ${mencionar(s.ganhadores, '@')}`
			: `${icone('info')} Ninguém pôde ganhar: ${totalDeParticipantes(s) ? 'quem participou não está mais no servidor ou perdeu o cargo' : 'ninguém participou'}.`;
		itens.push(separador(), texto(resultado));
	}

	itens.push(separador());
	const naLoja = s.link ? [new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(s.link).setLabel('Ver na loja').setEmoji(icone('loja'))] : [];
	if (ativo) {
		itens.push(
			linha(
				botao(`${ID_PUBLICO.participar}:${s.id}`, 'Participar', { estilo: ButtonStyle.Success, emoji: icone('sorteio') }),
				botao(`${ID_PUBLICO.sair}:${s.id}`, 'Sair', { emoji: icone('saida') }),
				...naLoja,
			),
		);
	} else {
		itens.push(
			linha(botao(`${ID_PUBLICO.participar}:${s.id}`, encerrado ? 'Sorteio encerrado' : 'Sorteio cancelado', { emoji: icone('sorteio'), desativado: true }), ...naLoja),
		);
	}
	itens.push(texto(s.diario ? `-# ${icone('calendario')} Sorteio diário automático · ID \`${s.id}\`` : `-# Sorteio criado por <@${s.autorId}> · ID \`${s.id}\``));

	return {
		components: [container(itens, ativo ? COR_SORTEIO : encerrado ? COR_ENCERRADO : COR_CANCELADO)],
		flags: MessageFlags.IsComponentsV2 as const,
		// Mostra os cargos e quem ganhou sem notificar ninguém (o aviso do resultado é que notifica)
		allowedMentions: { parse: [] as [] },
	};
}

/** O aviso do resultado, respondendo a mensagem do sorteio: só ele notifica quem ganhou. */
export function mensagemDoResultado(s: Sorteio, novos: string[], outro = false) {
	const linhas: string[] = [];
	if (novos.length) {
		linhas.push(
			outro ? `### ${icone('dado')} Novo ganhador sorteado` : `### ${icone('trofeu')} Resultado do sorteio`,
			`Parabéns ${mencionar(novos, '@')}! ${novos.length === 1 ? 'Você ganhou' : 'Vocês ganharam'} **${escapeMarkdown(s.titulo)}**.`,
		);
		if (s.premio) linhas.push(`-# ${icone('presente')} O prêmio foi enviado na DM. Se não chegou, abra a DM e chame a equipe.`);
	} else {
		linhas.push(
			`### ${icone('info')} Sorteio encerrado sem ganhador`,
			outro ? 'Não sobrou ninguém para sortear.' : `Ninguém pôde ganhar **${escapeMarkdown(s.titulo)}**.`,
		);
	}
	const link = linkDoSorteio(s);
	linhas.push(`-# ${plural(totalDeParticipantes(s), 'participante', 'participantes')}${link ? ` · [Ver sorteio](${link})` : ''}`);
	return {
		components: [container([texto(linhas.join('\n'))], novos.length ? COR_ENCERRADO : null)],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { users: novos },
	};
}

/** O prêmio, como chega na DM de quem ganhou. */
export function mensagemDoPremio(s: Sorteio, guild: Guild, premio: string) {
	const topo = [
		`## ${icone('presente')} Você ganhou!`,
		`Parabéns! Você ganhou o sorteio **${escapeMarkdown(s.titulo)}** em **${escapeMarkdown(guild.name)}**.`,
	].join('\n');
	const icon = guild.iconURL({ size: 256 });
	const itens: ItemDoContainer[] = [
		icon ? new SectionBuilder().addTextDisplayComponents(texto(topo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)) : texto(topo),
		separador(),
	];
	const blocos = blocosDeTexto(trocarAtalhos(premio, guild));
	blocos.forEach((b, n) => {
		if (n) itens.push(separador());
		itens.push(texto(b));
	});
	const link = linkDoSorteio(s);
	itens.push(separador(), texto(`-# ${icone('sorteio')} Sorteio de **${escapeMarkdown(guild.name)}**${link ? ` · [Ver sorteio](${link})` : ''}`));
	return {
		components: [container(itens, COR_SORTEIO)],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

/** As linhas do registro de um sorteio que acabou de sair. */
export const linhasDoEnviado = (s: Sorteio): NonNullable<Registro['linhas']> => [
	['Prêmio', escrito(s.titulo)],
	['Ganhadores', s.vencedores],
	['Termina', s.terminaEm && `<t:${Math.floor(s.terminaEm / 1000)}:f>`],
	['Onde', s.canalId && s.mensagemId ? `<#${s.canalId}> · ${verMensagem(s.guildId, s.canalId, s.mensagemId)}` : null],
];
