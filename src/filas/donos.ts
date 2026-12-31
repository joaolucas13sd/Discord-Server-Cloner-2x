import type { Client, Guild } from 'discord.js';
import { buscarFicha } from '../clientes/api';
import { integracaoAqui } from '../clientes/dados';
import { ouvirClientes } from '../clientes/ouvintes';
import { repetir } from '../util/acompanhar';
import { esperaDaTentativa, servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { bancoDa } from './banco';
import { arrumar } from './canais';
import { darDono, ligadosACompra, semDono, type Prova } from './pedidos';
import { registrar } from './registros';
import { FILAS } from './todas';

/**
 * Quem comprou sem o Discord conectado: o canal da entrega é criado só com a equipe, e o cliente entra quando o site conta quem
 * ele é. Aqui estão os outros jeitos de saber, sempre com uma prova: o ticket em que ele confirmou o e-mail da compra (ou foi
 * reconhecido pela conta do site) e o aviso do site de que ele conectou o Discord. Nunca um número de pedido digitado.
 */

const abertas = () => FILAS.filter((f) => !bancoDa(f).problema());

/** Dá a esta pessoa os pedidos dela que ainda esperam o cliente, e abre os canais. Os que já têm dono ficam como estão. Devolve os que ligou. */
export async function ligarPedidos(guild: Guild, pessoa: string, compras: Iterable<string>, prova: Prova): Promise<string[]> {
	const ids = new Set(compras);
	const ligados = abertas().flatMap((f) => semDono(f, guild.id).filter((id) => ids.has(id)).flatMap((id) => darDono(f, guild.id, id, pessoa, prova) ?? []));
	for (const p of ligados) void registrar(guild, 'status', p, { titulo: 'Achei o cliente deste pedido', linhas: [['Como', prova === 'email' ? 'ele confirmou o e-mail da compra num ticket' : 'pela conta do site ligada ao Discord dele']] });
	await Promise.all(ligados.map((p) => arrumar(p.fila, guild, p.id)));
	return ligados.map((p) => p.id);
}

/** O canal em que esta compra está sendo entregue a esta pessoa. */
export const canalDaEntrega = (guildId: string, pedido: string, pessoa: string): string | null =>
	abertas().flatMap((f) => ligadosACompra(f, guildId, pedido)).find((p) => p.pessoa === pessoa && p.canal && p.acesso === 'tem')?.canal ?? null;

// ---------- O cliente conectou o Discord no site ----------

const POR_VOLTA = 5;
const MAX_VEZES = 6;
/** Quem acabou de conectar, quantas vezes já perguntei as compras dele e quando pergunto de novo. */
const conferir = new Map<string, { guild: string; pessoa: string; vezes: number; proxima: number }>();
const esperaCliente = (guildId: string) => abertas().some((f) => semDono(f, guildId).length);

/** Pergunta ao site as compras de quem conectou o Discord agora: uma delas pode estar na fila sem cliente. */
export async function conferirQuemConectou(client: Client<true>): Promise<void> {
	for (const [chave, x] of [...conferir].filter(([, x]) => x.proxima <= Date.now()).slice(0, POR_VOLTA)) {
		conferir.delete(chave);
		const guild = servidorPronto(client, x.guild);
		if (!guild || !integracaoAqui(x.guild) || !esperaCliente(x.guild)) continue;
		try {
			const { cliente, pedidos } = await buscarFicha(guild, x.pessoa, { fresco: true });
			if (cliente) await ligarPedidos(guild, x.pessoa, pedidos.map((p) => p.id), 'site');
		} catch {
			// A API já contou a falha dela nos registros
			const vezes = x.vezes + 1;
			if (vezes < MAX_VEZES) conferir.set(chave, { ...x, vezes, proxima: Date.now() + esperaDaTentativa(vezes) });
		}
	}
}

let largar: (() => void) | null = null;
let relogio: NodeJS.Timeout | undefined;
/** `outros`: mais um jeito de achar o cliente, conferido enquanto houver um pedido sem ele. */
export function iniciarDonos(client: Client<true>, outros: (guild: Guild) => Promise<void>): Promise<void> {
	pararDonos();
	largar = ouvirClientes({
		ligado: esperaCliente,
		novidade: (guild, { pessoa, compra }) => {
			// Uma compra que o site diz que é dela, ou a conta que ela conectou: aí as compras vêm depois
			if (compra) void ligarPedidos(guild, pessoa, [compra.id], 'site').catch((e) => console.error('Filas de entrega:', explicarErro(e)));
			else conferir.set(`${guild.id}:${pessoa}`, { guild: guild.id, pessoa, vezes: 0, proxima: 0 });
		},
	});
	const volta = async () => {
		await conferirQuemConectou(client);
		for (const { id } of client.guilds.cache.values()) {
			const guild = servidorPronto(client, id);
			if (guild && esperaCliente(id)) await outros(guild);
		}
	};
	relogio = repetir('Clientes das filas', volta, 15_000);
	relogio.unref();
	return volta();
}
export function pararDonos(): void {
	largar?.();
	largar = null;
	clearInterval(relogio);
	relogio = undefined;
	conferir.clear();
}
