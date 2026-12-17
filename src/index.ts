// Primeiro de tudo: reinicia o processo com as opções que gastam menos memória (veja o arquivo)
import './memoria-inicial';
import 'dotenv/config';
import {
	ApplicationFlags,
	Client,
	Events,
	GatewayCloseCodes,
	GatewayIntentBits,
	Options,
	Partials,
	REST,
	Routes,
	type APIApplication,
} from 'discord.js';
import { iniciarAgendador, pararAgendador } from './agendamentos/agendador';
import { FUSO, nomeDoFuso } from './agendamentos/tempo';
import { salvarPendencias } from './armazenamento';
import { aoCriarConvite, carregarConvitesDeTodos } from './automacoes/convites';
import { aoMensagemFeedback } from './automacoes/feedbacks';
import { iniciarLock, pararLock } from './automacoes/lock';
import { conferirSegundoBotDoEnv } from './automacoes/segundo-bot';
import { aoEntrarNoServidor, iniciarBackups, pararBackups } from './backup/painel';
import { retomarExclusoes } from './boas-vindas/evento';
import { nomesDosComandos, registrarComandos, tratarInteracao } from './comandos';
import { aoMudarVoz, entrarNasCalls, pararCall } from './customizar/call';
import { iniciarStatus, pararStatus } from './customizar/comando';
import { aoTrocarACorDosIcones, sincronizarIcones } from './emojis';
import { atualizarMensagensComNovosIcones } from './tema/mensagens';
import { estado } from './estado';
import { iniciarBase, pararBase } from './ia/conhecimento';
import { iniciarGroq, pararGroq } from './ia/groq';
import { iniciarAtualizacoes, pararAtualizacoes } from './loja/atualizacoes';
import { iniciarDivulgacao, pararDivulgacao } from './loja/divulgacao';
import { iniciarAvaliacoes, pararAvaliacoes } from './avaliacoes/canal';
import { iniciarCompras, pararCompras } from './compras/canal';
import { iniciarLeiloes, pararLeiloes } from './leilao/leiloeiro';
import { iniciarProdutos, pararProdutos } from './loja/produtos';
import { iniciarPontos, pararPontos } from './pontos/iniciar';
import { acompanhaSaidas, aoAtualizar, aoEntrar, aoSair, carregarMembrosDeTodos } from './membros/eventos';
import { aoRegistroDeAuditoria } from './protecao/antiraid';
import { aoMensagemModeracao } from './protecao/moderacao';
import { iniciarSorteioDiario, pararSorteioDiario } from './sorteios/diario';
import { iniciarSorteador, pararSorteador } from './sorteios/sorteador';
import { iniciarRelogioDosTickets, pararRelogioDosTickets } from './tickets/atendimento';
import { iniciarVendas, pararVendas } from './vendas/vendas';
import { aoApagarCanalDosTickets, aoMensagemTickets, iaEmUso } from './tickets/eventos';

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
	console.error('Defina DISCORD_TOKEN no arquivo .env (veja .env.example).');
	process.exit(1);
}

const ehIntentNaoPermitida = (e: unknown) => e instanceof Error && /disallowed intents/i.test(e.message);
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

