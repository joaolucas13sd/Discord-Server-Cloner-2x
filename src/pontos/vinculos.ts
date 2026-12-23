import { configDosPontos, hashDoEmail, pontos, transacao, type LeituraDaLoja, type Transacao } from './banco';
import { creditarAguardando, type Aviso } from './sincronizar';

/**
 * Kiro Points: os vínculos enviados pelo site (conta da loja ↔ conta do Discord).
 *
 * O site manda o vínculo para a API de vínculos (o Worker da Cloudflare em tools/kiro-points-api):
 * a hospedagem do bot (Discloud, plano Gold) não recebe requisições de fora, então o bot pergunta
 * ao Worker o que mudou (GET /v1/bot/mudancas) e confirma o que leu (POST /v1/bot/confirmar): aí o
 * Worker apaga o e-mail das mudanças. O e-mail só passa por aqui: vira hash na hora e nunca é
 * guardado. Um vínculo novo dá na hora os pontos das compras desse e-mail que esperavam o vínculo.
 *
 * A URL e o segredo do bot vêm de KIRO_API_URL e KIRO_API_SEGREDO (ou o dono do bot cola no painel).
 */

const TEMPO_LIMITE = 15_000;
const POR_PAGINA = 100;
const MAX_PAGINAS = 5;
const ID_DO_DISCORD = /^\d{5,25}$/;

export interface MudancaDoSite {
	seq: number;
	tipo: 'vinculo' | 'desvinculo';
	/** Só nas mudanças ainda não confirmadas (o Worker apaga depois da confirmação). */
	email: string | null;
	discord_id: string | null;
	ereemby_cliente_id: string | null;
	verificacao: string | null;
	em: string;
}

const urlDoEnv = () => process.env.KIRO_API_URL?.trim() ?? '';
const segredoDoEnv = () => process.env.KIRO_API_SEGREDO?.trim() ?? '';

/** A URL (sem barra no fim) e o segredo em uso: os do .env valem mais que os do painel. */
export function apiDoSite(): { url: string; segredo: string; origem: 'env' | 'painel' } | null {
	if (urlDoEnv() && segredoDoEnv()) return { url: urlDoEnv().replace(/\/+$/, ''), segredo: segredoDoEnv(), origem: 'env' };
	const s = configDosPontos().site;
	if (s.url && s.segredo) return { url: s.url.replace(/\/+$/, ''), segredo: s.segredo, origem: 'painel' };
	return null;
}

/** Endereço aceito para a API: https (ou http só para testes no próprio computador). */
export function urlValida(url: string): boolean {
	try {
		const u = new URL(url);
		if (u.username || u.password || u.search || u.hash) return false;
		if (u.protocol === 'https:') return true;
		return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
	} catch {
		return false;
	}
}

let ultima: LeituraDaLoja | null = null;
/** Até onde o Worker já sabe que o bot leu (para não confirmar a mesma coisa a cada rodada). */
let confirmadoAte = 0;
export const leituraDoSite = () => ultima ?? configDosPontos().site.ultimaLeitura;

class ErroDoSite extends Error {}

