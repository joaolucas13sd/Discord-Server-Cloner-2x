import { MessageFlags, REST, Routes, type APIApplication, type Interaction } from 'discord.js';
import * as agendamentos from './agendamentos/comando';
import * as anuncio from './anuncio/comando';
import * as boasVindas from './boas-vindas/comando';
import { icone } from './emojis';

/** Todos os comandos de barra do bot. */
const comandos = [anuncio, boasVindas, agendamentos];

/** "/anúncio, /boas_vindas e /mensagens_automáticas" */
export function nomesDosComandos() {
	const nomes = comandos.map((c) => `/${c.data.name}`);
	return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes.join('');
}

export const comandosJSON = () => comandos.map((c) => c.data.toJSON());

/**
 * Registra os comandos no Discord. Com GUILD_ID eles aparecem na hora naquele servidor;
 * sem ele, valem para todos os servidores do bot (pode levar alguns minutos).
 */
export async function registrarComandos(token: string, guildId = process.env.GUILD_ID?.trim()) {
	const rest = new REST().setToken(token);
	const app = (await rest.get(Routes.currentApplication())) as APIApplication;
	const rota = guildId ? Routes.applicationGuildCommands(app.id, guildId) : Routes.applicationCommands(app.id);
	await rest.put(rota, { body: comandosJSON() });
	return { app, onde: guildId ? `no servidor ${guildId}` : 'em todos os servidores' };
}

export async function tratarInteracao(i: Interaction) {
	if (!i.inCachedGuild()) return;
	try {
		if (i.isChatInputCommand()) {
			await comandos.find((c) => c.data.name === i.commandName)?.executar(i);
		} else if (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) {
			for (const c of comandos) if (await c.tratarComponente(i)) break;
		}
	} catch (e) {
		console.error('Erro ao processar interação:', e);
		if (!i.isRepliable()) return;
		const content = `${icone('aviso')} Algo deu errado. Tente de novo.`;
		await (i.deferred || i.replied
			? i.followUp({ content, flags: MessageFlags.Ephemeral })
			: i.reply({ content, flags: MessageFlags.Ephemeral })
		).catch(() => {});
	}
}
