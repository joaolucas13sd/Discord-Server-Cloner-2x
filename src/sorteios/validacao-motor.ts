import type { Client, Guild } from 'discord.js';
import { repetir } from '../util/acompanhar';
import { servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { abrir, copiarDoDia, fechar, problema, um } from './banco';
import { avisosDe, avisosNaHora, doSorteio, entregasNaHora, servidoresComValidacao, vencerPrazos } from './validacao';
import { rodadaDoCanal } from './validacao-canal';
import { procurarPerdidas } from './validacao-dm';
import { resolver } from './validacao-entrega';

/** O relógio da validação: prazos, DMs, entregas aprovadas e cartões. Tudo está no banco: um reinício continua de onde parou. */

const MINUTO = 60_000;
const A_CADA = 20_000;

/** As DMs e as entregas que faltam. A entrega vem primeiro: é ela que diz ao ganhador como o prêmio chega. */
async function andar(guild: Guild): Promise<void> {
	const doAviso = avisosNaHora(guild.id).map((n) => um<{ validacao: number }>('SELECT validacao FROM avisos WHERE n = ?', n)!.validacao);
	for (const id of new Set([...entregasNaHora(guild.id).map((v) => v.id), ...doAviso])) await resolver(guild, id);
}

/** Os ganhadores que acabaram de sair: o pedido vai na hora, sem esperar o relógio. */
export async function validarAgora(guild: Guild, sorteio: string): Promise<void> {
	for (const { id } of doSorteio(guild.id, sorteio)) if (avisosDe(id).length) await resolver(guild, id);
	await rodadaDoCanal(guild);
}

let andando: Promise<void> | null = null;
/** Duas rodadas nunca andam juntas, e uma parte com erro não para as outras. */
export const rodadaDaValidacao = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		if (problema()) return;
		for (const id of servidoresComValidacao()) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			for (const parte of [() => vencerPrazos(guild), () => andar(guild), () => rodadaDoCanal(guild)]) {
				try {
					await parte();
				} catch (e) {
					console.error(`🎁 Validação de ganhadores: ${explicarErro(e)}`);
				}
			}
		}
	})().finally(() => void (andando = null)));

let relogios: NodeJS.Timeout[] = [];
export function iniciarValidacao(client: Client<true>) {
	pararValidacao();
	if (!abrir()) console.error(`❌ Validação de ganhadores: não consegui abrir o banco (${problema()}). Nenhum prêmio sai até ele voltar; o resto do bot funciona.`);
	relogios = [repetir('Validação de ganhadores', () => rodadaDaValidacao(client), A_CADA), repetir('Validação de ganhadores: banco', () => ((problema() && !abrir()) || copiarDoDia()), 60 * MINUTO)];
	void (async () => {
		if (!problema()) for (const id of servidoresComValidacao()) {
			const guild = servidorPronto(client, id);
			if (guild) await procurarPerdidas(guild);
		}
		await rodadaDaValidacao(client);
	})().catch((e) => console.error(`🎁 Validação de ganhadores: ${explicarErro(e)}`));
}
export function pararValidacao() {
	for (const r of relogios) clearInterval(r);
	relogios = [];
	fechar();
}
