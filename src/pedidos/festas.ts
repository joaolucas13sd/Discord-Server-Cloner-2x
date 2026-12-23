import { icone, type NomeIcone } from '../emojis';
import { escrito } from '../logs/registrar';
import { separador, texto, type ItemDoContainer } from '../util/ui';
import type { Pedido } from './evento';

/**
 * As mensagens festivas dos pedidos: uma quando a compra é paga e, na Roleta e na Raspadinha, outra com o resultado. O título e a
 * frase mudam a cada mensagem: `vez` anda de um em um, e as listas têm tamanhos sem divisor em comum, então uma
 * combinação só volta depois de todas as outras. {nome} = quem jogou; {premio} = "400 Robux" ou
 * "R$ 5,00"; {item} = o pacote de Robux ou a Gamepass.
 */

export const FESTAS = {
	robux: {
		titulos: ['🪙 Chegou pedido de Robux!', '🚀 Robux saindo do forno!', '🎉 Mais um pedido na conta!', '💎 Tem Robux para entregar!', '🔥 Pedido quentinho!', '⚡ Robux a caminho!', '🤩 Alguém vai ficar feliz hoje!'],
		frases: [
			'**{nome}** acabou de garantir **{item}**! Bora entregar? 🚚',
			'Pagamento aprovado! **{item}** já tem destino: **{nome}**.',
			'**{nome}** chegou com tudo e levou **{item}**!',
			'Plim! Caiu mais um pedido, desta vez de **{nome}**. 💸',
			'Preparem a entrega: **{item}** para **{nome}**!',
			'**{nome}** escolheu a loja certa. Agora é com a equipe! 💪',
			'O cofrinho de **{nome}** vai encher: **{item}** a caminho!',
			'Mais uma pessoa pronta para gastar no Roblox: **{nome}**! 🎮',
			'Alô, equipe! **{nome}** está esperando **{item}**.',
			'Compra confirmada, sorriso garantido. Valeu, **{nome}**! 😄',
		],
	},
	gamepass: {
		titulos: ['🎮 Chegou pedido de Gamepass!', '🎁 Gamepass a caminho!', '🎉 Mais um pedido na conta!', '🕹️ Alguém vai subir de nível!', '🔥 Pedido quentinho!', '⚡ Tem Gamepass para entregar!', '🏅 Vantagem desbloqueada!'],
		frases: [
			'**{nome}** acabou de garantir **{item}**! Bora entregar? 🚚',
			'Pagamento aprovado! **{item}** já tem destino: **{nome}**.',
			'**{nome}** vai jogar no modo turbo com **{item}**!',
			'Plim! Caiu mais um pedido, desta vez de **{nome}**. 💸',
			'Preparem o presente: **{item}** para **{nome}**!',
			'**{nome}** escolheu a loja certa. Agora é com a equipe! 💪',
			'O jogo de **{nome}** vai ficar bem melhor. 😎',
			'Mais uma pessoa pronta para dominar o jogo: **{nome}**! 👑',
			'Alô, equipe! **{nome}** está esperando **{item}**.',
			'Compra confirmada, diversão garantida. Valeu, **{nome}**! 😄',
		],
	},
	participacao: {
		titulos: ['🎰 Tem gente nova na roleta!', '🎟️ Ficha na mesa!', '🍀 A sorte foi chamada!', '🔥 Mais um giro garantido!', '✨ A roleta está pronta!', '🎲 Apostando na sorte!', '🚀 Lá vem mais um giro!'],
		frases: [
			'**{nome}** garantiu a participação e já está com o dedo no botão. Que venham os Robux!',
			'Participação confirmada! **{nome}** está a um giro de descobrir o prêmio.',
			'Rufem os tambores: **{nome}** entrou no jogo! 🥁',
			'**{nome}** chegou com tudo. Será que hoje sai o prêmio grande?',
			'Pagamento caiu, roleta liberada! Agora é com você, **{nome}**.',
			'Cruzem os dedos por **{nome}**: a roleta vai girar! 🤞',
			'**{nome}** aceitou o desafio da roleta. Boa sorte!',
			'A roleta já esquentou, e **{nome}** é a próxima pessoa a girar.',
			'Silêncio na plateia… **{nome}** vai tentar a sorte! 👀',
			'Mais uma pessoa corajosa na roda: **{nome}**! O que será que vem por aí?',
		],
	},
	resultado: {
		titulos: ['🎉 A roleta parou: {premio}!', '🏆 Saiu prêmio: {premio}!', '💎 Olha o que caiu: {premio}!', '🎊 É festa: {premio}!', '🤑 Que giro! {premio}!', '⚡ Girou, ganhou: {premio}!', '🌟 Sorte grande: {premio}!'],
		frases: [
			'Girou, girou, girou… e **{nome}** levou **{premio}** para casa! 🥳',
			'A roleta sorriu para **{nome}**. Parabéns pelo prêmio!',
			'Podem aplaudir: **{nome}** acabou de ganhar **{premio}**! 👏',
			'O ponteiro foi parando, parando… e deu **{premio}** para **{nome}**!',
			'Hoje é o dia de **{nome}**! O prêmio já está separado.',
			'**{nome}** girou com fé, e a sorte respondeu: **{premio}**! 🍀',
			'Quem disse que sorte não existe? Pergunte para **{nome}**! 😎',
			'Plim! Mais um prêmio saindo da roleta, direto para **{nome}**.',
			'Avisa lá que **{nome}** está com a mão boa: **{premio}** de uma vez!',
			'Fim do suspense! **{nome}** ganhou **{premio}**. Bora entregar?',
		],
	},
	semPremio: {
		titulos: ['🎰 A roleta parou!', '🍀 Quase!', '🎲 Foi por pouco!'],
		frases: ['Desta vez não saiu prêmio para **{nome}**. A próxima pode ser a boa!', 'A sorte passou perto de **{nome}**, mas não parou. Fica para o próximo giro!'],
	},
	raspadinhaPaga: {
		titulos: ['🎟️ Raspadinha na mão!', '🪙 Separem a moedinha!', '🍀 Tem sorte para raspar!', '✨ Mais uma raspadinha saindo!', '🔥 Lá vem raspada!', '🎁 O que será que tem aí?', '💸 Pix à vista?'],
		frases: [
			'**{nome}** garantiu a raspadinha e já está com a moedinha na mão!',
			'Compra confirmada! **{nome}** está a uma raspada de descobrir o prêmio.',
			'Rufem os tambores: **{nome}** vai raspar! 🥁',
			'**{nome}** chegou com tudo. Será que hoje sai o prêmio grande?',
			'Pagamento caiu, raspadinha liberada! Agora é com você, **{nome}**.',
			'Cruzem os dedos por **{nome}**: vem raspada aí! 🤞',
			'**{nome}** resolveu testar a sorte. Que venha um Pix daqueles!',
			'Tem prêmio escondido? **{nome}** vai descobrir já, já. 👀',
			'Silêncio na plateia… **{nome}** está prestes a raspar!',
			'Mais uma pessoa na torcida pelo Pix: **{nome}**! Boa sorte!',
		],
	},
	raspadinhaPremiada: {
		titulos: ['🎉 Raspou, ganhou: {premio}!', '🏆 Saiu prêmio: {premio}!', '💰 Olha o Pix: {premio}!', '🎊 É festa: {premio}!', '🤑 Que raspada! {premio}!', '⚡ Achou: {premio}!', '🌟 Sorte grande: {premio}!'],
		frases: [
			'Raspou, raspou, raspou… e **{nome}** achou **{premio}**! 🥳',
			'A sorte estava escondida ali, e **{nome}** encontrou. Parabéns!',
			'Podem aplaudir: **{nome}** acabou de ganhar **{premio}** no Pix! 👏',
			'A tinta foi saindo, saindo… e apareceu **{premio}** para **{nome}**!',
			'Hoje é o dia de **{nome}**! Tem Pix para sair.',
			'**{nome}** raspou com fé, e a sorte respondeu: **{premio}**! 🍀',
			'Quem disse que sorte não existe? Pergunte para **{nome}**! 😎',
			'Plim! Mais um prêmio saindo da raspadinha, direto para **{nome}**.',
			'Avisa lá que **{nome}** está com a mão boa: **{premio}** de uma vez!',
			'Fim do suspense! **{nome}** ganhou **{premio}**. Bora fazer esse Pix?',
		],
	},
	raspadinhaSemPremio: {
		titulos: ['🎟️ Raspadinha revelada!', '🍀 Quase!', '🪙 Foi por pouco!'],
		frases: ['Desta vez não saiu prêmio para **{nome}**. A próxima pode ser a boa!', 'A sorte passou perto de **{nome}**, mas não apareceu. Fica para a próxima raspada!'],
	},
} as const;
export type Festa = keyof typeof FESTAS;

