import type { Fila } from './fila';
import { idsDaEquipe, idsDoPainel } from './ids';

/** A fila de entregas do Discord Nitro. */
export const NITRO: Fila = {
	id: 'nitro',
	nome: 'Fila de Nitro',
	curto: 'Discord Nitro',
	noPainel: 'Fila de Nitro',
	emoji: '🚚',
	icone: 'entrega',
	titulo: 'FILA DE ENTREGAS DO NITRO',
	sobre: 'Cada compra de Nitro aprovada no site abre um canal privado, com o cliente e os entregadores.',
	pedidos: 'pedidos de Nitro',
	entregadores: 'entregadores do Nitro',
	painel: idsDoPainel('nitro'),
	equipe: idsDaEquipe('ntr'),
	comando: { nome: 'nitro', descricao: 'A fila de entregas do Discord Nitro (só a equipe)' },
	categorias: { fila: '📂 FILA DE ESPERA', arquivo: '📁 PEDIDOS FINALIZADOS' },
	// O relógio, como na referência
	esperando: '🕕',
	assunto: 'Pedido',
	codigo: 20,
	textos: {
		topo: '{cliente} Aguarde a entrega, ela será realizada neste mesmo canal.',
		titulo: '📦 Pagamento confirmado',
		entrega: 'A equipe da Rei Dos Nitros finalizará a entrega neste mesmo canal.\nAguarde o atendimento de um entregador.',
		fim: '{cliente} Seu pedido foi entregue. Obrigado por comprar na Rei Dos Nitros!',
	},
	exemplo: 'Ex.: Seu Nitro está pronto. Me avise quando puder receber.',
	site: { evento: 'NITRO_ORDER', tipo: 'discord_nitro', recusa: 'nao_e_nitro' },
	produto: null,
	perguntas: null,
	exigeProva: false,
	presente: { emoji: '🎁', canal: 'presente-nitro', palavras: 'Nitro' },
	garantia: null,
	teste: { item: { produto: 'DISCORD NITRO', opcao: '1 MÊS', quantidade: 1 }, total: 899 },
	entregadoresDe: null,
};
