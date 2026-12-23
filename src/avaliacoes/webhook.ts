import type { Client } from 'discord.js';
import { buscarPedidoParaPontos, lojaConfigurada, ErroDaLoja } from '../loja/ereemby';
import { linkHttp, type Avaliacao } from '../loja/loja-publica';
import { apiDoSite, pedirApiDoSite } from '../pontos/vinculos';
import { falhaPassageira } from '../util/discord';
import { buscarUsuario } from '../util/membros';

/**
 * Feedbacks do site pelo webhook da Ereemby. A hospedagem do bot não recebe requisições de fora:
 * a Ereemby manda cada avaliação nova (o evento feedback_create) para a API do Kiro na Cloudflare,
 * que confere a assinatura e guarda só o que vai para o Discord. O bot lê essa fila a cada minuto.
 *
 * O evento não traz o nome nem a foto de quem avaliou: o bot procura o pedido na API da loja e, se o
 * cliente ligou o Discord na conta da loja, usa o nome e a foto do Discord dele.
 */

/** Uma avaliação da fila do Worker, já como as da parte pública (mais o pedido e se está aprovada). */
export interface AvaliacaoDoWebhook extends Avaliacao {
	seq: number;
	aprovada: boolean;
	pedidoId: string | null;
	/** O nome e a imagem do produto no momento da compra (para quando ele não está mais no catálogo). */
	produtoNome: string | null;
	varianteNome: string | null;
	imagemDoProduto: string | null;
}

/** O webhook está pronto do lado do bot: a API do Kiro (URL e segredo do bot) configurada. */
export const webhookConfigurado = () => apiDoSite() !== null;
/** O endereço para colar na Ereemby (Integrações → Webhook → Criar webhook). */
export const enderecoDoWebhook = () => {
	const api = apiDoSite();
	return api ? `${api.url}/v1/ereemby/webhook` : null;
};

const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export function lerDoWebhook(bruto: unknown): AvaliacaoDoWebhook | null {
	if (!bruto || typeof bruto !== 'object') return null;
	const o = bruto as Record<string, unknown>;
	const seq = typeof o.seq === 'number' && Number.isSafeInteger(o.seq) && o.seq > 0 ? o.seq : null;
	const id = texto(o.id, 80);
	const nota = typeof o.nota === 'number' ? Math.round(o.nota) : Number.NaN;
	const criada = Date.parse(texto(o.criada_em, 40) ?? texto(o.recebida_em, 40) ?? '');
	if (!seq || !id || !(nota >= 1 && nota <= 5)) return null;
	const lista = (v: unknown, max: number) => (Array.isArray(v) ? v.map((x) => texto(x, max)).filter((x): x is string => !!x) : []);
	return {
		seq,
		id: `wh_${id}`,
		produtoId: texto(o.produto_id, 80),
		varianteId: texto(o.variante_id, 80),
		nota,
		comentario: texto(o.comentario, 2000),
		anonima: o.anonima === true,
		autor: null,
		imagens: lista(o.imagens, 1000).map(linkHttp).filter((u): u is string => !!u).slice(0, 10),
		opinioes: lista(o.opcoes, 60).slice(0, 10),
		resposta: null,
		criadaEm: Number.isFinite(criada) ? criada : Date.now(),
		aprovada: o.aprovada === true,
		pedidoId: texto(o.pedido_id, 80),
		produtoNome: texto(o.produto_nome, 200),
		varianteNome: texto(o.variante_nome, 200),
		imagemDoProduto: linkHttp(o.imagem),
	};
}

/** As avaliações da fila depois de `depois` (ou as `ultimas` mais recentes), e o último seq do Worker. */
export async function buscarDoWebhook(op: { depois: number; limite?: number } | { ultimas: number }): Promise<{ itens: AvaliacaoDoWebhook[]; ultimo: number }> {
	const api = apiDoSite();
	if (!api) throw new Error('a API do Kiro na Cloudflare não está configurada');
	const rota = 'ultimas' in op ? `/v1/bot/avaliacoes?ultimas=${op.ultimas}` : `/v1/bot/avaliacoes?depois=${op.depois}&limite=${op.limite ?? 50}`;
	const r = await pedirApiDoSite<{ itens?: unknown[]; ultimo_seq?: unknown }>(api, rota);
	const ultimo = typeof r.ultimo_seq === 'number' && Number.isSafeInteger(r.ultimo_seq) && r.ultimo_seq >= 0 ? r.ultimo_seq : 0;
	const itens = (r.itens ?? []).map(lerDoWebhook).filter((a): a is AvaliacaoDoWebhook => !!a).sort((x, y) => x.seq - y.seq);
	return { itens, ultimo };
}

const autores = new Map<string, { nome: string; avatar: string | null } | null>();

/**
 * Quem avaliou: pelo pedido, o Discord que o cliente ligou na conta da loja (nome e foto do Discord).
 * Anônima nunca procura. Sem pedido, sem a loja conectada ou sem o Discord ligado: null.
 */
export async function autorDaAvaliacao(a: AvaliacaoDoWebhook, client: Client | undefined): Promise<{ nome: string; avatar: string | null } | null> {
	if (a.anonima || !a.pedidoId || !client || !lojaConfigurada()) return null;
	if (autores.has(a.pedidoId)) return autores.get(a.pedidoId)!;
	let autor: { nome: string; avatar: string | null } | null = null;
	try {
		const pedido = await buscarPedidoParaPontos(a.pedidoId, true);
		const u = pedido?.discordId ? await buscarUsuario(client, pedido.discordId) : null;
		if (u) autor = { nome: u.globalName ?? u.username, avatar: u.displayAvatarURL({ extension: 'png', size: 128 }) };
	} catch (e) {
		// A loja ou o Discord não respondeu: sem o nome agora, mas pergunto de novo na próxima vez
		if (falhaPassageira(e) || (e instanceof ErroDaLoja && (e.tipo === 'fora' || e.tipo === 'limite'))) return null;
		// Pedido não achado ou chave sem customers:read: sem o nome
	}
	if (autores.size > 500) autores.clear();
	autores.set(a.pedidoId, autor);
	return autor;
}

/** Para os testes. */
export const _esquecerAutores = () => autores.clear();
