import type { Client } from 'discord.js';
import { repetir, tarefa } from '../util/acompanhar';
import { explicarErro } from '../util/validacao';
import { abrir, fechar } from './banco';
import { cuidarDasMensagens, esquecerEsperas } from './registro';

/** Liga o registro das mensagens permanentes: a primeira volta copia o que já está nos canais, e as outras conferem o que mudou. */

const PRIMEIRA = 90_000;
const A_CADA = 6 * 60 * 60_000;
let relogios: NodeJS.Timeout[] = [];

async function volta(client: Client<true>) {
	for (const guild of client.guilds.cache.values()) await cuidarDasMensagens(guild).catch((e: unknown) => console.warn(`Mensagens permanentes de "${guild.name}": ${explicarErro(e)}`));
}

export function iniciarPermanentes(client: Client<true>) {
	pararPermanentes();
	abrir();
	relogios = [setTimeout(tarefa('Primeira cópia das mensagens permanentes', () => volta(client)), PRIMEIRA), repetir('Mensagens permanentes', () => volta(client), A_CADA)];
	for (const r of relogios) r.unref();
}
export function pararPermanentes() {
	for (const r of relogios) clearTimeout(r);
	relogios = [];
	esquecerEsperas();
	fechar();
}
