import type { Client } from 'discord.js';
import { listarSorteios } from '../armazenamento';
import { atualizarMensagensDePedidos } from '../estoque/comando';
import { atualizarIconesDaDivulgacao } from '../loja/divulgacao';
import { atualizarMensagem } from '../sorteios/sorteador';

/**
 * Os ícones mudaram de cor (Tema da loja): atualiza as mensagens que o bot mantém nos canais, para
 * elas também ficarem com a cor nova: a divulgação, os painéis do Pedir estoque e os sorteios em
 * andamento. Devolve quantas mensagens foram atualizadas.
 */
export async function atualizarMensagensComNovosIcones(client: Client<true>): Promise<number> {
	let feitas = 0;
	for (const guild of client.guilds.cache.values()) {
		if (await atualizarIconesDaDivulgacao(guild).catch(() => false)) feitas++;
		feitas += await atualizarMensagensDePedidos(guild).catch(() => 0);
		for (const s of listarSorteios(guild.id)) {
			if (s.status !== 'ativo' || !s.mensagemId) continue;
			await atualizarMensagem(s, guild).then(
				() => feitas++,
				() => {},
			);
		}
	}
	return feitas;
}
