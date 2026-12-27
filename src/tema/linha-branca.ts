import { ComponentType, DiscordAPIError, RESTJSONErrorCodes, type AttachmentPayload, type Client, type Guild, type GuildTextBasedChannel, type Message, type MessageEditOptions } from 'discord.js';
import { mudarModulo, verModulo } from '../armazenamento';
import { lerAte } from '../util/baixar';
import { permissoesFaltando } from '../util/canais';
import { falhaPassageira } from '../util/discord';
import { plural } from '../util/texto';

/**
 * Quase toda mensagem do bot tinha uma linha branca do lado (a cor do tema). As de agora já nascem sem ela; aqui, as que
 * estavam nos canais também perdem a linha, uma vez só em cada servidor. Só a cor muda: os textos, os botões e as imagens
 * ficam iguais. Outra cor na linha tem um motivo (deu certo, precisa de atenção, a cor que a equipe escolheu) e fica.
 */

const BRANCA = 0xffffff;
const MODULO = 'linha_branca';
interface Andamento {
	pronto: boolean;
	vezes: number;
}
const padrao = (): Andamento => ({ pronto: false, vezes: 0 });

/** Até onde olho em cada canal: 5 páginas de 100 mensagens. */
const PAGINAS = 5;
/** As imagens de uma mensagem passam pela memória, que é pouca (100 MB): acima disso, ela fica como está. */
const MAX_DOS_ARQUIVOS = 4 * 1024 * 1024;
/** O que falhou por um instante (ou passou do limite de edições do Discord) espera uma hora. Na terceira vez, desisto. */
const DE_NOVO = 60 * 60_000;
const MAX_VEZES = 3;

let pausa = 1000;
/** Para os testes: sem esperar entre uma mensagem e outra. */
export const _mudarPausa = (ms: number) => void (pausa = ms);

type Componente = ReturnType<Message['components'][number]['toJSON']>;
const temLinha = (c: Componente) => c.type === ComponentType.Container && c.accent_color === BRANCA;

/** As imagens e os arquivos que os componentes mostram, em qualquer nível. */
function* midias(x: unknown): Generator<{ url: string }> {
	if (!x || typeof x !== 'object') return;
	for (const [k, v] of Object.entries(x)) {
		if ((k === 'media' || k === 'file') && typeof (v as { url?: unknown } | null)?.url === 'string') yield v as { url: string };
		else yield* midias(v);
	}
}

/** O nome de um arquivo que está no Discord (null = a imagem é de outro site, e continua lá). */
function nomeNoDiscord(link: string): string | null {
	const url = new URL(link);
	return /^(?:cdn\.discordapp\.com|media\.discordapp\.net)$/.test(url.hostname) ? decodeURIComponent(url.pathname.split('/').at(-1) ?? '') : null;
}

/**
 * A mensagem sem a linha. Numa edição, o Discord só guarda os arquivos que vão junto: os dela vão de novo, iguais. null =
 * um deles não existe mais ou é grande demais, e ela fica como está.
 */
async function semLinha(m: Message): Promise<MessageEditOptions | null> {
	const components = structuredClone(m.components.map((c) => c.toJSON()));
	for (const c of components) if (c.type === ComponentType.Container && temLinha(c)) delete c.accent_color;
	const files: AttachmentPayload[] = [];
	let resta = MAX_DOS_ARQUIVOS;
	for (const media of midias(components)) {
		const nome = nomeNoDiscord(media.url);
		if (nome === null) continue;
		const r = await fetch(media.url, { signal: AbortSignal.timeout(30_000) });
		if (r.status >= 500 || r.status === 429) throw new Error(`o Discord respondeu ${r.status} para um arquivo`);
		const dados = r.ok ? await lerAte(r, resta) : null;
		if (!dados) return null;
		resta -= dados.length;
		const name = files.some((f) => f.name === nome) ? `${files.length}-${nome}` : nome;
		files.push({ attachment: dados, name });
		media.url = `attachment://${name}`;
	}
	return { components, files, attachments: [], allowedMentions: { parse: [] } };
}

