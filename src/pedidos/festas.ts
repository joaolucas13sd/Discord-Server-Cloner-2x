import { icone, type NomeIcone } from '../emojis';
import { escrito } from '../logs/registrar';
import { emRobux } from '../robux/campos';
import { comMiniatura, separador, texto, type ItemDoContainer } from '../util/ui';
import { CAMINHO, NOME_DO_STATUS, type Pedido } from './evento';

/**
 * As mensagens festivas dos pedidos: quando a compra é paga, quando sai o resultado da Roleta e da Raspadinha e a cada
 * passo da entrega (cancelamento e reembolso usam o mesmo formato, sem festa). O título e a
 * frase mudam a cada mensagem: `vez` anda de um em um, e as listas têm tamanhos sem divisor em comum, então uma
 * combinação só volta depois de todas as outras. {nome} = quem jogou; {premio} = "400 Robux" ou
 * "R$ 5,00"; {item} = o pacote de Robux, a Gamepass ou, nas entregas, o prêmio; {status} = o status na loja.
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
	// ---------- O canal das entregas ----------
	entregue: {
		titulos: ['✅ Entrega concluída!', '🎉 Missão cumprida!', '📦 Chegou ao destino!', '🏁 Pedido finalizado!', '🥳 Mais um cliente feliz!', '🚀 Entregue com sucesso!', '💚 Tudo certo por aqui!'],
		frases: [
			'**{nome}** já está com **{item}** na conta. Bom trabalho, equipe! 👏',
			'Pode riscar da lista: **{item}** foi entregue para **{nome}**.',
			'**{nome}** recebeu **{item}**. Agora é só aproveitar! 😄',
			'Plim! O pedido de **{nome}** chegou direitinho.',
			'Da loja para **{nome}**, com carinho: **{item}**! 💜',
			'Promessa feita, promessa entregue. Valeu, **{nome}**!',
			'Mais uma entrega para a conta! **{nome}** já pode comemorar.',
			'A espera acabou: **{nome}** está com **{item}**! 🙌',
			'Pedido de **{nome}** entregue. Que venha o próximo! 💪',
			'**{nome}** comprou, a equipe entregou. Simples assim! 😎',
		],
	},
	premioEntregue: {
		titulos: ['🏆 Prêmio entregue!', '🎉 Prometeu, pagou!', '💰 Prêmio na mão!', '🥳 A festa está completa!', '🎁 O prêmio chegou!', '🍀 Sorte entregue!', '✅ Prêmio quitado!'],
		frases: [
			'**{nome}** ganhou e já recebeu **{item}**. Parabéns! 👏',
			'Prêmio de verdade é prêmio entregue: **{item}** para **{nome}**!',
			'A sorte bateu na porta de **{nome}**, e a equipe levou **{item}** até lá.',
			'Pode comemorar, **{nome}**: está tudo entregue! 🎊',
			'Mais um prêmio saindo da loja, direto para **{nome}**.',
			'**{nome}** já está com **{item}**. Quem será a próxima pessoa? 👀',
			'Do sorteio para a conta: **{nome}** recebeu **{item}**! 🙌',
			'Entrega feita! **{nome}** fechou o dia com chave de ouro.',
			'Aqui prêmio não fica na promessa. Valeu, **{nome}**! 💜',
			'Fim da espera: **{item}** já é de **{nome}**! 😎',
		],
	},
	emEntrega: {
		titulos: ['🚚 Entrega a caminho!', '⚡ Saindo para entrega!', '📦 Quase lá!'],
		frases: ['A equipe já está entregando **{item}** para **{nome}**.', 'Falta pouco: **{nome}** recebe **{item}** daqui a pouquinho!', 'O pedido de **{nome}** entrou na reta final. 🏁', 'Segura a ansiedade, **{nome}**: está chegando! 👀'],
	},
	emAtendimento: {
		titulos: ['🎧 Atendimento começou!', '🤝 Pedido em boas mãos!', '💬 Tem gente cuidando disso!'],
		frases: ['A equipe assumiu o pedido de **{nome}**: **{item}**.', '**{nome}** já está em atendimento no ticket.', 'O atendimento de **{nome}** saiu da fila. Bora resolver!', 'Pedido assumido: agora é cuidar de **{item}** para **{nome}**.'],
	},
	aguardandoEntrega: {
		titulos: ['⏳ Pronto para entregar!', '📋 Na fila de entrega!', '🔔 Falta só a entrega!'],
		frases: ['Está tudo certo com o pedido de **{nome}**. Falta entregar **{item}**.', '**{nome}** está esperando **{item}**. Quem entrega?', 'O pedido de **{nome}** entrou na fila de entrega.', 'Alô, equipe! Falta só entregar **{item}** para **{nome}**.'],
	},
	ticketAberto: {
		titulos: ['🎫 Ticket aberto!', '📨 Cliente no ticket!', '👋 Tem cliente chamando!'],
		frases: ['**{nome}** abriu o ticket para receber **{item}**. Quem assume?', '**{nome}** está no ticket, esperando a equipe.', 'Alô, equipe! **{nome}** quer receber **{item}**.', 'O próximo passo é com a equipe: **{nome}** já abriu o ticket.'],
	},
	atualizado: { titulos: ['🔁 Pedido atualizado'], frases: ['O site mandou de novo o pedido de **{nome}**, com os dados de agora. Vale esta mensagem, e não a anterior.'] },
	andamento: { titulos: ['📦 O pedido andou!'], frases: ['O pedido de **{nome}** mudou de status: **{status}**.'] },
	cancelado: { titulos: ['🚫 Pedido cancelado'], frases: ['O pedido de **{nome}** foi cancelado. Não entregue nada dele.'] },
	reembolsado: { titulos: ['↩️ Pedido reembolsado'], frases: ['O pedido de **{nome}** foi reembolsado. Não entregue nada dele.'] },
} as const;
export type Festa = keyof typeof FESTAS;

const premioDe = (p: Pedido) =>
	p.categoria === 'raspadinha' ? (p.premio?.texto ? escrito(p.premio.texto, 30) : ((p.premio?.valor ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })) : emRobux(p.premio?.valor ?? 0);

const ehPremio = (p: Pedido) => p.categoria === 'roleta' || p.categoria === 'raspadinha';
/** A loja disse qual foi o prêmio, e saiu algum. */
const temPremio = (p: Pedido) => p.premio?.valor !== 0 && (p.premio?.valor != null || (p.categoria === 'raspadinha' && !!p.premio?.texto));

