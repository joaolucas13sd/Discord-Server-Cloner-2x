import { declararModulo, erroGuardado } from '../registro/registro';
import { MODULO_IDENTIFICACAO, lerConfig } from './dados';
import { falhaDaIdentificacao } from './fluxo';
import { ID_IDC } from './ids';
import { definirCargos, oQueFalta } from './painel';

declararModulo({
	id: 'identificacao',
	nome: 'Sistema de Compras',
	emoji: 'carrinho',
	ordem: 6,
	funcao: 'identificacao',
	abrir: ID_IDC.inicio,
	cargos: (guild) => [
		{
			id: 'consulta',
			nome: 'Quem consulta as compras nos tickets',
			descricao: 'Procura um pedido pelo ID, liga ele ao ticket e troca a compra escolhida.',
			emoji: 'carrinho',
			max: 10,
			vazio: 'quem atende o ticket',
			ids: lerConfig(guild.id).cargos,
			salvar: (ids) => definirCargos(guild, ids),
		},
	],
	logs: [
		{ id: 'compra', nome: 'Compra escolhida', descricao: 'O pedido ligado ao ticket: produto, ID e entrega.', emoji: 'carrinho' },
		{ id: 'codigo', nome: 'Verificação de e-mail', descricao: 'Código enviado, e-mail confirmado, reconhecido, apagado ou recusado. O e-mail sai escondido, e o código nunca aparece.', emoji: 'email' },
		{ id: 'fora', nome: 'Ticket sem compra', descricao: 'O cliente ou a equipe disse que não é sobre um produto comprado.', emoji: 'ticket' },
		{ id: 'conteudo', nome: 'Produto entregue visto', descricao: 'Quem abriu o conteúdo entregue, de qual pedido e em qual ticket. O conteúdo nunca aparece.', emoji: 'olho' },
		{ id: 'consulta', nome: 'Pedido consultado pela equipe', descricao: 'Quem procurou um pedido pelo ID, e em qual ticket.', emoji: 'olho' },
		{ id: 'falha', nome: 'Falha nas compras', descricao: 'O site, o envio do e-mail ou a troca do nome do canal não funcionou.', emoji: 'aviso' },
		{ id: 'conexao', nome: 'Serviço de envio', descricao: 'Quem conectou ou desconectou o serviço de e-mail. A chave nunca aparece.', emoji: 'link' },
	],
	logsNaLista: { curto: 'Registros do Sistema de Compras' },
	alteracoes: [
		{
			dados: MODULO_IDENTIFICACAO,
			campos: { ativo: 'Identificação das compras', porPagina: 'Compras por página', discordVale: 'Aceitar o Discord ligado na loja', nomeDoCanal: 'Nome do canal do ticket', textos: 'Mensagens do Sistema de Compras', status: 'Status da entrega', cargos: 'Quem consulta as compras' },
		},
	],
	problemas: (guild) => (lerConfig(guild.id).ativo ? [...oQueFalta(guild.id).map((f) => `Falta: ${f}.`), ...erroGuardado(falhaDaIdentificacao(guild.id), 'Compras')] : []),
});
