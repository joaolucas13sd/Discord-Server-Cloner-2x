import { declararModulo, erroGuardado } from '../registro/registro';
import { faltaDoSite } from '../pedidos/site';
import { MODULO_RESTOCK, lerRestock } from './dados';
import { falhaDoRestock } from './envio';
import { ID_RST } from './ids';
import { estadoDasInscricoes } from './inscricoes';

declararModulo({
	id: 'restock',
	nome: 'Notificações de restock',
	emoji: 'reestoque',
	ordem: 34,
	funcao: 'restock',
	abrir: ID_RST.inicio,
	logs: [
		{ id: 'enviada', nome: 'Avisos enviados', descricao: 'Quantos avisos saíram e quantos falharam em cada reposição. Nunca quem pediu.', emoji: 'sucesso' },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), mandou algo que não dá para usar, ou a DM do dono está fechada.', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou a mensagem e o envio, e quem tirou uma inscrição da lista.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros do restock' },
	alteracoes: [{ dados: MODULO_RESTOCK, campos: { ativo: 'Notificações de restock', imagens: 'Imagem no aviso de restock', inscricoes: 'Aviso de novas inscrições' } }],
	// Sem os Pedidos do site não há o que avisar: não é um problema de quem não usa
	problemas(guild) {
		if (faltaDoSite(guild.id).length) return [];
		const cfg = lerRestock(guild.id);
		const { falhaDoSite, falhaDaDm } = estadoDasInscricoes();
		return [...(cfg.ativo ? erroGuardado(falhaDoRestock(), 'Restock') : []), ...(cfg.inscricoes ? [...erroGuardado(falhaDoSite, 'Inscrições na lista de espera'), ...erroGuardado(falhaDaDm, 'Aviso de inscrição na DM do dono')] : [])];
	},
});
