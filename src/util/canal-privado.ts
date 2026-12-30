import { DiscordAPIError, OverwriteType, PermissionFlagsBits, RESTJSONErrorCodes, Routes, type Guild, type GuildChannel, type OverwriteResolvable } from 'discord.js';
import { explicarErro } from './validacao';

/** Um canal privado para um atendimento (um ticket, a entrega de um pedido): quem vê, quem escreve, em que categoria fica e como trocar o nome. */

const P = PermissionFlagsBits;
export const DO_CLIENTE = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks, P.AddReactions, P.UseExternalEmojis];
export const DA_EQUIPE = [...DO_CLIENTE, P.ManageMessages];
const DO_BOT = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks, P.ManageChannels, P.ManageMessages];

/** O Discord recusa o canal inteiro se eu tentar dar (ou tirar) uma permissão que não tenho. */
const queEuTenho = (guild: Guild, lista: readonly bigint[]) => lista.filter((x) => guild.members.me!.permissions.has(x));

/** Só o bot, os cargos e as pessoas daqui veem o canal. */
export const permissoesPrivadas = (guild: Guild, { pessoas = [], cargos }: { pessoas?: readonly string[]; cargos: readonly string[] }): OverwriteResolvable[] => [
	{ id: guild.roles.everyone.id, deny: [P.ViewChannel], type: OverwriteType.Role },
	{ id: guild.members.me!.id, allow: queEuTenho(guild, DO_BOT), type: OverwriteType.Member },
	...pessoas.map((id) => ({ id, allow: queEuTenho(guild, DO_CLIENTE), type: OverwriteType.Member })),
	...cargos.map((id) => ({ id, allow: queEuTenho(guild, DA_EQUIPE), type: OverwriteType.Role })),
];

const nomeDaPermissao = (bit: bigint) => (Object.keys(P) as (keyof typeof P)[]).find((k) => P[k] === bit)!;

type ComPermissoes = Pick<GuildChannel, 'guild' | 'permissionOverwrites'>;
/** Uma pessoa (ou um cargo) passa a ter estas permissões num canal que já existe. */
export async function darAcesso(canal: ComPermissoes, id: string, tipo: OverwriteType, permissoes: readonly bigint[], motivo: string): Promise<void> {
	const allow = Object.fromEntries(queEuTenho(canal.guild, permissoes).map((x) => [nomeDaPermissao(x), true]));
	await canal.permissionOverwrites.edit(id, allow, { reason: motivo, type: tipo });
}

/** A pessoa que tem acesso continua vendo o canal, mas não escreve mais nele. */
export async function soLer(canal: ComPermissoes, id: string, motivo: string): Promise<void> {
	await canal.permissionOverwrites.edit(id, { SendMessages: false, AddReactions: false }, { reason: motivo, type: OverwriteType.Member });
}

/** Tira o que o canal tinha para essa pessoa (ou cargo). Se não tinha nada, não é erro. */
export async function tirarAcesso(canal: ComPermissoes, id: string, motivo: string): Promise<void> {
	try {
		await canal.permissionOverwrites.delete(id, motivo);
	} catch (e) {
		if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownPermissionOverwrite)) throw e;
	}
}

/**
 * Os cargos de `quer` passam a ver o canal, e saem os que eu coloquei antes (`meus`) e não estão mais na lista. Quem entrou
 * de outro jeito fica como está. Devolve a nova lista dos meus, ou null se nada mudou.
 */
export async function acertarCargos(canal: ComPermissoes & Pick<GuildChannel, 'permissionsFor'>, quer: readonly string[], meus: readonly string[], permissoes: readonly bigint[], motivo: string): Promise<string[] | null> {
	const novos = quer.filter((id) => !canal.permissionsFor(id)?.has(P.ViewChannel));
	const sairam = meus.filter((id) => !quer.includes(id));
	if (!novos.length && !sairam.length) return null;
	for (const id of novos) await darAcesso(canal, id, OverwriteType.Role, permissoes, motivo);
	for (const id of sairam) await tirarAcesso(canal, id, motivo);
	return [...new Set([...meus.filter((id) => !sairam.includes(id)), ...novos])];
}

/**
 * Leva o canal para outra categoria, sem mexer em quem o vê. O `setParent` do discord.js manda também o nome (vazio), e por
 * isso fica preso junto, até 10 minutos, quando o Discord está segurando uma troca de nome deste canal.
 */
export async function moverCanal(canal: Pick<GuildChannel, 'id' | 'client' | 'parentId'>, categoriaId: string, motivo: string): Promise<void> {
	await canal.client.rest.patch(Routes.channel(canal.id), { body: { parent_id: categoriaId, lock_permissions: false }, reason: motivo });
	// O aviso do Discord chega um instante depois, e quem conta as vagas da categoria precisa saber já
	canal.parentId = categoriaId;
}

/**
 * Troca o nome do canal. O Discord só deixa 2 vezes a cada 10 minutos: não espero a vez ('demorou' = muda
 * assim que liberar). Qualquer outro texto é o motivo de não ter dado.
 */
export function renomearCanal(canal: { setName(nome: string, motivo?: string): Promise<unknown> }, nome: string, motivo: string, espera = 6000): Promise<'ok' | 'demorou' | string> {
	return Promise.race([
		canal.setName(nome, motivo).then(
			() => 'ok' as const,
			(e) => explicarErro(e),
		),
		new Promise<'demorou'>((r) => setTimeout(() => r('demorou'), espera).unref()),
	]);
}
