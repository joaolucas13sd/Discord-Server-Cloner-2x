import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { faltaDoSite } from '../pedidos/site';
import { MODULO_RESTOCK, lerRestock } from './dados';
import { falhaDoRestock } from './envio';
import { ID_RST } from './ids';
import { estadoDasInscricoes, problemaDoCanalDasInscricoes } from './inscricoes';
import { definirCanalDasInscricoes } from './painel';

declararModulo({
	id: 'restock',
	nome: 'Notificações de restock',
	emoji: 'reestoque',
	ordem: 34,
	funcao: 'restock',
	abrir: ID_RST.inicio,
	canais: (guild) => {
		const { inscricoes, canalInscricoes } = lerRestock(guild.id);
		return [
			{
				id: 'inscricoes',
				nome: 'Inscrições na lista de espera',
				curto: 'Lista de espera',
				descricao: 'Onde chega cada cliente que entra na lista de espera do site. Só administradores devem ver esse canal.',
				emoji: 'notificar',
				vazio: 'nenhum: as inscrições ficam guardadas até você escolher',
				obrigatorio: inscricoes && !faltaDoSite(guild.id).length,
				ids: soIds(canalInscricoes),
				salvar: ([id]) => definirCanalDasInscricoes(guild, id ?? null),
				problema: canalInscricoes ? problemaDoCanalDasInscricoes(guild) : null,
				automatico: { nome: 'lista-de-espera', emoji: '📥', aceita: ['logs-lista-de-espera'], quemVe: 'administradores' },
			},
		];
	},
	logs: [
		{ id: 'enviada', nome: 'Avisos enviados', descricao: 'Quantos avisos saíram e quantos falharam em cada reposição. Nunca quem pediu.', emoji: 'sucesso' },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), mandou algo que não dá para usar, ou um aviso não saiu no canal.', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou a mensagem e o envio, e quem tirou uma inscrição da lista.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros do restock' },
	alteracoes: [{ dados: MODULO_RESTOCK, campos: { ativo: 'Notificações de restock', imagens: 'Imagem no aviso de restock', inscricoes: 'Aviso de novas inscrições', canalInscricoes: 'Canal das inscrições' } }],
	// Sem os Pedidos do site não há o que avisar: não é um problema de quem não usa
	problemas(guild) {
		if (faltaDoSite(guild.id).length) return [];
		const cfg = lerRestock(guild.id);
		const { falhaDoSite, falhaDoAviso } = estadoDasInscricoes();
		return [...(cfg.ativo ? erroGuardado(falhaDoRestock(), 'Restock') : []), ...(cfg.inscricoes ? [...erroGuardado(falhaDoSite, 'Inscrições na lista de espera'), ...erroGuardado(falhaDoAviso, 'Aviso de inscrição no canal')] : [])];
	},
});
