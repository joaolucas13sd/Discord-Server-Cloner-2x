import type { Guild } from 'discord.js';
import { trocarIds } from '../backup/dados';
import { corDoTema } from '../emojis';
import { buscarCanal } from '../util/discord';
import { lojaDe, pontos, transacao } from './banco';
import { publicarLoja } from './loja';
import { abrirAtendimento } from './resgates';

/**
 * Depois de restaurar um backup, a Loja de Pontos acompanha o servidor (ela fica num arquivo próprio,
 * fora do que o backup guarda). No mesmo servidor, troco os canais e os cargos que foram recriados.
 * Num servidor novo, se eu não estou mais no antigo, a loja muda para cá com as recompensas e os
 * resgates. Os saldos são de cada pessoa e já valem em qualquer servidor.
 */
export async function levarLojaDePontos(guild: Guild, de: string, mapa: ReadonlyMap<string, string>): Promise<{ levou: boolean; publicou: boolean }> {
	const nada = { levou: false, publicou: false };
	const mesmo = de === guild.id;
	if (!pontos().lojas[de]) return nada;
	// O servidor antigo continua de pé (a loja é dele), ou aqui já tem uma loja montada: não mexo
	if (!mesmo && (guild.client.guilds.cache.has(de) || lojaDe(guild.id).recompensas.length)) return nada;

	const publicada = !!pontos().lojas[de].mensagem;
	const mudou = transacao((t) => {
		const antes = t.e.lojas[de];
		const loja = trocarIds(antes, mapa);
		if (mesmo && JSON.stringify(loja) === JSON.stringify(antes)) return t.descartar(), false;
		// A mensagem de lá não existe aqui: a loja é postada de novo
		if (!mesmo) {
			delete t.e.lojas[de];
			loja.mensagem = null;
		}
		t.e.lojas[guild.id] = loja;
		for (const x of Object.values(t.e.resgates)) {
			if (x.guildId !== de) continue;
			x.guildId = guild.id;
			if (x.entrega?.cargoId) x.entrega = { ...x.entrega, cargoId: mapa.get(x.entrega.cargoId) ?? x.entrega.cargoId };
		}
		for (const c of t.e.cargosTemporarios) {
			if (c.guildId !== de) continue;
			c.guildId = guild.id;
			c.cargoId = mapa.get(c.cargoId) ?? c.cargoId;
		}
		if (t.e.config.servidorPrincipal === de) t.e.config.servidorPrincipal = guild.id;
		t.auditar(guild.id, null, 'restaurou', mesmo ? 'troquei os canais e cargos recriados' : 'a loja veio do servidor antigo');
		return true;
	});

	// Os atendimentos dos resgates abertos sumiram com os canais: abro de novo
	for (const x of Object.values(pontos().resgates)) {
		if (x.guildId !== guild.id || x.status !== 'pendente' || !x.canalId) continue;
		if ((await buscarCanal(guild, x.canalId).catch(() => undefined)) !== null) continue;
		transacao((t) => {
			const y = t.e.resgates[x.id];
			y.canalId = null;
			y.mensagemId = null;
			y.privado = null;
		});
		await abrirAtendimento(guild, x.id, lojaDe(guild.id).cor ?? corDoTema()).catch(() => null);
	}
	const publicou = mudou && publicada ? (await publicarLoja(guild).catch(() => ({ ok: false }))).ok : false;
	return { levou: mudou, publicou };
}
