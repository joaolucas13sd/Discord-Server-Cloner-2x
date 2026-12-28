import type { Guild, GuildMember, PermissionsBitField } from 'discord.js';
import { podeUsar } from '../permissoes';
import { lerConfig } from './dados';

/**
 * Quem entrega e quem administra. Os entregadores são os cargos escolhidos na Central: atendem todos os produtos, sem mudar
 * ajustes nem dados de pagamento. Cada clique confere de novo.
 */

type Permissoes = Readonly<PermissionsBitField>;

/** Os cargos dos entregadores que ainda existem. */
export const cargosDosEntregadores = (guild: Guild): string[] => lerConfig(guild.id).entregadores.filter((id) => id !== guild.id && guild.roles.cache.has(id));
export const ehEntregador = (member: GuildMember): boolean => cargosDosEntregadores(member.guild).some((id) => member.roles.cache.has(id));
/** Muda os ajustes, vê todas as entregas e corrige as que deram errado. */
export const podeAdministrar = (member: GuildMember, permissoes?: Permissoes): boolean => podeUsar(member, 'entregues', permissoes);
