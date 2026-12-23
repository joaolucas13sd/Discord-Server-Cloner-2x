import { icone, type NomeIcone } from '../emojis';
import { escrito } from '../logs/registrar';
import { separador, texto, type ItemDoContainer } from '../util/ui';
import type { Pedido } from './evento';

/**
 * As mensagens festivas da Roleta Robux: uma quando a participação é paga e outra quando a roleta para. O título e a
 * frase mudam a cada mensagem: `vez` anda de um em um, e as listas têm tamanhos sem divisor em comum, então uma
 * combinação só volta depois de todas as outras. {nome} = quem jogou; {premio} = "400 Robux".
 */

export const ROLETA = {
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
} as const;
export type MomentoDaRoleta = keyof typeof ROLETA;

const robux = (n: number) => `${n.toLocaleString('pt-BR')} Robux`;

/** O título e a frase desta vez, com o nome e o prêmio. */
export function falaDaRoleta(p: Pedido, momento: MomentoDaRoleta, vez: number): { titulo: string; frase: string } {
	const { titulos, frases } = ROLETA[momento];
	const nome = p.cliente.nome ? escrito(p.cliente.nome, 60) : p.roblox.usuario ? escrito(p.roblox.usuario, 40) : 'Alguém';
	// Função no replace: um "$" no nome do cliente não pode virar comando
	const preencher = (t: string) => t.replace(/\{nome\}/g, () => nome).replace(/\{premio\}/g, () => robux(p.premio?.valor ?? 0));
	return { titulo: preencher(titulos[vez % titulos.length]), frase: preencher(frases[vez % frases.length]) };
}

/** O que a roleta deu: ainda não girou, prêmio ou nada. */
export const momentoDaRoleta = (p: Pedido, resultado: boolean): MomentoDaRoleta => (!resultado ? 'participacao' : p.premio?.valor ? 'resultado' : 'semPremio');

/** O começo da mensagem: o título, a frase e, com o prêmio, o que ele ganhou. `rotulo` é o nome do aviso, para a equipe achar na busca. */
export function aberturaDaRoleta(p: Pedido, momento: MomentoDaRoleta, vez: number, rotulo: string): ItemDoContainer[] {
	const { titulo, frase } = falaDaRoleta(p, momento, vez);
	return [texto(`-# ${rotulo}\n## ${titulo}\n${frase}`), ...(momento === 'resultado' ? [separador(), texto(`### ${icone('moedas')} Prêmio: ${robux(p.premio!.valor!)}`)] : []), separador()];
}

/** Os dados que aparecem, cada um numa linha (o prêmio já está no destaque; o número, na participação). */
const LINHAS: Record<string, [NomeIcone, string]> = {
	CLIENTE: ['entrada', 'Cliente'],
	'USUÁRIO ROBLOX': ['jogo', 'Usuário do Roblox'],
	PARTICIPAÇÃO: ['ticket', 'Participação'],
	'VALOR PAGO': ['dinheiro', 'Valor pago'],
	PEDIDO: ['pedido', 'Pedido'],
	DATA: ['calendario', 'Data'],
	STATUS: ['ampulheta', 'Status'],
};
export const dadosDaRoleta = (dados: [string, string][]) =>
	dados
		.flatMap(([rotulo, valor]) => {
			const l = LINHAS[rotulo];
			return l ? [`${icone(l[0])} **${l[1]}:** ${valor}`] : [];
		})
		.join('\n');
