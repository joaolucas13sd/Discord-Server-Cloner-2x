import { PermissionsBitField, type Client, type GuildMember } from 'discord.js';
import { ehDonoDoBot, podeUsar } from '../../permissoes';
import { lerReserva } from './dados';

/**
 * Quem pode o quê na migração de um servidor. É conferido de novo a cada clique, com o que o Discord diz naquela hora, e
 * funciona mesmo sem o servidor principal: pelo servidor reserva ou pela DM.
 */

/** Um servidor que acabou de mudar de dono pode ter sido tomado: por uns dias, quem manda continua sendo quem mandava. */
export const ESPERA_DO_DONO_NOVO = 3 * 24 * 60 * 60_000;

/**
 * 1: quem usa o Auth no servidor principal. Vê tudo, confere a estrutura e faz simulações.
 * 2: as pessoas escolhidas pelo dono. Também começam, pausam, cancelam e preparam o servidor reserva.
 * 3: o dono do servidor principal e o dono do bot. Também escolhem o servidor reserva, as pessoas e a recuperação automática.
 */
export type Nivel = 0 | 1 | 2 | 3;

/** O dono do servidor principal e, se ele mudou há pouco, até quando o anterior continua mandando. */
export function donoDe(client: Client, principal: string, agora = Date.now()): { id: string | null; novo: { id: string; ate: number } | null } {
	const { visto } = lerReserva(principal);
	const atual = client.guilds.cache.get(principal)?.ownerId ?? visto?.donoId ?? null;
	if (!visto || !atual) return { id: atual, novo: null };
	// Ainda não anotei a troca: conta a partir de agora
	if (atual !== visto.donoId) return { id: visto.donoId, novo: { id: atual, ate: agora + ESPERA_DO_DONO_NOVO } };
	const ate = visto.desde + ESPERA_DO_DONO_NOVO;
	return visto.antes && agora < ate ? { id: visto.antes, novo: { id: atual, ate } } : { id: atual, novo: null };
}

/** `member`: a pessoa no servidor de onde ela clicou (null = na DM). */
export async function nivelDe(client: Client<true>, principal: string, pessoa: string, member: GuildMember | null, permissoes?: Readonly<PermissionsBitField>): Promise<Nivel> {
	if (donoDe(client, principal).id === pessoa || (await ehDonoDoBot(client, pessoa))) return 3;
	if (lerReserva(principal).responsaveis.includes(pessoa)) return 2;
	return member?.guild.id === principal && podeUsar(member, 'auth', permissoes) ? 1 : 0;
}

/** Quem recebe os avisos e comanda sem o servidor principal. */
export function responsaveisDe(client: Client, principal: string): string[] {
	const { id, novo } = donoDe(client, principal);
	return [...new Set([id, novo?.id, ...lerReserva(principal).responsaveis].filter((x): x is string => !!x))];
}
