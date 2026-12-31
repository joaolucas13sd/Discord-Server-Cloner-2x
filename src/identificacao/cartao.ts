import { ButtonStyle, MessageFlags } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { escreverData } from '../util/tempo';
import { segundos } from '../util/texto';
import { COR_ATENCAO, botao, container, encurtar, linha, lista, maiuscula, opcao, separador, texto, trecho, type ItemDoContainer, botaoLink } from '../util/ui';
import type { Situacao } from '../clientes/api';
import type { Andamento, CompraNaLista, ConfigDaIdentificacao, StatusDaEntrega } from './dados';
import { ID_IDT } from './ids';
import { nomeDoPagamento, preco, temConteudo, type SituacaoDaCompra } from './pedido';

/** O cartão das compras no ticket: pede o e-mail, mostra as compras e, no fim, o pedido escolhido. */

export const ICONE_DO_STATUS: Record<StatusDaEntrega, NomeIcone> = { entregue: 'sucesso', aguardando: 'ampulheta', pendencia: 'aviso', cancelado: 'proibido' };
const COR_DO_STATUS: Record<StatusDaEntrega, number> = { entregue: COR_DO_LOG.bom, aguardando: COR_DO_LOG.atencao, pendencia: COR_DO_LOG.atencao, cancelado: COR_DO_LOG.ruim };

/** Troca {quantidade}, {produto}, {cliente} e {pedido} nos textos da equipe. */
export const preencher = (t: string, valores: Record<string, string>) => t.replace(/\{(\w+)\}/g, (tudo, nome: string) => valores[nome.toLowerCase()] ?? tudo);

const botaoFora = () => botao(ID_IDT.fora, 'Não é sobre um produto adquirido', { emoji: icone('sem_link') });
const botaoMudarEmail = () => botao(ID_IDT.email, 'Mudar o e-mail cadastrado', { emoji: icone('email') });
const botaoConectei = () => botao(ID_IDT.conectei, 'Já conectei', { estilo: ButtonStyle.Success, emoji: icone('check') });
const botaoCadastrado = (rotulo: string) => botao(ID_IDT.cadastrado, rotulo, { estilo: ButtonStyle.Primary, emoji: icone('carrinho') });
const botaoEquipe = () => botao(ID_IDT.consultar, 'Consultar (equipe)', { emoji: icone('suporte') });

export interface ParaOCartao {
	donoId: string;
	/** Algo que deu errado e a pessoa precisa saber. */
	aviso?: string;
	/** O e-mail que recebeu o código (já escondido) e até quando ele vale. */
	codigo?: { email: string; venceEm: number };
	/** O e-mail que a pessoa já confirmou, escondido. */
	cadastrado?: string;
	/** A página do site que liga o Discord à conta. */
	paginaDeConexao?: string | null;
	/** Dá para identificar pelo e-mail (há um serviço de envio)? */
	peloEmail?: boolean;
	/** O canal em que a equipe entrega o pedido escolhido, que o cliente já vê. */
	entrega?: { canal: string; link: string } | null;
	/** O pedido escolhido, como está na loja. */
	situacao?: SituacaoDaCompra;
}

/** Os três blocos do pedido: servem para o cartão e para a consulta da equipe. */
export function blocosDoPedido(s: SituacaoDaCompra, c: Readonly<ConfigDaIdentificacao>, donoId: string | null): ItemDoContainer[] {
	const { compra, item } = s;
	return [
		texto(
			[
				'**Detalhes**',
				...(s.numero ? [`${icone('pedido')} **Pedido:** #${trecho(s.numero, 30)}`] : []),
				`${icone('pacote')} **Produto:** ${trecho(item.nome, 150)}${item.quantidade > 1 ? ` (${item.quantidade} unidades)` : ''}`,
				`${icone('dinheiro')} **Valor:** ${preco(s.valor)}${compra.itens.length > 1 ? ` (total da compra: ${preco(compra.total)})` : ''}`,
				`${icone('calendario')} **Data da compra:** <t:${segundos(compra.criadaEm)}:f> (<t:${segundos(compra.criadaEm)}:R>)`,
				`${icone('cartao')} **Status do pedido:** ${escrito(nomeDoPagamento(compra.pagamento), 60)}`,
			].join('\n'),
		),
		separador(),
		texto(
			[
				'**Entrega**',
				`${icone(ICONE_DO_STATUS[s.status])} **${trecho(c.status[s.status], 60)}**`,
				...(s.entregueEm ? [`${icone('relogio')} **Data da entrega:** <t:${segundos(s.entregueEm)}:f>`] : []),
				`${icone('entrega')} **Detalhes da entrega:** ${s.detalhe}`,
			].join('\n'),
		),
		separador(),
		texto(['**Estatísticas**', `${icone('pedido')} **ID do pedido:** \`${compra.id}\``, ...(donoId ? [`${icone('info')} **Identificação do cliente:** <@${donoId}> (\`${donoId}\`)`] : [])].join('\n')),
	];
}

