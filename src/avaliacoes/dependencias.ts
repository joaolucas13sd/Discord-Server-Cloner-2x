import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { MODULO_AVALIACOES, lerAvaliacoesDoServidor } from './dados';
import { ID_AVS } from './ids';
import { definirCanalDosFeedbacks } from './painel';

declararModulo({
	id: 'avaliacoes',
	nome: 'Feedbacks do site',
	emoji: 'estrela',
	ordem: 34,
	funcao: 'produtos',
	abrir: ID_AVS.abrir,
	canais: (guild) => {
		const c = lerAvaliacoesDoServidor(guild.id);
		return [
			{
				id: 'canal',
				nome: 'Canal de avaliações',
				curto: 'Feedbacks do site',
				principal: 7,
				automatico: { nome: 'feedbacks', emoji: '⭐', aceita: ['feedback', 'avaliacoes', 'avaliacao'], quemVe: 'todos' },
				descricao: 'Onde aparecem as avaliações que os clientes deixam no site.',
				emoji: 'estrela',
				obrigatorio: c.ativo,
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCanalDosFeedbacks(guild, id ?? null),
			},
		];
	},
	logs: [{ id: 'fora', nome: 'Avaliação que não foi postada', descricao: 'Nota abaixo da mínima ou sem comentário: a nota, o texto e o motivo.', emoji: 'feedback_negativo' }],
	alteracoes: [
		{
			dados: MODULO_AVALIACOES,
			campos: {
				ativo: 'Feedbacks do site',
				canalId: 'Canal de avaliações',
				notaMinima: 'Nota mínima',
				soComComentario: 'Só com comentário',
				mostrarFotos: 'Mostrar as fotos',
				mostrarCliente: 'Mostrar quem avaliou',
				visual: 'Visual dos feedbacks',
			},
		},
	],
	problemas: (guild) => {
		const c = lerAvaliacoesDoServidor(guild.id);
		return c.ativo ? erroGuardado(c.ultimoErro) : [];
	},
});
