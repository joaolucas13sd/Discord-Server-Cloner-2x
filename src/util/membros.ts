import { DiscordAPIError, RESTJSONErrorCodes, type Client, type Guild, type GuildMember, type MessageCreateOptions, type User } from 'discord.js';
import { insistir, umaVezSo } from './discord';
import { explicarErro } from './validacao';

/**
 * Procurar uma pessoa sem confundir "ela saiu" com "o Discord não respondeu agora". Quem decide
 * algo sem volta (tirar do sorteio, passar o leilão para o próximo, devolver pontos, esquecer um
 * cargo temporário) só pode decidir quando o Discord respondeu de verdade.
 */

/** O Discord respondeu que essa pessoa não existe ou não está no servidor. */
const NAO_EXISTE = new Set<number | string>([RESTJSONErrorCodes.UnknownMember, RESTJSONErrorCodes.UnknownUser, RESTJSONErrorCodes.InvalidFormBodyOrContentType]);

/** O erro quer dizer que a pessoa não está aqui (e não uma falha de rede ou do Discord)? */
export const naoExiste = (e: unknown): boolean => e instanceof DiscordAPIError && NAO_EXISTE.has(e.code);

/** O membro, ou null se ele não está mais no servidor. Lança quando o Discord não respondeu. */
export async function buscarMembro(guild: Guild, userId: string): Promise<GuildMember | null> {
	try {
		return (await guild.members.fetch(userId)) ?? null;
	} catch (e) {
		if (naoExiste(e)) return null;
		throw e;
	}
}

/** A conta, ou null se ela não existe mais. Lança quando o Discord não respondeu. */
export async function buscarUsuario(client: Client, userId: string): Promise<User | null> {
	try {
		return (await client.users.fetch(userId)) ?? null;
	} catch (e) {
		if (naoExiste(e)) return null;
		throw e;
	}
}

const SEM_DM = new Set<number | string>([RESTJSONErrorCodes.CannotSendMessagesToThisUser, RESTJSONErrorCodes.CannotSendMessagesToThisUserDueToHavingNoMutualGuilds, RESTJSONErrorCodes.UnknownUser]);
/** A pessoa não recebe DMs do bot (fechou a DM, bloqueou, saiu do servidor ou a conta não existe): não adianta tentar de novo. */
export const naoRecebeDm = (e: unknown): boolean =>
	e instanceof DiscordAPIError && SEM_DM.has(e.code);

/**
 * Manda uma mensagem na DM de alguém:
 * - 'ok': chegou;
 * - 'fechada': a pessoa não recebe DMs do bot (repetir não adianta);
 * - 'falhou': o Discord não respondeu ou recusou (não dá para dizer que a DM está fechada).
 */
export async function mandarNaDm(client: Client, userId: string, mensagem: MessageCreateOptions, vezes = 1): Promise<'ok' | 'fechada' | 'falhou'> {
	const pronta = { ...mensagem, ...umaVezSo() };
	try {
		const usuario = await insistir(() => buscarUsuario(client, userId), vezes);
		if (!usuario) return 'fechada';
		await insistir(() => usuario.send(pronta), vezes);
		return 'ok';
	} catch (e) {
		if (naoRecebeDm(e)) return 'fechada';
		console.warn('Não consegui mandar uma DM:', explicarErro(e));
		return 'falhou';
	}
}
