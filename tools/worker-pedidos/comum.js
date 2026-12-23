/** O que as partes do Worker usam em comum. */

export const MAX_CORPO = 5000;
export const MINUTO = 60_000;
export const HORA = 60 * MINUTO;
export const DIA = 24 * HORA;

export function json(corpo, status = 200, headers = {}) {
	return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
}

export async function lerCorpo(request, max = MAX_CORPO) {
	if (Number(request.headers.get('Content-Length') || 0) > max * 4) return { erro: 'Pedido grande demais.', status: 413 };
	const txt = await request.text();
	if (txt.length > max) return { erro: 'Pedido grande demais.', status: 413 };
	try {
		const dados = JSON.parse(txt);
		if (dados && typeof dados === 'object' && !Array.isArray(dados)) return { dados };
	} catch {}
	return { erro: 'Formato inválido.', status: 400 };
}

/** Texto do cliente: sem caracteres de controle e no tamanho certo. */
export function corta(v, n) {
	const s = (typeof v === 'string' || typeof v === 'number' ? String(v) : '')
		.replace(/\r\n?/g, '\n')
		.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
		.replace(/[ ]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
	return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export const umaLinha = (v, n) => corta(v, n).replace(/\n/g, ' ') || null;

export const codificador = new TextEncoder();
/** Um resumo que não dá para desfazer sem o segredo: nem o IP nem o telefone ficam escritos na fila. */
export async function resumir(env, ...partes) {
	const chave = await crypto.subtle.importKey('raw', codificador.encode(env.SEGREDO_BOT), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	const r = await crypto.subtle.sign('HMAC', chave, codificador.encode(JSON.stringify(partes)));
	return [...new Uint8Array(r)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

/** Compara dois segredos sem vazar, pelo tempo, onde eles diferem. */
export async function iguais(a, b) {
	const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', codificador.encode(s))));
	const [bx, by] = [new Uint8Array(x), new Uint8Array(y)];
	let diferenca = 0;
	for (let i = 0; i < bx.length; i++) diferenca |= bx[i] ^ by[i];
	return diferenca === 0;
}

/** O tema da loja e a API escrevem o mesmo ID de jeitos diferentes ("prod_1a2b" e "1a2b", com ou sem traços). */
export const idDoItem = (id) => {
	const t = (typeof id === 'string' || typeof id === 'number' ? String(id) : '').trim().toLowerCase().replace(/^[a-z]+_/, '').replace(/-/g, '');
	return /^[a-z0-9]{1,64}$/.test(t) ? t : null;
};
export const inteiro = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
/** Só https, sem usuário e senha. */
export const endereco = (v) => {
	try {
		const u = new URL(String(v));
		return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') && u.href.length <= 512 ? u.href : null;
	} catch {
		return null;
	}
};

export const sha256 = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', codificador.encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
