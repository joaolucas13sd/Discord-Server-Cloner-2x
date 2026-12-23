import { DiscordAPIError, REST, Routes, type APIDMChannel, type APIUser, type RESTOptions, type RESTPostAPIChannelMessageJSONBody } from 'discord.js';
import { GLOBAL, salvarModulo, verModulo } from '../armazenamento';
import { guardarSegredo, lerSegredo } from '../util/segredos';
import { ErroDeUsuario } from '../util/validacao';

/**
 * O segundo bot do Enviar DM. Ele só usa a API do Discord (REST): não fica conectado ao gateway,
 * então não gasta a memória de um segundo bot ligado. O token é do dono do bot: o do .env
 * (DM_BOT_TOKEN) ou o que ele colou no painel. Nunca aparece em painel, log ou mensagem.
 */

const MODULO = 'dm-bot';
interface ConfigDoSegundoBot {
	token: string | null;
	/** O nome do bot, de quando o token foi conferido (o id sai do próprio token). */
	nome: string | null;
	/** O bot (pelo id) que já entrou no gateway uma vez: o Discord pede isso antes do primeiro envio. */
	apresentado: string | null;
}

const tokenDoEnv = () => process.env.DM_BOT_TOKEN?.trim() ?? '';
const salvo = () => verModulo<ConfigDoSegundoBot>(GLOBAL, MODULO);
const tokenDoPainel = () => lerSegredo(MODULO);
/** O do .env (ou das variáveis da hospedagem) vale mais que o do painel. */
const tokenEmUso = () => tokenDoEnv() || tokenDoPainel();

export const origemDoSegundoBot = (): 'env' | 'painel' | null => (tokenDoEnv() ? 'env' : tokenDoPainel() ? 'painel' : null);

/** O Discord recusou o token (trocado ou apagado no Developer Portal): paro de tentar até conectarem de novo. */
let recusado = false;
/** O nome do bot do .env, depois de conferir. */
let nomeDoEnv: string | null = null;
let cliente: { token: string; rest: REST } | undefined;
let opcoesDeTeste: Partial<RESTOptions> | undefined;
let apresentarDeTeste: ((token: string) => Promise<void>) | undefined;

export const segundoBotConectado = () => !!tokenEmUso() && !recusado;
export const tokenDoSegundoBotRecusado = () => !!tokenEmUso() && recusado;

/** O id do bot, que vem na primeira parte do token (null se não parece um token de bot). */
export function idDoToken(token: string): string | null {
	if (!/^[\w-]{10,}\.[\w-]{4,}\.[\w-]{20,}$/.test(token)) return null;
	const id = Buffer.from(token.split('.')[0], 'base64').toString('utf8');
	return /^\d{17,20}$/.test(id) ? id : null;
}

export function idDoSegundoBot(): string | null {
	const token = tokenEmUso();
	return token ? idDoToken(token) : null;
}
export const nomeDoSegundoBot = (): string | null => (origemDoSegundoBot() === 'env' ? nomeDoEnv : (salvo()?.nome ?? null));