/** Para os relógios do bot (mensagens automáticas, sorteios, sorteio diário, leilões, Lock-Unlock, status e call). */
function pararRelogios() {
	pararAgendador();
	pararSorteador();
	pararSorteioDiario();
	pararLeiloes();
	pararLock();
	pararStatus();
	pararCall();
	pararProdutos();
	pararDivulgacao();
	pararCompras();
	pararAvaliacoes();
	pararVendas();
	pararAtualizacoes();
	pararBackups();
	pararRelogioDosTickets();
	pararBase();
	pararGroq();
	pararPontos();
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
		// Quem sai sem estar na memória ainda aparece no registro de saídas
		partials: [Partials.GuildMember],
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

	let reiniciando = false;
	const ligarSemPrivilegiadas = async () => {
		if ((!p.membros && !p.conteudo) || reiniciando) return;
		reiniciando = true;
		console.warn('⚠️  O Discord recusou as intents privilegiadas. Ligando sem elas por enquanto...');
		avisarIntents({ membros: false, conteudo: false });
		pararRelogios();
		await client.destroy();
		await iniciar({ membros: false, conteudo: false });
	};
	client.on(Events.ShardDisconnect, (evento) => {
		if (evento.code === GatewayCloseCodes.DisallowedIntents) void ligarSemPrivilegiadas();
	});

	client.once(Events.ClientReady, async (c) => {
		console.log(`✅ Bot online como ${c.user.tag} em ${c.guilds.cache.size} servidor(es).`);
		retomarExclusoes(c);
		void entrarNasCalls(c);
		iniciarAgendador(c);
		iniciarSorteador(c);
		iniciarSorteioDiario(c);
		iniciarLeiloes(c);
		iniciarLock(c);
		iniciarStatus(c);
		iniciarProdutos(c);
		iniciarDivulgacao(c);
		iniciarCompras(c);
		iniciarAvaliacoes(c);
		iniciarVendas(c);
		iniciarAtualizacoes(c);
		iniciarBackups(c);
		iniciarRelogioDosTickets(c);
		iniciarBase(c, () => iaEmUso(c));
		// A IA grátis (Groq): confere os modelos da chave ao ligar e a cada 12 horas
		iniciarGroq();
		// Kiro Points: lê os pedidos aprovados na Ereemby, retoma resgates e atualiza as lojas
		iniciarPontos(c);
		// Enviar DM: com o token do segundo bot no .env, confiro ele em segundo plano
		void conferirSegundoBotDoEnv();
		console.log(`⏰ Mensagens automáticas, sorteios, sorteio diário, leilões, tickets e Lock-Unlock ligados (${nomeDoFuso(FUSO)}).`);
		// Tema da loja: quando os ícones mudam de cor, as mensagens que o bot mantém ganham a cor nova
		aoTrocarACorDosIcones(async () => {
			const feitas = await atualizarMensagensComNovosIcones(c);
			if (feitas) console.log(`🎨 ${feitas} mensagem(ns) atualizada(s) com a cor nova dos ícones.`);
		});
		// Os ícones vão para o Discord em segundo plano; enquanto isso os painéis usam emojis comuns
		sincronizarIcones(c.rest, c.application.id)
			.then((r) => {
				if (r.semPasta && !r.prontos) console.warn('⚠️ Não achei a pasta emojis/: os painéis vão usar emojis comuns.');
				else console.log(`🎨 ${r.prontos}/${r.total} ícones prontos${r.enviados ? ` (${r.enviados} enviados agora)` : ''}.`);
				if (r.falhas) console.warn(`⚠️ ${r.falhas} ícone(s) não puderam ser enviados; eles aparecem como emojis comuns.`);
			})
			.catch((e) => console.warn('⚠️ Não consegui preparar os ícones (os painéis usam emojis comuns):', mensagemDe(e)));
		try {
			const { onde } = await registrarComandos(token!);
			console.log(`✅ Comandos ${nomesDosComandos()} registrados ${onde}.`);
		} catch (e) {
			console.error('Erro ao registrar os comandos:', e);
		}
		// Em segundo plano: os convites (Invite Tracker) e os membros (registro de saídas)
		await carregarConvitesDeTodos(c).catch((e) => console.warn('Não consegui carregar os convites:', mensagemDe(e)));
		await carregarMembrosDeTodos(c).catch((e) => console.warn('Não consegui carregar os membros:', mensagemDe(e)));
	});

	client.on(Events.InteractionCreate, tratarInteracao);
	// Servidor novo: se for o de um servidor que caiu (com backup), eu restauro tudo sozinho
	client.on(Events.GuildCreate, (g) => void aoEntrarNoServidor(g).catch((e) => console.error('Erro ao restaurar o backup:', e)));
	client.on(Events.GuildMemberAdd, (m) => void aoEntrar(m));
	client.on(Events.GuildMemberUpdate, (antigo, novo) => void aoAtualizar(antigo, novo).catch((e) => console.warn('Erro ao atualizar membro:', mensagemDe(e))));
	client.on(Events.GuildMemberRemove, (m) => void aoSair(m));
	client.on(Events.MessageCreate, async (m) => {
		try {
			// A moderação vem primeiro: se ela apagou a mensagem, o monitor de feedbacks e a IA nem olham
			if (await aoMensagemModeracao(m)) return;
			await aoMensagemFeedback(m);
		} catch (e) {
			console.error('Erro ao conferir mensagem:', e);
		}
		try {
			await aoMensagemTickets(m);
		} catch (e) {
			console.error('Erro na mensagem do ticket:', e);
		}
	});
	// Ticket apagado na mão: sai da lista
	client.on(Events.ChannelDelete, (canal) => {
		try {
			aoApagarCanalDosTickets(canal);
		} catch (e) {
			console.error('Erro ao tirar o ticket apagado:', e);
		}
	});
	client.on(Events.InviteCreate, aoCriarConvite);
	// Call: volta se for desconectado e entra de novo quando a conexão com o Discord recomeça do zero
	client.on(Events.VoiceStateUpdate, aoMudarVoz);
	client.on(Events.ShardReady, (shardId) => {
		if (client.isReady()) void entrarNasCalls(client, shardId);
	});
	client.on(Events.GuildAuditLogEntryCreate, (entrada, guild) =>
		void aoRegistroDeAuditoria(entrada, guild).catch((e) => console.error('Erro no Anti-Raid:', e)),
	);
	client.on(Events.Error, (e) => console.error('Erro no cliente do Discord:', e));

	try {
		await client.login(token);
	} catch (e) {
		if ((p.membros || p.conteudo) && ehIntentNaoPermitida(e)) return ligarSemPrivilegiadas();
		throw e;
	}
}

// A hospedagem manda SIGTERM ao reiniciar ou desligar: salva tudo e fecha a conexão direitinho
for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
	process.once(sinal, async () => {
		console.log('Desligando o bot...');
		pararRelogios();
		salvarPendencias();
		await clienteAtual?.destroy().catch(() => {});
		process.exit(0);
	});
}
process.on('unhandledRejection', (e) => console.error('Erro não tratado:', e));
process.on('uncaughtException', (e) => {
	// Sai com erro para a hospedagem religar o bot do zero (salvando o que estava pendente)
	console.error('Erro inesperado, o bot vai reiniciar:', e);
	try {
		salvarPendencias();
	} catch {
		/* nada a fazer */
	}
	process.exit(1);
});

intentsAtivadas()
	.then((p) => {
		avisarIntents(p);
		return iniciar(p);
	})
	.catch((e) => {
		console.error('Não consegui ligar o bot:', mensagemDe(e));
		if (e instanceof Error && /token/i.test(e.message)) {
			console.error('Confira o DISCORD_TOKEN no arquivo .env (Developer Portal → Bot → Reset Token).');
		}
		process.exit(1);
	});
