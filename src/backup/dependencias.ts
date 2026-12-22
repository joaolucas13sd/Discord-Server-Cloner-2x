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
	],
	alteracoes: [{ dados: 'backup', campos: { automatico: 'Backup automático' } }],
});
