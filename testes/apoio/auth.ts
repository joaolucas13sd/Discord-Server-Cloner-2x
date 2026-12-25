/* Apoio do Auth: o login do Discord de mentira, o navegador de quem se verifica e o Worker de verdade sobre um banco na memória. */
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BOT_ID, SRC } from './discord';

export const WORKER = 'https://login.teste.workers.dev';
export const SEGREDO_BOT = 'segredo-do-bot-com-mais-de-32-caracteres';
export const RETORNO = `${WORKER}/auth/retorno`;
/** O aplicativo no portal do Discord. */
export const portal = { clientId: BOT_ID, clientSecret: 'client-secret-do-teste-0123456789', retornos: [RETORNO] };

type Pessoa = { id: string; username: string; global_name?: string | null };
/** O Discord do login. `status`: responde com esse erro; `fora`: não responde; `falhas`: só nas próximas N chamadas. */
export const oauth = {
	codigos: new Map<string, { pessoa: Pessoa; retorno: string; desafio: string; escopo: string; usado: boolean }>(),
	tokens: new Map<string, { pessoa: Pessoa; escopo: string; revogado: boolean }>(),
	chamadas: [] as { rota: string; status: number }[],
	fora: false,
	status: 0,
	falhas: 0,
	espera: 0,
	/** O que o Discord diz do aplicativo dono do token (para simular um token de outro). */
	aplicativo: null as string | null,
	/** Troca quem o Discord diz que é. */
	quem: null as Pessoa | null,
	antes: null as null | ((rota: string) => Promise<void>),
};
const j = (corpo: unknown, status = 200, h: Record<string, string> = {}) => new Response(corpo === null ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json', ...h } });

async function discord(url: URL, init: any): Promise<Response> {
	const rota = url.pathname.replace(/^\/api(\/v\d+)?/, '');
	await oauth.antes?.(rota);
	if (oauth.espera) await new Promise((r) => setTimeout(r, oauth.espera));
	const quebra = oauth.falhas > 0 ? !!oauth.falhas-- : oauth.fora || !!oauth.status;
	if (quebra && !oauth.status) {
		oauth.chamadas.push({ rota, status: 0 });
		throw new TypeError('fetch failed');
	}
	const r = quebra ? j({ message: 'erro' }, oauth.status, oauth.status === 429 ? { 'Retry-After': '1' } : {}) : responder(rota, init);
	oauth.chamadas.push({ rota, status: r.status });
	return r;
}
function responder(rota: string, init: any): Response {
	const h = new Headers(init.headers);
	if (rota === '/oauth2/@me') {
		const t = oauth.tokens.get((h.get('Authorization') ?? '').replace('Bearer ', ''));
		if (!t || t.revogado) return j({ message: '401: Unauthorized' }, 401);
		return j({ application: { id: oauth.aplicativo ?? portal.clientId, name: 'Bot' }, scopes: t.escopo.split(' '), expires: new Date(Date.now() + 6e8).toISOString(), user: oauth.quem ?? t.pessoa });
	}
	const basico = Buffer.from((h.get('Authorization') ?? '').replace('Basic ', ''), 'base64').toString().split(':');
	if (basico[0] !== portal.clientId || basico[1] !== portal.clientSecret) return j({ error: 'invalid_client' }, 401);
	const p = new URLSearchParams(String(init.body));
	if (rota === '/oauth2/token/revoke') {
		const t = oauth.tokens.get(p.get('token') ?? '');
		// O Discord revoga todos os tokens daquela autorização
		if (t) for (const x of oauth.tokens.values()) if (x.pessoa.id === t.pessoa.id) x.revogado = true;
		return j({});
	}
	if (rota === '/oauth2/token') {
		const c = oauth.codigos.get(p.get('code') ?? '');
		const desafio = createHash('sha256').update(p.get('code_verifier') ?? '').digest('base64url');
		if (p.get('grant_type') !== 'authorization_code' || !c || c.usado || c.retorno !== p.get('redirect_uri') || c.desafio !== desafio) return j({ error: 'invalid_grant', error_description: 'Invalid "code" in request.' }, 400);
		c.usado = true;
		const token = `token-${randomBytes(12).toString('hex')}`;
		oauth.tokens.set(token, { pessoa: c.pessoa, escopo: c.escopo, revogado: false });
		return j({ access_token: token, token_type: 'Bearer', expires_in: 604800, refresh_token: `renovar-${randomBytes(12).toString('hex')}`, scope: c.escopo });
	}
	throw new Error(`login do Discord: rota inesperada ${rota}`);
}

/** O Worker, com o banco dele. `fora`: não responde ao bot. */
export const w = { mod: null as any, env: null as any, fora: false, chamadas: [] as { rota: string; metodo: string; corpo: any }[], esperas: [] as Promise<unknown>[] };
const ctx = { waitUntil: (p: Promise<unknown>) => void w.esperas.push(p) };
export async function ligarWorker(mais: Record<string, unknown> = {}) {
	w.mod = await import(pathToFileURL(path.join(SRC, '../tools/worker-pedidos/worker.js')).href);
	const { D1Falso } = await import(pathToFileURL(path.join(SRC, '../testes/apoio/d1.mjs')).href);
	w.env = { DB: new D1Falso(), SEGREDO_BOT, ...mais };
	return w;
}
export const pedirAoWorker = (url: string, init: any = {}, env = w.env): Promise<Response> => {
	const { signal: _s, redirect: _r, ...resto } = init;
	return w.mod.default.fetch(new Request(url, resto), env, ctx);
};
export const linhasDoAuth = () => w.env.DB.tudo('SELECT * FROM auth ORDER BY em') as { id: string; dados: string | null; resultado: string | null; em: number }[];

/** O fetch do bot: o Worker e o login do Discord. O resto é erro do teste. */
export const fetchDoAuth = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (url.origin === new URL(WORKER).origin) {
		w.chamadas.push({ rota: url.pathname, metodo: init.method ?? 'GET', corpo: init.body ? JSON.parse(init.body) : null });
		if (w.fora) throw new TypeError('fetch failed');
		return pedirAoWorker(url.href, init);
	}
	if (url.hostname === 'discord.com' && url.pathname.includes('/oauth2/')) return discord(url, init);
	throw new Error(`fetch inesperado: ${url.origin}${url.pathname}`);
}) as typeof fetch;

