import 'dotenv/config';
import { Client, Events, GatewayCloseCodes, GatewayIntentBits, Options } from 'discord.js';
import { aoEntrarMembro, retomarExclusoes } from './boas-vindas/evento';
import { registrarComandos, tratarInteracao } from './comandos';
import { estado } from './estado';

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
	console.error('Defina DISCORD_TOKEN no arquivo .env (veja .env.example).');
	process.exit(1);
}

const ehIntentNaoPermitida = (e: unknown) => e instanceof Error && /disallowed intents/i.test(e.message);

/** Cliente ligado agora (para desligar direito quando a hospedagem reiniciar o bot). */
let clienteAtual: Client | undefined;

/**
 * Liga o bot. As boas-vindas precisam da intent "Server Members" (Developer Portal → Bot).
 * Se ela não estiver ativada, o bot liga sem ela e o /anúncio continua funcionando.
 */
async function iniciar(comMembros: boolean): Promise<void> {
	estado.intentMembros = comMembros;
	const intents = [GatewayIntentBits.Guilds];
	if (comMembros) intents.push(GatewayIntentBits.GuildMembers);
	const client = new Client({
		intents,
		// Guarda na memória só o que o bot usa: cabe em hospedagens com pouca RAM (ex.: 100 MB)
		makeCache: Options.cacheWithLimits({
			...Options.DefaultMakeCacheSettings,
			MessageManager: 0,
			ReactionManager: 0,
			PresenceManager: 0,
			VoiceStateManager: 0,
			GuildMemberManager: { maxSize: 200, keepOverLimit: (m) => m.id === m.client.user.id },
			UserManager: { maxSize: 200, keepOverLimit: (u) => u.id === u.client.user.id },
		}),
	});
	clienteAtual = client;

	let reiniciando = false;
	const ligarSemMembros = async () => {
		if (!comMembros || reiniciando) return;
		reiniciando = true;
		console.warn(
			'⚠️  A intent "Server Members" não está ativada, então as boas-vindas não vão funcionar.\n' +
				'   Ative em https://discord.com/developers/applications → seu aplicativo → Bot → Server Members Intent.\n' +
				'   Ligando sem ela por enquanto...',
		);
		await client.destroy();
		await iniciar(false);
	};
	client.on(Events.ShardDisconnect, (evento) => {
		if (evento.code === GatewayCloseCodes.DisallowedIntents) void ligarSemMembros();
	});

	client.once(Events.ClientReady, async (c) => {
		console.log(`✅ Bot online como ${c.user.tag} em ${c.guilds.cache.size} servidor(es).`);
		retomarExclusoes(c);
		try {
			const { onde } = await registrarComandos(token!);
			console.log(`✅ Comandos /anúncio e /boas_vindas registrados ${onde}.`);
		} catch (e) {
			console.error('Erro ao registrar os comandos:', e);
		}
	});
	client.on(Events.InteractionCreate, tratarInteracao);
	client.on(Events.GuildMemberAdd, aoEntrarMembro);
	client.on(Events.Error, (e) => console.error('Erro no cliente do Discord:', e));

	try {
		await client.login(token);
	} catch (e) {
		if (comMembros && ehIntentNaoPermitida(e)) return ligarSemMembros();
		throw e;
	}
}

// A hospedagem manda SIGTERM ao reiniciar ou desligar: fecha a conexão com o Discord direitinho
for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
	process.once(sinal, async () => {
		console.log('Desligando o bot...');
		await clienteAtual?.destroy().catch(() => {});
		process.exit(0);
	});
}
process.on('unhandledRejection', (e) => console.error('Erro não tratado:', e));
process.on('uncaughtException', (e) => {
	// Sai com erro para a hospedagem religar o bot do zero
	console.error('Erro inesperado, o bot vai reiniciar:', e);
	process.exit(1);
});

iniciar(true).catch((e) => {
	console.error('Não consegui ligar o bot:', e instanceof Error ? e.message : e);
	if (e instanceof Error && /token/i.test(e.message)) {
		console.error('Confira o DISCORD_TOKEN no arquivo .env (Developer Portal → Bot → Reset Token).');
	}
	process.exit(1);
});
