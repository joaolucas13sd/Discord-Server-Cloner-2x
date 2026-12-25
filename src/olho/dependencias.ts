import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { CANAIS, problemaDoDestino } from './destinos';
import { DESTINOS, MODULO_OLHO, lerConfig } from './dados';
import { ID_ODD } from './ids';
import { definirCanal, definirCargo } from './painel';
import { estadoDoSite } from './site';

declararModulo({
	id: 'olho',
	nome: 'Olho de Deus',
	emoji: 'olho',
	ordem: 39,
	funcao: 'olho',
	abrir: ID_ODD.inicio,
	cargos: (guild) => {
		const { cargo, mencionar, canais } = lerConfig(guild.id);
		return [
			{
				id: 'aviso',
				nome: 'Cargo marcado nos problemas graves',
				descricao: `Marcado ${mencionar === 'alto' ? 'nos problemas críticos e altos' : 'só nos problemas críticos'} do Olho de Deus. Relatórios e recuperações nunca marcam ninguém.`,
				emoji: 'notificar' as const,
				vazio: 'ninguém é marcado',
				mencionarEm: { canalId: canais.criticos },
				ids: soIds(cargo),
				salvar: ([id]: string[]) => definirCargo(guild, id ?? null),
			},
		];
	},
	canais: (guild) => {
		const { ativo, canais } = lerConfig(guild.id);
		return DESTINOS.map((d) => ({
			id: d,
			nome: `Olho de Deus: ${CANAIS[d].nome}`,
			curto: CANAIS[d].nome,
			descricao: `${CANAIS[d].para} Só a administração deve ver esse canal.`,
			emoji: 'olho' as const,
			vazio: 'nenhum: as mensagens esperam até você escolher',
			obrigatorio: ativo,
			ids: soIds(canais[d]),
			salvar: ([id]: string[]) => definirCanal(guild, d, id ?? null),
			problema: canais[d] ? problemaDoDestino(guild, d) : null,
			automatico: CANAIS[d].automatico,
		}));
	},
	logs: [
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), ou mandou um aviso com dados que não servem.', emoji: 'link' },
		{ id: 'falha', nome: 'Problema nos canais do Olho de Deus', descricao: 'Não consegui escrever em um dos canais (ou voltei a conseguir).', emoji: 'aviso' },
		{ id: 'correcoes', nome: 'Correções autorizadas', descricao: 'Quem autorizou uma correção ou marcou uma ocorrência como resolvida.', emoji: 'sucesso' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou ou desligou.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Ajustes do Olho de Deus' },
	alteracoes: [{ dados: MODULO_OLHO, campos: { ativo: 'Olho de Deus', recuperar: 'Recuperação automática', relatorios: 'Relatórios das auditorias', cargo: 'Cargo marcado nos problemas graves', mencionar: 'Gravidade que marca o cargo', 'canais.central': 'Canal da central', 'canais.criticos': 'Canal dos alertas críticos', 'canais.site': 'Canal do site', 'canais.bot': 'Canal do bot', 'canais.restaurados': 'Canal dos restaurados' } }],
	problemas: (guild) => (lerConfig(guild.id).ativo ? [...erroGuardado(estadoDoSite().falha, 'Avisos do site'), ...erroGuardado(lerConfig(guild.id).erroDoCanal, 'Canais do Olho de Deus')] : []),
});
