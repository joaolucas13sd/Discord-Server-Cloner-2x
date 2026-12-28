import type { Guild } from 'discord.js';

/**
 * Quem mais quer saber das compras dos clientes, além do cargo 👑 Cliente: os avisos do site são lidos uma vez só
 * (cargo-rodada.ts) e repassados daqui antes de serem confirmados.
 */

export interface NovidadeDoCliente {
	pessoa: string;
	/** A compra de que o aviso fala; null = ele fala da conta (ligou ou desligou o Discord). */
	compra: { id: string; valor: number; /** null = não está aprovada agora. */ aprovada: number | null } | null;
	/** false = o site está contando todos os clientes de uma vez: quem comprou agora passa na frente. */
	pressa: boolean;
}
interface Ouvinte {
	/** Este servidor quer os avisos agora? */
	ligado: (guildId: string) => boolean;
	/** Guarda e volta na hora: não espere rede aqui. Lança se não conseguiu guardar. */
	novidade: (guild: Guild, n: NovidadeDoCliente) => void;
}
const ouvintes = new Set<Ouvinte>();
export function ouvirClientes(o: Ouvinte): () => void {
	ouvintes.add(o);
	return () => void ouvintes.delete(o);
}
export const temOuvinte = (guildId: string) => [...ouvintes].some((o) => o.ligado(guildId));
export function contarNovidade(guild: Guild, n: NovidadeDoCliente): void {
	for (const o of ouvintes) if (o.ligado(guild.id)) o.novidade(guild, n);
}
