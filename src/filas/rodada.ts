import type { Client, Guild, GuildMember, PartialGuildMember } from 'discord.js';
import { repetir } from '../util/acompanhar';
import { servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { bancoDa } from './banco';
import { contarACentral } from './central';
import { arrumar, conferirCanais, guardar } from './canais';
import { lerConfig, servidoresLigados } from './dados';
import type { Fila } from './fila';
import { atualizarCanais, mudarPresenca, paraArrumar, paraGuardar, paraRegistrar, servidoresComPedidos } from './pedidos';
import { rodadaDoQuadro } from './quadro';
import { lerDoSite, mandarAvisos } from './site';
import { paraCadaFila } from './todas';

/**
 * O relógio de cada fila: lê os pedidos do site, acerta os canais, arquiva os que terminaram e conta as mudanças ao site. Tudo
 * está no banco: depois de um reinício, a primeira volta acha os canais que já existem e continua de onde parou. Uma fila lenta
 * ou parada não segura a outra.
 */

const A_CADA = 15_000;
const HORA = 60 * 60_000;
const vivas = paraCadaFila(() => ({ relogios: [] as NodeJS.Timeout[], rodando: false }));

const cuidarDe = (f: Fila, guild: Guild, ids: string[], fazer: (f: Fila, guild: Guild, id: string) => Promise<void>) => Promise.all(ids.map((id) => fazer(f, guild, id)));

export async function rodadaDaFila(f: Fila, client: Client<true>): Promise<void> {
	const viva = vivas[f.id];
	if (viva.rodando || bancoDa(f).problema()) return;
	viva.rodando = true;
	try {
		// Desligar a fila só para de ler pedidos novos: os que já entraram continuam até o fim
		for (const id of new Set([...servidoresLigados(f), ...servidoresComPedidos(f)])) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			const partes = [
				// A mesma busca traz os pedidos das outras filas ligadas: quem chega primeiro faz, e a outra só espera
				() => (lerConfig(f, id).ativo ? lerDoSite(f, guild) : undefined),
				() => conferirCanais(f, guild),
				() => cuidarDe(f, guild, paraArrumar(f, id).map((p) => p.id), arrumar),
				() => rodadaDoQuadro(f, guild),
				() => cuidarDe(f, guild, paraGuardar(f, id).map((p) => p.id), guardar),
				() => cuidarDe(f, guild, paraRegistrar(f, id).map((p) => p.id), contarACentral),
				() => mandarAvisos(f, guild),
			];
			// Uma parte com erro não para as outras
			for (const parte of partes) {
				try {
					await parte();
				} catch (e) {
					console.error(`${f.nome}: ${explicarErro(e)}`);
				}
			}
		}
	} finally {
		viva.rodando = false;
	}
}

/** Um cliente com pedido na fila entrou no servidor (ou saiu dele): libero o canal, ou conto à equipe que ele não está. */
async function aoMudarPresenca(f: Fila, membro: GuildMember | PartialGuildMember, entrou: boolean): Promise<void> {
	if (bancoDa(f).problema()) return;
	await cuidarDe(f, membro.guild, mudarPresenca(f, membro.guild.id, membro.id, entrou), arrumar);
}
export const aoEntrarNaFila = (f: Fila, membro: GuildMember) => aoMudarPresenca(f, membro, true);
export const aoSairDaFila = (f: Fila, membro: GuildMember | PartialGuildMember) => aoMudarPresenca(f, membro, false);

export function iniciarFila(f: Fila, client: Client<true>) {
	pararFila(f);
	const { abrir, problema, copiarDoDia } = bancoDa(f);
	if (abrir()) for (const id of servidoresComPedidos(f)) atualizarCanais(f, id);
	else console.error(`❌ ${f.nome}: não consegui abrir o banco (${problema()}). Os pedidos esperam no site; o resto do bot funciona.`);
	vivas[f.id].relogios = [
		repetir(f.nome, () => rodadaDaFila(f, client), A_CADA),
		repetir(`${f.nome}: banco`, () => (problema() && !abrir() ? undefined : copiarDoDia()), HORA),
	];
	void rodadaDaFila(f, client);
}

export function pararFila(f: Fila) {
	const viva = vivas[f.id];
	for (const r of viva.relogios) clearInterval(r);
	viva.relogios = [];
	bancoDa(f).fechar();
}
