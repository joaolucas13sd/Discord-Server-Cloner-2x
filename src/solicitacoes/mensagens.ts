import { ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { formatarPreco } from '../loja/ereemby';
import { escreverData } from '../util/tempo';
import { COR_ATENCAO, botao, container, encurtar, linha, opcao, painel, separador, texto, trecho, type Painel } from '../util/ui';
import { NOME_DO_RESULTADO, NOME_DO_TIPO, terminou, type Caso, type Etapa, type TipoDeSolicitacao } from './dados';
import { ID_SLT } from './ids';

/** Os cartões dos reembolsos e das garantias: o que o cliente vê no ticket e o que a equipe recebe. */

const BOM = 0x57f287;
const RUIM = 0xed4245;
const segundos = (ms: number) => Math.floor(ms / 1000);
export const ICONE_DO_TIPO: Record<TipoDeSolicitacao, NomeIcone> = { reembolso: 'dinheiro', garantia: 'escudo' };
export const ICONE_DA_ETAPA: Record<Etapa, NomeIcone> = { compra: 'carrinho', analisar: 'ampulheta', dados: 'chat', pagamento: 'ampulheta', equipe: 'suporte', negada: 'proibido', concluida: 'sucesso', recusada: 'proibido', cancelada: 'fechar' };

/** O status, com o nome certo para cada tipo. */
export function nomeDaEtapa(c: Pick<Caso, 'etapa' | 'tipo' | 'resultado'>): string {
	const reembolso = c.tipo === 'reembolso';
	switch (c.etapa) {
		case 'compra':
			return 'Esperando o cliente escolher a compra';
		case 'analisar':
			return 'Em análise';
		case 'dados':
			return 'Esperando uma resposta do cliente';
		case 'pagamento':
			return 'Aprovado, esperando o cliente dizer como receber';
		case 'equipe':
			return c.resultado === 'valido' ? (reembolso ? 'Aguardando o pagamento pela equipe' : 'Aguardando a troca pela equipe') : 'Aguardando a análise da equipe';
		case 'negada':
			return 'Fora dos termos';
		case 'concluida':
			return reembolso ? 'Reembolso feito' : 'Garantia atendida';
		case 'recusada':
			return 'Recusada pela equipe';
		case 'cancelada':
			return 'Cancelada';
	}
}

export const nomeDaCompra = (c: Pick<Caso, 'compra'>) => (c.compra ? trecho(c.compra.nome, 120) : 'produto não identificado');
const citacao = (c: Pick<Caso, 'regra' | 'secao'>) => (c.regra ? `> ${trecho(c.regra, 700)}\n-# ${icone('regras')} ${c.secao === 'Anúncio do produto' ? c.secao : `Termos da loja, "${trecho(c.secao, 80)}"`}` : '');

// ---------- Para o cliente ----------

export function cartaoDaCompra(c: Readonly<Caso>): Painel {
	const menu = new StringSelectMenuBuilder()
		.setCustomId(`${ID_SLT.compra}:${c.numero}`)
		.setPlaceholder('Escolha a compra')
		.addOptions(c.opcoes.slice(0, 25).map((x, n) => opcao(String(n), encurtar(x.nome, 100), { emoji: icone('carrinho'), descricao: `${formatarPreco(x.valor)} · ${escreverData(x.em)}` })));
	return painel(container([texto(`${icone('carrinho')} **Qual compra é?**\nEscolha a compra do seu pedido de ${c.tipo}: confiro os termos dela e já te respondo por aqui.`), linha(menu)]));
}

/** O resultado da análise, para o cliente. */
export function cartaoDoResultado(c: Readonly<Caso>, x: { explicacao: string; alternativas: string; pedirPix: boolean }): Painel {
	const compra = c.compra ? `-# ${icone('pedido')} ${nomeDaCompra(c)} · pedido \`${c.compra.pedido}\`` : '';
	const corpo = [x.explicacao && trecho(x.explicacao, 800), citacao(c)].filter(Boolean).join('\n\n');
	if (c.resultado === 'valido') {
		const reembolso = c.tipo === 'reembolso';
		const agora = !reembolso
			? 'Já avisei a equipe responsável, que confere e faz a troca (ou o reembolso, se a troca não for possível) por aqui.'
			: x.pedirPix
				? 'Como você prefere receber? A chave PIX fica protegida: só a equipe responsável vê.'
				: 'Já avisei a equipe responsável, que combina a devolução com você por aqui.';
		return painel(
			container(
				[
					texto([`## ${icone('sucesso')} ${reembolso ? 'Seu pedido atende aos termos de reembolso' : 'Seu produto está na garantia'}`, compra].filter(Boolean).join('\n')),
					separador(),
					texto(corpo),
					separador(),
					texto(agora),
					...(reembolso && x.pedirPix ? [linha(botao(`${ID_SLT.pix}:${c.numero}`, 'Informar a chave PIX', { estilo: ButtonStyle.Success, emoji: icone('dinheiro') }), botao(`${ID_SLT.saldo}:${c.numero}`, 'Receber em saldo na loja', { emoji: icone('loja') }))] : []),
				],
				BOM,
			),
		);
	}
	return painel(
		container(
			[
				texto([`## ${icone('info')} ${c.tipo === 'reembolso' ? 'Este pedido não se encaixa no reembolso' : 'Este caso não está na garantia'}`, compra].filter(Boolean).join('\n')),
				separador(),
				texto(corpo),
				...(x.alternativas ? [separador(), texto(`${icone('seta')} **O que dá para fazer**\n${trecho(x.alternativas, 500)}`)] : []),
				separador(),
				texto('Não concorda? Uma pessoa da equipe analisa o seu caso.'),
				linha(botao(`${ID_SLT.humano}:${c.numero}`, 'Pedir análise de uma pessoa', { emoji: icone('suporte') })),
			],
			COR_ATENCAO,
		),
	);
}

export const cartaoDoPagamento = (c: Readonly<Caso>): Painel =>
	painel(
		container(
			[
				texto(`${icone('sucesso')} **${c.pagamento === 'pix' ? `Chave PIX recebida: ${c.pixMascarada}` : 'Vai ser em saldo na loja'}**\nRegistrei a solicitação #${c.numero} e avisei a equipe responsável, que faz a devolução e confirma por aqui.`),
				linha(botao(`${ID_SLT.pix}:${c.numero}`, c.pagamento === 'pix' ? 'Trocar a chave' : 'Prefiro PIX', { emoji: icone('dinheiro') }), ...(c.pagamento === 'pix' ? [botao(`${ID_SLT.saldo}:${c.numero}`, 'Prefiro saldo na loja', { emoji: icone('loja') })] : [])),
			],
			BOM,
		),
	);

// ---------- Para a equipe ----------

/** O cartão da equipe, com tudo o que foi registrado. A chave Pix só aparece mascarada. */
export function cartaoDaEquipe(c: Readonly<Caso>, numeroDoTicket: string, comBotoes = true): Painel {
	const reembolso = c.tipo === 'reembolso';
	const fim = terminou(c);
	const dados = [
		`${icone('usuario')} **Cliente** · <@${c.clienteId}>`,
		`${icone('ticket')} **Ticket** · #${numeroDoTicket} · <#${c.canalId}> (\`${c.canalId}\`)`,
		`${icone('carrinho')} **Produto** · ${nomeDaCompra(c)}`,
		...(c.compra ? [`${icone('pedido')} **Pedido** · \`${c.compra.pedido}\` · ${formatarPreco(c.compra.valor)} · ${escreverData(c.compra.em)}`, `${icone('entrega')} **Entrega** · ${c.entregueEm ? escreverData(c.entregueEm, 'dataEHora') : 'sem data registrada'}`] : []),
		`${icone('chat')} **Motivo do cliente** · ${c.motivo ? trecho(c.motivo, 300) : 'não informado'}`,
	];
	const analise = [
		`${icone(c.resultado === 'valido' ? 'sucesso' : c.resultado === 'invalido' ? 'proibido' : 'aviso')} **Resultado** · ${c.resultado ? NOME_DO_RESULTADO[c.resultado] : 'sem análise'}`,
		...(c.observacao ? [`${icone('info')} **Observação** · ${trecho(c.observacao, 400)}`] : []),
		...(c.regra ? [citacao(c)] : [`-# ${icone('regras')} Nenhuma regra dos termos foi usada.`]),
	];
	const situacao = [
		`${icone(ICONE_DA_ETAPA[c.etapa])} **Status** · ${nomeDaEtapa(c)}`,
		...(reembolso && c.pagamento ? [`${icone('dinheiro')} **Receber por** · ${c.pagamento === 'pix' ? `PIX ${c.pixMascarada}` : 'saldo na loja'}`] : []),
		`${icone('suporte')} **Responsável** · ${c.responsavelId ? `<@${c.responsavelId}>` : 'ninguém ainda'}`,
		`-# Aberta <t:${segundos(c.criadoEm)}:f> · mudou <t:${segundos(c.mudouEm)}:R>`,
	];
	const botoes = [
		...(c.pix ? [botao(`${ID_SLT.verPix}:${c.numero}`, 'Ver a chave PIX', { estilo: ButtonStyle.Primary, emoji: icone('olho') })] : []),
		...(c.responsavelId ? [] : [botao(`${ID_SLT.assumir}:${c.numero}`, 'Assumir', { emoji: icone('suporte') })]),
		botao(`${ID_SLT.concluir}:${c.numero}`, reembolso ? 'Marcar como reembolsado' : 'Marcar como atendida', { estilo: ButtonStyle.Success, emoji: icone('check') }),
		botao(`${ID_SLT.recusar}:${c.numero}`, 'Recusar', { estilo: ButtonStyle.Danger, emoji: icone('fechar') }),
	];
	return painel(
		container(
			[texto(`## ${icone(ICONE_DO_TIPO[c.tipo])} ${NOME_DO_TIPO[c.tipo]} · solicitação #${c.numero}`), separador(), texto(dados.join('\n')), separador(), texto(analise.join('\n')), separador(), texto(situacao.join('\n')), ...(comBotoes && !fim ? [linha(...botoes)] : [])],
			c.etapa === 'concluida' || c.resultado === 'valido' ? BOM : c.etapa === 'recusada' || c.resultado === 'invalido' ? RUIM : COR_ATENCAO,
		),
	);
}
