import type { Guild, GuildMember, PermissionsBitField } from 'discord.js';
import { cargosDosEntregadores as cargosDaCentral } from '../entregues/equipe';
import { cargosDaFuncao, cargosDeAdmin, podeUsar } from '../permissoes';
import { lerConfig } from './dados';
import type { Fila } from './fila';

/** Quem é de cada fila: os entregadores (os cargos escolhidos no painel dela e os da Central de entregas) e quem cuida dela (a função com o nome da fila e os administradores). */

/** Os cargos escolhidos no painel desta fila que ainda existem. */
export const cargosDosEntregadores = (f: Fila, guild: Guild): string[] => lerConfig(f, guild.id).entregadores.filter((id) => id !== guild.id && guild.roles.cache.has(id));

/** Todos os que entregam nesta fila: os dela e os da Central de entregas, que atendem qualquer produto. */
export const todosOsEntregadores = (f: Fila, guild: Guild): string[] => [...new Set([...cargosDosEntregadores(f, guild), ...cargosDaCentral(guild)])];

/** Os cargos que veem todos os canais da fila, sempre na mesma ordem. */
export const cargosQueVeem = (f: Fila, guild: Guild): string[] =>
	[...new Set([...cargosDeAdmin(guild.id), ...cargosDaFuncao(guild.id, f.id).filter((id) => id !== guild.id), ...todosOsEntregadores(f, guild)])].filter((id) => guild.roles.cache.has(id)).sort();

type Permissoes = Readonly<PermissionsBitField>;
/** Muda os ajustes, e reabre ou cria de novo o que já terminou. */
export const podeCuidar = (f: Fila, member: GuildMember, permissoes?: Permissoes): boolean => podeUsar(member, f.id, permissoes);
/** Atende os pedidos: muda a situação, notifica o cliente e vê a fila. */
export const podeEntregar = (f: Fila, member: GuildMember, permissoes?: Permissoes): boolean => podeCuidar(f, member, permissoes) || todosOsEntregadores(f, member.guild).some((id) => member.roles.cache.has(id));
