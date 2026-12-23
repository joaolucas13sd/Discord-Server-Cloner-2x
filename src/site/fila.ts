import type { Client, Guild } from 'discord.js';
import { GLOBAL, lerModulo, mudarModulo, problemaAoSalvar, salvarPendencias } from '../armazenamento';
import { urlValida } from '../pontos/vinculos';
import { cifrar, decifrar } from '../util/cofre';
import { servidorPronto } from '../util/discord';

/**
 * A fila do site: o que o site manda para o bot. A hospedagem do bot não recebe requisições de fora,
 * então o site manda para um Worker da Cloudflare (tools/worker-pedidos), que confere e guarda, e o
 * bot vem buscar a cada poucos segundos. Depois que o bot grava, o Worker apaga os dados.
 *
 * Cada tipo de item (encomenda...) tem um módulo que recebe: `receberDaFila('encomenda', { ... })`.
 * A URL e o segredo vêm do .env (SITE_API_URL e SITE_API_SEGREDO) ou do painel, só pelo dono do bot.
 */

const MODULO = 'fila_do_site';
const USO_DO_SEGREDO = 'fila_do_site:segredo';
const TEMPO_LIMITE = 15_000;
const POR_PAGINA = 25;
const MAX_PAGINAS = 8;
/** O ritmo da leitura e a maior espera quando o Worker não responde (os testes encurtam). */
export const ritmo = { normal: 5000, maior: 5 * 60_000 };

interface DadosDaFila {
	url: string | null;
	/** Cifrado (src/util/cofre.ts). */
	segredo: string | null;
	/** O servidor que recebe: os dados dos clientes não vão para nenhum outro. */
	guildId: string | null;
	seq: number;
	/** A última vez que chegou alguma coisa. */
	ultimoItem: number | null;
}
const padrao = (): DadosDaFila => ({ url: null, segredo: null, guildId: null, seq: 0, ultimoItem: null });
const ler = () => lerModulo(GLOBAL, MODULO, padrao);
const mudar = (f: (d: DadosDaFila) => void) => mudarModulo(GLOBAL, MODULO, padrao, f);

export interface ItemDaFila {
	seq: number;
	/** Único: o mesmo item nunca é tratado duas vezes. */
	id: string;
	tipo: string;
	em: number;
	/** A equipe já foi avisada pela webhook de reserva. */
	avisado: boolean;
	dados: Record<string, unknown>;
}

export interface Recebedor {
	/** Está ligado neste servidor? (com todos desligados, o bot não lê a fila) */
	ligado(guildId: string): boolean;
	/** Guarda o item, sem esperar por nada. Precisa aguentar receber o mesmo item de novo. */
	guardar(guild: Guild, item: ItemDaFila): void;
	/** Depois de guardar tudo da rodada: postar, avisar... */
	depois?(guild: Guild): Promise<void> | void;
	/** A leitura falhou (uma vez por problema) ou voltou (motivo null). */
	aoMudar?(guild: Guild, motivo: string | null): void;
}
const recebedores = new Map<string, Recebedor>();
export const receberDaFila = (tipo: string, r: Recebedor) => void recebedores.set(tipo, r);

// ---------- Conexão ----------

export interface Conexao {
	url: string;
	segredo: string;
	origem: 'env' | 'painel';
}

export function conexaoDoSite(): Conexao | null {
	const url = process.env.SITE_API_URL?.trim().replace(/\/+$/, '');
	const segredo = process.env.SITE_API_SEGREDO?.trim();
	if (url && segredo) return { url, segredo, origem: 'env' };
	const d = ler();
	const aberto = decifrar(d.segredo, USO_DO_SEGREDO);
	return d.url && aberto ? { url: d.url, segredo: aberto, origem: 'painel' } : null;
}
export const servidorDoSite = () => ler().guildId;
export const ultimoItemDoSite = () => ler().ultimoItem;

export const enderecoValido = (url: string) => urlValida(url);

/** Guarda a conexão (null = desconecta) e o servidor que recebe. */
export function salvarConexaoDoSite(c: { url: string; segredo: string } | null, guildId: string | null) {
	mudar((d) => {
		if (d.url !== (c?.url ?? null)) d.seq = 0;
		d.url = c?.url ?? null;
		d.segredo = c ? cifrar(c.segredo, USO_DO_SEGREDO) : null;
		d.guildId = guildId;
	});
	esquecer();
}
export function receberNesteServidor(guildId: string) {
	mudar((d) => void (d.guildId = guildId));
	esquecer();
}

