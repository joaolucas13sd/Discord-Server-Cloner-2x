import type { Guild, GuildMember, PermissionsBitField } from 'discord.js';
import { cargosDaFuncao, cargosDeAdmin, podeUsar } from '../permissoes';
import { lerConfig } from './dados';

/** Quem é da fila: os entregadores (os cargos escolhidos no painel) e quem cuida dela (a função "nitro" e os administradores). */

/** Os cargos dos entregadores que ainda existem. */
export const cargosDosEntregadores = (guild: Guild): string[] => lerConfig(guild.id).entregadores.filter((id) => id !== guild.id && guild.roles.cache.has(id));

/** Os cargos que veem todos os canais da fila, sempre na mesma ordem. */
export const cargosQueVeem = (guild: Guild): string[] =>
	[...new Set([...cargosDeAdmin(guild.id), ...cargosDaFuncao(guild.id, 'nitro').filter((id) => id !== guild.id), ...cargosDosEntregadores(guild)])].filter((id) => guild.roles.cache.has(id)).sort();

type Permissoes = Readonly<PermissionsBitField>;
/** Muda os ajustes, e reabre ou cria de novo o que já terminou. */
export const podeCuidar = (member: GuildMember, permissoes?: Permissoes): boolean => podeUsar(member, 'nitro', permissoes);
/** Atende os pedidos: muda a situação, notifica o cliente e vê a fila. */
export const podeEntregar = (member: GuildMember, permissoes?: Permissoes): boolean => podeCuidar(member, permissoes) || cargosDosEntregadores(member.guild).some((id) => member.roles.cache.has(id));
