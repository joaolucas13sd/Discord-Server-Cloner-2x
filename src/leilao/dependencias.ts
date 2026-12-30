import { ID_PAINEL } from '../painel/ids';
import { declararModulo, soIds } from '../registro/registro';
import { encurtar } from '../util/ui';
import { definirCanalDosLeiloes } from './comando';
import { lerLeiloes } from './dados';
import { leiloesAcontecendo, reenviarLeilao } from './leiloeiro';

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
	permanentes: {
		listar: (guild) => leiloesAcontecendo(guild.id).flatMap((l) => (l.mensagemId ? [{ chave: l.id, nome: `Leilão: ${encurtar(l.titulo, 60)}`, tipo: 'painel' as const, canalId: l.canalId, mensagemId: l.mensagemId }] : [])),
		async refazer(guild, id) {
			if (!leiloesAcontecendo(guild.id).some((l) => l.id === id)) return null;
			const r = await reenviarLeilao(guild, id);
			return 'erro' in r ? r : { canalId: r.l.canalId!, mensagemId: r.l.mensagemId! };
		},
	},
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
