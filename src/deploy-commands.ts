import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import * as anuncio from './commands/anuncio';

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
	console.error('Defina DISCORD_TOKEN e CLIENT_ID no arquivo .env (veja .env.example).');
	process.exit(1);
}

const commands = [anuncio.data.toJSON()];
const rest = new REST().setToken(DISCORD_TOKEN);

(async () => {
	// Com GUILD_ID o comando aparece na hora naquele servidor; sem ele, é registrado globalmente
	const route = GUILD_ID
		? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
		: Routes.applicationCommands(CLIENT_ID);

	await rest.put(route, { body: commands });
	console.log(
		`✅ ${commands.length} comando(s) registrado(s) ${GUILD_ID ? `no servidor ${GUILD_ID}` : 'globalmente'}.`,
	);
})().catch((e) => {
	console.error('Erro ao registrar comandos:', e);
	process.exit(1);
});
