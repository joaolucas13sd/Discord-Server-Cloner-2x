// Primeiro de tudo: reinicia o processo com as opções que gastam menos memória (veja o arquivo)
import './memoria-inicial';
import 'dotenv/config';
import {
	ApplicationFlags,
	Client,
	DiscordjsErrorCodes,
	Events,
	GatewayCloseCodes,
	GatewayIntentBits,
	Options,
	Partials,
	REST,
	Routes,
	type APIApplication,
	type ClientEvents,
} from 'discord.js';
import { salvarPendencias } from './armazenamento';
import { aoCriarConvite, carregarConvitesDeTodos } from './automacoes/convites';
import { aoMensagemFeedback } from './automacoes/feedbacks';
import { aoBanir, aoDesbanir } from './auth/migracao/banidos';
import { rodadaDaVigia } from './auth/migracao/vigia';
import { refazerPaineis } from './auth/paineis';
import { aoMudarServidor } from './backup/monitor';
import { aoEntrarNoServidor } from './backup/painel';
import { nomesDosComandos, registrarComandos, tratarInteracao } from './comandos';
import { motivoDoFim, vigiarConexao } from './conexao';
import { aoMudarVoz, entrarNasCalls } from './customizar/call';
import { desligarDireito } from './desligar';
import { aoTrocarACorDosIcones, iconesProntos, sincronizarIcones } from './emojis';
import { tirarLinhasBrancas } from './tema/linha-branca';
import { atualizarMensagensComNovosIcones } from './tema/mensagens';
import { aoApagarSaques } from './afiliados/saques-canal';
import { aoApagarValidacoes } from './sorteios/validacao-canal';
import { aoMensagemNaDm } from './sorteios/validacao-dm';
import { aoApagarCanal, aoApagarMensagens } from './filas/canais';
import { aoEscreverNaFila } from './filas/cliques';
import { declararInventario, inventario } from './olho/inventario';
import { capturarConsole, observarRede } from './olho/sinais';
import { estado } from './estado';
import { atualizarModeloDosPedidos } from './estoque/comando';
import { acompanhaSaidas, aoAtualizar, aoEntrar, aoSair, carregarMembrosDeTodos } from './membros/eventos';
import { aoRegistroDeAuditoria } from './protecao/antiraid';
import { aoEditarMensagem, aoMensagemModeracao } from './protecao/moderacao';
import { aoMensagemKiro } from './kiro/mencao';
import { mandarAlteracoes } from './logs/alteracoes';
import { COR_DO_LOG, registrarEvento } from './logs/registrar';
import { carregarRegistro } from './registro/registro';
import { religar } from './religar';
import { desligarServicos, ligarServicos } from './servicos';
import { aoApagarCanalDosTickets, aoMensagemTickets } from './tickets/eventos';
import { aoMandarMensagem, aoMudarMensagem, aoSumirCanal, aoSumirMensagens } from './permanentes/registro';
import { emArea } from './util/acompanhar';
import { cifrarSegredosAntigos } from './util/segredos';
import { nomeDoFuso } from './util/tempo';

// Antes de tudo: o Olho de Deus já percebe um erro que aconteça enquanto o bot liga
capturarConsole();
observarRede();
// As dependências de cada módulo: um arquivo com erro aparece já aqui, e não quando alguém abre o painel
carregarRegistro();
// Chaves que uma versão antiga guardou em texto puro
const cifradas = cifrarSegredosAntigos();
if (cifradas) console.log(`🔐 ${cifradas} chave(s) guardada(s) no painel agora ficam cifradas.`);
// Tema da loja: quando os ícones mudam de cor, as mensagens que o bot mantém ganham a cor nova
aoTrocarACorDosIcones(async () => {
	if (!clienteAtual?.isReady()) return;
	const feitas = await atualizarMensagensComNovosIcones(clienteAtual);
	if (feitas) console.log(`🎨 ${feitas} mensagem(ns) atualizada(s) com a cor nova dos ícones.`);
});

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
	console.error('Defina DISCORD_TOKEN no arquivo .env (veja .env.example).');
	process.exit(1);
}

const ehIntentNaoPermitida = (e: unknown) => e instanceof Error && /disallowed intents/i.test(e.message);
const ehTokenInvalido = (e: unknown) => e instanceof Error && (e as { code?: unknown }).code === DiscordjsErrorCodes.TokenInvalid;
const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : e);

