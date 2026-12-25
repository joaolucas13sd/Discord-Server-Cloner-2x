import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { CANAL, problemaDoCanalDosPresentes } from './canal';
import { MODULO_PRESENTES, lerConfig } from './dados';
import { ID_PRS } from './ids';
import { definirCanal } from './painel';
import { estadoDoSite } from './site';

declararModulo({
	id: 'presentes',
	nome: 'Logs de presentes',
	emoji: 'presente',
	ordem: 38,
	funcao: 'presentes',
	abrir: ID_PRS.inicio,
	canais: (guild) => {
		const { ativo, canalId } = lerConfig(guild.id);
		return [
			{
				id: 'registros',
				nome: 'Presentes criados e resgatados',
				curto: 'Presentes',
				descricao: 'Cada presente criado ou resgatado no site, com o link e o e-mail do cliente. Só a equipe deve ver esse canal.',
				emoji: 'presente',
				vazio: 'nenhum: as mensagens esperam até você escolher',
				obrigatorio: ativo,
				ids: soIds(canalId),
				salvar: ([id]) => definirCanal(guild, id ?? null),
				problema: canalId ? problemaDoCanalDosPresentes(guild) : null,
				automatico: CANAL,
			},
		];
	},
	logs: [
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), ou mandou um presente com dados que não servem.', emoji: 'link' },
		{ id: 'falha', nome: 'Problema no canal dos presentes', descricao: 'Não consegui escrever no canal (ou voltei a conseguir).', emoji: 'aviso' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou ou desligou.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Falhas dos presentes' },
	alteracoes: [{ dados: MODULO_PRESENTES, campos: { ativo: 'Logs de presentes', canalId: 'Canal dos presentes' } }],
	problemas: (guild) => (lerConfig(guild.id).ativo ? [...erroGuardado(estadoDoSite().falha, 'Presentes do site'), ...erroGuardado(lerConfig(guild.id).erroDoCanal, 'Canal dos presentes')] : []),
});