async function limparMensagem(canal: GuildTextBasedChannel, m: Message): Promise<boolean> {
	const edicao = await semLinha(m);
	if (!edicao) return false;
	// Se ela mudou enquanto isso (um pedido que andou, um botão que alguém usou), a de agora já está sem a linha
	const agora = await canal.messages.fetch({ message: m.id, cache: false, force: true });
	if (agora.editedTimestamp !== m.editedTimestamp) return false;
	await canal.messages.edit(m.id, edicao);
	return true;
}

/** Vale tentar mais tarde? Quando o Discord diz que não pode (sem permissão, a mensagem sumiu, tópico arquivado), não. */
const passa = (e: unknown) => !(e instanceof DiscordAPIError) || falhaPassageira(e) || e.code === RESTJSONErrorCodes.MaximumNumberOfEditsToMessagesOlderThanOneHourReached;

/** Limpa as mensagens de um canal. Devolve quantas, e se alguma ficou para depois. */
async function limparCanal(canal: GuildTextBasedChannel, desde: number): Promise<{ feitas: number; faltou: boolean }> {
	const r = { feitas: 0, faltou: false };
	let before: string | undefined;
	for (let n = 0; n < PAGINAS; n++) {
		const pagina = await canal.messages.fetch({ limit: 100, before, cache: false }).catch((e) => void (r.faltou ||= passa(e)));
		if (!pagina) return r;
		for (const m of pagina.values()) {
			if (m.author.id !== canal.client.user.id || !m.components.some((c) => temLinha(c.toJSON()))) continue;
			try {
				if (await limparMensagem(canal, m)) r.feitas++;
			} catch (e) {
				r.faltou ||= passa(e);
				// O Discord não aceita mais edições por agora: o resto deste canal também espera
				if (e instanceof DiscordAPIError && passa(e)) return r;
			}
			await new Promise((ok) => setTimeout(ok, pausa));
		}
		const ultima = pagina.last();
		if (!ultima || pagina.size < 100 || ultima.createdTimestamp < desde) break;
		before = ultima.id;
	}
	return r;
}

/** Passa por todos os canais. Devolve se acabou (ou se já não adianta insistir). */
async function limparServidor(guild: Guild): Promise<boolean> {
	if (verModulo<Andamento>(guild.id, MODULO)?.pronto) return true;
	if (guild.available === false) return false;
	// A vez conta desde o começo: se o bot cair no meio, ele não recomeça isto para sempre
	const { pronto } = mudarModulo(guild.id, MODULO, padrao, (a) => void (a.pronto = ++a.vezes >= MAX_VEZES));
	let feitas = 0;
	let faltou = false;
	for (const canal of guild.channels.cache.values()) {
		if (!canal.isTextBased() || permissoesFaltando(guild, canal, ['ViewChannel', 'ReadMessageHistory']).length) continue;
		const r = await limparCanal(canal, guild.joinedTimestamp);
		feitas += r.feitas;
		faltou ||= r.faltou;
	}
	if (feitas) console.log(`🎨 ${plural(feitas, 'mensagem antiga perdeu', 'mensagens antigas perderam')} a linha branca do lado.`);
	if (!faltou) mudarModulo(guild.id, MODULO, padrao, (a) => void (a.pronto = true));
	return pronto || !faltou;
}

/** Tira a linha branca das mensagens antigas, nos servidores que ainda não passaram por isso. O que ficou para depois volta em uma hora. */
export async function tirarLinhasBrancas(client: Client<true>): Promise<void> {
	let falta = false;
	for (const guild of client.guilds.cache.values()) falta = !(await limparServidor(guild)) || falta;
	if (falta) setTimeout(() => void tirarLinhasBrancas(client).catch((e) => console.warn('Não consegui tirar a linha das mensagens antigas:', e)), DE_NOVO).unref();
}
