import { ButtonStyle, MessageFlags, type MessageCreateOptions } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { COR_DO_LOG } from '../logs/registrar';
import { formatarPreco, nomeDoMetodo } from '../loja/ereemby';
import { ID_PLP } from '../pedidos/ids';
import { montarCartao } from '../util/cartao';
import { segundos } from '../util/texto';
import { botao, botaoLink, emCodigo, maiuscula, painel } from '../util/ui';
import { emRobux, linkDoPerfil } from './campos';
import type { Compra, Conta } from './compras';
import type { ConfigRobux } from './dados';

/** A mensagem de uma compra aprovada: uma por conta do Roblox, com a skin, o nome, os dados da compra e o botão do perfil. */

export interface DadosDaMensagem {
	compra: Pick<Compra, 'id' | 'numero' | 'cliente' | 'pessoa' | 'moeda' | 'metodo' | 'via' | 'aprovado' | 'quantas'>;
	conta: Pick<Conta, 'n' | 'marca' | 'numero' | 'usuario' | 'oficial' | 'userId' | 'exibicao' | 'conferida' | 'robux' | 'valor' | 'produto' | 'pagamento'>;
	/** Quanto a compra custou ao todo. */
	total: number | null;
	/** Quem comprou está no servidor: dá para mencionar. */
	noServidor: boolean;
	/** Todo mundo vê o canal: a mensagem sai sem dizer quem é o cliente nem qual é o pedido. */
	publico: boolean;
	/** O endereço da skin. */
	imagem: string | null;
	formato: ConfigRobux['skin'];
	/** O exemplo do painel: diz que não é uma compra de verdade. */
	teste?: boolean;
	/** Para onde vai o "Adquirir também". */
	link?: string | null;
	/** O pedido chega pelos Pedidos do site deste servidor: dá para confirmar a entrega daqui. */
	entregar?: boolean;
}

/** O que não veio aparece como não informado: nada é inventado. */
const valor = (v: string | null | undefined, max = 80) => (v ? emCodigo(v, max) : 'não informado');
/** Quem manda é o User ID: se no Roblox ele é de outra pessoa, o nome é o dela, igual à skin e ao perfil. */
export const usuarioDa = (c: Pick<Conta, 'usuario' | 'oficial'>) => c.oficial ?? c.usuario;
export const nomeDoRoblox = (c: Pick<Conta, 'usuario' | 'oficial' | 'userId'>) => (usuarioDa(c) ? `@${usuarioDa(c)}` : c.userId ? `ID ${c.userId}` : 'conta não informada');
export const robuxDa = (c: Pick<Conta, 'robux' | 'produto'>) => (c.robux ? emRobux(c.robux) : c.produto);
export const dinheiro = (centavos: number | null, moeda: string) => (centavos === null ? null : formatarPreco(centavos, moeda));
export const metodoDa = (c: Pick<Compra, 'metodo'>) => c.metodo && maiuscula(nomeDoMetodo(c.metodo));
/** O número do pedido no site, ou o ID dele na loja. */
export const pedidoDa = (c: Pick<Compra, 'numero' | 'id'>) => `#${c.numero ?? c.id}`;

/** O que falta na conta, ou o que a API do Roblox disse que não bate com o que veio do site. */
export function avisoDaConta(c: Pick<Conta, 'usuario' | 'oficial' | 'userId' | 'conferida'>): string | null {
	if (c.oficial) return `o site mandou o nome ${emCodigo(`@${c.usuario}`, 45)}, que não é o deste User ID`;
	if (!c.userId && !c.usuario) return 'falta a conta do Roblox. A equipe completa no painel do site';
	if (c.conferida !== 'nao_existe') return null;
	return c.userId ? 'este User ID não existe no Roblox' : 'não achei este usuário no Roblox';
}

function montar({ compra, conta, total, noServidor, publico, imagem, formato, teste, link, entregar }: DadosDaMensagem, simples: boolean): MessageCreateOptions {
	const i = (nome: NomeIcone) => (simples ? '' : `${icone(nome)} `);
	const varias = compra.quantas > 1;
	const cliente = publico ? null : noServidor && compra.pessoa ? `<@${compra.pessoa}>` : compra.cliente && emCodigo(compra.cliente, 60);
	const em = segundos(compra.aprovado);
	const avisos = [
		avisoDaConta(conta),
		// Quem entrega precisa saber. Num canal que todos veem, isso é assunto do cliente
		!publico && conta.pagamento !== 'aprovado' && `${varias ? 'o pedido desta conta' : 'este pedido'} foi ${conta.pagamento} depois`,
	].filter((x) => typeof x === 'string');
	const skin = !simples && imagem ? { url: imagem, legenda: `Skin de ${nomeDoRoblox(conta)} no Roblox` } : null;
	const cartao = montarCartao({
		titulo: `Compra realizada — ${emCodigo(nomeDoRoblox(conta), 45)}`,
		destaque: `${i('cor_verde')}**Compra aprovada**${varias ? `\n${i('usuarios')}Conta ${conta.n}/${compra.quantas}` : ''}`,
		...(formato === 'grande' ? { grande: skin, grandeNoTopo: true } : { imagem: skin }),
		citacao: [`${i('check')}Compra de Robux realizada com êxito${cliente ? ` pelo cliente ${cliente}` : ''}!`, `${i('calendario')}Compra realizada em <t:${em}:d> às <t:${em}:t>.`],
		blocos: [
			{
				titulo: 'Informações da compra',
				linhas: [
					['Usuário Roblox', `${valor(usuarioDa(conta), 40)}${conta.exibicao && conta.exibicao !== usuarioDa(conta) ? ` · ${emCodigo(conta.exibicao, 40)}` : ''}`],
					['User ID', valor(conta.userId)],
					['Robux comprados', valor(robuxDa(conta))],
					['Entrega', valor(compra.via)],
					...(varias && conta.valor === null ? [] : [['Valor à vista', valor(dinheiro(conta.valor ?? total, compra.moeda))] as const]),
					...(varias ? [['Total do pedido', valor(dinheiro(total, compra.moeda))] as const] : []),
					['Método de pagamento', valor(metodoDa(compra))],
					...(publico ? [] : [['Pedido', `${valor(pedidoDa(compra))}${conta.numero !== compra.numero ? ` · ${emCodigo(conta.numero, 45)}` : ''}`] as const]),
				],
				extras: avisos.map((x) => `${i('aviso')}**Atenção:** ${x}`),
			},
		],
		botoes: [
			// Só onde a equipe atende. O clique confere o cargo e o pedido no site
			entregar && !publico && !teste ? [botao(`${ID_PLP.entregar}:${conta.numero}`, 'Produto Entregue', { estilo: ButtonStyle.Success, emoji: simples ? undefined : icone('pacote') })] : [],
			// O endereço sai do User ID conferido. Sem ele, não há perfil para abrir
			[...(conta.userId && conta.conferida !== 'nao_existe' ? [botaoLink('Ver Perfil', linkDoPerfil(conta.userId), simples ? undefined : icone('usuario'))] : []), ...(link ? [botaoLink('Adquirir também', link, simples ? undefined : icone('carrinho'))] : [])],
		],
		rodape: teste ? ['Isto é só um teste: não é uma compra de verdade.'] : [],
		cor: COR_DO_LOG.bom,
		marca: conta.marca,
	});
	return { ...painel(cartao), flags: MessageFlags.IsComponentsV2 };
}

/** `simples` é a que vai se o Discord recusar a completa: sem ícones nem imagem. */
export const mensagemDaCompra = (d: DadosDaMensagem) => ({ completa: montar(d, false), simples: () => montar(d, true) });
