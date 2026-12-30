import type { Fila } from './fila';
import { idsDaEquipe, idsDoPainel } from './ids';
import { NITRO } from './nitro';

/** Sem o convite não dá para começar: o cliente manda no canal, ou corrige no site. */
const CONVITE = 'Mande o **link de convite** do servidor que vai receber os impulsos.';

/** A fila de entregas dos Impulsos Discord. O bot nunca entra no servidor do cliente nem impulsiona sozinho. */
export const IMPULSOS: Fila = {
	id: 'impulsos',
	nome: 'Fila de Impulsos Discord',
	curto: 'Impulsos Discord',
	noPainel: 'Impulsos Discord',
	emoji: '🚀',
	icone: 'foguete',
	titulo: 'FILA DE ENTREGAS DOS IMPULSOS DISCORD',
	sobre: 'Cada compra de Impulsos aprovada no site abre um canal privado, com o cliente e os entregadores.',
	pedidos: 'pedidos de Impulsos',
	entregadores: 'entregadores dos Impulsos',
	painel: idsDoPainel('impulsos'),
	equipe: idsDaEquipe('ipl'),
	comando: { nome: 'impulsos', descricao: 'A fila de entregas dos Impulsos Discord (só a equipe)' },
	categorias: { fila: '🚀 IMPULSOS DISCORD', arquivo: '📁 IMPULSOS FINALIZADOS' },
	esperando: '🚀',
	assunto: 'Impulsos Discord',
	codigo: 8,
	textos: {
		topo: '{cliente} Aguarde a entrega, ela será acompanhada neste mesmo canal.',
		titulo: '🚀 PAGAMENTO CONFIRMADO',
		entrega: 'A equipe da Rei Dos Nitros vai impulsionar o seu servidor.\nDeixe o convite funcionando até a entrega terminar.',
		fim: '{cliente} Seu pedido foi entregue. Obrigado por comprar na Rei Dos Nitros!',
	},
	exemplo: 'Ex.: O convite do seu servidor venceu. Pode mandar outro?',
	site: { evento: 'DISCORD_BOOST_ORDER', tipo: 'discord_boost', recusa: 'nao_e_impulso', mudaLa: true },
	produto: { tipo: 'IMPULSOS DISCORD', jaDiz: /^impulsos?(?: (?:de |do |para )?(?:servidor|discord))*(?![\p{L}\p{N}])[\s:|·•–—-]*/iu },
	perguntas: { textos: { titulo: '💬 Responda aqui no canal', escolha: CONVITE, outras: '' }, rotulo: 'Quando falta o convite', quando: 'Só quando ele não chegou do site. Vale {quantidade}. Vazio = não pergunto.', escolha: () => CONVITE },
	servidor: true,
	quadro: { emoji: '🚀', nome: 'entregas-impulsos', titulo: 'IMPULSOS DISCORD' },
	exigeProva: false,
	presente: { emoji: '🚀', canal: 'presente-impulsos', palavras: 'Impulsos, Impulso' },
	garantia: null,
	teste: { item: { produto: 'Impulsos Servidor', opcao: '14 Impulsos Discord (EXEMPLO)', quantidade: 1 }, total: 3493, servidor: { convite: 'https://discord.gg/exemplo', impulsos: 14 } },
	entregadoresDe: NITRO,
};
