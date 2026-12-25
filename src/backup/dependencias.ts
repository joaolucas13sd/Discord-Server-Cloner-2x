import { declararModulo } from '../registro/registro';

declararModulo({
	id: 'backup',
	nome: 'Backup',
	emoji: 'backup',
	ordem: 124,
	funcao: 'protecao',
	abrir: 'bkp:inicio',
	logs: [
		{ id: 'feito', nome: 'Backup feito', descricao: 'Quantos cargos e canais foram guardados e se foi à mão ou automático.', emoji: 'backup' },
		{ id: 'falhou', nome: 'Backup que não foi feito', descricao: 'O que impediu, ou o que parece ter sumido do servidor.', emoji: 'aviso' },
		{ id: 'restaurado', nome: 'Servidor restaurado', descricao: 'Quem restaurou e o que foi recriado.', emoji: 'restaurar' },
		{ id: 'recuperado', nome: 'Canais recriados sozinho', descricao: 'O que tinha sumido, quem apagou e o que foi recriado.', emoji: 'repetir' },
		{ id: 'sumiu', nome: 'Canais que sumiram', descricao: 'O que sumiu e não foi recriado, com o motivo e o botão para recriar.', emoji: 'proibido' },
		{ id: 'mudou', nome: 'Servidor mudou', descricao: 'Canais, permissões e cargos mudados fora do bot, com o botão para desfazer.', emoji: 'editar' },
		{ id: 'estragado', nome: 'Backup estragado', descricao: 'Versões guardadas que não passaram na conferência.', emoji: 'aviso' },
	],
	alteracoes: [{ dados: 'backup', campos: { automatico: 'Backup automático', recuperar: 'Recriar sozinho o que sumir', pausadoAte: 'Pausa da recuperação' } }],
});
