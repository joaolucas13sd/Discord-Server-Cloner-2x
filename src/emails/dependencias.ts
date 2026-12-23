import { declararModulo } from '../registro/registro';
import { ID_EML } from './ids';
import { MODULO_EMAILS } from './dados';
import { problemasDosEmails } from './monitor';

declararModulo({
	id: 'emails',
	nome: 'E-mails e códigos',
	emoji: 'email',
	ordem: 45,
	funcao: 'emails',
	abrir: ID_EML.inicio,
	logs: [
		{ id: 'entregue', nome: 'Código entregue', descricao: 'Quem recebeu, o serviço e o pedido. O código nunca aparece.', emoji: 'chave' },
		{ id: 'consulta', nome: 'Consulta de código pelo ticket', descricao: 'Cada busca na conversa: ticket, e-mail mascarado, se achou, se foi reenvio e o resultado.', emoji: 'email' },
		{ id: 'recusado', nome: 'Código recusado', descricao: 'Um cliente pediu e não recebeu: o pedido e o motivo.', emoji: 'proibido' },
		{ id: 'vinculo', nome: 'Pedido ligado ou desligado', descricao: 'Qual cliente passou a receber (ou deixou de receber) os códigos de uma conta.', emoji: 'link' },
		{ id: 'caixa', nome: 'Caixa conectada ou removida', descricao: 'Quem conectou, reconectou ou removeu uma caixa de e-mail.', emoji: 'email' },
		{ id: 'falha', nome: 'Falha numa caixa', descricao: 'Uma caixa parou de responder, precisa ser conectada de novo ou voltou.', emoji: 'sem_link' },
		{ id: 'config', nome: 'Contas e serviços', descricao: 'Uma conta ou um serviço foi adicionado ou editado.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Logs de e-mails e códigos', automatico: { nome: 'logs-emails', emoji: '📧', quemVe: 'administradores' } },
	alteracoes: [{ dados: MODULO_EMAILS, campos: { ativo: 'Monitoramento dos e-mails', 'regras.porHora': 'Códigos por hora', 'regras.dias': 'Prazo dos pedidos ligados', 'regras.conversa': 'Código pela conversa do ticket', 'regras.sozinho': 'Ligar o pedido sozinho', 'regras.recuperacao': 'Códigos de recuperação de senha' } }],
	problemas: problemasDosEmails,
});
