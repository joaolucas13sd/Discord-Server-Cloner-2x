import { declararModulo } from '../registro/registro';
import { CANAL_DO_KIRO, canalDosRegistros } from './canal';
import { MODULO_KIRO, kiroLigado, verKiro } from './dados';
import { ID_KIA } from './ids';
import { MAX_CARGOS_DO_DONO, definirCargosDoDono, porQueSoODono } from './painel';

declararModulo({
	id: MODULO_KIRO,
	nome: 'Kiro',
	emoji: 'cerebro',
	ordem: 7,
	funcao: 'kiro',
	abrir: ID_KIA.inicio,
	cargos: (guild) => [
		{
			id: 'dono',
			nome: 'Cargos com o acesso do proprietário no Kiro',
			curto: 'Proprietário no Kiro',
			descricao: 'Quem tem um deles pede ao Kiro tudo o que o dono do servidor pede: relatórios, permissões, auditoria e reinício do bot.',
			emoji: 'coroa',
			max: MAX_CARGOS_DO_DONO,
			vazio: 'só o dono do servidor',
			ids: verKiro(guild.id).cargosDoDono,
			trancado: ({ member }) => porQueSoODono(member),
			salvar: (ids, { member }) => definirCargosDoDono(member, ids),
		},
	],
	// Tudo o que ele faz fica no histórico, mesmo que a equipe tire do canal
	logs: [
		{ id: 'consulta', nome: 'Consulta', descricao: 'O Kiro consultou algo para alguém: quem, o nível, a ferramenta, os parâmetros e o resultado.', emoji: 'info', sempreGuarda: true },
		{ id: 'alteracao', nome: 'Alteração confirmada', descricao: 'Alguém confirmou uma mudança pedida ao Kiro, e ela foi feita.', emoji: 'editar', sempreGuarda: true },
		{ id: 'critica', nome: 'Ação crítica confirmada', descricao: 'Uma ação difícil de desfazer, confirmada com a palavra digitada.', emoji: 'aviso', sempreGuarda: true },
		{ id: 'negado', nome: 'Pedido negado', descricao: 'Alguém pediu ao Kiro algo que o nível ou a permissão dela não alcança.', emoji: 'cadeado', sempreGuarda: true },
		{ id: 'falha', nome: 'Falha de uma ferramenta', descricao: 'O Kiro tentou e não conseguiu, com o motivo.', emoji: 'proibido', sempreGuarda: true },
		{ id: 'cancelado', nome: 'Confirmação cancelada', descricao: 'A pessoa viu o que ia mudar e desistiu, errou a palavra vezes demais ou não respondeu a tempo.', emoji: 'fechar', sempreGuarda: true },
	],
	logsNaLista: { curto: 'Atividade do Kiro', automatico: CANAL_DO_KIRO },
	alteracoes: [{ dados: MODULO_KIRO, campos: { ativo: 'Kiro', marcado: 'Atender quem marca o bot', desligadas: 'Ferramentas desligadas', cargosDoDono: 'Cargos com o acesso do proprietário', cupons: 'Cupons que ele divulga' } }],
	problemas: (guild) => (kiroLigado(guild.id) && !canalDosRegistros(guild.id) ? ['falta um canal só para os registros dele (dá para criar no painel do Kiro). Enquanto isso, fica tudo no histórico'] : []),
});
