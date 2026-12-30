import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { CANAL, problemaDeMarcar, problemaDoCanalDosAlertas } from './canal';
import { MODULO_ESGOTADOS, lerConfig } from './dados';
import { ID_ESG } from './ids';
import { erroDaLeitura } from './motor';
import { definirCanal, definirCargo } from './painel';

declararModulo({
	id: 'esgotados',
	nome: 'Estoque esgotado',
	emoji: 'estoque',
	ordem: 39,
	funcao: 'esgotados',
	abrir: ID_ESG.inicio,
	cargos: (guild) => {
		const { cargoId } = lerConfig(guild.id);
		return [
			{
				id: 'marcar',
				nome: 'Cargo marcado nos alertas de estoque',
				curto: 'Alertas de estoque',
				descricao: 'O cargo que eu marco quando um produto esgota.',
				emoji: 'sino',
				vazio: 'nenhum cargo marcado',
				ids: soIds(cargoId),
				salvar: ([id]) => definirCargo(guild, id ?? null),
				problema: cargoId ? problemaDeMarcar(guild) : null,
			},
		];
	},
	canais: (guild) => {
		const { ativo, canalId } = lerConfig(guild.id);
		return [
			{
				id: 'alertas',
				nome: 'Alertas de estoque esgotado',
				curto: 'Estoque esgotado',
				descricao: 'Cada produto ou variação que chega a zero no site, com o botão Editar estoque. Só a equipe deve ver esse canal.',
				emoji: 'estoque',
				vazio: 'nenhum: os alertas esperam até você escolher',
				obrigatorio: ativo,
				ids: soIds(canalId),
				salvar: ([id]) => definirCanal(guild, id ?? null),
				problema: canalId ? problemaDoCanalDosAlertas(guild) : null,
				automatico: CANAL,
			},
		];
	},
	logs: [
		{ id: 'edicao', nome: 'Estoque editado', descricao: 'Quem mudou o estoque de um item da loja, de quanto para quanto, ou a mudança que falhou.', emoji: 'editar' },
		{ id: 'falha', nome: 'Problema no canal dos alertas', descricao: 'Não consegui escrever no canal (ou voltei a conseguir).', emoji: 'aviso' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou ou desligou.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Edições de estoque' },
	alteracoes: [{ dados: MODULO_ESGOTADOS, campos: { ativo: 'Alertas de estoque esgotado', canalId: 'Canal dos alertas de estoque', cargoId: 'Cargo marcado nos alertas', todos: 'Marcar @everyone nos alertas', fora: 'Produtos sem alerta' } }],
	problemas: (guild) => (lerConfig(guild.id).ativo ? [...erroGuardado(erroDaLeitura, 'Leitura do estoque'), ...erroGuardado(lerConfig(guild.id).erroDoCanal, 'Canal dos alertas')] : []),
});
