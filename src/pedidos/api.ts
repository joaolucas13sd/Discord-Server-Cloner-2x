import { randomUUID, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { lerPedido, type Pedido } from './evento';

/** As chamadas do bot para o serviço de pedidos da loja (`/v1/bot/...`), pelo módulo que a loja entregou. */

export interface ConexaoDaLoja {
	url: string;
	segredo: string;
}

/** Um motivo que pode aparecer para a pessoa. `codigo` vem da loja; 'rede' = ela não respondeu. */
export class ErroDosPedidos extends Error {
	constructor(
		mensagem: string,
		readonly codigo: string,
		readonly status?: number,
	) {
		super(mensagem);
	}
}

/** O que aconteceu com uma DM. `ok` só depois que o Discord devolveu a mensagem. */
interface ResultadoDoEnvio {
	id: string;
	ok: boolean;
	motivo?: string;
	codigo?: number | string;
}
/** O que uso do módulo da loja (rdn-loja.mjs, copiado sem mudar nada: ele assina, tenta de novo e lê os erros). */
export interface Loja {
	saude(): Promise<unknown>;
	pedidos(filtro: Record<string, unknown>): Promise<unknown>;
	pedido(numero: string): Promise<unknown>;
	vincular(numero: string, email: string, discordId: string): Promise<unknown>;
	ticket(numero: string, ticketId: string, discordId: string): Promise<unknown>;
	status(numero: string, status: string, atendente: Atendente, o: { nota?: string; comprovante?: string }): Promise<unknown>;
	pix(numero: string, atendente: { id: string }, chave?: string): Promise<unknown>;
	eventos(limite: number): Promise<unknown>;
	confirmar(ids: string[]): Promise<unknown>;
	reenviar(): Promise<unknown>;
	teste(categoria: string, entrega: boolean): Promise<unknown>;
	restockPegar(limite: number): Promise<unknown>;
	restockResultado(resultados: ResultadoDoEnvio[]): Promise<unknown>;
	restockSaude(): Promise<unknown>;
	entregaPegar(limite: number): Promise<unknown>;
	entregaResultado(resultados: (ResultadoDoEnvio & { discord_id?: string; mensagem_id?: string; canal_id?: string })[]): Promise<{ registrados: number; recusados: unknown[] }>;
	entregas(filtro: Record<string, unknown>): Promise<unknown>;
	entregaDetalhe(id: string): Promise<unknown>;
	entregaLiberar(id: string, atendente: Atendente, o: { conteudo?: string; instrucoes?: string }): Promise<unknown>;
	entregaReenviar(id: string, atendente: Atendente): Promise<unknown>;
	entregaCancelar(id: string, atendente: Atendente, nota?: string): Promise<unknown>;
	entregaFormatos(): Promise<unknown>;
	entregaFormato(alvo: string, atendente: Atendente, dados: { formato: string; liberacao: 'automatica' | 'manual'; instrucoes?: string; link?: string } | { remover: true }): Promise<unknown>;
	entregaSaude(): Promise<unknown>;
	feedbackPegar(limite: number): Promise<unknown>;
	feedbackConfirmar(ids: string[]): Promise<unknown>;
	feedbackLembrete(id: string): Promise<unknown>;
	feedbackEncerrar(id: string, motivo: string): Promise<unknown>;
	feedbackAvaliacoes(avaliacoes: { id: string; pedido_id: string; produto_id: string | null; variante_id: string | null; criada_em: string }[]): Promise<unknown>;
	feedbackSaude(): Promise<unknown>;
}
interface ModuloDaLoja {
	LojaRoblox: new (c: ConexaoDaLoja) => Loja;
	assinar(segredo: string, id: string, momento: string, conteudo: string): string;
}
// O tsc troca import() por require() neste projeto, e o módulo da loja é ESM: assim o import() chega inteiro ao Node
const importar = new Function('url', 'return import(url)') as (url: string) => Promise<ModuloDaLoja>;
let modulo: Promise<ModuloDaLoja> | null = null;
const SEM_ASSINATURA = 'resposta_sem_assinatura';
const carregar = () => (modulo ??= importar(pathToFileURL(path.join(__dirname, 'rdn-loja.mjs')).href));

/** Uma chamada pelo módulo da loja, com o erro num texto que a pessoa entende. */
export const chamar = <T>(c: ConexaoDaLoja, pedir: (loja: Loja) => Promise<T>): Promise<T> => traduzindo(async (m) => pedir(new m.LojaRoblox(c)));

/** A resposta foi assinada pelo site, com o mesmo segredo, para este pedido (o mesmo `webhook-id`) e agora? */
function respostaConfere(r: Response, corpo: string, id: string, segredo: string, assinar: ModuloDaLoja['assinar']): boolean {
	const momento = r.headers.get('webhook-timestamp') ?? '';
	if (r.headers.get('webhook-id') !== id || !/^\d{1,12}$/.test(momento) || Math.abs(Date.now() / 1000 - Number(momento)) > 300) return false;
	const certa = Buffer.from(assinar(segredo, id, momento, corpo));
	return (r.headers.get('webhook-signature') ?? '').split(' ').some((a) => {
		const veio = Buffer.from(a);
		return veio.length === certa.length && timingSafeEqual(veio, certa);
	});
}
const lerJson = (t: string): unknown => {
	try {
		return JSON.parse(t);
	} catch {
		return null;
	}
};

/**
 * Uma rota de /v1/bot/ que o módulo da loja não tem, com a mesma assinatura. Uma tentativa só. Com `respostaAssinada`, o
 * site também assina a resposta, e sem a assinatura certa não uso nada dela.
 */
export const chamarAssinado = (c: ConexaoDaLoja, metodo: 'GET' | 'POST', rota: string, dados: Record<string, unknown>, { respostaAssinada = false } = {}): Promise<unknown> =>
	traduzindo(async ({ assinar }) => {
		const busca = metodo === 'GET' ? new URLSearchParams(Object.entries(dados).flatMap(([k, v]) => (v === null || v === undefined ? [] : [[k, String(v)]]))).toString() : '';
		const caminho = `/v1/bot/${rota}${busca && `?${busca}`}`;
		const corpo = metodo === 'POST' ? JSON.stringify(dados) : '';
		const id = `bot_${randomUUID()}`;
		const momento = String(Math.floor(Date.now() / 1000));
		const r = await fetch(c.url + caminho, {
			method: metodo,
			body: corpo || undefined,
			headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': momento, 'webhook-signature': assinar(c.segredo, id, momento, `${metodo} ${caminho}\n${corpo}`) },
			// Nunca sigo um redirecionamento: a assinatura iria junto
			redirect: 'error',
			signal: AbortSignal.timeout(10_000),
		}).catch(() => {
			throw Object.assign(new Error(), { codigo: 'rede' });
		});
		const cru = await r.text().catch(() => '');
		if (respostaAssinada && r.ok && !respostaConfere(r, cru, id, c.segredo, assinar)) throw Object.assign(new Error(), { codigo: SEM_ASSINATURA });
		const resposta = lerJson(cru) as { mensagem?: unknown; erro?: unknown } | null;
		if (r.ok && resposta) return resposta;
		throw Object.assign(new Error(typeof resposta?.mensagem === 'string' ? resposta.mensagem : ''), { codigo: resposta?.erro, status: r.ok ? undefined : r.status });
	});

async function traduzindo<T>(pedir: (m: ModuloDaLoja) => Promise<T>): Promise<T> {
	const m = await carregar();
	try {
		return await pedir(m);
	} catch (e) {
		const { codigo, status, message } = e as { codigo?: unknown; status?: unknown; message?: unknown };
		if (codigo === 'rede') throw new ErroDosPedidos('a loja não respondeu', 'rede');
		if (codigo === SEM_ASSINATURA) throw new ErroDosPedidos('a resposta do site veio sem a assinatura certa, e não usei nada dela', SEM_ASSINATURA);
		if (typeof status !== 'number') throw new ErroDosPedidos('a loja mandou uma resposta que não entendi', 'resposta');
		if (status >= 500) throw new ErroDosPedidos(`a loja está com problema (erro ${status})`, 'rede');
		if (status === 401) throw new ErroDosPedidos('a loja recusou o segredo: confira se é o mesmo BOT_SEGREDO do serviço de pedidos', 'assinatura');
		const texto = typeof message === 'string' && message.trim() && message !== `Erro ${status}` ? message.trim().slice(0, 300) : status === 404 ? 'a loja não encontrou isso' : `a loja respondeu com o erro ${status}`;
		throw new ErroDosPedidos(texto, typeof codigo === 'string' ? codigo.slice(0, 60) : `http_${status}`, status);
	}
}

const varios = (v: unknown): Pedido[] => (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => lerPedido(x) ?? []);

export interface Atendente {
	id: string;
	nome: string;
}
export const api = {
	saude: (c: ConexaoDaLoja) => chamar(c, (l) => l.saude()),
	teste: (c: ConexaoDaLoja, categoria: string, entrega: boolean) => chamar(c, (l) => l.teste(categoria, entrega)),
	pedidos: async (c: ConexaoDaLoja, filtro: { discord_id?: string; categoria?: string; status?: string; abertos?: 1 }) => varios(await chamar(c, (l) => l.pedidos(filtro))),
	pedido: async (c: ConexaoDaLoja, numero: string) => varios(await chamar(c, (l) => l.pedido(numero))),
	vincular: async (c: ConexaoDaLoja, numero: string, email: string, discordId: string) => varios(await chamar(c, (l) => l.vincular(numero, email, discordId))),
	ticket: async (c: ConexaoDaLoja, numero: string, ticketId: string, discordId: string) => lerPedido(await chamar(c, (l) => l.ticket(numero, ticketId, discordId))),
	status: async (c: ConexaoDaLoja, numero: string, status: string, atendente: Atendente, o: { nota?: string; comprovante?: string }) => lerPedido(await chamar(c, (l) => l.status(numero, status, atendente, o))),
	/** A chave completa: só para mostrar a quem pediu. Nunca guardar nem registrar. */
	async pix(c: ConexaoDaLoja, numero: string, atendenteId: string, corrigir?: string): Promise<{ chave: string | null; tipo: string | null }> {
		const r = (await chamar(c, (l) => l.pix(numero, { id: atendenteId }, corrigir))) as Record<string, unknown> | null;
		const p = (r?.pix && typeof r.pix === 'object' ? r.pix : (r ?? {})) as Record<string, unknown>;
		return { chave: typeof p.chave === 'string' && p.chave.trim() ? p.chave.trim().slice(0, 100) : null, tipo: typeof p.tipo === 'string' ? p.tipo : null };
	},
	eventos: async (c: ConexaoDaLoja, limite: number): Promise<unknown[]> => {
		const eventos = await chamar(c, (l) => l.eventos(limite));
		if (!Array.isArray(eventos)) throw new ErroDosPedidos('a loja mandou uma resposta que não entendi', 'resposta');
		return eventos;
	},
	confirmar: (c: ConexaoDaLoja, ids: string[]) => chamar(c, (l) => l.confirmar(ids)),
	reenviar: (c: ConexaoDaLoja) => chamar(c, (l) => l.reenviar()),
};