/** As intents privilegiadas (Developer Portal → Bot) que o bot vai usar. */
interface Privilegiadas {
	/** Server Members Intent: boas-vindas, Cargo de Membro, entradas e saídas, Invite Tracker e Enviar DM. */
	membros: boolean;
	/** Message Content Intent: a IA dos tickets e das dúvidas, anti-invite, self-bot e alertas de feedback negativo. */
	conteudo: boolean;
}

/**
 * Pergunta ao Discord quais intents privilegiadas estão ativadas no aplicativo. Assim o bot
 * liga só com elas, em vez de ser recusado. Se não der para saber, tenta com as duas.
 */
async function intentsAtivadas(): Promise<Privilegiadas> {
	try {
		const app = (await new REST({ timeout: 10_000, retries: 1 }).setToken(token!).get(Routes.currentApplication())) as APIApplication;
		const flags = app.flags ?? 0;
		const tem = (...bits: number[]) => bits.some((b) => (flags & b) !== 0);
		return {
			membros: tem(ApplicationFlags.GatewayGuildMembers, ApplicationFlags.GatewayGuildMembersLimited),
			conteudo: tem(ApplicationFlags.GatewayMessageContent, ApplicationFlags.GatewayMessageContentLimited),
		};
	} catch {
		// Sem resposta agora, ou token inválido (o login logo abaixo explica melhor)
		return { membros: true, conteudo: true };
	}
}

function avisarIntents(p: Privilegiadas) {
	const faltam = [!p.membros && 'Server Members Intent', !p.conteudo && 'Message Content Intent'].filter(Boolean);
	if (!faltam.length) return;
	console.warn(
		`⚠️  Falta ativar ${faltam.join(' e ')} em https://discord.com/developers/applications → seu aplicativo → Bot.\n` +
			(p.membros ? '' : '   Sem Server Members: boas-vindas, Cargo de Membro, entradas/saídas, Invite Tracker e Enviar DM ficam parados.\n') +
			(p.conteudo ? '' : '   Sem Message Content: anti-invite, self-bot e alertas de feedback negativo ficam parados.\n') +
			'   O resto funciona normalmente. Depois de ativar, reinicie o bot.',
	);
}

/** Cliente ligado agora (para desligar direito quando a hospedagem reiniciar o bot). */
let clienteAtual: Client | undefined;

/** Salva o que estava pendente e recomeça do zero. Se não der, sai com erro para a hospedagem religar. */
function recomecar(): never {
	try {
		salvarPendencias();
	} catch (e) {
		console.error('Não consegui salvar antes de reiniciar:', mensagemDe(e));
	}
	religar();
	process.exit(1);
}

/** O bot não conseguiu entrar no Discord: sem um token que valha, tentar de novo não adianta. */
function naoLigou(e: unknown): never {
	console.error('Não consegui ligar o bot:', mensagemDe(e));
	if (ehTokenInvalido(e)) {
		console.error('Confira o DISCORD_TOKEN no arquivo .env (Developer Portal → Bot → Reset Token).');
		process.exit(1);
	}
	// Discord ou internet fora do ar: tento de novo daqui a pouco, em vez de ficar desligado
	recomecar();
}

/** Ouve um evento do Discord. Um erro em quem ouve vai para o console, sem derrubar o bot nem os outros ouvintes. */
function ouvir<E extends keyof ClientEvents>(client: Client, evento: E, oQue: string, fazer: (...dados: ClientEvents[E]) => unknown) {
	inventario.eventos.add(evento);
	client.on(evento, (...dados) =>
		emArea({ tipo: 'evento', area: `Evento do Discord: ${evento}` }, async () => {
			try {
				await fazer(...dados);
			} catch (e) {
				console.error(`Erro ${oQue}:`, e);
			}
		}),
	);
}

