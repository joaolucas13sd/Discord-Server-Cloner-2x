import { DiscordAPIError, RESTJSONErrorCodes, Routes, type APIBan, type Client, type Guild } from 'discord.js';
import { servidorPronto } from '../../util/discord';
import { plural, segundos } from '../../util/texto';
import { trecho } from '../../util/ui';
import { explicarErro } from '../../util/validacao';
import { problemaDoBanco } from '../banco';
import { avisarResponsaveis, nomeDoPrincipal, registrar } from './comum';
import { acertarBanidas, anotarBanida, banidasDesde, contarBanidas, esquecerBanida, lerReserva, mudarReserva, passarBanidas, principais } from './dados';
import { aoAutorizar, aoPerderOConvite } from './motor';

/**
 * Quem foi banido do servidor principal não recebe o convite do reserva, mesmo que tenha autorizado antes. A exceção é o
 * ataque mais comum: quem invade um servidor bane todo mundo, e é justamente aí que os clientes precisam do convite.
 * Quando muita gente que autorizou é banida de uma vez, ninguém dessa leva perde o convite, e a equipe decide.
 */

export const EM_MASSA = { quantas: 5, janela: 10 * 60_000 };
const POR_PAGINA = 1000;

const acompanho = (guildId: string) => !problemaDoBanco() && principais().includes(guildId);

/** O Discord avisou que alguém foi banido de um servidor principal. */
export async function aoBanir(client: Client<true>, guildId: string, pessoa: string, agora = Date.now()): Promise<void> {
	if (acompanho(guildId) && anotarBanida(guildId, pessoa, 'banida', agora)) await separar(client, guildId, [pessoa], agora);
}
/** Foi desbanida: a autorização dela volta a valer. */
export function aoDesbanir(guildId: string, pessoa: string): void {
	if (acompanho(guildId) && esquecerBanida(guildId, pessoa)) aoAutorizar(guildId, pessoa);
}

/** Tira da fila quem acabou de ser banido, ou reconhece um banimento em massa. */
async function separar(client: Client<true>, principal: string, novas: readonly string[], agora: number): Promise<void> {
	const desde = agora - EM_MASSA.janela;
	const { n, avisadas } = banidasDesde(principal, desde);
	if (n < EM_MASSA.quantas) return novas.forEach((id) => aoPerderOConvite(client, principal, id));
	for (const id of passarBanidas(principal, ['banida'], 'em_massa', desde)) aoAutorizar(principal, id);
	if (avisadas) return;
	registrar(client, principal, 'incidente', { titulo: 'Muita gente banida de uma vez no servidor principal', certo: false, detalhe: `${plural(n, 'pessoa que autorizou o convite foi banida', 'pessoas que autorizaram o convite foram banidas')} em poucos minutos: continuam na migração até a equipe decidir` });
	await avisarResponsaveis(client, principal, 'Muita gente banida de uma vez', [
		`Em poucos minutos, ${plural(n, 'pessoa que autorizou o convite foi banida', 'pessoas que autorizaram o convite foram banidas')} de **${trecho(nomeDoPrincipal(client, principal), 80)}**. É o que acontece quando alguém invade um servidor.`,
		'Por isso elas **continuam na migração**, e recebem o convite do servidor reserva se ela começar.',
		'Se foram vocês que baniram, abra **Pessoas → Banidas do principal** e toque em **Deixar sem convite**.',
	]);
}

/** A equipe decidiu por todas de uma vez. */
export function decidirBanidas(client: Client<true>, principal: string, liberar: boolean): void {
	if (liberar) for (const id of passarBanidas(principal, ['banida', 'mantida'], 'liberada')) aoAutorizar(principal, id);
	else for (const id of passarBanidas(principal, ['banida', 'em_massa', 'liberada'], 'mantida')) aoPerderOConvite(client, principal, id);
}

/** Só os IDs: não guardo o nome nem o motivo de ninguém. */
async function banidosNoDiscord(guild: Guild): Promise<Set<string>> {
	const ids = new Set<string>();
	for (let depois = '0'; ; ) {
		const pagina = (await guild.client.rest.get(Routes.guildBans(guild.id), { query: new URLSearchParams({ limit: String(POR_PAGINA), after: depois }) })) as APIBan[];
		for (const { user } of pagina) ids.add(user.id);
		const ultimo = pagina.at(-1)?.user.id;
		if (!ultimo || ultimo === depois || pagina.length < POR_PAGINA) return ids;
		depois = ultimo;
	}
}

/** Lê a lista inteira: os avisos do Discord se perdem enquanto estou desligado. Devolve por que não deu (null = deu). */
async function lerLista(client: Client<true>, guild: Guild): Promise<string | null> {
	const inicio = Date.now();
	let banidos;
	try {
		banidos = await banidosNoDiscord(guild);
	} catch (e) {
		return e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.MissingPermissions ? 'preciso da permissão Banir membros no servidor principal' : explicarErro(e);
	}
	// Na primeira vez são os banimentos antigos: não há ataque nenhum acontecendo
	const primeira = lerReserva(guild.id).banidosEm === null;
	const { novas, livres } = acertarBanidas(guild.id, banidos, primeira ? null : inicio, inicio);
	mudarReserva(guild.id, (c) => (c.banidosEm = inicio));
	for (const id of livres) aoAutorizar(guild.id, id);
	if (primeira) novas.forEach((id) => aoPerderOConvite(client, guild.id, id));
	else if (novas.length) await separar(client, guild.id, novas, inicio);
	return null;
}

/** Para a conferência do servidor reserva. `ler`: pergunta ao Discord antes de responder. */
export async function conferirBanidas(client: Client<true>, principal: string, ler: boolean): Promise<{ certo: boolean; detalhe: string }> {
	const guild = servidorPronto(client, principal);
	const falha = ler && guild ? await lerLista(client, guild) : null;
	const { banidosEm } = lerReserva(principal);
	const { sem, com, emMassa } = contarBanidas(principal);
	const lista = [
		...(sem ? [`${plural(sem, 'pessoa que autorizou foi banida do principal e fica', 'pessoas que autorizaram foram banidas do principal e ficam')} sem o convite`] : []),
		...(com ? [`${plural(com, 'banida continua', 'banidas continuam')} na migração${emMassa ? ': foi muita gente de uma vez. Decida em **Pessoas → Banidas do principal**' : ', como a equipe escolheu'}`] : []),
	].join('; ');
	if (falha) return { certo: false, detalhe: `não consegui ler a lista do principal: ${falha}. ${banidosEm ? `Uso a que li em <t:${segundos(banidosEm)}:f>` : 'Quem foi banido de lá antes pode receber o convite'}${lista ? `. ${lista}` : ''}` };
	if (banidosEm === null) return { certo: false, detalhe: guild ? 'ainda não li a lista do principal: toque em **Conferir**' : 'nunca li a lista do principal: quem foi banido de lá pode receber o convite' };
	return { certo: !emMassa, detalhe: lista || 'ninguém que autorizou foi banido do principal' };
}
