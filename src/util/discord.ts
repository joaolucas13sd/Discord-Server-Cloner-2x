import { createHash } from 'node:crypto';
import {
	DiscordAPIError,
	HTTPError,
	RESTJSONErrorCodes,
	RateLimitError,
	Routes,
	SnowflakeUtil,
	type Client,
	type Guild,
	type GuildBasedChannel,
	type GuildTextBasedChannel,
	type Message,
	type MessageCreateOptions,
	type MessageManager,
} from 'discord.js';

/** O Discord respondeu que a mensagem (ou o canal dela) não existe mais. */
export const sumiu = (e: unknown): boolean => e instanceof DiscordAPIError && (e.code === RESTJSONErrorCodes.UnknownMessage || e.code === RESTJSONErrorCodes.UnknownChannel);

/** O Discord recusou o conteúdo (ex.: uma imagem com endereço que ele não aceita): mandar igual de novo dá no mesmo. */
export const recusado = (e: unknown): boolean => e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.InvalidFormBodyOrContentType;

/**
 * O Discord não aceita mais a resposta dessa interação (devolve o motivo) ou é outro erro (null)?
 * Ele dá 3 segundos para a primeira resposta e 15 minutos para as seguintes.
 */
export function interacaoPerdida(e: unknown, aplicativoId: string): string | null {
	if (!(e instanceof DiscordAPIError)) return null;
	if (e.code === RESTJSONErrorCodes.UnknownInteraction) return 'a resposta demorou mais que os 3 segundos do Discord';
	if (e.code === RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged) return 'ela já tinha sido respondida (há duas cópias do bot ligadas?)';
	// O endereço das respostas seguintes tem o ID do bot; o de um webhook comum, não
	const venceu = e.code === RESTJSONErrorCodes.InvalidWebhookToken || e.code === RESTJSONErrorCodes.UnknownWebhook;
	return venceu && e.url.includes(`/webhooks/${aplicativoId}/`) ? 'passaram os 15 minutos que o Discord dá para responder' : null;
}

/** Apaga uma mensagem pelo canal e ID. Se ela (ou o canal) já sumiu, não é erro. */
export async function apagarMensagem(client: Client, canalId: string, mensagemId: string): Promise<void> {
	try {
		await client.rest.delete(Routes.channelMessage(canalId, mensagemId));
	} catch (e) {
		if (!sumiu(e)) throw e;
	}
}

/**
 * A mensagem ainda está no canal? Só digo que não quando o Discord confirma: se ele não respondeu,
 * vale como "está lá" (melhor do que mandar a mesma mensagem duas vezes).
 */
export async function mensagemExiste(canal: { messages: Pick<MessageManager, 'fetch'> }, id: string): Promise<boolean> {
	try {
		return !!(await canal.messages.fetch({ message: id, cache: false, force: true }));
	} catch (e) {
		return !sumiu(e);
	}
}

/** A marca do que uma mensagem mostra: a que está no canal só é editada quando ela muda. */
export const assinaturaDe = (m: { components?: readonly unknown[] }): string =>
	createHash('sha1')
		.update(JSON.stringify(m.components ?? []))
		.digest('hex');

/** Procura no canal uma mensagem minha com este texto: a que comecei a mandar e não sei se chegou. Só nas últimas 100, ou em todas até a hora `desde`. */
export async function acharNoCanal(canal: GuildTextBasedChannel, marca: string, desde = Infinity): Promise<string | null> {
	let before: string | undefined;
	for (let n = 0; n < 20; n++) {
		const lidas = await canal.messages.fetch({ limit: 100, cache: false, before });
		const achada = lidas.find((m) => m.author.id === canal.client.user.id && JSON.stringify(m.components.map((c) => c.toJSON())).includes(marca));
		if (achada) return achada.id;
		const ultima = lidas.last();
		if (lidas.size < 100 || !ultima || ultima.createdTimestamp < desde) return null;
		before = ultima.id;
	}
	return null;
}

/**
 * O servidor, se ele já chegou. Durante uma queda do Discord (ou logo depois de ligar) ele fica sem os canais e os
 * cargos, e tudo parece apagado sem estar: para o que o bot faz sozinho, é melhor esperar a próxima vez.
 */
export function servidorPronto(client: Client | undefined, id: string | null | undefined): Guild | undefined {
	const guild = id ? client?.guilds.cache.get(id) : undefined;
	return guild && guild.available !== false ? guild : undefined;
}

/** O canal (ou tópico), ou null se ele não existe mais. Lança quando o Discord não respondeu. */
export async function buscarCanal(guild: Guild, id: string): Promise<GuildBasedChannel | null> {
	try {
		return guild.channels.cache.get(id) ?? (await guild.channels.fetch(id)) ?? null;
	} catch (e) {
		if (sumiu(e)) return null;
		throw e;
	}
}

// ---------- Falhas que passam sozinhas ----------

