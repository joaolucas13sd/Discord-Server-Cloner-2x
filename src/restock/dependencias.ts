import { declararModulo, erroGuardado } from '../registro/registro';
import { faltaDoSite } from '../pedidos/site';
import { MODULO_RESTOCK, lerRestock } from './dados';
import { falhaDoRestock } from './envio';
import { ID_RST } from './ids';

declararModulo({
	id: 'restock',
	nome: 'Notificações de restock',
	emoji: 'reestoque',
	ordem: 34,
	funcao: 'restock',
	abrir: ID_RST.inicio,
	logs: [
		{ id: 'enviada', nome: 'Avisos enviados', descricao: 'Quantos avisos saíram e quantos falharam em cada reposição. Nunca quem pediu.', emoji: 'sucesso' },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), ou mandou um aviso que não dá para enviar.', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou a mensagem e o envio.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros do restock' },
	alteracoes: [{ dados: MODULO_RESTOCK, campos: { ativo: 'Notificações de restock', imagens: 'Imagem no aviso de restock' } }],
	// Sem os Pedidos do site não há o que avisar: não é um problema de quem não usa
	problemas: (guild) => (lerRestock(guild.id).ativo && !faltaDoSite(guild.id).length ? erroGuardado(falhaDoRestock(), 'Restock') : []),
});
