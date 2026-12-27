import type { Fila } from './fila';
import { idsDaEquipe, idsDoPainel } from './ids';
import { NITRO } from './nitro';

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
	textos: {
		topo: '{cliente} Aguarde a entrega, ela será realizada neste mesmo canal.',
		titulo: '🎨 PAGAMENTO CONFIRMADO',
		entrega: 'A equipe da Rei Dos Nitros finalizará a decoração neste mesmo canal.\nAguarde o atendimento de um entregador.',
		fim: '{cliente} Seu pedido foi entregue. Obrigado por comprar na Rei Dos Nitros!',
	},
	exemplo: 'Ex.: Sua decoração está pronta. Me avise quando puder receber.',
	site: { evento: 'PROFILE_DECORATION_ORDER', tipo: 'profile_decoration', recusa: 'nao_e_decoracao', mudanca: 'dcb' },
	produto: { tipo: 'DECORAÇÃO DE PERFIL', jaDiz: /^decora(?:ção|cao|ções|coes) de perfil(?![\p{L}\p{N}])[\s:|·•–—-]*/iu },
	teste: { item: { produto: 'EXEMPLO', opcao: null, quantidade: 1 }, total: 1990 },
	entregadoresDe: NITRO,
};
