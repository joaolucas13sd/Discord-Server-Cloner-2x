import 'dotenv/config';
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import * as anuncio from './commands/anuncio';

const token = process.env.DISCORD_TOKEN;
if (!token) {
	console.error('Defina DISCORD_TOKEN no arquivo .env (veja .env.example).');
	process.exit(1);
}

// Comandos de barra não precisam de intents privilegiadas
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, (c) => {
	console.log(`✅ Bot online como ${c.user.tag} em ${c.guilds.cache.size} servidor(es).`);
});

client.on(Events.InteractionCreate, async (interaction) => {
	if (!interaction.inCachedGuild()) return;

	try {
		if (interaction.isChatInputCommand() && interaction.commandName === anuncio.data.name) {
			await anuncio.execute(interaction);
		} else if (interaction.isModalSubmit() && interaction.customId.startsWith(anuncio.PREFIX)) {
			await anuncio.handleModal(interaction);
		} else if (interaction.isButton() && interaction.customId.startsWith(anuncio.PREFIX)) {
			await anuncio.handleButton(interaction);
		}
	} catch (e) {
		console.error('Erro ao processar interação:', e);
		if (interaction.isRepliable()) {
			const content = '❌ Ocorreu um erro ao executar o comando.';
			if (interaction.deferred || interaction.replied) {
				await interaction.editReply(content).catch(() => {});
			} else {
				await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
			}
		}
	}
});

client.login(token);
