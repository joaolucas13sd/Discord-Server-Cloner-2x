import { listaCurta } from '../util/texto';
import { emCodigo } from '../util/ui';
import type { Fila, Item } from './fila';
import { idsDaEquipe, idsDoPainel } from './ids';
import { NITRO } from './nitro';

/** Quem não disse qual quer comprou uma faixa de preço: a equipe precisa da print, e confere se ela cabe na faixa. */
function qualDecoracao(itens: readonly Item[]): string[] {
	const semNome = itens.filter((x) => !x.decoracao);
	if (!semNome.length) return [];
	const quantas = semNome.reduce((n, x) => n + x.quantidade, 0);
	const faixas = [...new Set(semNome.flatMap((x) => x.opcao ?? []))].map((x) => emCodigo(x, 40));
	const pedido = quantas > 1 ? `Mande a print das **${quantas} decorações** que você escolheu na loja do Discord.` : 'Mande a **print da decoração** que você escolheu na loja do Discord.';
	const comprou = faixas.length > 1 ? ' As faixas que você comprou são' : ' A faixa que você comprou é';
	return [`${pedido}${faixas.length ? `${comprou} ${listaCurta(faixas, 3)}.` : ''}`];
}

/** A fila de entregas das Decorações de Perfil. */
export const DECORACOES: Fila = {
	id: 'decoracoes',
	nome: 'Fila de Decorações de Perfil',
	curto: 'Decorações de Perfil',
	noPainel: 'Decorações de Perfil',
	emoji: '🎨',
	icone: 'aparencia',
	titulo: 'FILA DE ENTREGAS DAS DECORAÇÕES DE PERFIL',
	sobre: 'Cada compra de Decoração de Perfil aprovada no site abre um canal privado, com o cliente e os entregadores.',
	pedidos: 'pedidos de Decorações de Perfil',
	entregadores: 'entregadores das Decorações de Perfil',
	painel: idsDoPainel('decoracoes'),
	equipe: idsDaEquipe('dcr'),
	comando: { nome: 'decoracoes', descricao: 'A fila de entregas das Decorações de Perfil (só a equipe)' },
	categorias: { fila: '🎨 DECORAÇÕES DE PERFIL', arquivo: '📁 DECORAÇÕES FINALIZADAS' },
	esperando: '🎨',
	assunto: 'Decoração de perfil',
	codigo: 8,
	textos: {
		topo: '{cliente} Aguarde a entrega, ela será realizada neste mesmo canal.',
		titulo: '🎨 PAGAMENTO CONFIRMADO',
		entrega: 'A equipe da Rei Dos Nitros finalizará a decoração neste mesmo canal.\nAguarde o atendimento de um entregador.',
		fim: '{cliente} Seu pedido foi entregue. Obrigado por comprar na Rei Dos Nitros!',
	},
	exemplo: 'Ex.: Sua decoração está pronta. Me avise quando puder receber.',
	site: { evento: 'PROFILE_DECORATION_ORDER', tipo: 'profile_decoration', recusa: 'nao_e_decoracao' },
	produto: { tipo: 'DECORAÇÃO DE PERFIL', jaDiz: /^decora(?:ção|cao|ções|coes) de perfil(?![\p{L}\p{N}])[\s:|·•–—-]*/iu },
	perguntas: (itens) => [...qualDecoracao(itens), 'É para você ou é **presente** para outra pessoa?'],
	garantia: 7,
	teste: { item: { produto: 'Decorações de Perfil', opcao: 'EXEMPLO', quantidade: 1 }, total: 1990 },
	entregadoresDe: NITRO,
};
