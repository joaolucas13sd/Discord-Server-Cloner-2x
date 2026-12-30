import { MessageFlags, type MessageCreateOptions } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { formatarPreco, nomeDoMetodo } from '../loja/ereemby';
import { emRobux, linkDoPerfil } from '../robux/campos';
import { montarCartao, type Cartao, type ImagemDoCartao } from '../util/cartao';
import { plural, segundos } from '../util/texto';
import { botaoLink, container, emCodigo, maiuscula, painel, texto, trecho } from '../util/ui';
import { linkDe } from './dados';
import { PRODUTOS } from './produtos';
import type { ContaDoRoblox, Entrega } from './registro';

/** O que o cliente vê de uma entrega: a publicação no tópico do produto e a DM. */

export type ParaMostrar = Pick<Entrega, 'guild' | 'categoria' | 'pedido' | 'compra' | 'produto' | 'quantidade' | 'valor' | 'moeda' | 'dados' | 'pessoa' | 'usuario' | 'presenteador' | 'quem' | 'quemNome' | 'em' | 'marca'>;
export interface Montada {
	completa: MessageCreateOptions;
	simples: () => MessageCreateOptions;
}

/** O que não veio aparece como não informado: nada é inventado. */
const valor = (v: string | null | undefined, max = 80) => (v ? emCodigo(v, max) : 'não informado');
export const dinheiro = (e: Pick<Entrega, 'valor' | 'moeda'>) => (e.valor === null ? null : formatarPreco(e.valor, e.moeda ?? 'BRL'));
export const contaDe = (r: ContaDoRoblox | null | undefined) => (r?.usuario ? `@${r.usuario}` : r?.id ? `ID ${r.id}` : null);

/** O que comprova a entrega, para a equipe (null = nada). */
export const comprovanteDe = (e: Pick<Entrega, 'prova' | 'comprovante'>) => [e.prova && 'captura de tela', e.comprovante && escrito(e.comprovante, 300)].filter(Boolean).join(' · ') || null;

/** Quem recebeu: a menção, se ele tem Discord. Nunca o nome civil nem o e-mail. */
export const clienteDe = (e: Pick<Entrega, 'pessoa' | 'usuario' | 'dados'>): string => {
	const conta = contaDe(e.dados.roblox);
	return e.pessoa ? `<@${e.pessoa}>` : e.usuario ? emCodigo(`@${e.usuario}`, 40) : conta ? emCodigo(conta, 45) : 'um cliente';
};
const responsavelDe = (e: Pick<Entrega, 'quem' | 'quemNome'>) => (e.quem ? `<@${e.quem}>` : e.quemNome ? trecho(e.quemNome, 60) : 'equipe Rei dos Nitros');
const dataEHora = (ms: number) => `<t:${segundos(ms)}:d> às <t:${segundos(ms)}:t>`;

type Icone = (nome: NomeIcone) => string;
type Linhas = [string, string][];
interface Partes extends Pick<Cartao, 'titulo' | 'destaque' | 'citacao' | 'blocos'> {
	perfil?: string | null;
}

const daEntrega = (e: ParaMostrar, i: Icone): Linhas => [
	['Responsável', responsavelDe(e)],
	['Entregue em', dataEHora(e.em)],
	['Status', `${i('cor_verde')}Entregue`],
];
const dePresente = (e: ParaMostrar): Linhas => (e.presenteador ? [['Presente de', `<@${e.presenteador}>`]] : []);

/** Quantos Robux foram enviados: é o que vai escrito na imagem. null = não é uma entrega de Robux, ou a quantidade não veio. */
export const robuxEnviados = (e: Pick<Entrega, 'categoria' | 'quantidade' | 'dados'>) => ((e.categoria === 'robux' || e.categoria === 'roleta') && !e.dados.gamepass && e.quantidade ? emRobux(e.quantidade) : null);