let ip = 0;
/** O navegador de alguém: guarda os cookies e segue os endereços, como um de verdade. */
export class Navegador {
	private cookies = new Map<string, string>();
	private readonly ip = `198.51.100.${++ip % 250}`;
	constructor(public pessoa: Pessoa) {}
	async abrir(endereco: string): Promise<{ status: number; html: string; headers: Headers; url: string }> {
		const url = new URL(endereco);
		const host = url.host;
		const guardados = [...this.cookies].filter(([k]) => k.startsWith(`${host} `)).map(([k, v]) => `${k.slice(host.length + 1)}=${v}`);
		const r = await pedirAoWorker(endereco, { headers: { 'CF-Connecting-IP': this.ip, ...(guardados.length ? { Cookie: guardados.join('; ') } : {}) } });
		const novo = r.headers.get('Set-Cookie');
		if (novo) {
			const [par, ...regras] = novo.split('; ');
			const [nome, valor] = par.split('=');
			if (regras.includes('Max-Age=0')) this.cookies.delete(`${host} ${nome}`);
			else this.cookies.set(`${host} ${nome}`, valor);
		}
		return { status: r.status, html: await r.text(), headers: r.headers, url: endereco };
	}
	/** A tela de autorização do Discord: aceita (ou cancela) e devolve o endereço de volta. */
	autorizar(link: string, { cancelar = false, escopo }: { cancelar?: boolean; escopo?: string } = {}): string {
		const q = new URL(link).searchParams;
		if (!link.startsWith('https://discord.com/oauth2/authorize?')) throw new Error(`não é a página do Discord: ${link}`);
		if (q.get('client_id') !== portal.clientId) throw new Error('aplicativo desconhecido');
		if (!portal.retornos.includes(q.get('redirect_uri') ?? '')) throw new Error('Invalid OAuth2 redirect_uri');
		if (q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256') throw new Error('pedido inesperado');
		const volta = new URL(q.get('redirect_uri')!);
		volta.searchParams.set('state', q.get('state') ?? '');
		volta.searchParams.set('iss', 'https://discord.com');
		if (cancelar) volta.searchParams.set('error', 'access_denied');
		else {
			const codigo = randomBytes(15).toString('hex');
			oauth.codigos.set(codigo, { pessoa: this.pessoa, retorno: q.get('redirect_uri')!, desafio: q.get('code_challenge') ?? '', escopo: escopo ?? q.get('scope') ?? '', usado: false });
			volta.searchParams.set('code', codigo);
		}
		return volta.href;
	}
	/** Do botão do Discord até a página de volta. */
	entrar = async (link: string, op: { cancelar?: boolean; escopo?: string } = {}) => this.abrir(this.autorizar(link, op));
}
/** O que a página mostra: o tipo, o título, o texto e o botão. */
export function lerPagina(html: string) {
	const semHtml = (t: string | undefined) => (t ?? '').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
	const botao = /<a class="botao"([^>]*)>([^<]*)<\/a>/.exec(html);
	return {
		tipo: /data-tipo="(\w+)"/.exec(html)?.[1],
		login: /data-login="([^"]+)"/.exec(html)?.[1],
		titulo: semHtml(/<h1>(.*?)<\/h1>/s.exec(html)?.[1]),
		texto: semHtml(/<p class="texto">(.*?)<\/p>/s.exec(html)?.[1]),
		botao: botao && !botao[1].includes('hidden') ? { href: semHtml(/href="([^"]+)"/.exec(botao[1])?.[1]), rotulo: semHtml(botao[2]) } : null,
	};
}
