import { icone, type NomeIcone } from '../emojis';
import { escrito } from '../logs/registrar';
import { separador, texto, type ItemDoContainer } from '../util/ui';
import type { Pedido } from './evento';

/**
 * As mensagens festivas da Roleta Robux e da Raspadinha Pix: uma quando a compra é paga e outra com o resultado. O título e a
 * frase mudam a cada mensagem: `vez` anda de um em um, e as listas têm tamanhos sem divisor em comum, então uma
 * combinação só volta depois de todas as outras. {nome} = quem jogou; {premio} = "400 Robux" ou
 * "R$ 5,00".
 */

export const FESTAS = {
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

/** O título e a frase desta vez, com o nome e o prêmio. */
export function falaDaFesta(p: Pedido, festa: Festa, vez: number): { titulo: string; frase: string } {
	const { titulos, frases } = FESTAS[festa];
	const nome = p.cliente.nome ? escrito(p.cliente.nome, 60) : p.roblox.usuario ? escrito(p.roblox.usuario, 40) : 'Alguém';
	// Função no replace: um "$" no nome do cliente não pode virar comando
	const preencher = (t: string) => t.replace(/\{nome\}/g, () => nome).replace(/\{premio\}/g, () => premioDe(p));
	return { titulo: preencher(titulos[vez % titulos.length]), frase: preencher(frases[vez % frases.length]) };
}

/** Qual mensagem usar: a compra, o prêmio ou nada desta vez. null = a loja não disse o resultado: sem festa. */
export function festaDo(p: Pedido, resultado: boolean): Festa | null {
	const [compra, premio, nada] = p.categoria === 'raspadinha' ? (['raspadinhaPaga', 'raspadinhaPremiada', 'raspadinhaSemPremio'] as const) : (['participacao', 'resultado', 'semPremio'] as const);
	if (!resultado) return compra;
	const valor = p.premio?.valor ?? null;
	return valor === 0 ? nada : valor !== null || (p.categoria === 'raspadinha' && p.premio?.texto) ? premio : null;
}

/** O começo da mensagem: o título, a frase e, com o prêmio, o que ele ganhou. `rotulo` é o nome do aviso, para a equipe achar na busca. */
export function aberturaDaFesta(p: Pedido, festa: Festa, vez: number, rotulo: string): ItemDoContainer[] {
	const { titulo, frase } = falaDaFesta(p, festa, vez);
	return [texto(`-# ${rotulo}\n## ${titulo}\n${frase}`), ...(festa === 'resultado' || festa === 'raspadinhaPremiada' ? [separador(), texto(`### ${icone('moedas')} Prêmio: ${premioDe(p)}${p.categoria === 'raspadinha' ? ' no Pix' : ''}`)] : []), separador()];
}

/** Os dados que aparecem, cada um numa linha (o prêmio já está no destaque; o número, na participação). */
const LINHAS: Record<string, [NomeIcone, string]> = {
	CLIENTE: ['entrada', 'Cliente'],
	'USUÁRIO ROBLOX': ['jogo', 'Usuário do Roblox'],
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