/** Robux, Roleta e Gamepass: o mesmo modelo. Só mudam o título e a origem. */
function doRoblox(e: ParaMostrar, i: Icone): Partes {
	const { roblox, gamepass, participacao, via, metodo, compradoEm } = e.dados;
	const conta = contaDe(roblox);
	const roleta = e.categoria === 'roleta';
	const quanto = e.quantidade === null ? null : emRobux(e.quantidade);
	const frase = roleta ? `Prêmio da Roleta Robux entregue com êxito ao cliente ${clienteDe(e)}!` : `Compra de ${gamepass ? 'Gamepass' : 'Robux'} realizada com êxito pelo cliente ${clienteDe(e)}!`;
	const linhas: Linhas = [
		['Usuário Roblox', `${valor(roblox?.usuario, 40)}${roblox?.exibicao && roblox.exibicao !== roblox.usuario ? ` · ${emCodigo(roblox.exibicao, 40)}` : ''}`],
		['User ID', valor(roblox?.id)],
		...(gamepass ? [['Gamepass', valor(gamepass.nome ?? e.produto)], ...(gamepass.jogo ? [['Jogo', valor(gamepass.jogo)]] : [])] as Linhas : [[roleta ? 'Robux recebidos' : 'Robux comprados', valor(quanto ?? e.produto)]] as Linhas),
		['Entrega', valor(via)],
		...((roleta ? (dinheiro(e) ? [['Valor da participação', valor(dinheiro(e))]] : []) : [['Valor à vista', valor(dinheiro(e))]]) as Linhas),
		...((metodo || !roleta ? [['Método de pagamento', valor(metodo && maiuscula(nomeDoMetodo(metodo)))]] : []) as Linhas),
		...((participacao ? [['Participação', valor(`#${participacao}`)]] : []) as Linhas),
		['Pedido', valor(`#${roleta ? (e.compra ?? e.pedido) : e.pedido}`)],
	];
	return {
		titulo: `${roleta ? 'Prêmio entregue' : 'Compra realizada'}${conta ? ` — ${emCodigo(conta, 45)}` : ''}`,
		destaque: `${i('cor_verde')}**${roleta ? 'Roleta Robux · prêmio entregue' : 'Compra aprovada'}**`,
		citacao: [`${i('check')}${frase}`, `${i('calendario')}${roleta ? 'Participação' : 'Compra'} realizada em ${compradoEm ? dataEHora(compradoEm) : 'data não informada'}.`],
		blocos: [
			{ titulo: roleta ? 'Informações do prêmio' : 'Informações da compra', linhas },
			{ titulo: 'Informações da entrega', linhas: daEntrega(e, i) },
		],
		perfil: roblox?.id ? linkDoPerfil(roblox.id) : null,
	};
}

function daRaspadinha(e: ParaMostrar, i: Icone): Partes {
	return {
		titulo: 'Raspadinha Pix — prêmio pago',
		destaque: `${i('cor_verde')}**Pix enviado**`,
		citacao: [`${i('check')}${clienteDe(e)} recebeu ${valor(dinheiro(e))} da Raspadinha Pix!`, `${i('calendario')}Pago em ${dataEHora(e.dados.pix?.em ?? e.em)}.`],
		blocos: [{ titulo: 'Informações da entrega', linhas: [['Prêmio', valor(dinheiro(e))], ['Pedido', valor(`#${e.pedido}`)], ['Responsável', responsavelDe(e)], ['Status', `${i('cor_verde')}Entregue`]] }],
	};
}

function doNitro(e: ParaMostrar, i: Icone): Partes {
	return {
		titulo: 'Discord Nitro ativado!',
		destaque: `${i('cor_verde')}**Produto entregue**`,
		citacao: [`${i('check')}O Nitro de ${clienteDe(e)} foi entregue com sucesso!`, `${i('calendario')}Entregue em ${dataEHora(e.em)}.`],
		blocos: [{ titulo: 'Informações da entrega', linhas: [['Cliente', clienteDe(e)], ...dePresente(e), ['Produto', valor(e.produto)], ['Pedido', valor(`#${e.pedido}`)], ['Responsável', responsavelDe(e)], ['Status', `${i('cor_verde')}Entregue`]] }],
	};
}

function daDecoracao(e: ParaMostrar, i: Icone): Partes {
	return {
		titulo: `${i('aparencia')}DECORAÇÃO DE PERFIL ENTREGUE!`,
		destaque: `${i('cor_verde')}**Produto entregue**`,
		citacao: [`${i('check')}A decoração de perfil de ${clienteDe(e)} foi entregue com sucesso!`],
		blocos: [{ titulo: 'Informações da entrega', linhas: [['Cliente', clienteDe(e)], ...dePresente(e), ['Produto', valor(e.produto)], ['Pedido', valor(`#${e.pedido}`)], ['Entregador', responsavelDe(e)], ['Data', dataEHora(e.em)], ['Status', `${i('cor_verde')}Entregue`]] }],
	};
}

