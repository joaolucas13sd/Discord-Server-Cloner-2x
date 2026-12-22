import { declararModulo } from '../registro/registro';

declararModulo({
	id: 'dm',
	nome: 'Enviar DM',
	emoji: 'enviar',
	ordem: 92,
	funcao: 'dm',
	logs: [{ id: 'enviada', nome: 'DM enviada pela equipe', descricao: 'Quem mandou, para quem e o texto.', emoji: 'email' }],
});
