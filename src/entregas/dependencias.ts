import { declararModulo } from '../registro/registro';

declararModulo({
	id: 'entregas',
	nome: 'Entregas (/entregar)',
	emoji: 'entrega',
	ordem: 44,
	funcao: 'produtos',
	logs: [{ id: 'feita', nome: 'Produto entregue', descricao: 'Quem entregou, para quem, o produto e a quantidade (nunca o conteúdo).', emoji: 'entrega' }],
	alteracoes: [{ dados: 'entregas', campos: { quem: 'Quem usa o /entregar' } }],
});