/** O servidor impulsionado não aparece: o link é do cliente. */
function dosImpulsos(e: ParaMostrar, i: Icone): Partes {
	return {
		titulo: `${i('foguete')}IMPULSOS DISCORD ENTREGUES!`,
		destaque: `${i('cor_verde')}**Produto entregue**`,
		citacao: [`${i('check')}Os impulsos de ${clienteDe(e)} foram entregues com sucesso!`],
		blocos: [{ titulo: 'Informações da entrega', linhas: [['Cliente', clienteDe(e)], ['Produto', 'Impulsos Discord'], ['Quantidade', valor(e.quantidade ? plural(e.quantidade, 'impulso', 'impulsos') : null)], ['Valor pago', valor(dinheiro(e))], ['Pedido', valor(`#${e.pedido}`)], ...daEntrega(e, i)] }],
	};
}

const MODELOS = { robux: doRoblox, gamepass: doRoblox, roleta: doRoblox, raspadinha: daRaspadinha, nitro: doNitro, decoracoes: daDecoracao, impulsos: dosImpulsos } as const;
const LEGENDA = { skin: 'Skin do cliente no Roblox', comprovante: 'Registro da entrega do Pix, com os dados pessoais censurados', nitro: 'Banner do Discord Nitro ativado', prova: 'Captura de tela da decoração no perfil', nenhuma: '' } as const;

/** A imagem que vai junto: o endereço dela (o anexo) e se é a do cliente. */
export interface ImagemDaEntrega {
	url: string;
	certa: boolean;
	/** Os Robux enviados: o print de quem entregou ou o cartão desenhado. */
	envio?: ImagemDoCartao | null;
}

function montar(e: ParaMostrar, imagem: ImagemDaEntrega | null, simples: boolean): MessageCreateOptions {
	const i: Icone = simples ? () => '' : (nome) => `${icone(nome)} `;
	const produto = PRODUTOS[e.categoria];
	const { perfil, ...partes } = MODELOS[e.categoria](e, i);
	const lado = produto.imagem === 'skin';
	const foto = imagem && !simples ? { url: imagem.url, legenda: lado && !imagem.certa ? 'Rei dos Nitros' : LEGENDA[produto.imagem] } : null;
	const cartao = montarCartao({
		...partes,
		...(lado ? { imagem: foto, grande: simples ? null : imagem?.envio } : { grande: foto }),
		botoes: [
			...(perfil ? [[botaoLink('Ver Perfil', perfil, simples ? undefined : icone('usuario'))]] : []),
			[botaoLink(produto.comprar.rotulo, linkDe(e.guild, e.categoria), simples ? undefined : icone('carrinho'))],
		],
		rodape: [
			...(lado && !imagem?.certa ? ['A skin do cliente não pôde ser carregada agora.'] : []),
			...(e.dados.teste ? ['Isto é só um teste: não é uma entrega de verdade.'] : []),
		],
		cor: COR_DO_LOG.bom,
		marca: e.marca,
	});
	// Só o cliente é avisado: o entregador e o presenteador aparecem sem notificação
	return { ...painel(cartao), flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [], users: e.pessoa ? [e.pessoa] : [] } };
}
/** `simples` é a que vai se o Discord recusar a completa: sem ícones nem imagem. */
export const mensagemDaEntrega = (e: ParaMostrar, imagem: ImagemDaEntrega | null): Montada => ({ completa: montar(e, imagem, false), simples: () => montar(e, imagem, true) });

/** Vai escondida na DM: é por ela que descubro se já mandei. */
export const marcaDaDm = (e: Pick<Entrega, 'marca'>) => e.marca + 1_000_000_000;
function montarDm(e: ParaMostrar, simples: boolean): MessageCreateOptions {
	const i: Icone = simples ? () => '' : (nome) => `${icone(nome)} `;
	const corpo = [
		`## ${i('pacote')}Seu pedido foi entregue!`,
		`Olá, <@${e.pessoa}>!`,
		'',
		'Seu pedido na **Rei dos Nitros** foi concluído com sucesso!',
		'Agradecemos pela confiança e esperamos que aproveite sua compra.',
		'',
		`${i('estrela')}Obrigado por escolher a **Rei dos Nitros**!`,
		`-# ${trecho(e.produto, 100)} · pedido ${emCodigo(`#${e.pedido}`, 80)}`,
	].join('\n');
	return { ...painel(container([texto(corpo)]).setId(marcaDaDm(e))), flags: MessageFlags.IsComponentsV2 };
}
export const dmDaEntrega = (e: ParaMostrar): Montada => ({ completa: montarDm(e, false), simples: () => montarDm(e, true) });