export class ErroDaFila extends Error {
	/** `codigo`: o que o Worker disse, quando ele respondeu com um motivo que o módulo entende. */
	constructor(
		mensagem: string,
		readonly codigo: string | null = null,
	) {
		super(mensagem);
	}
}

async function pedir(c: Conexao, rota: string, corpo?: unknown): Promise<Record<string, unknown>> {
	let r: Response;
	try {
		r = await fetch(c.url + rota, {
			method: corpo === undefined ? 'GET' : 'POST',
			headers: { Authorization: `Bearer ${c.segredo}`, Accept: 'application/json', ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }) },
			body: corpo === undefined ? undefined : JSON.stringify(corpo),
			redirect: 'error',
			signal: AbortSignal.timeout(TEMPO_LIMITE),
		});
	} catch (e) {
		throw new ErroDaFila(e instanceof Error && e.name === 'TimeoutError' ? 'o Worker do site demorou demais para responder' : 'não consegui falar com o Worker do site');
	}
	if (r.status === 401 || r.status === 403) throw new ErroDaFila('o Worker recusou o segredo: confira se é o mesmo SEGREDO_BOT gravado na Cloudflare');
	if (r.status === 404 || r.status === 405) throw new ErroDaFila('esse Worker ainda é o antigo: publique o worker.js novo (tools/worker-pedidos)');
	if (r.status === 503) throw new ErroDaFila('falta o banco D1 ou o SEGREDO_BOT (32 caracteres ou mais) no Worker');
	const j = await r.json().catch(() => null);
	if (!r.ok) throw new ErroDaFila(`o Worker do site respondeu com o erro ${r.status}`, typeof j?.codigo === 'string' ? j.codigo : null);
	if (!j || typeof j !== 'object') throw new ErroDaFila('o Worker do site mandou uma resposta que não entendi');
	return j as Record<string, unknown>;
}

/** Um pedido ao Worker, para os módulos que têm rotas próprias nele (corpo = POST). */
export async function pedirAoSite(rota: string, corpo?: unknown): Promise<Record<string, unknown>> {
	const c = conexaoDoSite();
	if (!c) throw new ErroDaFila('falta conectar o site (Encomendas → Conexão com o site)');
	return pedir(c, rota, corpo);
}

/** Confere o endereço e o segredo sem marcar nada como lido (null = tudo certo). */
export async function testarConexaoDoSite(c: Pick<Conexao, 'url' | 'segredo'>): Promise<string | null> {
	const x: Conexao = { ...c, origem: 'painel' };
	try {
		const saude = await pedir(x, '/v1/saude');
		if (saude.servico !== 'pedidos') return 'esse endereço não é do Worker de pedidos';
		await pedir(x, '/v1/bot/fila?depois=0&limite=1&teste=1');
		return null;
	} catch (e) {
		if (e instanceof ErroDaFila) return e.message;
		throw e;
	}
}

// ---------- Leitura ----------

export interface LeituraDaFila {
	em: number;
	/** null = deu certo. */
	motivo: string | null;
}
let ultima: LeituraDaFila | null = null;
let falhas = 0;
let proxima = 0;
let lendo: Promise<void> | null = null;
/** Até onde o Worker já sabe que eu li. */
let confirmado = 0;
export const leituraDaFila = () => ultima;

function esquecer() {
	ultima = null;
	falhas = 0;
	proxima = 0;
	confirmado = 0;
}

function lerItem(bruto: unknown): ItemDaFila | null {
	if (!bruto || typeof bruto !== 'object') return null;
	const o = bruto as Record<string, unknown>;
	const dados = o.dados;
	if (typeof o.seq !== 'number' || !Number.isSafeInteger(o.seq) || o.seq < 1) return null;
	if (typeof o.id !== 'string' || !/^[\w-]{8,64}$/.test(o.id) || typeof o.tipo !== 'string') return null;
	if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return null;
	const em = typeof o.em === 'number' && o.em > 0 && o.em < 8e15 ? o.em : Date.now();
	return { seq: o.seq, id: o.id, tipo: o.tipo, em, avisado: o.avisado === true, dados: dados as Record<string, unknown> };
}

/**
 * Um item que não consegui guardar não se perde nem segura os outros: os seguintes são guardados (repetidos são
 * reconhecidos pelo id), mas só confirmo até antes dele. Ele continua no Worker, e volta na próxima leitura.
 */
