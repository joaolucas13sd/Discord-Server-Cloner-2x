import { declararModulo } from '../registro/registro';
import { oQueFalta } from './caso';
import { MODULO_SOLICITACOES, lerConfig, mudarConfig, termosGuardados, type TipoDeSolicitacao } from './dados';
import { ID_SLC } from './ids';
import { definirCargos } from './painel';

const cargo = (guild: Parameters<typeof definirCargos>[0], tipo: TipoDeSolicitacao) => ({
	id: tipo,
	nome: tipo === 'reembolso' ? 'Responsáveis por reembolsos' : 'Responsáveis por garantias',
	descricao: tipo === 'reembolso' ? 'Marcados quando um reembolso é aprovado ou precisa de análise. Veem a chave PIX.' : 'Marcados quando uma garantia é aprovada ou precisa de análise.',
	emoji: tipo === 'reembolso' ? ('dinheiro' as const) : ('escudo' as const),
	max: 10,
	vazio: 'quem atende o ticket',
	ids: lerConfig(guild.id)[tipo === 'reembolso' ? 'cargosReembolso' : 'cargosGarantia'],
	salvar: (ids: string[]) => definirCargos(guild, tipo, ids),
});

declararModulo({
	id: 'solicitacoes',
	nome: 'Reembolsos e garantias',
	emoji: 'escudo',
	ordem: 7,
	funcao: 'solicitacoes',
	abrir: ID_SLC.inicio,
	cargos: (guild) => [cargo(guild, 'reembolso'), cargo(guild, 'garantia')],
	canalDosLogs: {
		ler: (guildId) => lerConfig(guildId).canalId,
		salvar: (guild, id) => void mudarConfig(guild.id, (c) => void (c.canalId = id)),
	},
	logs: [
		{ id: 'analise', nome: 'Solicitação analisada', descricao: 'Ticket, cliente, produto, tipo, resultado, regra dos termos usada, responsável e status.', emoji: 'escudo' },
		{ id: 'status', nome: 'Solicitação atualizada', descricao: 'Quem assumiu, concluiu ou recusou, e quando o cliente escolheu como receber.', emoji: 'editar' },
		{ id: 'pix', nome: 'Chave PIX consultada', descricao: 'Quem abriu a chave de um reembolso. A chave nunca aparece.', emoji: 'olho' },
		{ id: 'termos', nome: 'Termos atualizados', descricao: 'Os termos do site mudaram, ou a equipe escreveu as regras dela.', emoji: 'regras' },
	],
	logsNaLista: { curto: 'Solicitações de reembolso e garantia', automatico: { nome: 'reembolsos-e-garantias', emoji: '🛡️', aceita: ['reembolsos', 'garantias', 'logs-reembolsos'], quemVe: 'administradores' } },
	alteracoes: [{ dados: MODULO_SOLICITACOES, campos: { ativo: 'Análise automática de reembolsos e garantias', pedirPix: 'Pedir a chave PIX sozinho', cargosReembolso: 'Responsáveis por reembolsos', cargosGarantia: 'Responsáveis por garantias', canalId: 'Canal das solicitações' } }],
	problemas(guild) {
		if (!lerConfig(guild.id).ativo) return [];
		const { site, falha } = termosGuardados(guild.id);
		return [...oQueFalta(guild.id).map((f) => `Falta ${f}.`), ...(falha && site ? [`Não consegui reler os termos do site (${falha.motivo}): uso a última leitura.`] : [])];
	},
});
