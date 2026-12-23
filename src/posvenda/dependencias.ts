import { declararModulo, erroGuardado } from '../registro/registro';
import { plural } from '../util/texto';
import { faltaDoSite, total } from '../pedidos/site';
import { MODULO_ENTREGAS, MODULO_FEEDBACK, lerEntregas, lerFeedback } from './dados';
import { ID_EDM, ID_FBK } from './ids';
import { totaisDasEntregas } from './no-site';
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
		{ id: 'reenvio', nome: 'Ação da equipe', descricao: 'Quem liberou, reenviou, cancelou ou mudou o formato de uma entrega.', emoji: 'repetir' },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site ou o Discord parou de responder (ou voltou).', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou a mensagem e os botões.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros das entregas por DM' },
	alteracoes: [{ dados: MODULO_ENTREGAS, campos: { ativo: 'Sistema de Entregas' } }],
	problemas: (guild) => {
		if (!lerEntregas(guild.id).ativo) return [];
		const t = totaisDasEntregas.ver();
		const falhas = t && total(t.v, 'falha_no_envio');
		return [...faltaDoSite(guild.id).map((f) => `Falta ${f}.`), ...erroGuardado(falhaDaPosVenda('entregas'), 'Entregas'), ...(falhas ? [`${plural(falhas, 'entrega não chegou', 'entregas não chegaram')} ao cliente: veja em **Ver entregas** → **Falhas**.`] : [])];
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
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'Não consegui conferir as avaliações (ou voltei a conseguir).', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou os lembretes.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros dos pedidos de avaliação' },
	alteracoes: [{ dados: MODULO_FEEDBACK, campos: { ativo: 'Sistema de Feedback', intervalo: 'Horas entre os lembretes', maximo: 'Máximo de lembretes', primeira: 'Primeira mensagem na entrega' } }],
	problemas: (guild) => (lerFeedback(guild.id).ativo ? [...oQueFaltaNoFeedback(guild).map((f) => `Falta ${f}.`), ...erroGuardado(falhaDaPosVenda('avaliacoes'), 'Feedback')] : []),
});
