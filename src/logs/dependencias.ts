import { icone } from '../emojis';
import { declararModulo, soIds } from '../registro/registro';
import { MODULO_LOGS, canalPadraoDosLogs, definirCanalPadrao } from './dados';
import { ID_LOG } from './ids';
import { falhaDosLogs } from './registrar';

declararModulo({
	id: 'registros',
	nome: 'Registros (logs)',
	emoji: 'logs',
	ordem: 1,
	funcao: 'configuracoes',
	abrir: ID_LOG.abrir,
	canais: (guild) => [
		{
			id: 'padrao',
			nome: 'Canal de logs gerais',
			principal: 4,
			automatico: { nome: 'logs-gerais', emoji: '⚙️', aceita: ['logs', 'logs-geral', 'logs-do-bot', 'logs-sistema'], quemVe: 'administradores' },
			descricao: 'Recebe todo registro ligado que não tem um canal próprio. Deixe visível só para a equipe.',
			emoji: 'logs',
			precisa: ['ViewChannel', 'SendMessages', 'AttachFiles'],
			vazio: 'nenhum: só registro o que tem canal próprio',
			ids: soIds(canalPadraoDosLogs(guild.id)),
			salvar: ([id]) => {
				definirCanalPadrao(guild, id ?? null);
				return id ? `${icone('sucesso')} Os registros vão para <#${id}>, menos os que têm um canal próprio.` : `${icone('info')} Sem canal padrão: só registro o que tem um canal próprio.`;
			},
		},
	],
	alteracoes: [{ dados: MODULO_LOGS, campos: { canalId: 'Canal de logs gerais', grupos: 'Canais dos registros', eventos: 'Eventos registrados' } }],
	problemas: (guild) => {
		const f = falhaDosLogs(guild.id);
		return f ? [`o último registro não chegou em <#${f.canalId}> (<t:${Math.floor(f.em / 1000)}:R>): ${f.motivo}`] : [];
	},
});

declararModulo({
	id: 'alteracoes',
	nome: 'Alterações',
	emoji: 'editar',
	ordem: 2,
	funcao: 'configuracoes',
	logs: [{ id: 'configuracao', nome: 'Configuração mudada', descricao: 'Quem mudou, em que módulo, e o antes e o depois. Chaves e textos nunca aparecem.', emoji: 'configuracoes' }],
});

declararModulo({
	id: 'comandos',
	nome: 'Comandos',
	emoji: 'robo',
	ordem: 3,
	funcao: 'configuracoes',
	logs: [
		{ id: 'equipe', nome: 'Comando da equipe', descricao: 'Quem usou, qual comando e em que canal.', emoji: 'robo' },
		{ id: 'clientes', nome: 'Comando dos clientes', descricao: 'O uso de /perfil e /perfil_afiliado, e dos outros comandos sem dados da equipe.', emoji: 'usuario', desligado: true },
		{ id: 'negado', nome: 'Acesso negado', descricao: 'Quem tentou usar algo do bot sem ter permissão.', emoji: 'proibido' },
	],
});

declararModulo({
	id: 'bot',
	nome: 'Funcionamento do bot',
	emoji: 'automacao',
	ordem: 4,
	funcao: 'configuracoes',
	logs: [
		{ id: 'erro', nome: 'Erro num botão ou comando', descricao: 'O que a pessoa usou, o erro e quem viu.', emoji: 'aviso' },
		{ id: 'ligou', nome: 'O bot ligou', descricao: 'Quando eu reinicio, e se algum serviço não ligou.', emoji: 'ligar' },
	],
});
