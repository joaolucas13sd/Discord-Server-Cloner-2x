import { mudarConfig, obterConfig } from '../armazenamento';
import { estado } from '../estado';
import { registraEvento } from '../logs/registrar';
import { cargosDeMembro, podeMudarCargos } from '../permissoes';
import { declararModulo } from '../registro/registro';
import { MAX_CARGOS_POR_TIPO, definirCargosDaEquipe } from './equipe';
import { carregarMembros } from './eventos';

declararModulo({
	id: 'membros',
	nome: 'Entrada e saída',
	emoji: 'usuario',
	ordem: 10,
	funcao: 'configuracoes',
	cargos: (guild) => [
		{
			id: 'membro',
			nome: 'Cargos de Membro',
			principal: 5,
			descricao: 'Eu dou estes cargos automaticamente a quem entra no servidor (menos bots).',
			emoji: 'usuario',
			max: MAX_CARGOS_POR_TIPO,
			vazio: 'quem entra não ganha cargo',
			dar: 'a quem entra',
			ids: cargosDeMembro(guild.id),
			trancado: ({ member, permissoes }) => (podeMudarCargos(member, permissoes) ? null : 'só quem tem a permissão **Gerenciar cargos** muda estes cargos'),
			salvar: (ids, quem) => definirCargosDaEquipe(guild, 'membro', ids, quem),
		},
	],
	logs: [
		{
			id: 'entrada',
			nome: 'Membro entrou',
			descricao: 'Quem entrou, quando a conta foi criada e quantos membros o servidor tem.',
			emoji: 'entrada',
			canal: {
				nome: 'Canal de entradas',
				principal: 5,
				automatico: { nome: 'logs-entradas', emoji: '⚙️', aceita: ['logs-entrada', 'entradas'], quemVe: 'administradores' },
				ler: (id) => obterConfig(id).canalEntradas ?? null,
				salvar: (guild, id) => mudarConfig(guild.id, (c) => (c.canalEntradas = id)),
			},
		},
		{
			id: 'saida',
			nome: 'Membro saiu',
			descricao: 'Quem saiu, quando entrou, quanto tempo ficou e os cargos que tinha.',
			emoji: 'saida',
			canal: {
				nome: 'Canal de saídas',
				principal: 6,
				automatico: { nome: 'logs-saídas', emoji: '⚙️', aceita: ['logs-saida', 'saidas'], quemVe: 'administradores' },
				ler: (id) => obterConfig(id).canalSaidas ?? null,
				salvar: (guild, id) => mudarConfig(guild.id, (c) => (c.canalSaidas = id)),
			},
			// Para mostrar quando a pessoa entrou e os cargos dela na hora em que ela sair
			aoLigar: (guild) => void carregarMembros(guild),
		},
	],
	problemas: (guild) => {
		const usa = cargosDeMembro(guild.id).length || registraEvento(guild, 'membros.entrada') || registraEvento(guild, 'membros.saida');
		return usa && !estado.intentMembros ? ['para eu perceber quem entra e sai, ative **Server Members Intent** no Developer Portal (seu aplicativo → Bot) e me reinicie'] : [];
	},
	alteracoes: [{ dados: '@servidor', campos: { cargosMembro: 'Cargos de Membro', canalEntradas: 'Canal de entradas', canalSaidas: 'Canal de saídas' } }],
});