export async function pedirApiDoSite<T>(api: { url: string; segredo: string }, rota: string, init: RequestInit = {}): Promise<T> {
	let r: Response;
	try {
		r = await fetch(api.url + rota, {
			...init,
			headers: { Authorization: `Bearer ${api.segredo}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
			signal: AbortSignal.timeout(TEMPO_LIMITE),
		});
	} catch (e) {
		throw new ErroDoSite(`não consegui falar com a API de vínculos (${e instanceof Error && e.name === 'TimeoutError' ? 'demorou demais' : e instanceof Error ? e.message : String(e)})`);
	}
	if (r.status === 401 || r.status === 403) throw new ErroDoSite('a API de vínculos recusou o segredo do bot (confira KIRO_SEGREDO_BOT no Worker e o segredo colado aqui)');
	if (!r.ok) throw new ErroDoSite(`a API de vínculos respondeu com o erro ${r.status}`);
	try {
		return (await r.json()) as T;
	} catch {
		throw new ErroDoSite('a resposta da API de vínculos chegou incompleta');
	}
}

function lerMudanca(bruto: unknown): MudancaDoSite | null {
	if (!bruto || typeof bruto !== 'object') return null;
	const m = bruto as Record<string, unknown>;
	const seq = typeof m.seq === 'number' && Number.isSafeInteger(m.seq) && m.seq > 0 ? m.seq : null;
	if (!seq || (m.tipo !== 'vinculo' && m.tipo !== 'desvinculo')) return null;
	const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
	const discord = texto(m.discord_id);
	const cliente = texto(m.ereemby_cliente_id);
	return {
		seq,
		tipo: m.tipo,
		email: texto(m.email),
		discord_id: discord && ID_DO_DISCORD.test(discord) ? discord : null,
		ereemby_cliente_id: cliente && /^cus_[A-Za-z0-9_-]{1,64}$/.test(cliente) ? cliente : null,
		verificacao: texto(m.verificacao)?.slice(0, 40) ?? null,
		em: texto(m.em) ?? '',
	};
}

/** Aplica uma mudança do site (vínculo novo ou desfeito). */
export function aplicarVinculo(t: Transacao, m: MudancaDoSite): Aviso[] {
	if (m.tipo === 'vinculo') {
		if (!m.email || !m.discord_id) {
			t.descartar();
			return [];
		}
		const h = hashDoEmail(m.email);
		// Um Discord para um e-mail: o vínculo novo tira o antigo desse Discord
		for (const [k, v] of Object.entries(t.e.vinculos)) if (v.discordId === m.discord_id && k !== h) delete t.e.vinculos[k];
		t.e.vinculos[h] = { discordId: m.discord_id, clienteId: m.ereemby_cliente_id, verificacao: m.verificacao ?? 'site', em: t.agora };
		const carteira = t.e.carteiras[m.discord_id];
		if (carteira && m.ereemby_cliente_id) carteira.clienteId = m.ereemby_cliente_id;
		return creditarAguardando(t, h, m.discord_id, 'site');
	}
	let mudou = false;
	if (m.email) {
		const h = hashDoEmail(m.email);
		if (t.e.vinculos[h]) {
			delete t.e.vinculos[h];
			mudou = true;
		}
	}
	if (m.discord_id) {
		for (const [k, v] of Object.entries(t.e.vinculos)) {
			if (v.discordId !== m.discord_id) continue;
			delete t.e.vinculos[k];
			mudou = true;
		}
	}
	if (!mudou) t.descartar();
	return [];
}

/** Uma rodada de leitura dos vínculos do site (não faz nada se a API não está configurada). */
export async function lerVinculosDoSite(): Promise<{ ok: boolean; motivo: string | null; lidos: number; avisos: Aviso[] }> {
	const api = apiDoSite();
	const avisos: Aviso[] = [];
	if (!api) return { ok: false, motivo: 'a API de vínculos do site não está configurada', lidos: 0, avisos };
	let seq = pontos().config.site.seq;
	const inicio = seq;
	let lidos = 0;
	let leitura: LeituraDaLoja;
	let recomecou = false;
	try {
		for (let n = 0; n < MAX_PAGINAS; n++) {
			const r = await pedirApiDoSite<{ itens?: unknown[]; ultimo_seq?: unknown }>(api, `/v1/bot/mudancas?depois=${seq}&limite=${POR_PAGINA}`);
			// O banco do Worker foi recriado (o último seq dele é menor que o meu): leio do começo
			const ultimoSeq = typeof r.ultimo_seq === 'number' && Number.isSafeInteger(r.ultimo_seq) && r.ultimo_seq >= 0 ? r.ultimo_seq : null;
			if (ultimoSeq !== null && seq > ultimoSeq && !recomecou) {
				console.warn(`🪙 Kiro Points: a API de vínculos está no seq ${ultimoSeq} e eu no ${seq}; o banco dela foi recriado, então leio do começo.`);
				recomecou = true;
				seq = 0;
				confirmadoAte = 0;
				n--;
				continue;
			}
			const itens = (r.itens ?? []).map(lerMudanca).filter((m): m is MudancaDoSite => !!m && m.seq > seq).sort((a, b) => a.seq - b.seq);
			for (const m of itens) {
				avisos.push(...transacao((t) => aplicarVinculo(t, m)));
				seq = m.seq;
				lidos++;
			}
			if ((r.itens?.length ?? 0) < POR_PAGINA) break;
		}
		leitura = { em: Date.now(), ok: true, motivo: null, lidos };
	} catch (e) {
		leitura = { em: Date.now(), ok: false, motivo: e instanceof Error ? e.message : String(e), lidos };
	}
	ultima = leitura;
	const antes = configDosPontos().site.ultimaLeitura;
	if (seq !== inicio || antes?.ok !== leitura.ok || antes?.motivo !== leitura.motivo) {
		const ate = seq;
		transacao((t) => {
			t.e.config.site.seq = ate;
			t.e.config.site.ultimaLeitura = leitura;
		});
	}
	// Confirma o que já leu: o Worker apaga os e-mails dessas mudanças
	if (seq > confirmadoAte) {
		const ate = seq;
		await pedirApiDoSite(api, '/v1/bot/confirmar', { method: 'POST', body: JSON.stringify({ ate_seq: ate }) })
			.then(() => {
				confirmadoAte = ate;
			})
			.catch(() => {});
	}
	return { ok: leitura.ok, motivo: leitura.motivo, lidos, avisos };
}

/** Confere a API (para o botão "Testar" do painel): saúde e o segredo do bot. */
export async function testarApiDoSite(api = apiDoSite()): Promise<{ ok: boolean; motivo: string | null }> {
	if (!api) return { ok: false, motivo: 'a API de vínculos não está configurada' };
	try {
		const saude = await pedirApiDoSite<{ ok?: boolean }>(api, '/v1/saude');
		if (!saude.ok) return { ok: false, motivo: 'a API respondeu, mas não parece ser a API de vínculos do Kiro' };
		await pedirApiDoSite(api, `/v1/bot/mudancas?depois=${pontos().config.site.seq}&limite=1`);
		return { ok: true, motivo: null };
	} catch (e) {
		return { ok: false, motivo: e instanceof Error ? e.message : String(e) };
	}
}

export function _esquecerSite() {
	ultima = null;
	confirmadoAte = 0;
}
