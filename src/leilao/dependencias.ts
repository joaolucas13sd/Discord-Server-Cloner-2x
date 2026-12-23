import { ID_PAINEL } from '../painel/ids';
import { declararModulo, soIds } from '../registro/registro';
import { definirCanalDosLeiloes } from './comando';
import { lerLeiloes } from './dados';

declararModulo({
	id: 'leiloes',
	nome: 'Leilões',
	emoji: 'martelo',
	ordem: 60,
	funcao: 'leiloes',
	abrir: `${ID_PAINEL.ir}:leiloes`,
	canais: (guild) => [
		{
			id: 'padrao',
			nome: 'Canal padrão dos leilões',
			curto: 'Leilões',
			descricao: 'Já vem escolhido nos leilões novos. O canal e os cargos de cada leilão se escolhem ao criar.',
			emoji: 'martelo',
			vazio: 'escolher em cada leilão',
			ids: soIds(lerLeiloes(guild.id).config.canalId),
			salvar: ([id]) => definirCanalDosLeiloes(guild, id ?? null),
		},
	],
	logs: [
		{ id: 'enviado', nome: 'Leilão enviado', descricao: 'O item, o lance inicial, o canal e quem enviou.', emoji: 'enviar' },
		{ id: 'encerrado', nome: 'Leilão encerrado', descricao: 'Quem arrematou e por quanto, ou que ninguém deu lance.', emoji: 'martelo' },
		{ id: 'cancelado', nome: 'Leilão cancelado', descricao: 'Quem cancelou e qual era o item.', emoji: 'proibido' },
		{ id: 'lance_removido', nome: 'Lance removido', descricao: 'De quem era o lance, o valor e quem removeu.', emoji: 'lixeira' },
		{ id: 'lance', nome: 'Lance dado', descricao: 'Cada lance, com a pessoa e o valor.', emoji: 'lance', desligado: true },
	],
	alteracoes: [
		{
			dados: 'leiloes',
			campos: { 'config.canalId': 'Canal padrão dos leilões', 'config.taxa.porcento': 'Taxa de MM (%)', 'config.taxa.minimo': 'Taxa mínima (centavos)', 'config.prorrogar': 'Prorrogação (minutos)', 'config.dole': 'Tempo do dou-lhe (segundos)', 'config.avisarSuperado': 'Avisar lance coberto', 'config.topico': 'Tópico de discussão' },
		},
	],
});