/** O que a pessoa comprou ou ganhou. */
const itemDe = (p: Pedido, max: number) => {
	if (ehPremio(p)) return temPremio(p) ? premioDe(p) : 'o prêmio';
	if (p.robux?.quantidade) return emRobux(p.robux.quantidade);
	const nome = p.categoria === 'gamepass' ? (p.gamepass?.nome ?? 'uma Gamepass') : (p.produto.nome ?? 'Robux');
	return `${escrito(nome, max)}${p.produto.quantidade > 1 ? ` (${p.produto.quantidade} unidades)` : ''}`;
};

/** O título e a frase desta vez, com o nome, o prêmio e o item. */
export function falaDaFesta(p: Pedido, festa: Festa, vez: number): { titulo: string; frase: string } {
	const { titulos, frases } = FESTAS[festa];
	const nome = p.cliente.nome ? escrito(p.cliente.nome, 60) : p.roblox.usuario ? escrito(p.roblox.usuario, 40) : 'Alguém';
	// Função no replace: um "$" no nome do cliente não pode virar comando
	const preencher = (t: string) => t.replace(/\{nome\}/g, () => nome).replace(/\{premio\}/g, () => premioDe(p)).replace(/\{item\}/g, () => itemDe(p, 80)).replace(/\{status\}/g, () => escrito(p.statusTexto, 120));
	return { titulo: preencher(titulos[vez % titulos.length]), frase: preencher(frases[vez % frases.length]) };
}

/** Qual mensagem usar: a compra, o prêmio ou nada desta vez. null = a loja não disse o resultado: sem festa. */
export function festaDo(p: Pedido, resultado: boolean): Festa | null {
	if (p.categoria === 'robux' || p.categoria === 'gamepass') return p.categoria;
	const [compra, premio, nada] = p.categoria === 'raspadinha' ? (['raspadinhaPaga', 'raspadinhaPremiada', 'raspadinhaSemPremio'] as const) : (['participacao', 'resultado', 'semPremio'] as const);
	if (!resultado) return compra;
	return p.premio?.valor === 0 ? nada : temPremio(p) ? premio : null;
}

/** A mensagem de cada passo da entrega. */
const FESTA_DO_STATUS: Record<string, [Festa, NomeIcone]> = {
	entregue: ['entregue', 'sucesso'],
	premio_entregue: ['premioEntregue', 'sucesso'],
	em_entrega: ['emEntrega', 'entrega'],
	em_atendimento: ['emAtendimento', 'suporte'],
	aguardando_entrega: ['aguardandoEntrega', 'ampulheta'],
	ticket_aberto: ['ticketAberto', 'ticket'],
	cancelado: ['cancelado', 'proibido'],
	reembolsado: ['reembolsado', 'proibido'],
};
export const festaDaEntrega = (p: Pedido): Festa => FESTA_DO_STATUS[p.status]?.[0] ?? 'andamento';

