import { declararModulo, erroGuardado } from '../registro/registro';
import { MODULO_RESTOCK, lerRestock } from './dados';
import { falhaDoRestock } from './envio';
import { ID_RST } from './ids';
import { oQueFaltaNoRestock } from './painel';

declararModulo({
	id: 'restock',
	nome: 'Notificações de restock',
	emoji: 'reestoque',
	ordem: 34,
	funcao: 'restock',
	abrir: ID_RST.inicio,
	logs: [
		{ id: 'evento', nome: 'Produto reabastecido', descricao: 'A reposição que chegou do site: o produto, a quantidade e quantos esperavam.', emoji: 'reestoque' },
		{ id: 'encontrados', nome: 'Clientes encontrados', descricao: 'Quantos vão receber o aviso daquela reposição.', emoji: 'usuarios' },
		{ id: 'enviada', nome: 'Avisos enviados', descricao: 'Quem recebeu a DM, juntos por reposição.', emoji: 'sucesso' },
		{ id: 'falha', nome: 'Avisos que falharam', descricao: 'Quem não recebeu a DM e por quê.', emoji: 'aviso' },
		{ id: 'resultado', nome: 'Resultado da reposição', descricao: 'O total de enviadas, falhas e cancelamentos, quando a fila termina.', emoji: 'grafico' },
		{ id: 'duplicado', nome: 'Reposição repetida', descricao: 'O site mandou a mesma reposição outra vez: ninguém recebeu em dobro.', emoji: 'repetir' },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site ou a loja parou de responder (ou voltou), ou uma reposição foi recusada.', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes e consultas', descricao: 'Quem ligou, desligou, mudou a mensagem ou pediu o link do painel. O link nunca aparece.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros do restock' },
	alteracoes: [{ dados: MODULO_RESTOCK, campos: { ativo: 'Notificações de restock', imagens: 'Imagem no aviso de restock' } }],
	problemas: (guild) => (lerRestock(guild.id).ativo ? [...oQueFaltaNoRestock(guild.id).map((f) => `Falta ${f}.`), ...erroGuardado(falhaDoRestock(), 'Restock')] : []),
});
