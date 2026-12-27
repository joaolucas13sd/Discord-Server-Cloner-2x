import type { Client } from 'discord.js';
import { listarSorteios } from '../armazenamento';
import { refazerPaineis } from '../auth/paineis';
import { atualizarMensagensDePedidos } from '../estoque/comando';
import { atualizarMensagem as atualizarLeilao, leiloesAcontecendo } from '../leilao/leiloeiro';
import { atualizarIconesDaDivulgacao } from '../loja/divulgacao';
import { atualizarMensagem } from '../sorteios/sorteador';
import { atualizarPaineisDeTicket } from '../tickets/paineis';

/**
 * Os ícones mudaram de cor (Tema da loja): atualiza as mensagens que o bot mantém nos canais, para
 * elas também ficarem com a cor nova: a divulgação, os painéis do Pedir estoque, dos tickets e da verificação e os sorteios e
 * leilões em andamento. Devolve quantas mensagens foram atualizadas.
 */
export async function atualizarMensagensComNovosIcones(client: Client<true>): Promise<number> {
	let feitas = 0;
	for (const guild of client.guilds.cache.values()) {
		if (await atualizarIconesDaDivulgacao(guild).catch(() => false)) feitas++;
		feitas += await atualizarMensagensDePedidos(guild).catch(() => 0);
		feitas += await atualizarPaineisDeTicket(guild).catch(() => 0);
		feitas += await refazerPaineis(guild).catch(() => 0);
		for (const s of listarSorteios(guild.id)) {
			if (s.status !== 'ativo' || !s.mensagemId) continue;
			await atualizarMensagem(s, guild).then(
				() => feitas++,
				() => {},
			);
		}
		for (const l of leiloesAcontecendo(guild.id)) if (l.mensagemId && (await atualizarLeilao(guild, l.id))) feitas++;
	}
	return feitas;
}
