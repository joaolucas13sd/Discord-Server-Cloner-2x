import type { Client, Guild, GuildMember, PartialGuildMember } from 'discord.js';
import { repetir } from '../util/acompanhar';
import { servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { abrirBanco, copiarDoDia, fecharBanco, problemaDoBanco } from './banco';
import { arrumar, conferirCanais, guardar } from './canais';
import { lerConfig, servidoresComNitro } from './dados';
import { atualizarCanais, mudarPresenca, paraArrumar, paraGuardar, servidoresComPedidos } from './pedidos';
import { lerDoSite, mandarAvisos } from './site';

/**
 * O relógio da fila: lê os pedidos do site, acerta os canais, arquiva os que terminaram e conta as mudanças ao site. Tudo
 * está no banco: depois de um reinício, a primeira volta acha os canais que já existem e continua de onde parou.
 */

const A_CADA = 15_000;
const HORA = 60 * 60_000;
let relogios: NodeJS.Timeout[] = [];
let rodando = false;

const cuidarDe = (guild: Guild, ids: string[], fazer: (guild: Guild, id: string) => Promise<void>) => Promise.all(ids.map((id) => fazer(guild, id)));

export async function rodadaDaFila(client: Client<true>): Promise<void> {
	if (rodando || problemaDoBanco()) return;
	rodando = true;
	try {
		// Desligar a fila só para de ler pedidos novos: os que já entraram continuam até o fim
		for (const id of new Set([...servidoresComNitro(), ...servidoresComPedidos()])) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			const partes = [
				() => (lerConfig(id).ativo ? lerDoSite(guild) : undefined),
				() => conferirCanais(guild),
				() => cuidarDe(guild, paraArrumar(id).map((p) => p.id), arrumar),
				() => cuidarDe(guild, paraGuardar(id).map((p) => p.id), guardar),
				() => mandarAvisos(guild),
			];
			// Uma parte com erro não para as outras
			for (const parte of partes) {
				try {
					await parte();
				} catch (e) {
					console.error(`Fila de Nitro: ${explicarErro(e)}`);
				}
			}
		}
	} finally {
		rodando = false;
	}
}

/** Um cliente com pedido na fila entrou no servidor (ou saiu dele): libero o canal, ou conto à equipe que ele não está. */
async function aoMudarPresenca(membro: GuildMember | PartialGuildMember, entrou: boolean): Promise<void> {
	if (problemaDoBanco()) return;
	await cuidarDe(membro.guild, mudarPresenca(membro.guild.id, membro.id, entrou), arrumar);
}
export const aoEntrarNaFila = (membro: GuildMember) => aoMudarPresenca(membro, true);
export const aoSairDaFila = (membro: GuildMember | PartialGuildMember) => aoMudarPresenca(membro, false);

export function iniciarFilaDeNitro(client: Client<true>) {
	pararFilaDeNitro();
	if (abrirBanco()) for (const id of servidoresComPedidos()) atualizarCanais(id);
	else console.error(`❌ Fila de Nitro: não consegui abrir o banco (${problemaDoBanco()}). Os pedidos esperam no site; o resto do bot funciona.`);
	relogios = [
		repetir('Fila de Nitro', () => rodadaDaFila(client), A_CADA),
		repetir('Fila de Nitro: banco', () => (problemaDoBanco() && !abrirBanco() ? undefined : copiarDoDia()), HORA),
	];
	void rodadaDaFila(client);
}

export function pararFilaDeNitro() {
	for (const r of relogios) clearInterval(r);
	relogios = [];
	fecharBanco();
}
