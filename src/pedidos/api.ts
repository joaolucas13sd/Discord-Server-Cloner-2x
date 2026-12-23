import { randomUUID } from 'node:crypto';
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

/** O que uso do módulo da loja (rdn-loja.mjs, copiado sem mudar nada: ele assina, tenta de novo e lê os erros). */
interface ModuloDaLoja {
	assinar(segredo: string, id: string, momento: string, conteudo: string): string;
	LojaRoblox: new (c: ConexaoDaLoja) => {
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
	};
}
// O tsc troca import() por require() neste projeto, e o módulo da loja é ESM: assim o import() chega inteiro ao Node
const importar = new Function('url', 'return import(url)') as (url: string) => Promise<ModuloDaLoja>;
let modulo: Promise<ModuloDaLoja> | null = null;
const carregar = () => (modulo ??= importar(pathToFileURL(path.join(__dirname, 'rdn-loja.mjs')).href));

/** Uma chamada pelo módulo da loja, com o erro num texto que a pessoa entende. */
async function chamar<T>(c: ConexaoDaLoja, pedir: (loja: InstanceType<ModuloDaLoja['LojaRoblox']>) => Promise<T>): Promise<T> {
	const { LojaRoblox } = await carregar();
	try {
		return await pedir(new LojaRoblox(c));
	} catch (e) {
		const { codigo, status, message } = e as { codigo?: unknown; status?: unknown; message?: unknown };
		if (codigo === 'rede') throw new ErroDosPedidos('a loja não respondeu', 'rede');
		if (typeof status !== 'number') throw new ErroDosPedidos('a loja mandou uma resposta que não entendi', 'resposta');
		if (status >= 500) throw new ErroDosPedidos(`a loja está com problema (erro ${status})`, 'rede');
		if (status === 401) throw new ErroDosPedidos('a loja recusou o segredo: confira se é o mesmo BOT_SEGREDO do serviço de pedidos', 'assinatura');
		const texto = typeof message === 'string' && message.trim() && message !== `Erro ${status}` ? message.trim().slice(0, 300) : status === 404 ? 'a loja não encontrou isso' : `a loja respondeu com o erro ${status}`;
		throw new ErroDosPedidos(texto, typeof codigo === 'string' ? codigo.slice(0, 60) : `http_${status}`);
	}
}

/** Um POST em /v1/bot/<rota> com a mesma assinatura, para as rotas que o módulo da loja não tem. Uma tentativa só. */
export async function chamarAssinado(c: ConexaoDaLoja, rota: string, dados: unknown): Promise<unknown> {
	const { assinar } = await carregar();
	const caminho = `/v1/bot/${rota}`;
	const corpo = JSON.stringify(dados);
	const id = `bot_${randomUUID()}`;
	const momento = String(Math.floor(Date.now() / 1000));
	let r: Response;
	let resposta: { mensagem?: unknown; erro?: unknown } | null;
	try {
		r = await fetch(c.url + caminho, {
			method: 'POST',
			body: corpo,
			headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': momento, 'webhook-signature': assinar(c.segredo, id, momento, `POST ${caminho}\n${corpo}`) },
			// Nunca sigo um redirecionamento: a assinatura iria junto
			redirect: 'error',
			signal: AbortSignal.timeout(10_000),
		});
		resposta = (await r.json().catch(() => null)) as typeof resposta;
	} catch {
		throw new ErroDosPedidos('o site não respondeu', 'rede');
	}
	if (r.ok && resposta) return resposta;
	if (r.ok) throw new ErroDosPedidos('o site mandou uma resposta que não entendi', 'resposta', r.status);
	const motivo = r.status === 401 ? 'o site recusou o segredo: confira se é o mesmo BOT_SEGREDO do serviço de pedidos' : typeof resposta?.mensagem === 'string' ? resposta.mensagem.trim().slice(0, 300) : `o site respondeu com o erro ${r.status}`;
	throw new ErroDosPedidos(motivo, typeof resposta?.erro === 'string' ? resposta.erro.slice(0, 60) : `http_${r.status}`, r.status);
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
