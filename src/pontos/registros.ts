import type { Client } from 'discord.js';
import { COR_DO_LOG, type Registro, escrito, registrarEvento } from '../logs/registrar';
import { observarAcoes, pontos, type AcaoDeAuditoria } from './banco';

/** O que a equipe faz nos Kiro Points já fica na lista de auditoria; aqui, cada ação nova também vai para os registros. */

export const NOMES_DAS_ACOES: Record<string, string> = {
	ligou: 'ligou os pontos',
	desligou: 'desligou os pontos',
	config: 'mudou a configuração',
	textos: 'mudou os textos',
	canal: 'escolheu o canal da loja',
	canal_resgates: 'escolheu o canal dos resgates',
	suporte: 'mudou quem atende os resgates',
	publicou: 'publicou a loja',
	tirou: 'tirou a loja do canal',
	recompensa_criada: 'criou uma recompensa',
	recompensa_editada: 'editou uma recompensa',
	recompensa_excluida: 'excluiu uma recompensa',
	recompensa_ativada: 'ativou uma recompensa',
	recompensa_desativada: 'desativou uma recompensa',
	recompensa_modo: 'mudou o modo de uma recompensa',
	recompensa_entrega: 'mudou a entrega de uma recompensa',
	recompensa_codigos: 'mudou os códigos de uma recompensa',
	recompensa_roleta: 'mudou os prêmios da roleta',
	recompensa_regras: 'mudou as regras de uma recompensa',
	exemplos: 'criou as recompensas de exemplo',
	ajuste: 'ajustou pontos',
	resgate_aprovado: 'aprovou um resgate',
	resgate_recusado: 'recusou um resgate',
	resgate_entregue: 'marcou um resgate como entregue',
	site: 'mudou a API de vínculos',
	consulta_pedido: 'consultou um pedido',
	correcao_automatica: 'corrigiu saldos pelo extrato',
	restaurou: 'restaurou a loja com o backup do servidor',
};

/** O evento declarado de cada ação. O que não está aqui é configuração. */
const eventoDa = (acao: string) => {
	if (acao === 'ajuste') return 'ajuste';
	if (acao === 'consulta_pedido') return 'consulta';
	if (acao.startsWith('resgate_')) return 'resgate';
	return acao.startsWith('recompensa_') || acao === 'exemplos' ? 'recompensas' : 'config';
};

function registrarAcao(client: Client<true>, a: AcaoDeAuditoria) {
	// O que vale para todos os servidores aparece no principal
	const guild = client.guilds.cache.get(a.guildId ?? pontos().config.servidorPrincipal ?? '');
	if (!guild) return;
	const evento = eventoDa(a.acao);
	const resgate = evento === 'resgate' ? pontos().resgates[a.detalhes.split(' ')[0]] : undefined;
	const linhas: Registro['linhas'] = [['O que fez', NOMES_DAS_ACOES[a.acao] ?? a.acao], ['Cliente', resgate && `<@${resgate.userId}>`], ['Detalhes', escrito(a.detalhes)]];
	void registrarEvento(guild, `pontos.${evento}`, { cor: a.acao === 'resgate_recusado' || a.acao === 'recompensa_excluida' ? COR_DO_LOG.ruim : COR_DO_LOG.neutro, por: a.por, linhas });
}

export const iniciarRegistrosDosPontos = (client: Client<true>) => observarAcoes((lista) => lista.forEach((a) => registrarAcao(client, a)));
export const pararRegistrosDosPontos = () => observarAcoes(null);
