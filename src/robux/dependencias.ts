import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { CANAL, problemaDoCanalDoRobux } from './canal';
import { MODULO_ROBUX, lerConfig } from './dados';
import { ID_RBX } from './ids';
import { definirCanal } from './painel';
import { estadoDoSite } from './site';

declararModulo({
	id: 'robux',
	nome: 'Compras de Robux',
	emoji: 'moedas',
	ordem: 39,
	funcao: 'robux',
	abrir: ID_RBX.inicio,
	canais: (guild) => {
		const { ativo, canalId } = lerConfig(guild.id);
		return [
			{
				id: 'compras',
				nome: 'Compras de Robux',
				curto: 'Robux',
				descricao: 'Uma mensagem para cada compra aprovada no site, com a skin e o perfil do cliente no Roblox. Num canal que todos veem, ela sai sem o cliente e sem o pedido.',
				emoji: 'moedas',
				vazio: 'nenhum: as compras esperam até você escolher',
				obrigatorio: ativo,
				ids: soIds(canalId),
				salvar: ([id]) => definirCanal(guild, id ?? null),
				problema: canalId ? problemaDoCanalDoRobux(guild) : null,
				automatico: CANAL,
			},
		];
	},
	logs: [
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), ou mandou uma compra com dados que não servem.', emoji: 'link' },
		{ id: 'falha', nome: 'Compra que não foi para o canal', descricao: 'Não consegui escrever no canal (ou voltei a conseguir), ou o Discord não aceitou uma mensagem.', emoji: 'aviso' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou ou desligou, e quem pediu uma mensagem de novo.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Falhas das compras de Robux' },
	alteracoes: [{ dados: MODULO_ROBUX, campos: { ativo: 'Mensagens das compras de Robux', canalId: 'Canal das compras de Robux', skin: 'Tamanho da skin' } }],
	problemas: (guild) => (lerConfig(guild.id).ativo ? [...erroGuardado(estadoDoSite().falha, 'Compras de Robux do site'), ...erroGuardado(lerConfig(guild.id).erroDoCanal, 'Canal das compras de Robux')] : []),
});
