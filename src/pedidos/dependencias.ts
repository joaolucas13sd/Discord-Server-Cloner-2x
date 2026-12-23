import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { canalDeTexto } from '../util/ui';
import { ICONE_DO_CANAL, NOME_DO_CANAL, problemaDoCanalDePedido, ultimoErroDosAvisos } from './canal';
import { MODULO_DOS_CANAIS, canalDe, estaLigado, premiosCuidam, recebeAqui } from './dados';
import { CANAIS, type CanalDePedido, type Categoria } from './evento';
import { ID_PLJ } from './ids';
import { leituraDosPedidos } from './leitura';
import { definirCanal } from './painel';

const usado = (guildId: string, q: CanalDePedido) => recebeAqui(guildId) && estaLigado(guildId, q) && (q === 'entregas' || !premiosCuidam(q as Categoria));
const DESCRICAO: Record<CanalDePedido, string> = {
	robux: 'Cada compra de Robux paga no site.',
	gamepass: 'Cada compra de Gamepass paga no site.',
	roleta: 'Cada participação na Roleta Robux e o resultado. É o mesmo canal do módulo Prêmios.',
	raspadinha: 'Cada compra da Raspadinha Pix e o prêmio, com a chave Pix inteira: deixe só para quem paga. É o mesmo canal do módulo Prêmios.',
	entregas: 'As mudanças de entrega, os tickets de Gamepass, os cancelamentos e os reembolsos.',
};
const NOVO: Partial<Record<CanalDePedido, [nome: string, emoji: string]>> = { robux: ['logs-robux', '🪙'], gamepass: ['logs-gamepass', '🎮'], entregas: ['logs-entregas', '📦'] };

declararModulo({
	id: 'pedidos',
	nome: 'Logs de produtos',
	emoji: 'loja',
	ordem: 35,
	funcao: 'pedidos',
	abrir: ID_PLJ.inicio,
	canais: (guild) =>
		CANAIS.map((q, n) => {
			const novo = NOVO[q];
			const id = canalDe(guild.id, q);
			return {
				id: q,
				nome: `Pedidos: ${NOME_DO_CANAL[q]}`,
				curto: `Pedidos: ${NOME_DO_CANAL[q]}`,
				...(novo ? { principal: 17 + n } : {}),
				descricao: `${DESCRICAO[q]} Só a equipe pode ver. Em **Abrir módulo** você liga, desliga e testa.`,
				emoji: ICONE_DO_CANAL[q],
				vazio: 'nenhum: os avisos esperam até você escolher',
				obrigatorio: usado(guild.id, q),
				ids: soIds(id),
				salvar: ([novoId]: string[]) => definirCanal(guild, q, novoId ?? null),
				problema: canalDeTexto(guild, id) && usado(guild.id, q) ? problemaDoCanalDePedido(guild, q) : null,
				...(novo ? { automatico: { nome: novo[0], emoji: novo[1], quemVe: 'equipe' as const } } : {}),
			};
		}),
	logs: [
		{ id: 'status', nome: 'Status de um pedido', descricao: 'Quem mudou o status, de qual para qual, e o comprovante.', emoji: 'entrega' },
		{ id: 'pix', nome: 'Consulta de chave Pix', descricao: 'Quem viu ou corrigiu a chave Pix de um prêmio. A chave nunca aparece.', emoji: 'chave' },
		{ id: 'ticket', nome: 'Ticket de Gamepass', descricao: 'O cliente abriu o ticket de um pedido.', emoji: 'ticket' },
		{ id: 'falha', nome: 'Falha nos pedidos', descricao: 'A loja parou de responder (ou voltou), um aviso não saiu ou a loja recusou algo.', emoji: 'aviso' },
		{ id: 'conexao', nome: 'Conexão com a loja', descricao: 'Quem conectou ou desconectou a loja. O segredo nunca aparece.', emoji: 'link' },
	],
	logsNaLista: { curto: 'Registros dos pedidos do site' },
	alteracoes: [{ dados: MODULO_DOS_CANAIS, campos: { 'canais.robux': 'Pedidos: Robux', 'canais.gamepass': 'Pedidos: Gamepass', 'canais.entregas': 'Pedidos: Entregas', desligados: 'Avisos de pedidos desligados' } }],
	problemas: (guild) => {
		if (!recebeAqui(guild.id)) return [];
		const l = leituraDosPedidos();
		return [...(l?.motivo ? erroGuardado({ em: l.em, motivo: l.motivo }, 'Loja') : []), ...erroGuardado(ultimoErroDosAvisos(), 'Aviso no canal')];
	},
});