/** O token colado no formulário, sem "Bot " na frente nem aspas em volta. */
export const lerTokenColado = (valor: string) =>
	valor
		.trim()
		.replace(/^bot\s+/i, '')
		.replace(/^["'`]+|["'`]+$/g, '')
		.trim();

const novoRest = (token: string) => new REST({ version: '10', timeout: 15_000, retries: 1, ...opcoesDeTeste }).setToken(token);
function rest(): REST {
	const token = tokenEmUso();
	if (!cliente || cliente.token !== token) cliente = { token, rest: novoRest(token) };
	return cliente.rest;
}

function traduzir(e: unknown): Error {
	if (e instanceof DiscordAPIError && e.status === 401) return new ErroDeUsuario('o Discord recusou esse token: copie de novo o token do **Bot** do segundo aplicativo (Reset Token)');
	if (e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError')) return new ErroDeUsuario('o Discord demorou demais para responder: tente de novo');
	return e instanceof Error ? e : new Error(String(e));
}

/**
 * O Discord só deixa um bot mandar mensagens depois de ele entrar no gateway pelo menos uma vez:
 * eu entro com o token, me identifico (sem pedir nenhum evento) e saio.
 */
export function apresentarNoGateway(token: string): Promise<void> {
	if (apresentarDeTeste) return apresentarDeTeste(token);
	if (typeof WebSocket !== 'function') return Promise.resolve();
	return new Promise((resolve, reject) => {
		const ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json');
		let acabou = false;
		const acabar = (erro?: Error) => {
			if (acabou) return;
			acabou = true;
			clearTimeout(limite);
			try {
				ws.close(1000);
			} catch {
				// Já fechada
			}
			if (erro) reject(erro);
			else resolve();
		};
		const limite = setTimeout(() => acabar(new ErroDeUsuario('o Discord não respondeu a tempo: tente de novo')), 15_000);
		limite.unref();
		ws.addEventListener('message', (ev) => {
			let p: { op?: number; t?: string | null };
			try {
				p = JSON.parse(String(ev.data));
			} catch {
				return;
			}
			if (p.op === 10) ws.send(JSON.stringify({ op: 2, d: { token, intents: 0, properties: { os: process.platform, browser: 'bot', device: 'bot' } } }));
			else if (p.op === 0 && p.t === 'READY') acabar();
			else if (p.op === 9) acabar(new ErroDeUsuario('o Discord não aceitou a entrada do segundo bot agora: tente de novo em alguns segundos'));
		});
		ws.addEventListener('close', (ev) =>
			acabar(new ErroDeUsuario(ev.code === 4004 ? 'o Discord recusou esse token' : `o Discord fechou a conexão do segundo bot (código ${ev.code}): tente de novo`)),
		);
		ws.addEventListener('error', () => acabar(new ErroDeUsuario('não consegui falar com o Discord: tente de novo')));
	});
}

/** Confere o token no Discord, faz a primeira entrada no gateway e guarda. Devolve o nome do bot. */
export async function conectarSegundoBot(token: string, idDoPrincipal: string): Promise<string> {
	const id = idDoToken(token);
	if (!id) throw new ErroDeUsuario('isso não parece um token de bot: no Developer Portal, abra **Bot** → **Reset Token** e copie o token inteiro');
	if (id === idDoPrincipal) throw new ErroDeUsuario('esse é o token deste bot: use o token de **outro** bot (o segundo bot)');
	let eu: APIUser;
	try {
		eu = (await novoRest(token).get(Routes.user())) as APIUser;
	} catch (e) {
		throw traduzir(e);
	}
	await apresentarNoGateway(token);
	salvarModulo(GLOBAL, MODULO, { token: guardarSegredo(MODULO, token), nome: eu.username, apresentado: eu.id } satisfies ConfigDoSegundoBot);
	recusado = false;
	cliente = undefined;
	return eu.username;
}

/** Apaga o token guardado pelo painel (o do .env continua valendo). */
export function desconectarSegundoBot() {
	salvarModulo(GLOBAL, MODULO, { token: null, nome: null, apresentado: salvo()?.apresentado ?? null } satisfies ConfigDoSegundoBot);
	recusado = false;
	cliente = undefined;
}

/** Ao ligar: com o token no .env, confiro ele (e faço a primeira entrada no gateway, se ainda não fiz). */
export async function conferirSegundoBotDoEnv(): Promise<void> {
	const token = tokenDoEnv();
	if (!token) return;
	try {
		const eu = (await rest().get(Routes.user())) as APIUser;
		nomeDoEnv = eu.username;
		recusado = false;
		if (salvo()?.apresentado !== eu.id) {
			await apresentarNoGateway(token);
			salvarModulo(GLOBAL, MODULO, { token: salvo()?.token ?? null, nome: salvo()?.nome ?? null, apresentado: eu.id } satisfies ConfigDoSegundoBot);
		}
	} catch (e) {
		if (e instanceof DiscordAPIError && e.status === 401) recusado = true;
		console.warn('Enviar DM: não consegui conferir o segundo bot do .env (DM_BOT_TOKEN):', traduzir(e).message.replaceAll('**', ''));
	}
}

/** Manda a mensagem no privado da pessoa, pelo segundo bot. Token recusado: marca e para de tentar. */
export async function mandarPeloSegundoBot(userId: string, corpo: RESTPostAPIChannelMessageJSONBody): Promise<void> {
	const r = rest();
	try {
		const canal = (await r.post(Routes.userChannels(), { body: { recipient_id: userId } })) as APIDMChannel;
		await r.post(Routes.channelMessages(canal.id), { body: corpo });
	} catch (e) {
		if (e instanceof DiscordAPIError && e.status === 401) {
			recusado = true;
			cliente = undefined;
		}
		throw e;
	}
}

/** Só para os testes: no lugar da internet, quem responde a API e a entrada no gateway. */
export function definirTesteDoSegundoBot(t?: { rest?: Partial<RESTOptions>; apresentar?: (token: string) => Promise<void> }) {
	opcoesDeTeste = t?.rest;
	apresentarDeTeste = t?.apresentar;
	cliente = undefined;
	recusado = false;
	nomeDoEnv = null;
}
