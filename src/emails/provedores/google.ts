import { createHash, randomBytes } from 'node:crypto';
import { htmlParaTexto } from '../leitor';
import { ErroDoEmail, destinosDe, formulario, lerTokens, pedirCru, textoDe, type Aplicativo, type MensagemLida, type Provedor, type Tokens } from './comum';

/**
 * Gmail (e Google Workspace) pela Gmail API, só leitura.
 *
 * O registro no Google Cloud é do tipo "App para computador" (OAuth 2.0 com PKCE): depois de
 * autorizar, o navegador vai para um endereço do próprio computador (127.0.0.1) que não abre, e a
 * pessoa cola esse endereço no painel. O login por código, como o da Microsoft, não vale para o Gmail.
 */

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const TOKEN = 'https://oauth2.googleapis.com/token';
export const ESCOPO_DO_GMAIL = 'https://www.googleapis.com/auth/gmail.readonly';
/** O endereço da volta: nada escuta nele, ele só aparece no navegador de quem autorizou. */
export const VOLTA_DO_GOOGLE = 'http://127.0.0.1:53682/';

export const novoVerificador = () => randomBytes(48).toString('base64url');

export function linkDoGoogle(app: Aplicativo, estado: string, verificador: string): string {
	const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
	u.search = new URLSearchParams({
		client_id: app.clientId,
		redirect_uri: VOLTA_DO_GOOGLE,
		response_type: 'code',
		scope: ESCOPO_DO_GMAIL,
		access_type: 'offline',
		prompt: 'consent',
		state: estado,
		code_challenge: createHash('sha256').update(verificador).digest('base64url'),
		code_challenge_method: 'S256',
	}).toString();
	return u.toString();
}

/** Troca o código da volta pela autorização da caixa. */
export async function trocarCodigoDoGoogle(app: Aplicativo, codigo: string, verificador: string): Promise<Tokens & { renovacao: string }> {
	const r = await pedirCru(
		TOKEN,
		formulario({ client_id: app.clientId, ...(app.segredo ? { client_secret: app.segredo } : {}), code: codigo, code_verifier: verificador, grant_type: 'authorization_code', redirect_uri: VOLTA_DO_GOOGLE }),
	);
	const t = lerTokens(r, 'o Google');
	// Na tela do Google dá para desmarcar o acesso ao Gmail e continuar
	if (!(textoDe(r.corpo.scope) ?? '').split(' ').includes(ESCOPO_DO_GMAIL)) throw new ErroDoEmail('faltou marcar a permissão de ver as mensagens do Gmail na tela do Google', 'outro');
	if (!t.renovacao) throw new ErroDoEmail('o Google não mandou a autorização que dura: tente conectar de novo', 'outro');
	return { ...t, renovacao: t.renovacao };
}

async function pedir(acesso: string, rota: string): Promise<Record<string, unknown> | null> {
	const r = await pedirCru(`${API}${rota}`, { headers: { Authorization: `Bearer ${acesso}`, Accept: 'application/json' } });
	if (r.status === 200) return r.corpo;
	if (r.status === 404) return null;
	if (r.status === 401) throw new ErroDoEmail('o Gmail recusou o acesso', 'reconectar', 0, 401);
	const erro = (r.corpo.error ?? {}) as { errors?: { reason?: unknown }[]; status?: unknown };
	const motivo = `${textoDe(erro.errors?.[0]?.reason) ?? ''} ${textoDe(erro.status) ?? ''}`;
	if (r.status === 429 || /ratelimit|quota|RESOURCE_EXHAUSTED/i.test(motivo)) throw new ErroDoEmail('o Gmail pediu para esperar (muitos pedidos)', 'limite', r.esperar, r.status);
	if (r.status === 403) throw new ErroDoEmail('o Gmail negou o acesso: confira se a Gmail API está ativada no projeto do Google Cloud', 'aplicativo', 0, 403);
	throw new ErroDoEmail(`o Gmail respondeu com o erro ${r.status}`, r.status >= 500 ? 'rede' : 'outro', r.esperar, r.status);
}