const premioDe = (p: Pedido) =>
	p.categoria === 'raspadinha' ? (p.premio?.texto ? escrito(p.premio.texto, 30) : ((p.premio?.valor ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })) : `${(p.premio?.valor ?? 0).toLocaleString('pt-BR')} Robux`;

/** O que a pessoa comprou, nos pedidos de Robux e de Gamepass. */
const itemDe = (p: Pedido, max: number) => {
	const nome = p.categoria === 'gamepass' ? (p.gamepass?.nome ?? 'uma Gamepass') : (p.produto.nome ?? 'Robux');
	return `${escrito(nome, max)}${p.produto.quantidade > 1 ? ` (${p.produto.quantidade} unidades)` : ''}`;
};

/** O título e a frase desta vez, com o nome, o prêmio e o item. */
export function falaDaFesta(p: Pedido, festa: Festa, vez: number): { titulo: string; frase: string } {
	const { titulos, frases } = FESTAS[festa];
	const nome = p.cliente.nome ? escrito(p.cliente.nome, 60) : p.roblox.usuario ? escrito(p.roblox.usuario, 40) : 'Alguém';
	// Função no replace: um "$" no nome do cliente não pode virar comando
	const preencher = (t: string) => t.replace(/\{nome\}/g, () => nome).replace(/\{premio\}/g, () => premioDe(p)).replace(/\{item\}/g, () => itemDe(p, 80));
	return { titulo: preencher(titulos[vez % titulos.length]), frase: preencher(frases[vez % frases.length]) };
}

