import { GatewayCloseCodes, Status, type Client } from 'discord.js';

/**
 * A conexão com o Discord. O discord.js volta sozinho quando a internet ou o Discord caem, mas desiste em
 * alguns casos (o token trocado com o bot ligado, por exemplo) e, se a reconexão ficar presa, o processo
 * continua vivo com o bot desligado, sem ninguém perceber. Quem recomeça do zero, nos dois casos, é o index.ts.
 */

const MOTIVOS: Partial<Record<number, string>> = {
	[GatewayCloseCodes.AuthenticationFailed]: 'o token não vale mais (foi trocado no Developer Portal?)',
	[GatewayCloseCodes.InvalidShard]: 'a divisão em partes (shards) está errada',
	[GatewayCloseCodes.ShardingRequired]: 'o bot está em servidores demais para uma conexão só',
	[GatewayCloseCodes.InvalidAPIVersion]: 'esta versão do discord.js ficou velha demais para o Discord',
	[GatewayCloseCodes.InvalidIntents]: 'o Discord não reconheceu as intents pedidas',
	[GatewayCloseCodes.DisallowedIntents]: 'faltam intents privilegiadas no Developer Portal',
};

/** Por que o Discord fechou a conexão de vez, para o console. */
export const motivoDoFim = (codigo: number): string => `${MOTIVOS[codigo] ?? 'motivo desconhecido'} (código ${codigo})`;

/** O bot está recebendo os eventos do Discord agora? */
export const conectado = (client: Client): boolean => client.isReady() && client.ws.shards.size > 0 && client.ws.shards.every((s) => s.status === Status.Ready);

/**
 * Confere a conexão de tempos em tempos e chama `aoPerder` depois de muitas conferências seguidas sem ela.
 * Conta as conferências, e não o relógio: um computador que dormiu e acordou não parece uma queda longa.
 * Devolve como parar de olhar.
 */
export function vigiarConexao(client: Client, aoPerder: (minutos: number) => void, { cada = 30_000, limite = 10 * 60_000 } = {}): () => void {
	let sem = 0;
	const relogio = setInterval(() => {
		if (conectado(client)) {
			sem = 0;
			return;
		}
		sem++;
		if (sem * cada < limite) return;
		clearInterval(relogio);
		aoPerder(Math.round((sem * cada) / 60_000));
	}, cada);
	return () => clearInterval(relogio);
}