export async function enderecoDoGmail(acesso: string): Promise<string> {
	const endereco = textoDe((await pedir(acesso, '/profile'))?.emailAddress);
	if (!endereco) throw new ErroDoEmail('o Gmail não disse qual é o endereço da caixa', 'outro');
	return endereco.toLowerCase();
}

interface Parte {
	mimeType?: unknown;
	filename?: unknown;
	body?: { data?: unknown };
	parts?: unknown;
	headers?: unknown;
}

function corposDa(parte: Parte, achados: { puro: string[]; html: string[] }, nivel = 0) {
	if (nivel > 10) return;
	const dados = textoDe(parte.body?.data);
	if (dados && !textoDe(parte.filename)) {
		const t = Buffer.from(dados, 'base64url').toString('utf8').slice(0, 500_000);
		if (parte.mimeType === 'text/plain') achados.puro.push(t);
		else if (parte.mimeType === 'text/html') achados.html.push(htmlParaTexto(t));
	}
	if (Array.isArray(parte.parts)) for (const p of parte.parts) if (p && typeof p === 'object') corposDa(p as Parte, achados, nivel + 1);
}

export function lerDoGmail(bruto: Record<string, unknown>): MensagemLida | null {
	const id = textoDe(bruto.id);
	const recebidaEm = Number(bruto.internalDate);
	const raiz = (bruto.payload && typeof bruto.payload === 'object' ? bruto.payload : {}) as Parte;
	const cabecalhos = (Array.isArray(raiz.headers) ? raiz.headers : [])
		.map((h) => h as { name?: unknown; value?: unknown })
		.filter((h): h is { name: string; value: string } => typeof h?.name === 'string' && typeof h.value === 'string')
		.map((h) => ({ nome: h.name.toLowerCase(), valor: h.value }));
	if (!id || !Number.isFinite(recebidaEm) || recebidaEm <= 0) return null;
	const pegar = (nome: string) => cabecalhos.find((h) => h.nome === nome)?.valor ?? '';
	const achados = { puro: [] as string[], html: [] as string[] };
	corposDa(raiz, achados);
	// Só vale o que o próprio Gmail escreveu ao receber: ele fica em cima e começa com mx.google.com
	const conferido = pegar('authentication-results');
	return {
		id,
		de: pegar('from'),
		para: destinosDe(cabecalhos),
		assunto: pegar('subject'),
		recebidaEm,
		corpos: [achados.puro.join('\n'), achados.html.join('\n')].filter((c) => c.trim()),
		autenticacao: /^\s*mx\.google\.com\s*;/i.test(conferido) ? conferido : null,
	};
}

export const google: Provedor = {
	id: 'google',
	nome: 'Gmail',
	async listar(acesso, desde, dominios) {
		if (!dominios.length) return [];
		const q = `{${dominios.map((d) => `from:${d}`).join(' ')}} after:${Math.floor(desde / 1000)}`;
		const r = await pedir(acesso, `/messages?${new URLSearchParams({ q, maxResults: '25', includeSpamTrash: 'true' })}`);
		return (Array.isArray(r?.messages) ? r.messages : []).map((m) => textoDe((m as { id?: unknown })?.id)).filter((id): id is string => !!id).map((id) => ({ id, de: null }));
	},
	async ler(acesso, id) {
		const r = await pedir(acesso, `/messages/${encodeURIComponent(id)}?format=full`);
		return r && lerDoGmail(r);
	},
	async renovar(app, renovacao) {
		return lerTokens(await pedirCru(TOKEN, formulario({ client_id: app.clientId, ...(app.segredo ? { client_secret: app.segredo } : {}), refresh_token: renovacao, grant_type: 'refresh_token' })), 'o Google');
	},
	async revogar(renovacao) {
		const r = await pedirCru('https://oauth2.googleapis.com/revoke', formulario({ token: renovacao }));
		if (r.status !== 200) throw new ErroDoEmail('o Google não confirmou', 'outro', 0, r.status);
	},
};
