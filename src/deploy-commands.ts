import 'dotenv/config';
import { comandosJSON, registrarComandos } from './comandos';

/** Registra os comandos sem ligar o bot. O bot também faz isso sozinho toda vez que liga. */
const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
	console.error('Defina DISCORD_TOKEN no arquivo .env (veja .env.example).');
	process.exit(1);
}

registrarComandos(token)
	.then(({ app, onde }) => {
		console.log(`✅ ${comandosJSON().length} comando(s) do bot "${app.name}" registrados ${onde}.`);
	})
	.catch((e) => {
		console.error('Erro ao registrar comandos:', e);
		process.exit(1);
	});
