import { createHmac, randomUUID } from 'node:crypto';
import { lerPedido, type Pedido } from './evento';

/**
 * As chamadas do bot para o serviço de pedidos da loja (`/v1/bot/...`), assinadas no padrão Standard
 * Webhooks: `v1,` + base64 do HMAC-SHA256 de `id.momento.MÉTODO caminho\ncorpo`.
 */

export interface ConexaoDaLoja {
	url: string;
	segredo: string;
}

/** Um motivo que pode aparecer para a pessoa. `codigo` vem da loja; 'rede' = ela não respondeu. */
export class ErroDosPedidos extends Error {
	constructor(
		mensagem: string,
		readonly codigo: string,
	) {
		super(mensagem);
	}
}

const chaveDe = (s: string) => (s.startsWith('whsec_') ? Buffer.from(s.slice(6), 'base64') : Buffer.from(s, 'utf8'));
export const assinar = (segredo: string, id: string, momento: string, conteudo: string) => `v1,${createHmac('sha256', chaveDe(segredo)).update(`${id}.${momento}.${conteudo}`).digest('base64')}`;

/** Quanto espero entre uma tentativa e outra (os testes encurtam). */
export const esperaDaApi = { ms: 800 };
const TENTATIVAS = 3;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pedir(c: ConexaoDaLoja, metodo: 'GET' | 'POST', rota: string, dados: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
	let caminho = `/v1/bot/${rota}`;
	let corpo = '';
	if (metodo === 'GET') {
		const q = new URLSearchParams(Object.entries(dados).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, String(v)])).toString();
		if (q) caminho += `?${q}`;
	} else corpo = JSON.stringify(dados);
	// O mesmo id em todas as tentativas: a loja não repete a ação
	const id = `bot_${randomUUID()}`;
	for (let n = 1; ; n++) {
		let r: Response;
		let d: Record<string, unknown> | null;
		try {
			const momento = String(Math.floor(Date.now() / 1000));
			r = await fetch(c.url + caminho, {
				method: metodo,
				body: metodo === 'GET' ? undefined : corpo,
				headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': momento, 'webhook-signature': assinar(c.segredo, id, momento, `${metodo} ${caminho}\n${corpo}`) },
				redirect: 'error',
				signal: AbortSignal.timeout(10_000),
			});
			d = (await r.json().catch(() => null)) as Record<string, unknown> | null;
		} catch {
			if (n < TENTATIVAS) {
				await esperar(esperaDaApi.ms * n);
				continue;
			}
			throw new ErroDosPedidos('a loja não respondeu', 'rede');
		}
		if (r.ok && d && typeof d === 'object') return d;
		if (r.status >= 500 && n < TENTATIVAS) {
			await esperar(esperaDaApi.ms * n);
			continue;
		}
		if (r.status >= 500) throw new ErroDosPedidos(`a loja está com problema (erro ${r.status})`, 'rede');
		if (r.ok) throw new ErroDosPedidos('a loja mandou uma resposta que não entendi', 'resposta');
		const codigo = typeof d?.erro === 'string' ? d.erro.slice(0, 60) : `http_${r.status}`;
		const mensagem = typeof d?.mensagem === 'string' && d.mensagem.trim() ? d.mensagem.trim().slice(0, 300) : null;
		if (mensagem) throw new ErroDosPedidos(mensagem, codigo);
		if (r.status === 401 || r.status === 403) throw new ErroDosPedidos('a loja recusou o segredo: confira se é o mesmo BOT_SEGREDO do serviço de pedidos', codigo);
		throw new ErroDosPedidos(r.status === 404 ? 'a loja não encontrou isso' : `a loja respondeu com o erro ${r.status}`, codigo);
	}
}

const varios = (v: unknown): Pedido[] => (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => lerPedido(x) ?? []);

export interface Atendente {
	id: string;
	nome: string;
}
export const api = {
	saude: (c: ConexaoDaLoja) => pedir(c, 'GET', 'saude'),
	teste: (c: ConexaoDaLoja, categoria: string, entrega: boolean) => pedir(c, 'POST', 'teste', { categoria, entrega }),
	pedidos: async (c: ConexaoDaLoja, filtro: { discord_id?: string; categoria?: string; status?: string; abertos?: 1 }) => varios((await pedir(c, 'GET', 'pedidos', filtro)).pedidos),
	pedido: async (c: ConexaoDaLoja, numero: string) => varios((await pedir(c, 'GET', 'pedido', { numero })).pedidos),
	vincular: async (c: ConexaoDaLoja, numero: string, email: string, discordId: string) => varios((await pedir(c, 'POST', 'vincular', { numero, email, discord_id: discordId })).pedidos),
	ticket: async (c: ConexaoDaLoja, numero: string, ticketId: string, discordId: string) => lerPedido((await pedir(c, 'POST', 'ticket', { numero, ticket_id: ticketId, discord_id: discordId })).pedido),
	status: async (c: ConexaoDaLoja, numero: string, status: string, atendente: Atendente, o: { nota?: string; comprovante?: string }) => lerPedido((await pedir(c, 'POST', 'status', { numero, status, atendente, ...o })).pedido),
	/** A chave completa: só para mostrar a quem pediu. Nunca guardar nem registrar. */
	async pix(c: ConexaoDaLoja, numero: string, atendenteId: string, corrigir?: string): Promise<{ chave: string | null; tipo: string | null }> {
		const r = await pedir(c, 'POST', 'pix', { numero, atendente: { id: atendenteId }, ...(corrigir ? { chave: corrigir } : {}) });
		const p = (r.pix && typeof r.pix === 'object' ? r.pix : r) as Record<string, unknown>;
		return { chave: typeof p.chave === 'string' && p.chave.trim() ? p.chave.trim().slice(0, 100) : null, tipo: typeof p.tipo === 'string' ? p.tipo : null };
	},
	eventos: async (c: ConexaoDaLoja, limite: number): Promise<unknown[]> => {
		const { eventos } = await pedir(c, 'GET', 'eventos', { limite });
		if (!Array.isArray(eventos)) throw new ErroDosPedidos('a loja mandou uma resposta que não entendi', 'resposta');
		return eventos;
	},
	confirmar: (c: ConexaoDaLoja, ids: string[]) => pedir(c, 'POST', 'eventos/confirmar', { ids }),
	reenviar: (c: ConexaoDaLoja) => pedir(c, 'POST', 'eventos/reenviar'),
};
