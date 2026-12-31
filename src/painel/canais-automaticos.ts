import { ChannelType, OverwriteType, PermissionFlagsBits as P, type CategoryChannel, type Guild, type GuildBasedChannel, type GuildMember, type OverwriteData, type PermissionsBitField } from 'discord.js';
import { cargosDaFuncao, cargosDeAdmin, cargosDeSuporte, ehAdministrador } from '../permissoes';
import type { CanalAutomatico } from '../registro/registro';
import { TIPOS_DE_CANAL } from '../util/ui';

/**
 * Configurações → Canais → Criação automática: acha no servidor os canais que servem para o que
 * ainda não foi escolhido e cria os que faltam. Que nomes servem e quem vê o canal, cada módulo declara.
 */

/** "⚙️ • logs-saídas" → "logssaidas": sem emoji, acento, separador nem letras enfeitadas. */
export const nomeSimples = (nome: string) =>
	nome
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

const TIPOS: readonly ChannelType[] = TIPOS_DE_CANAL;

/** @everyone vê esse canal? */
export const visivelParaTodos = (guild: Guild, canal: GuildBasedChannel) => !!canal.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel);

/** Um canal que já existe e serve pelo nome. Entre dois iguais, prefere o que só a equipe vê (quando é um canal da equipe). */
export function canalQueServe(guild: Guild, a: CanalAutomatico): GuildBasedChannel | null {
	const candidatos = [...guild.channels.cache.values()].filter((c) => TIPOS.includes(c.type));
	for (const nome of [a.nome, ...(a.aceita ?? [])]) {
		const iguais = candidatos.filter((c) => nomeSimples(c.name) === nomeSimples(nome));
		if (iguais.length) return iguais.find((c) => a.quemVe === 'todos' || !visivelParaTodos(guild, c)) ?? iguais[0];
	}
	return null;
}

export const nomeDoCanalNovo = (a: CanalAutomatico) => `${a.emoji}・${a.nome}`;

const MEXER = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.EmbedLinks, P.AttachFiles, P.AddReactions];

function permissoesDe({ quemVe, funcao }: Pick<CanalAutomatico, 'quemVe' | 'funcao'>, member: GuildMember, permissoes: Readonly<PermissionsBitField>): OverwriteData[] {
	const guild = member.guild;
	const eu = guild.members.me!;
	// O Discord recusa o canal inteiro se eu tentar mexer numa permissão que não tenho
	const tenho = (lista: bigint[]) => lista.filter((x) => eu.permissions.has(x));
	const meu: OverwriteData = { id: eu.id, allow: tenho(MEXER), type: OverwriteType.Member };
	const todos = guild.roles.everyone.id;
	if (quemVe === 'todos') return [{ id: todos, deny: tenho([P.SendMessages]), type: OverwriteType.Role }, meu];
	const cargos = new Set([...cargosDeAdmin(guild.id), ...(quemVe === 'equipe' ? cargosDeSuporte(guild.id) : [])].filter((id) => id !== todos && guild.roles.cache.has(id)));
	const soLeem = (funcao ? cargosDaFuncao(guild.id, funcao) : []).filter((id) => id !== todos && !cargos.has(id) && guild.roles.cache.has(id));
	return [
		{ id: todos, deny: tenho([P.ViewChannel]), type: OverwriteType.Role },
		meu,
		...[...cargos].map((id): OverwriteData => ({ id, allow: tenho([P.ViewChannel, P.SendMessages, P.ReadMessageHistory]), type: OverwriteType.Role })),
		...soLeem.map((id): OverwriteData => ({ id, allow: tenho([P.ViewChannel, P.ReadMessageHistory]), type: OverwriteType.Role })),
		// Quem não é administrador deixaria de ver o canal que acabou de criar
		...(member.id === eu.id || ehAdministrador(member, permissoes) ? [] : [{ id: member.id, allow: tenho([P.ViewChannel, P.SendMessages, P.ReadMessageHistory]), type: OverwriteType.Member }]),
	];
}

const CATEGORIAS = { equipe: '⚙️・logs', todos: '🛒・loja' } as const;

async function categoriaPara(a: CanalAutomatico, member: GuildMember, permissoes: Readonly<PermissionsBitField>, reason: string): Promise<CategoryChannel> {
	const guild = member.guild;
	const name = CATEGORIAS[a.quemVe === 'todos' ? 'todos' : 'equipe'];
	const existente = guild.channels.cache.find((c): c is CategoryChannel => c.type === ChannelType.GuildCategory && nomeSimples(c.name) === nomeSimples(name));
	if (existente) return existente;
	return guild.channels.create({
		name,
		type: ChannelType.GuildCategory,
		permissionOverwrites: a.quemVe === 'todos' ? [] : permissoesDe({ quemVe: 'administradores' }, member, permissoes),
		reason,
	});
}

/** Cria o canal, já com as permissões certas (elas valem mais que as da categoria). */
export async function criarCanal(a: CanalAutomatico, member: GuildMember, permissoes: Readonly<PermissionsBitField>, reason = `Criação automática: por ${member.user.username}`): Promise<GuildBasedChannel> {
	const categoria = await categoriaPara(a, member, permissoes, reason);
	return member.guild.channels.create({
		name: nomeDoCanalNovo(a),
		type: ChannelType.GuildText,
		parent: categoria.id,
		permissionOverwrites: permissoesDe(a, member, permissoes),
		reason,
	});
}
