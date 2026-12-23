import { ID_PAINEL } from '../painel/ids';
import { declararModulo, soIds } from '../registro/registro';
import { configAtual, definirCanalDasBoasVindas } from './comando';

declararModulo({
	id: 'boas_vindas',
	nome: 'Boas-vindas',
	emoji: 'boas_vindas',
	ordem: 20,
	funcao: 'boas_vindas',
	abrir: `${ID_PAINEL.ir}:boas_vindas`,
	canais: (guild) => {
		const c = configAtual(guild.id);
		return [
			{
				id: 'canal',
				nome: 'Canal de boas-vindas',
				principal: 3,
				automatico: { nome: 'boas-vindas', emoji: '👋', aceita: ['bem-vindo', 'bem-vindos', 'welcome'], quemVe: 'todos', nota: 'liga as boas-vindas' },
				descricao: 'Mando a mensagem de boas-vindas aqui assim que alguém entra.',
				emoji: 'boas_vindas',
				vazio: 'nenhum: boas-vindas desligadas',
				obrigatorio: c.ativo,
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCanalDasBoasVindas(guild, id ?? null),
			},
		];
	},
	alteracoes: [{ dados: '@boas-vindas', campos: { ativo: 'Boas-vindas', canalId: 'Canal de boas-vindas', mensagem: 'Mensagem de boas-vindas', apagarApos: 'Tempo para apagar' } }],
});
