import type { Guild, TextChannel } from 'discord.js';
import { icone } from '../emojis';
import { canalDaEntrega, ligarPedidos } from '../filas/donos';
import type { Prova } from '../filas/pedidos';
import { ticketDoCanal, verTickets } from '../tickets/dados';
import { linkDoCanal, mandar } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { botaoLink, container, linha, painel, texto } from '../util/ui';
import { verAndamento } from './dados';

/** Abre para o cliente do ticket os canais de entrega destas compras, que são dele, e leva ele até lá. Nunca lança. */
export async function abrirEntregas(guild: Guild, canalId: string, compras: string[], prova: Prova): Promise<void> {
	const t = ticketDoCanal(guild.id, canalId);
	if (!t || !compras.length) return;
	try {
		const ligados = await ligarPedidos(guild, t.donoId, compras, prova);
		const canais = ligados.flatMap((id) => canalDaEntrega(guild.id, id, t.donoId) ?? []).slice(0, 5);
		const ticket = guild.channels.cache.get(canalId) as TextChannel | undefined;
		if (!canais.length || !ticket) return;
		await mandar(ticket, {
			...painel(
				container([
					texto(`### ${icone('entrega')} ${canais.length === 1 ? 'O canal da sua entrega está pronto' : 'Os canais das suas entregas estão prontos'}\n<@${t.donoId}>, a equipe entrega ${canais.length === 1 ? 'o seu pedido' : 'os seus pedidos'} em ${canais.map((c) => `<#${c}>`).join(', ')}. Continue por lá.`),
					linha(...canais.map((c, n) => botaoLink(canais.length === 1 ? 'Ir para a entrega' : `Ir para a entrega ${n + 1}`, linkDoCanal(guild.id, c), icone('seta_direita')))),
				]),
			),
			allowedMentions: { parse: [], users: [t.donoId] },
		});
	} catch (e) {
		console.error('Sistema de Compras: não levei o cliente ao canal da entrega:', explicarErro(e));
	}
}

/**
 * As compras que o ticket mostra são do cliente: ele confirmou o e-mail delas, ou o site reconheceu o Discord dele. Se uma está
 * numa fila de entrega sem cliente, ele passa a ver o canal dela.
 */
export async function ligarDoTicket(guild: Guild, canalId: string): Promise<void> {
	const a = verAndamento(guild.id, canalId);
	if (a) await abrirEntregas(guild, canalId, a.compras.map((c) => c.pedido), a.peloDiscord ? 'site' : 'email');
}

/** Os tickets abertos: o pedido pode ter chegado à fila depois que o cliente se identificou. */
export async function ligarDosTickets(guild: Guild): Promise<void> {
	for (const canalId of Object.keys(verTickets(guild.id)?.abertos ?? {})) await ligarDoTicket(guild, canalId);
}