/** Os passos do pedido: os feitos, o de agora e os que faltam. null = o status não é um dos passos. */
function passosDaEntrega(p: Pedido): string | null {
	const caminho = CAMINHO[p.categoria];
	const agora = caminho.indexOf(p.status);
	if (agora < 0) return null;
	const fim = agora === caminho.length - 1;
	return caminho.map((s, k) => (k < agora || fim ? `${icone('sucesso')} ${NOME_DO_STATUS[s]}` : k === agora ? `${icone(FESTA_DO_STATUS[s]?.[1] ?? 'ampulheta')} **${NOME_DO_STATUS[s]}**` : NOME_DO_STATUS[s])).join(' → ');
}

const DAS_ENTREGAS: ReadonlySet<Festa> = new Set<Festa>([...Object.values(FESTA_DO_STATUS).map(([f]) => f), 'andamento', 'atualizado']);

/** O destaque da mensagem: o prêmio ou o que foi comprado. */
function destaqueDe(p: Pedido, festa: Festa): string | null {
	if (festa === 'resultado') return `${icone('moedas')} Prêmio: ${premioDe(p)}`;
	if (festa === 'raspadinhaPremiada') return `${icone('moedas')} Prêmio: ${premioDe(p)} no Pix`;
	if (festa === 'robux' || festa === 'gamepass') return `${icone(festa === 'robux' ? 'moedas' : 'jogo')} ${itemDe(p, 200)}`;
	if (!DAS_ENTREGAS.has(festa)) return null;
	if (ehPremio(p)) return temPremio(p) ? `${icone('trofeu')} Prêmio: ${premioDe(p)}${p.categoria === 'raspadinha' ? ' no Pix' : ''}` : null;
	return `${icone(p.categoria === 'robux' ? 'moedas' : 'jogo')} ${itemDe(p, 200)}`;
}

/** O começo da mensagem: o título, a frase e o destaque. `rotulo` é o nome do aviso, para a equipe achar na busca; `foto`, a imagem ao lado. */
export function aberturaDaFesta(p: Pedido, festa: Festa, vez: number, rotulo: string, foto: Parameters<typeof comMiniatura>[1]): ItemDoContainer[] {
	const { titulo, frase } = falaDaFesta(p, festa, vez);
	const destaque = destaqueDe(p, festa);
	const passos = DAS_ENTREGAS.has(festa) ? passosDaEntrega(p) : null;
	const meio = [destaque && `### ${destaque}`, passos].filter(Boolean).join('\n');
	return [comMiniatura(`-# ${rotulo}\n## ${titulo}\n${frase}`, foto), ...(meio ? [separador(), texto(meio)] : []), separador()];
}

/** Os dados que aparecem, cada um numa linha (o prêmio, o produto e a Gamepass já estão no destaque). */
const LINHAS: Record<string, [NomeIcone, string]> = {
	CLIENTE: ['usuario', 'Cliente'],
	'USUÁRIO ROBLOX': ['jogo', 'Usuário do Roblox'],
	CONTA: ['usuarios', 'Conta'],
	JOGO: ['jogo', 'Jogo'],
	LINK: ['link', 'Link'],
	OBSERVAÇÕES: ['chat', 'Observações'],
	'CHAVE PIX': ['chave', 'Chave Pix'],
	PARTICIPAÇÃO: ['ticket', 'Participação'],
	CÓDIGO: ['ticket', 'Código'],
	'VALOR PAGO': ['dinheiro', 'Valor pago'],
	PEDIDO: ['pedido', 'Pedido'],
	DATA: ['calendario', 'Data'],
	ATENDENTE: ['suporte', 'Atendente'],
	COMPROVANTE: ['arquivo', 'Comprovante'],
	STATUS: ['ampulheta', 'Status'],
};
export const dadosDaFesta = (p: Pedido, dados: [string, string][]) =>
	dados
		.flatMap(([rotulo, valor]) => {
			const l = LINHAS[rotulo];
			return l ? [`${icone((rotulo === 'STATUS' && FESTA_DO_STATUS[p.status]?.[1]) || l[0])} **${l[1]}:** ${valor}`] : [];
		})
		.join('\n');