async function lerPaginas(guild: Guild, c: Conexao) {
	let recomecou = false;
	let lidoAte = ler().seq;
	let preso: { seq: number; tipo: string } | null = null;
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const seq = lidoAte;
		const r = await pedir(c, `/v1/bot/fila?depois=${seq}&limite=${POR_PAGINA}`);
		// Trocaram a conexão enquanto a resposta vinha: ela não é mais daqui
		const agora = conexaoDoSite();
		if (agora?.url !== c.url || servidorDoSite() !== guild.id) return;
		const ultimoSeq = typeof r.ultimo_seq === 'number' && Number.isSafeInteger(r.ultimo_seq) ? r.ultimo_seq : null;
		if (ultimoSeq !== null && ultimoSeq < seq && !recomecou) {
			// O banco do Worker foi recriado: leio do começo (o que já guardei é reconhecido pelo id)
			recomecou = true;
			confirmado = 0;
			mudar((d) => void (d.seq = 0));
			lidoAte = 0;
			continue;
		}
		const brutos = Array.isArray(r.itens) ? r.itens : [];
		let maior = seq;
		for (const bruto of brutos) {
			const item = lerItem(bruto);
			const numero = (bruto as { seq?: unknown } | null)?.seq;
			if (typeof numero === 'number' && Number.isSafeInteger(numero)) maior = Math.max(maior, numero);
			const quem = item && recebedores.get(item.tipo);
			if (!quem) {
				console.warn('📥 Fila do site: chegou um item que não conheço; deixei de lado.');
				continue;
			}
			try {
				quem.guardar(guild, item);
			} catch (e) {
				console.error(`📥 Fila do site: não consegui guardar o item ${item.seq} (${item.tipo}):`, e instanceof Error ? e.message : String(e));
				preso ??= item;
			}
		}
		lidoAte = maior;
		const seguro = preso ? preso.seq - 1 : maior;
		if (seguro > ler().seq) {
			mudar((d) => {
				d.seq = seguro;
				d.ultimoItem = Date.now();
			});
		}
		// Só confirmo (e o Worker só apaga) o que está gravado no disco
		if (seguro > confirmado) salvarPendencias();
		if (seguro > confirmado && !problemaAoSalvar()) {
			await pedir(c, '/v1/bot/confirmar', { ate_seq: seguro });
			confirmado = seguro;
		}
		if (brutos.length < POR_PAGINA) break;
	}
	if (preso) throw new ErroDaFila(`não consegui guardar um item que chegou (${preso.tipo} ${preso.seq}); ele continua no Worker e os outros seguem normalmente`);
}

/** Lê a fila agora. Duas leituras nunca andam juntas. */
export function lerFila(client: Client<true>): Promise<void> {
	lendo ??= (async () => {
		const c = conexaoDoSite();
		const guild = servidorPronto(client, servidorDoSite());
		if (!c || !guild) return;
		const antes = ultima?.motivo ?? null;
		try {
			await lerPaginas(guild, c);
			falhas = 0;
			proxima = 0;
			ultima = { em: Date.now(), motivo: null };
		} catch (e) {
			if (!(e instanceof ErroDaFila)) console.error('📥 Fila do site: erro inesperado:', e instanceof Error ? e.message : String(e));
			falhas++;
			proxima = Date.now() + Math.min(ritmo.maior, ritmo.normal * 2 ** Math.min(falhas, 7));
			ultima = { em: Date.now(), motivo: e instanceof ErroDaFila ? e.message : 'erro inesperado ao ler a fila' };
		}
		// Uma falha passageira não vira aviso: só na terceira seguida
		if (falhas === 3) for (const r of recebedores.values()) if (r.ligado(guild.id)) r.aoMudar?.(guild, ultima.motivo);
		if (!falhas && antes && avisou) for (const r of recebedores.values()) if (r.ligado(guild.id)) r.aoMudar?.(guild, null);
		avisou = falhas >= 3;
		for (const r of recebedores.values()) {
			try {
				await r.depois?.(guild);
			} catch (e) {
				console.error('📥 Fila do site: erro ao tratar o que chegou:', e instanceof Error ? e.message : String(e));
			}
		}
	})().finally(() => {
		lendo = null;
	});
	return lendo;
}
let avisou = false;

let relogio: NodeJS.Timeout | null = null;

export async function rodadaDaFila(client: Client<true>) {
	const guildId = servidorDoSite();
	if (!guildId || Date.now() < proxima || ![...recebedores.values()].some((r) => r.ligado(guildId))) return;
	await lerFila(client);
}

export function iniciarFila(client: Client<true>) {
	pararFila();
	relogio = setInterval(() => void rodadaDaFila(client).catch((e) => console.error('📥 Fila do site:', e instanceof Error ? e.message : String(e))), ritmo.normal);
	relogio.unref();
}
export function pararFila() {
	if (relogio) clearInterval(relogio);
	relogio = null;
	esquecer();
	avisou = false;
}
