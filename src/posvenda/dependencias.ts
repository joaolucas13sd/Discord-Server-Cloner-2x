import { declararModulo, erroGuardado } from '../registro/registro';
import { plural } from '../util/texto';
import { MODULO_ENTREGAS, MODULO_FEEDBACK, lerEntregas, lerFeedback, listarPedidos } from './dados';
import { ID_EDM, ID_FBK } from './ids';
import { oQueFaltaNasEntregas } from './painel-entregas';
import { oQueFaltaNoFeedback } from './painel-feedback';
import { falhaDaPosVenda } from './rodada';

declararModulo({
	id: 'entregas_dm',
	nome: 'Sistema de Entregas',
	emoji: 'entrega',
	ordem: 35,
	funcao: 'posvenda',
	abrir: ID_EDM.inicio,
	logs: [
		{ id: 'enviada', nome: 'Entrega na DM', descricao: 'O pedido, o cliente e a mensagem. O conteúdo entregue nunca aparece.', emoji: 'sucesso' },
		{ id: 'falha', nome: 'Entrega que falhou', descricao: 'Quem não recebeu, por quê e o que a equipe precisa fazer.', emoji: 'aviso' },
		{ id: 'sem_discord', nome: 'Cliente sem Discord ligado', descricao: 'Uma compra entregue que não tem um Discord confirmado para receber.', emoji: 'sem_link' },
		{ id: 'cancelada', nome: 'Entrega cancelada', descricao: 'O pedido foi devolvido ou cancelado antes da DM.', emoji: 'fechar' },
		{ id: 'reenvio', nome: 'Reenvio da equipe', descricao: 'Quem mandou reenviar uma entrega.', emoji: 'repetir' },
		{ id: 'integracao', nome: 'Problema com a loja ou o site', descricao: 'A loja, o site ou o Discord parou de responder (ou voltou).', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou a mensagem e os botões.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros das entregas por DM' },
	alteracoes: [{ dados: MODULO_ENTREGAS, campos: { ativo: 'Sistema de Entregas', conferirNoSite: 'Conferir o Discord no site' } }],
	problemas: (guild) => {
		if (!lerEntregas(guild.id).ativo) return [];
		const falhas = listarPedidos().filter((p) => p.entrega?.estado === 'falhou').length;
		return [...oQueFaltaNasEntregas(guild).map((f) => `Falta ${f}.`), ...erroGuardado(falhaDaPosVenda('loja', 'entregas'), 'Entregas'), ...(falhas ? [`${plural(falhas, 'entrega não chegou', 'entregas não chegaram')} ao cliente: veja em **Ver entregas** → **Falhas**.`] : [])];
	},
});

declararModulo({
	id: 'feedback_dm',
	nome: 'Sistema de Feedback',
	emoji: 'feedback',
	ordem: 36,
	funcao: 'posvenda',
	abrir: ID_FBK.inicio,
	logs: [
		{ id: 'enviada', nome: 'Pedido de avaliação enviado', descricao: 'Qual pedido e qual lembrete foi para a DM do cliente.', emoji: 'enviar' },
		{ id: 'avaliou', nome: 'Cliente avaliou', descricao: 'A avaliação chegou e os lembretes pararam.', emoji: 'estrela' },
		{ id: 'falha', nome: 'Pedido de avaliação que falhou', descricao: 'Quem não recebeu a DM e por quê.', emoji: 'aviso' },
		{ id: 'encerrado', nome: 'Lembretes encerrados', descricao: 'Pedido devolvido, cancelado ou o cliente pediu para parar.', emoji: 'fechar' },
		{ id: 'integracao', nome: 'Problema com a loja ou o site', descricao: 'Não consegui conferir as avaliações (ou voltei a conseguir).', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou os lembretes.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros dos pedidos de avaliação' },
	alteracoes: [{ dados: MODULO_FEEDBACK, campos: { ativo: 'Sistema de Feedback', intervalo: 'Horas entre os lembretes', maximo: 'Máximo de lembretes', primeira: 'Primeira mensagem na entrega' } }],
	problemas: (guild) => (lerFeedback(guild.id).ativo ? [...oQueFaltaNoFeedback(guild).map((f) => `Falta ${f}.`), ...erroGuardado(falhaDaPosVenda('loja', 'avaliacoes'), 'Feedback')] : []),
});
