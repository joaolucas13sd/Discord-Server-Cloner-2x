import type { Guild } from 'discord.js';
import { icone } from '../emojis';
import { cargosDoTipo, estaAcimaDe, permissoesPerigosas, salvarCargosDoTipo, type TipoCargo } from '../permissoes';
import type { QuemMuda } from '../registro/registro';

/** Os cargos da equipe e o de quem entra: conferir e guardar a escolha. */

/** Quantos cargos dá para escolher de cada tipo. */
export const MAX_CARGOS_POR_TIPO = 10;

export const NOMES_DOS_CARGOS: Record<TipoCargo, string> = {
	admin: 'Cargos de Administrador',
	suporte: 'Cargos de Suporte',
	membro: 'Cargos de Membro',
};

const EFEITO: Record<TipoCargo, string> = {
	admin: 'Quem tem um deles usa todas as funções do bot (menos a Proteção).',
	suporte: 'Quem tem um deles atende os tickets, e a IA aprende com as respostas.',
	membro: 'Quem entrar a partir de agora recebe.',
};

/** Guarda os cargos de um tipo, todos de uma vez (vazio tira todos). */
export function definirCargosDaEquipe(guild: Guild, tipo: TipoCargo, ids: string[], quem: QuemMuda): string {
	const antes = cargosDoTipo(guild.id, tipo);
	// Só os novos são conferidos: os que já estavam foram escolhidos por quem podia
	for (const id of ids.filter((x) => !antes.includes(x))) {
		const cargo = guild.roles.cache.get(id);
		if (!cargo) return `${icone('aviso')} Não achei um dos cargos. Tente de novo.`;
		if (cargo.managed) return `${icone('aviso')} ${cargo} é de um bot ou integração e não pode ser usado aqui.`;
		if (!estaAcimaDe(quem.member, cargo)) return `${icone('aviso')} Você só pode escolher cargos abaixo do seu cargo mais alto.`;
		const perigosas = tipo === 'membro' ? permissoesPerigosas(cargo) : [];
		if (perigosas.length) return `${icone('aviso')} ${cargo} tem permissões de moderação (${perigosas.join(', ')}). Escolha um cargo comum para dar a quem entra.`;
	}
	salvarCargosDoTipo(guild.id, tipo, ids);
	if (tipo === 'admin') console.log(`Cargos de Administrador de "${guild.name}" agora: ${ids.map((id) => `@${guild.roles.cache.get(id)?.name}`).join(', ') || 'nenhum'} (por ${quem.member.user.tag}).`);
	if (!ids.length) return `${icone('lixeira')} ${NOMES_DOS_CARGOS[tipo]}: nenhum.`;
	return `${icone('sucesso')} ${NOMES_DOS_CARGOS[tipo]}: ${ids.map((id) => `<@&${id}>`).join(' ')}. ${EFEITO[tipo]}`;
}