async function iniciar(p: Privilegiadas): Promise<void> {
	estado.intentMembros = p.membros;
	estado.intentConteudo = p.conteudo;
	const intents = [
		GatewayIntentBits.Guilds,
		// Lista de emojis do servidor sempre atualizada (para usar :nome: nos anúncios)
		GatewayIntentBits.GuildExpressions,
		// Mensagens novas: monitor de feedbacks, moderação, tickets e canais de dúvidas
		GatewayIntentBits.GuildMessages,
		// Mensagens na DM do bot: o print de quem ganhou um sorteio
		GatewayIntentBits.DirectMessages,
		// Convites criados: Invite Tracker
		GatewayIntentBits.GuildInvites,
		// Registro de auditoria: Sistema Anti-Raid
		GatewayIntentBits.GuildModeration,
		// Estado de voz: saber se o bot continua na call escolhida
		GatewayIntentBits.GuildVoiceStates,
	];
	if (p.membros) intents.push(GatewayIntentBits.GuildMembers);
	if (p.conteudo) intents.push(GatewayIntentBits.MessageContent);

	const client = new Client({
		intents,
		// Quem sai sem estar na memória ainda aparece no registro de saídas. As mensagens nunca ficam na memória:
		// sem Partials.Message, o Discord avisaria das edições e o bot não ficaria sabendo (e sem Partials.Channel, das
		// mensagens numa DM)
		partials: [Partials.GuildMember, Partials.Message, Partials.Channel],
		// Guarda na memória só o que o bot usa: cabe em hospedagens com pouca RAM (ex.: 100 MB)
		makeCache: Options.cacheWithLimits({
			...Options.DefaultMakeCacheSettings,
			MessageManager: 0,
			ReactionManager: 0,
			PresenceManager: 0,
			// Só o estado de voz do próprio bot (para a call); o dos membros não é guardado
			VoiceStateManager: { maxSize: 0, keepOverLimit: (v) => v.id === v.client.user.id },
			GuildBanManager: 0,
			// Servidores com registro de saídas guardam todos os membros (até 5.000) para o aviso sair completo
			GuildMemberManager: { maxSize: 200, keepOverLimit: (m) => m.id === m.client.user.id || acompanhaSaidas(m.guild) },
			UserManager: { maxSize: 200, keepOverLimit: (u) => u.id === u.client.user.id },
		}),
	});
	clienteAtual = client;

	const pararDeVigiar = vigiarConexao(client, (minutos) => {
		console.error(`❌ Estou há ${minutos} minutos sem conexão com o Discord. Vou reiniciar.`);
		recomecar();
	});
	let reiniciando = false;
	const ligarSemPrivilegiadas = async () => {
		if ((!p.membros && !p.conteudo) || reiniciando) return;
		reiniciando = true;
		pararDeVigiar();
		console.warn('⚠️  O Discord recusou as intents privilegiadas. Ligando sem elas por enquanto...');
		avisarIntents({ membros: false, conteudo: false });
		desligarServicos();
		await client.destroy();
		await iniciar({ membros: false, conteudo: false });
	};
	// Só chega aqui quando o Discord fecha a conexão de vez: nas outras quedas, o discord.js volta sozinho
	client.on(Events.ShardDisconnect, ({ code }) => {
		if (code === GatewayCloseCodes.DisallowedIntents && (p.membros || p.conteudo)) return void ligarSemPrivilegiadas().catch(naoLigou);
		console.error(`❌ O Discord encerrou a conexão: ${motivoDoFim(code)}. Vou reiniciar.`);
		recomecar();
	});

	client.once(Events.ClientReady, async (c) => {
		console.log(`✅ Bot online como ${c.user.tag} em ${c.guilds.cache.size} servidor(es).`);
		ligarServicos(c);
		console.log(`⏰ Mensagens automáticas, sorteios, sorteio diário, leilões, tickets e Lock-Unlock ligados (${nomeDoFuso()}).`);
		// Os ícones vão para o Discord em segundo plano; enquanto isso os painéis usam emojis comuns
		sincronizarIcones(c.rest, c.application.id)
			.then((r) => {
				if (r.semPasta && !r.prontos) console.warn('⚠️ Não achei a pasta emojis/: os painéis vão usar emojis comuns.');
				else console.log(`🎨 ${r.prontos}/${r.total} ícones prontos${r.enviados ? ` (${r.enviados} enviados agora)` : ''}.`);
				if (r.falhas) console.warn(`⚠️ ${r.falhas} ícone(s) não puderam ser enviados; eles aparecem como emojis comuns.`);
			})
			.catch((e) => console.warn('⚠️ Não consegui preparar os ícones (os painéis usam emojis comuns):', mensagemDe(e)))
			// Só com os ícones prontos: o que já está nos canais ganha a aparência nova (uma vez, depois da atualização)
			.then(async () => {
				for (const guild of c.guilds.cache.values()) {
					const feitas = await atualizarModeloDosPedidos(guild);
					if (feitas) console.log(`📦 Pedir estoque com a aparência nova: ${feitas} mensagem(ns).`);
					const paineis = iconesProntos() ? await refazerPaineis(guild) : 0;
					if (paineis) console.log(`🛡️ Painel de verificação com a aparência nova: ${paineis} mensagem(ns).`);
				}
			})
			.catch((e) => console.warn('Não consegui atualizar os painéis que já estavam nos canais:', mensagemDe(e)))
			.then(() => tirarLinhasBrancas(c))
			.catch((e) => console.warn('Não consegui tirar a linha das mensagens antigas:', mensagemDe(e)));
		try {
			const { onde } = await registrarComandos(token!);
			console.log(`✅ Comandos ${nomesDosComandos()} registrados ${onde}.`);
		} catch (e) {
			console.error('Erro ao registrar os comandos:', e);
		}
		for (const guild of c.guilds.cache.values()) {
			const parados = estado.servicosParados.map((x) => `${x.nome} (${x.motivo})`);
			void registrarEvento(guild, 'bot.ligou', { cor: parados.length ? COR_DO_LOG.atencao : COR_DO_LOG.bom, linhas: [['Serviços', parados.length ? `não ligaram: ${parados.join(', ')}` : 'todos ligados']] });
		}
		// Em segundo plano: os convites (Invite Tracker) e os membros (registro de saídas)
		await carregarConvitesDeTodos(c).catch((e) => console.warn('Não consegui carregar os convites:', mensagemDe(e)));
		await carregarMembrosDeTodos(c).catch((e) => console.warn('Não consegui carregar os membros:', mensagemDe(e)));
	});

	ouvir(client, Events.InteractionCreate, 'na interação', tratarInteracao);
	// Servidor novo: se for o de um servidor que caiu (com backup), eu restauro tudo sozinho
	ouvir(client, Events.GuildCreate, 'ao restaurar o backup', aoEntrarNoServidor);
	// Um servidor caiu, voltou ou me tiraram dele: se é um que tem reserva, a migração de emergência confere na hora
	ouvir(client, Events.GuildBanAdd, 'ao anotar um banimento', (b) => aoBanir(b.client, b.guild.id, b.user.id));
	ouvir(client, Events.GuildBanRemove, 'ao anotar um desbanimento', (b) => aoDesbanir(b.guild.id, b.user.id));
	for (const e of [Events.GuildUnavailable, Events.GuildAvailable, Events.GuildDelete] as const) ouvir(client, e, 'ao conferir o servidor principal', (g) => rodadaDaVigia(g.client));
	ouvir(client, Events.GuildMemberAdd, 'com quem entrou', aoEntrar);
	ouvir(client, Events.GuildMemberUpdate, 'ao atualizar o membro', aoAtualizar);
	ouvir(client, Events.GuildMemberRemove, 'com quem saiu', aoSair);
	ouvir(client, Events.MessageUpdate, 'na mensagem editada', async (_antes, m) => {
		// O Discord também avisa quando só carrega a prévia de um link: aí ninguém editou nada
		if (m.editedTimestamp) await aoEditarMensagem(m.partial ? await m.fetch() : m);
	});
	ouvir(client, Events.MessageCreate, 'na mensagem do ticket', async (m) => {
		try {
			// A moderação vem primeiro: se ela apagou a mensagem, o monitor de feedbacks e a IA nem olham
			if (await aoMensagemModeracao(m)) return;
			await aoMensagemFeedback(m);
		} catch (e) {
			console.error('Erro ao conferir mensagem:', e);
		}
		await aoMensagemTickets(m);
		aoEscreverNaFila(m);
		await aoMensagemKiro(m);
	});
	// Ticket apagado na mão: sai da lista
	ouvir(client, Events.ChannelDelete, 'ao tirar o ticket apagado', aoApagarCanalDosTickets);
	// O canal ou a mensagem de um pedido de uma fila de entrega foi apagado: volta, com os mesmos dados
	ouvir(client, Events.ChannelDelete, 'ao recriar o canal de um pedido', (c) => (c.isDMBased() ? undefined : aoApagarCanal(c.guild, c.id)));
	ouvir(client, Events.MessageDelete, 'ao refazer a mensagem de um pedido', (m) => (m.guild ? aoApagarMensagens(m.guild, m.channelId, [m.id]) : undefined));
	ouvir(client, Events.MessageDelete, 'ao refazer a mensagem de um saque', (m) => (m.guild ? aoApagarSaques(m.guild, m.channelId, [m.id]) : undefined));
	ouvir(client, Events.MessageBulkDelete, 'ao refazer a mensagem de um saque', (ms, c) => aoApagarSaques(c.guild, c.id, [...ms.keys()]));
	ouvir(client, Events.MessageCreate, 'na DM de um ganhador', aoMensagemNaDm);
	ouvir(client, Events.MessageDelete, 'ao refazer o cartão de um ganhador', (m) => (m.guild ? aoApagarValidacoes(m.guild, m.channelId, [m.id]) : undefined));
	ouvir(client, Events.MessageBulkDelete, 'ao refazer o cartão de um ganhador', (ms, c) => aoApagarValidacoes(c.guild, c.id, [...ms.keys()]));
	ouvir(client, Events.MessageBulkDelete, 'ao refazer a mensagem de um pedido', (ms, c) => aoApagarMensagens(c.guild, c.id, [...ms.keys()]));
	// As mensagens permanentes (painéis, anúncios): guardo uma cópia de cada uma e percebo quando alguma some
	ouvir(client, Events.MessageCreate, 'ao guardar uma mensagem permanente', aoMandarMensagem);
	ouvir(client, Events.MessageUpdate, 'ao guardar uma mensagem permanente', (_antes, m) => aoMudarMensagem(m));
	ouvir(client, Events.MessageDelete, 'ao conferir uma mensagem permanente', (m) => (m.guild ? aoSumirMensagens(m.guild, [m.id]) : undefined));
	ouvir(client, Events.MessageBulkDelete, 'ao conferir uma mensagem permanente', (ms, c) => aoSumirMensagens(c.guild, [...ms.keys()]));
	ouvir(client, Events.ChannelDelete, 'ao conferir as mensagens permanentes', (c) => (c.isDMBased() ? undefined : aoSumirCanal(c.guild, c.id)));
	// O servidor mudou: o backup confere o que foi, e recria o que sumiu
	ouvir(client, Events.ChannelDelete, 'ao acompanhar o canal apagado', (c) => (c.isDMBased() ? undefined : aoMudarServidor(c.guild)));
	ouvir(client, Events.ChannelCreate, 'ao acompanhar o canal novo', (c) => aoMudarServidor(c.guild));
	ouvir(client, Events.ChannelUpdate, 'ao acompanhar o canal mudado', (_antes, c) => (c.isDMBased() ? undefined : aoMudarServidor(c.guild)));
	ouvir(client, Events.GuildRoleCreate, 'ao acompanhar o cargo novo', (r) => aoMudarServidor(r.guild));
	ouvir(client, Events.GuildRoleUpdate, 'ao acompanhar o cargo mudado', (_antes, r) => aoMudarServidor(r.guild));
	ouvir(client, Events.GuildRoleDelete, 'ao acompanhar o cargo apagado', (r) => aoMudarServidor(r.guild));
	ouvir(client, Events.InviteCreate, 'no convite novo', aoCriarConvite);
	// Call: volta se for desconectado e entra de novo quando a conexão com o Discord recomeça do zero
	ouvir(client, Events.VoiceStateUpdate, 'na call', aoMudarVoz);
	ouvir(client, Events.ShardReady, 'ao voltar para a call', (shardId) => (client.isReady() ? entrarNasCalls(client, shardId) : undefined));
	ouvir(client, Events.GuildAuditLogEntryCreate, 'no Anti-Raid', aoRegistroDeAuditoria);
	client.on(Events.Error, (e) => console.error('Erro no cliente do Discord:', e));
	let ultimoErro = 0;
	client.on(Events.ShardError, (e) => {
		// Com a internet fora, seria um aviso a cada tentativa
		if (Date.now() - ultimoErro < 60_000) return;
		ultimoErro = Date.now();
		console.warn('⚠️ Erro na conexão com o Discord:', mensagemDe(e));
	});

	try {
		await client.login(token);
	} catch (e) {
		if ((p.membros || p.conteudo) && ehIntentNaoPermitida(e)) return ligarSemPrivilegiadas();
		throw e;
	}
}

const desligarTudo = () => desligarDireito({ salvar: salvarPendencias, registrar: mandarAlteracoes, parar: () => desligarServicos(), desconectar: () => clienteAtual?.destroy() });
// As correções que só a equipe autoriza, pelo Olho de Deus
declararInventario({
	registrarComandos: () => registrarComandos(token),
	async reiniciar() {
		console.log('Reiniciando o bot a pedido da equipe...');
		await desligarTudo();
		religar();
		process.exit(1);
	},
});

// A hospedagem manda SIGTERM ao reiniciar ou desligar: salva tudo e fecha a conexão direitinho
for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
	process.once(sinal, async () => {
		console.log('Desligando o bot...');
		await desligarTudo();
		process.exit(0);
	});
}
process.on('unhandledRejection', (e) => console.error('Erro não tratado:', e));
process.on('uncaughtException', (e) => {
	console.error('Erro inesperado, o bot vai reiniciar:', e);
	recomecar();
});

intentsAtivadas()
	.then((p) => {
		avisarIntents(p);
		return iniciar(p);
	})
	.catch(naoLigou);
