import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { CANAL, canalDosRegistros } from './canal';
import { MODULO_NIVEIS, lerConfig } from './dados';
import { ID_NIV } from './ids';
import { erroDoSite } from './motor';
import { definirCargoDoNivel } from './painel';

declararModulo({
	id: 'niveis',
	nome: 'Níveis de clientes',
	emoji: 'diamante',
	ordem: 41,
	funcao: 'niveis',
	abrir: ID_NIV.inicio,
	cargos: (guild) =>
		lerConfig(guild.id).niveis.map((n) => ({
			id: n.id,
			nome: n.nome,
			descricao: 'Dado ao cliente que chega neste valor em compras aprovadas. Sai quando ele muda de nível.',
			emoji: 'diamante',
			dar: 'a clientes',
			vazio: 'nenhum: o nível só aparece no perfil',
			ids: soIds(n.cargoId),
			salvar: ([id], quem) => definirCargoDoNivel(guild, n.id, id ?? null, quem),
		})),
	logs: [
		{ id: 'novo', nome: 'Novo nível de cliente', descricao: 'Um cliente subiu de nível: o cargo anterior, o novo, o total gasto e se o cargo saiu.', emoji: 'trofeu' },
		{ id: 'mudou', nome: 'Alteração de nível', descricao: 'Um cliente desceu de nível, por estorno, cancelamento ou por ter desligado o Discord do site.', emoji: 'repetir' },
		{ id: 'cargo', nome: 'Cargo de nível acertado', descricao: 'Dei ou tirei um cargo sem o nível ter mudado: um cliente antigo, alguém que entrou agora ou um cargo mexido à mão.', emoji: 'cargo' },
		{ id: 'falha', nome: 'Falha ao atribuir o cargo', descricao: 'O motivo de um cargo não ter sido dado ou tirado. Aparece uma vez por motivo.', emoji: 'aviso' },
		{ id: 'falha_dm', nome: 'Falha ao enviar a DM', descricao: 'A DM de um novo nível não chegou, com o motivo. O cargo continua dado.', emoji: 'aviso' },
		{ id: 'imagem', nome: 'Falha na geração da imagem', descricao: 'Não consegui desenhar o perfil de um cliente.', emoji: 'imagem' },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder os números dos clientes, ou voltou.', emoji: 'link' },
		{ id: 'reprocesso', nome: 'Reprocessamento', descricao: 'Quem da equipe pediu para conferir de novo um cliente, ou todos.', emoji: 'escudo' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou os níveis.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros dos níveis de clientes', automatico: CANAL },
	alteracoes: [{ dados: MODULO_NIVEIS, campos: { ativo: 'Níveis de clientes', niveis: 'Cargos dos níveis de clientes' } }],
	problemas: (guild) => {
		if (!lerConfig(guild.id).ativo) return [];
		return [...(canalDosRegistros(guild) ? [] : ['falta um canal só para os registros dele (dá para criar no painel dos Níveis de clientes). Eles mostram quanto cada cliente gastou']), ...erroGuardado(erroDoSite(), 'Números dos clientes no site')];
	},
});
