import type { Guild, User } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from './registrar';

/** Quem tenta de novo o que não pode usar aparece uma vez por minuto nos registros. */
const negados = new Map<string, number>();

export function registrarNegado(i: { user: User; guild: Guild; channelId: string | null }, oQue: string) {
	const chave = `${i.guild.id}:${i.user.id}`;
	if (Date.now() - (negados.get(chave) ?? 0) < 60_000) return;
	if (negados.size > 500) negados.clear();
	negados.set(chave, Date.now());
	void registrarEvento(i.guild, 'comandos.negado', { cor: COR_DO_LOG.atencao, pessoa: i.user, linhas: [['Tentou usar', oQue], ['Canal', i.channelId ? `<#${i.channelId}>` : null]] });
}
