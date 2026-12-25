import type { Client } from 'discord.js';
import { servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { mandarAvisos, registrarVencidas } from './avisos';
import { postarFila } from './canal';
import { servidoresComStreamings } from './dados';
import { lerDoSite } from './site';
import { repetir } from '../util/acompanhar';

/** O relógio das assinaturas. Tudo está no disco com data: depois de um reinício, a primeira volta continua de onde parou. */

const A_CADA = 20_000;
let relogio: NodeJS.Timeout | undefined;
let rodando = false;

export async function rodadaDosStreamings(client: Client<true>): Promise<void> {
	if (rodando) return;
	rodando = true;
	try {
		for (const id of servidoresComStreamings()) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			// Primeiro as compras: quem acabou de renovar não recebe aviso. Uma parte com erro não para as outras
			for (const parte of [() => lerDoSite(guild), () => registrarVencidas(guild), () => mandarAvisos(client, guild), () => postarFila(guild)]) {
				try {
					await parte();
				} catch (e) {
					console.error(`Streamings: ${explicarErro(e)}`);
				}
			}
		}
	} finally {
		rodando = false;
	}
}

export function iniciarStreamings(client: Client<true>) {
	pararStreamings();
	relogio = repetir('Streamings', () => rodadaDosStreamings(client), A_CADA);
	void rodadaDosStreamings(client);
}
export function pararStreamings() {
	clearInterval(relogio);
	relogio = undefined;
}