const NOMES_DE_REDE = new Set(['AbortError', 'TimeoutError', 'ConnectTimeoutError', 'HeadersTimeoutError', 'BodyTimeoutError', 'SocketError']);
const CODIGOS_DE_REDE = /^(?:UND_ERR_\w+|ECONNRESET|ECONNREFUSED|ECONNABORTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|ENETUNREACH|EHOSTUNREACH)$/;

function falhaDeRede(e: unknown, nivel = 0): boolean {
	if (!(e instanceof Error) || nivel > 3) return false;
	const codigo = (e as NodeJS.ErrnoException).code;
	return NOMES_DE_REDE.has(e.name) || (typeof codigo === 'string' && CODIGOS_DE_REDE.test(codigo)) || /^fetch failed$/i.test(e.message) || falhaDeRede(e.cause, nivel + 1);
}

/**
 * O Discord (ou a rede) falhou agora, e tentar de novo daqui a pouco pode dar certo? Um "não pode"
 * do Discord (sem permissão, o canal sumiu, conteúdo recusado) não conta: repetir dá no mesmo.
 */
export function falhaPassageira(e: unknown): boolean {
	if (e instanceof DiscordAPIError || e instanceof HTTPError) return e.status >= 500 || e.status === 429;
	return e instanceof RateLimitError || falhaDeRede(e);
}

/** Minutos até a próxima tentativa, depois de `vezes` falhas seguidas (1, 2, 5, 10, 15 e depois de 30 em 30). */
const ESPERAS = [1, 2, 5, 10, 15, 30];
export const esperaDaTentativa = (vezes: number): number => ESPERAS[Math.min(Math.max(vezes, 1), ESPERAS.length) - 1] * 60_000;

let ESPERAS_CURTAS = [2_000, 10_000, 30_000];
/** Para os testes: esperas curtas entre as tentativas de `insistir`. */
export const _mudarEsperas = (ms: number[]) => void (ESPERAS_CURTAS = ms);

/**
 * Faz e, se o Discord ou a rede falhar por um instante, tenta de novo (depois de 2, 10 e 30 s).
 * Para o que o bot faz sozinho (avisos, cargos, registros): quem tocou num botão não espera tanto.
 */
export async function insistir<T>(fazer: () => Promise<T>, vezes = ESPERAS_CURTAS.length): Promise<T> {
	for (let k = 0; ; k++) {
		try {
			return await fazer();
		} catch (e) {
			if (k >= Math.min(vezes, ESPERAS_CURTAS.length) || !falhaPassageira(e)) throw e;
			await new Promise((r) => setTimeout(r, ESPERAS_CURTAS[k]));
		}
	}
}

/**
 * Para um aviso que não pode se perder: se o Discord recusar o conteúdo (um ícone que não existe mais, um texto que
 * passou do tamanho), vai a versão simples no lugar. Assim ele chega e não segura os próximos da fila.
 */
export async function comVersaoSimples<M, T>(completa: M, simples: () => M, fazer: (m: M) => Promise<T>): Promise<T> {
	try {
		return await fazer(completa);
	} catch (e) {
		if (!recusado(e)) throw e;
		console.warn(`O Discord recusou um aviso, e mandei a versão simples: ${(e as Error).message.replace(/\s+/g, ' ')}`);
		return fazer(simples());
	}
}

/** O Discord aceita códigos de mensagem de até 25 caracteres. */
const MAX_CODIGO = 25;

/**
 * O código de umaVezSo que sai sempre igual para a mesma coisa. Para o que é refeito a partir do que
 * ficou salvo (o resultado de um sorteio, uma compra...): nem um reinício no meio repete a mensagem.
 */
export const codigoDe = (...partes: (string | number | boolean | null | undefined)[]): string =>
	createHash('sha256').update(partes.map(String).join('\n')).digest('base64url').slice(0, MAX_CODIGO);

/**
 * Identifica uma mensagem para o Discord: mandada de novo com o mesmo código nos minutos seguintes (porque
 * a resposta da primeira se perdeu), ele devolve a que já saiu em vez de postar duas vezes. Um código
 * comprido demais é resumido, nunca cortado (cortados, dois diferentes poderiam ficar iguais).
 */
export const umaVezSo = (codigo: string = SnowflakeUtil.generate().toString()) => ({
	nonce: codigo.length > MAX_CODIGO ? codigoDe(codigo) : codigo,
	enforceNonce: true,
});

/** Manda no canal, insistindo se o Discord falhar por um instante (sem repetir a mensagem). */
export function mandar(
	canal: { send(m: MessageCreateOptions): Promise<Message> },
	mensagem: MessageCreateOptions,
	{ codigo, vezes }: { codigo?: string; vezes?: number } = {},
): Promise<Message> {
	const pronta = { ...mensagem, ...umaVezSo(codigo) };
	return insistir(() => canal.send(pronta), vezes);
}

/** Abre o canal no Discord. */
export const linkDoCanal = (guildId: string, canalId: string) => `https://discord.com/channels/${guildId}/${canalId}`;