/** Quantas compras aparecem escritas acima do menu (as outras ficam só nele). */
const MAX_NO_TEXTO = 5;
export const NOME_DA_SITUACAO: Record<Situacao, string> = { entregue: 'Entregue', pendente: 'Entrega pendente', cancelado: 'Cancelado ou reembolsado' };
export const ICONE_DA_SITUACAO: Record<Situacao, NomeIcone> = { entregue: 'sucesso', pendente: 'ampulheta', cancelado: 'proibido' };
const linhaDaCompra = (p: Readonly<CompraNaLista>) => `${icone(ICONE_DA_SITUACAO[p.situacao ?? 'pendente'])} ${p.numero ? `**#${trecho(p.numero, 30)}** · ` : ''}${trecho(p.nome, 80)}\n-# ${escreverData(p.em)} · ${preco(p.valor)} · ${NOME_DA_SITUACAO[p.situacao ?? 'pendente']}`;

function corpo(a: Readonly<Andamento>, c: Readonly<ConfigDaIdentificacao>, x: ParaOCartao): { itens: ItemDoContainer[]; cor: number | null } {
	const aviso = x.aviso ? [texto(`${icone('aviso')} ${maiuscula(x.aviso)}${/[.!?]$/.test(x.aviso) ? '' : '.'}`)] : [];
	const cor = x.aviso ? COR_ATENCAO : null;
	switch (a.etapa) {
		case 'conectar':
			return {
				cor,
				itens: [
					texto(
						`## ${icone('link')} CONECTE SUA CONTA RDN\nPara localizar suas compras automaticamente, conecte sua conta Discord à Rei Dos Nitros.\n-# ${x.paginaDeConexao ? 'Toque em **Conectar Discord**, entre na sua conta do site e volte aqui em **Já conectei**.' : 'Entre na sua conta no site oficial da loja, conecte o Discord e volte aqui em **Já conectei**.'} O ticket já está aberto: se preferir, explique o que precisa e a equipe responde.`,
					),
					...aviso,
					separador(),
					linha(
						...(x.paginaDeConexao ? [botaoLink('Conectar Discord', x.paginaDeConexao, icone('link'))] : []),
						botaoConectei(),
						...(x.peloEmail ? [botao(ID_IDT.email, 'Usar o e-mail da compra', { emoji: icone('email') })] : []),
						botaoFora(),
						botaoEquipe(),
					),
				],
			};
		case 'email':
			return {
				cor,
				itens: [
					texto(
						x.cadastrado
							? `## ${icone('carrinho')} Identificação da compra\nO seu e-mail cadastrado é **${x.cadastrado}**.`
							: `## ${icone('carrinho')} Identificação da compra\nInforme o e-mail usado na compra para eu mostrar os seus pedidos aqui. Mando um código para ele, para confirmar que é seu.\n-# O e-mail não aparece no ticket. Depois de confirmado, fica cadastrado para os próximos: dá para mudar ou apagar.`,
					),
					...aviso,
					separador(),
					linha(
						...(x.cadastrado ? [botaoCadastrado('Ver as minhas compras'), botaoMudarEmail()] : [botao(ID_IDT.email, x.aviso ? 'Tentar de novo' : 'Informar o e-mail', { estilo: ButtonStyle.Primary, emoji: icone('email') })]),
						botaoFora(),
						botaoEquipe(),
					),
				],
			};
		case 'codigo':
			return {
				cor,
				itens: [
					texto(
						[
							`## ${icone('email')} Confirme o seu e-mail`,
							`Se houver compras ${x.codigo ? `em **${x.codigo.email}**` : 'nesse e-mail'}, um código de 6 números chega em instantes. Toque em **Digitar o código** para continuar.`,
							...(x.codigo ? [`-# Vale até <t:${segundos(x.codigo.venceEm)}:t>. Não chegou? Olhe o spam e confira se é o mesmo e-mail da compra: sem compras nele, nada é enviado.`] : []),
						].join('\n'),
					),
					...aviso,
					separador(),
					linha(
						botao(ID_IDT.codigo, 'Digitar o código', { estilo: ButtonStyle.Primary, emoji: icone('chave') }),
						botao(ID_IDT.reenviar, 'Enviar de novo', { emoji: icone('repetir') }),
						botao(ID_IDT.email, 'Usar outro e-mail', { emoji: icone('email') }),
						botaoFora(),
						botaoEquipe(),
					),
					...(x.cadastrado ? [linha(botao(ID_IDT.cadastrado, 'Continuar com o e-mail cadastrado', { emoji: icone('voltar') }))] : []),
				],
			};
		case 'escolher': {
			const paginas = Math.max(1, Math.ceil(a.compras.length / c.porPagina));
			const pagina = Math.min(a.pagina, paginas - 1);
			const aqui = a.compras.slice(pagina * c.porPagina, (pagina + 1) * c.porPagina);
			const pendentes = a.compras.filter((p) => p.situacao === 'pendente').length;
			return {
				cor,
				itens: [
					texto(`## ${icone('carrinho')} ${trecho(c.textos.encontradasTitulo, 100)}\n${preencher(c.textos.encontradasTexto, { quantidade: String(a.compras.length), cliente: `<@${x.donoId}>` })}`.slice(0, 1500)),
					...(a.peloDiscord ? [separador(), texto(aqui.slice(0, MAX_NO_TEXTO).map(linhaDaCompra).join('\n')), texto(`-# ${icone('verificado')} Identifiquei você pelo Discord ligado à sua conta no site.${pendentes ? ` ${pendentes === 1 ? '1 item ainda não foi entregue' : `${pendentes} itens ainda não foram entregues`}.` : ''}`)] : []),
					...aviso,
					separador(),
					texto('-# Caso o ticket não esteja relacionado a um produto adquirido, toque em **Não é sobre um produto adquirido**.'),
					...(x.cadastrado && !a.peloDiscord ? [texto(`-# ${icone('email')} E-mail cadastrado: **${x.cadastrado}**. A compra foi com outro? Toque em **Mudar o e-mail cadastrado**.`)] : []),
					linha(
						lista(
							ID_IDT.escolher,
							...aqui.map((p, n) => opcao(String(pagina * c.porPagina + n), encurtar(p.nome, 100), { emoji: icone('pacote'), descricao: encurtar([preco(p.valor), escreverData(p.em), p.numero ? `#${p.numero}` : p.pedido, ...(p.situacao ? [NOME_DA_SITUACAO[p.situacao]] : [])].join(' · '), 100) })),
						).setPlaceholder('➡️ Selecione uma das suas últimas compras'),
					),
					...(paginas > 1
						? [
								linha(
									botao(`${ID_IDT.pagina}:${pagina - 1}`, 'Mais novas', { emoji: icone('voltar'), desativado: pagina === 0 }),
									botao(`${ID_IDT.pagina}:x`, `${pagina + 1} de ${paginas}`, { desativado: true }),
									botao(`${ID_IDT.pagina}:${pagina + 1}`, 'Mais antigas', { emoji: icone('seta_direita'), desativado: pagina >= paginas - 1 }),
								),
							]
						: []),
					linha(botaoFora(), x.cadastrado ? botaoMudarEmail() : botao(ID_IDT.email, 'Usar outro e-mail', { emoji: icone('email') }), botaoEquipe()),
				],
			};
		}
		case 'pedido': {
			const s = x.situacao;
			const nome = trecho(a.escolhida?.nome ?? 'Compra no site', 150);
			return {
				cor: x.aviso || !s ? COR_ATENCAO : COR_DO_STATUS[s.status],
				itens: [
					texto(`## ${icone('sucesso')} ${trecho(c.textos.selecionadoTitulo, 100)}\nTicket para tratar sobre o produto: **${nome}**${s ? '\nConfira abaixo os detalhes da compra:' : ''}`),
					separador(),
					...(s ? blocosDoPedido(s, c, x.donoId) : []),
					...aviso,
					...(x.entrega ? [separador(), texto(`### ${icone('entrega')} O seu pedido tem um canal de entrega\n<@${x.donoId}>, a equipe entrega este produto em <#${x.entrega.canal}>. Continue por lá.`), linha(botaoLink('Ir para a entrega', x.entrega.link, icone('seta_direita')))] : []),
					separador(),
					texto(preencher(c.textos.selecionadoTexto, { cliente: `<@${x.donoId}>`, produto: nome, pedido: `\`${a.escolhida?.pedido ?? ''}\`` }).slice(0, 1000)),
					linha(
						...(s && temConteudo(s) ? [botao(ID_IDT.entregue, 'Ver produto entregue', { estilo: ButtonStyle.Primary, emoji: icone('olho') })] : []),
						botao(ID_IDT.atualizar, 'Atualizar', { emoji: icone('repetir') }),
						botao(ID_IDT.trocar, 'Escolhi a compra errada', { emoji: icone('voltar') }),
						botaoFora(),
						botaoEquipe(),
					),
					...(x.cadastrado ? [linha(botaoMudarEmail())] : []),
				],
			};
		}
		case 'fora':
			return {
				cor,
				itens: [
					texto(`## ${icone('ticket')} Atendimento sem uma compra\n<@${x.donoId}>, explique abaixo do que você precisa. A equipe continua por aqui.`),
					...aviso,
					separador(),
					linha(botao(ID_IDT.trocar, 'Informar a minha compra', { emoji: icone('carrinho') }), ...(x.cadastrado ? [botaoMudarEmail()] : []), botaoEquipe()),
				],
			};
	}
}

export function montarCartao(a: Readonly<Andamento>, c: Readonly<ConfigDaIdentificacao>, x: ParaOCartao, marcar = false) {
	const { itens, cor } = corpo(a, c, x);
	return { components: [container(itens, cor)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [], users: marcar ? [x.donoId] : [] } };
}
