import { createHash, randomBytes } from 'node:crypto';
import { DefaultUserAgent, Routes, type APIApplication, type Client } from 'discord.js';

/**
 * O login oficial do Discord (OAuth2 com código e PKCE). Peço só "identify": o nome e o ID. O token serve para uma
 * pergunta, "quem é você?", e é cancelado em seguida: não fica guardado em lugar nenhum. Nada do que o Discord responde
 * vai para o console, porque ali podem vir tokens.
 */

const API = 'https://discord.com/api/v10';
export const ESCOPO = 'identify';
/** Os testes encurtam. */
export const ritmoDoLogin = { limite: 10_000, tentativas: 3, entre: 1500, maiorEspera: 10_000 };

export type FalhaDoLogin = 'segredo' | 'codigo' | 'fora' | 'limite' | 'escopo' | 'resposta';
export class ErroDoLogin extends Error {
	constructor(
		readonly tipo: FalhaDoLogin,
		motivo: string,
		/** Quanto o Discord pediu para esperar, em ms. */
		readonly espera = 0,
	) {
		super(motivo);
	}
}

export interface Credenciais {
	clientId: string;
	segredo: string;
}
export interface Identidade {
	id: string;
	/** O @ da pessoa. */
	nome: string;
	apelido: string | null;
}

export const sortearVerificador = (): string => randomBytes(32).toString('base64url');

/** A página do Discord em que a pessoa autoriza. */
export const enderecoDoLogin = (o: { clientId: string; retorno: string; estado: string; verificador: string }): string =>
	`https://discord.com/oauth2/authorize?${new URLSearchParams({
		response_type: 'code',
		client_id: o.clientId,
		scope: ESCOPO,
		state: o.estado,
		redirect_uri: o.retorno,
		code_challenge: createHash('sha256').update(o.verificador).digest('base64url'),
		code_challenge_method: 'S256',
	})}`;

type Corpo = Record<string, unknown>;
async function chamar(rota: string, init: { method?: string; headers: Record<string, string>; body?: string }): Promise<{ status: number; corpo: Corpo }> {
	let r: Response;
	try {
		r = await fetch(API + rota, { ...init, headers: { 'User-Agent': DefaultUserAgent, Accept: 'application/json', ...init.headers }, redirect: 'error', signal: AbortSignal.timeout(ritmoDoLogin.limite) });
	} catch {
		throw new ErroDoLogin('fora', 'o Discord não respondeu');
	}
	if (r.status === 429) throw new ErroDoLogin('limite', 'o Discord pediu para esperar um pouco', Math.min(Math.max(Number(r.headers.get('Retry-After')) || 1, 0) * 1000, 60 * 60_000));
	if (r.status >= 500) throw new ErroDoLogin('fora', `o Discord respondeu com o erro ${r.status}`);
	const corpo: unknown = await r.json().catch(() => null);
	return { status: r.status, corpo: corpo && typeof corpo === 'object' ? (corpo as Corpo) : {} };
}

/** Tenta de novo quando a culpa é da rede ou do ritmo. O resto volta na hora. */
async function comPaciencia<T>(fazer: () => Promise<T>): Promise<T> {
	for (let n = 1; ; n++) {
		try {
			return await fazer();
		} catch (e) {
			if (!(e instanceof ErroDoLogin) || (e.tipo !== 'fora' && e.tipo !== 'limite') || n >= ritmoDoLogin.tentativas || e.espera > ritmoDoLogin.maiorEspera) throw e;
			await new Promise((r) => setTimeout(r, Math.max(e.espera, ritmoDoLogin.entre * n)));
		}
	}
}

const comSegredo = (c: Credenciais) => ({ Authorization: `Basic ${Buffer.from(`${c.clientId}:${c.segredo}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' });

async function trocarCodigo(c: Credenciais, o: { codigo: string; verificador: string; retorno: string }): Promise<string> {
	const { corpo } = await chamar('/oauth2/token', {
		method: 'POST',
		headers: comSegredo(c),
		body: new URLSearchParams({ grant_type: 'authorization_code', code: o.codigo, redirect_uri: o.retorno, code_verifier: o.verificador }).toString(),
	});
	if (typeof corpo.access_token === 'string') return corpo.access_token;
	if (corpo.error === 'invalid_client') throw new ErroDoLogin('segredo', 'o Discord recusou o Client ID ou o Client Secret');
	if (corpo.error === 'invalid_grant') throw new ErroDoLogin('codigo', 'o link venceu ou já foi usado');
	throw new ErroDoLogin('resposta', `o Discord recusou o login${typeof corpo.error === 'string' && /^\w{1,40}$/.test(corpo.error) ? ` (${corpo.error})` : ''}`);
}

/** O token acabou de fazer o seu trabalho: cancelo. Se não der, ele vence sozinho, e eu já esqueci qual era. */
const cancelarToken = (c: Credenciais, token: string): Promise<unknown> =>
	comPaciencia(() => chamar('/oauth2/token/revoke', { method: 'POST', headers: comSegredo(c), body: new URLSearchParams({ token, token_type_hint: 'access_token' }).toString() })).catch(() => null);

const ID = /^\d{15,22}$/;
/** Troca o código por quem é a pessoa. Só vale se foi o nosso aplicativo que ela autorizou. */
export async function identificar(c: Credenciais, o: { codigo: string; verificador: string; retorno: string }): Promise<Identidade> {
	const token = await comPaciencia(() => trocarCodigo(c, o));
	try {
		const { status, corpo } = await comPaciencia(() => chamar('/oauth2/@me', { headers: { Authorization: `Bearer ${token}` } }));
		const aplicativo = (corpo.application ?? {}) as Corpo;
		const pessoa = (corpo.user ?? null) as Corpo | null;
		if (status !== 200 || aplicativo.id !== c.clientId) throw new ErroDoLogin('resposta', 'o Discord não confirmou o login');
		if (!Array.isArray(corpo.scopes) || !corpo.scopes.includes(ESCOPO) || !pessoa) throw new ErroDoLogin('escopo', 'faltou autorizar o acesso ao nome e ao ID');
		if (typeof pessoa.id !== 'string' || !ID.test(pessoa.id) || typeof pessoa.username !== 'string') throw new ErroDoLogin('resposta', 'o Discord não confirmou o login');
		return { id: pessoa.id, nome: pessoa.username.slice(0, 40), apelido: typeof pessoa.global_name === 'string' ? pessoa.global_name.slice(0, 40) : null };
	} finally {
		await cancelarToken(c, token);
	}
}

/** O Client ID e o Client Secret combinam? (null = sim) Uso um código inventado: o Discord confere o segredo antes dele. */
export async function problemaDoSegredo(c: Credenciais, retorno: string): Promise<string | null> {
	try {
		await comPaciencia(() => trocarCodigo(c, { codigo: 'conferindo-o-segredo', verificador: sortearVerificador(), retorno }));
		return 'o Discord deu uma resposta que não entendi';
	} catch (e) {
		if (!(e instanceof ErroDoLogin)) throw e;
		return e.tipo === 'codigo' ? null : e.message;
	}
}

/** Os endereços de retorno registrados no portal, quando o aplicativo do login é o do próprio bot (null = não deu para ver). */
export async function retornosDoPortal(client: Client<true>): Promise<string[] | null> {
	try {
		const app = (await client.rest.get(Routes.currentApplication())) as APIApplication;
		return app.redirect_uris ?? [];
	} catch {
		return null;
	}
}