/** Qual mensagem usar: a compra, o prêmio ou nada desta vez. null = a loja não disse o resultado: sem festa. */
export function festaDo(p: Pedido, resultado: boolean): Festa | null {
	if (p.categoria === 'robux' || p.categoria === 'gamepass') return p.categoria;
	const [compra, premio, nada] = p.categoria === 'raspadinha' ? (['raspadinhaPaga', 'raspadinhaPremiada', 'raspadinhaSemPremio'] as const) : (['participacao', 'resultado', 'semPremio'] as const);
	if (!resultado) return compra;
	const valor = p.premio?.valor ?? null;
	return valor === 0 ? nada : valor !== null || (p.categoria === 'raspadinha' && p.premio?.texto) ? premio : null;
}

/** O destaque da mensagem: o prêmio ou o que foi comprado. */
function destaqueDe(p: Pedido, festa: Festa): string | null {
	if (festa === 'resultado') return `${icone('moedas')} Prêmio: ${premioDe(p)}`;
	if (festa === 'raspadinhaPremiada') return `${icone('moedas')} Prêmio: ${premioDe(p)} no Pix`;
	if (festa === 'robux' || festa === 'gamepass') return `${icone(festa === 'robux' ? 'moedas' : 'jogo')} ${itemDe(p, 200)}`;
	return null;
}

/** O começo da mensagem: o título, a frase e o destaque. `rotulo` é o nome do aviso, para a equipe achar na busca. */
export function aberturaDaFesta(p: Pedido, festa: Festa, vez: number, rotulo: string): ItemDoContainer[] {
	const { titulo, frase } = falaDaFesta(p, festa, vez);
	const destaque = destaqueDe(p, festa);
	return [texto(`-# ${rotulo}\n## ${titulo}\n${frase}`), ...(destaque ? [separador(), texto(`### ${destaque}`)] : []), separador()];
}

/** Os dados que aparecem, cada um numa linha (o prêmio, o produto e a Gamepass já estão no destaque). */
const LINHAS: Record<string, [NomeIcone, string]> = {
	CLIENTE: ['usuario', 'Cliente'],
	'USUÁRIO ROBLOX': ['jogo', 'Usuário do Roblox'],
	JOGO: ['jogo', 'Jogo'],
	LINK: ['link', 'Link'],
	OBSERVAÇÕES: ['chat', 'Observações'],
	'CHAVE PIX': ['chave', 'Chave Pix'],
	PARTICIPAÇÃO: ['ticket', 'Participação'],
	CÓDIGO: ['ticket', 'Código'],
	'VALOR PAGO': ['dinheiro', 'Valor pago'],
	PEDIDO: ['pedido', 'Pedido'],
	DATA: ['calendario', 'Data'],
	STATUS: ['ampulheta', 'Status'],
};
export const dadosDaFesta = (dados: [string, string][]) =>
	dados
		.flatMap(([rotulo, valor]) => {
			const l = LINHAS[rotulo];
			return l ? [`${icone(l[0])} **${l[1]}:** ${valor}`] : [];
		})
		.join('\n');
