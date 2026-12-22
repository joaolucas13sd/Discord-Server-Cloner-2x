/**
 * Kiro Points: API de vínculos (Cloudflare Worker + banco D1).
 *
 * Guarda qual conta do Discord pertence a qual conta da loja (Ereemby), para o bot dar os Kiro Points
 * das compras de quem fez login com o Discord no site. A hospedagem do bot não recebe requisições de
 * fora, então o site manda o vínculo para cá e o bot vem buscar as mudanças.
 *
 * Rotas do site (assinadas com HMAC-SHA256 e KIRO_SEGREDO_SITE; só de servidor para servidor):
 *   POST /v1/vinculos            cria ou atualiza um vínculo (confere o access token do Discord)
 *   POST /v1/vinculos/consulta   consulta um vínculo por e-mail ou ID do Discord
 *   POST /v1/vinculos/remover    desfaz um vínculo
 * Rotas do bot (Authorization: Bearer KIRO_SEGREDO_BOT):
 *   GET  /v1/bot/mudancas?depois=<seq>&limite=<1-100>
 *   POST /v1/bot/confirmar        { "ate_seq": n }: apaga os e-mails das mudanças já lidas
 *   GET  /v1/bot/avaliacoes?depois=<seq>&limite=<1-100>  (ou ?ultimas=<1-25>): as avaliações do webhook
 * Webhook da Ereemby (assinado com x-webhook-signature e EREEMBY_SEGREDO_WEBHOOK):
 *   POST /v1/ereemby/webhook      o evento feedback_create (avaliação nova) vira uma avaliação na fila
 *                                 do bot, só com o que vai para o Discord: nada do e-mail, do valor ou
 *                                 do pagamento. Os outros eventos são aceitos e ignorados.
 * Pública:
 *   GET  /v1/saude
 *
 * O e-mail nunca é guardado no vínculo: vira um hash (HMAC com KIRO_CHAVE_DOS_HASHES). Ele só fica
 * na fila de mudanças até o bot ler e confirmar. O access token do Discord é usado uma vez, para
 * saber o ID da conta, e nunca é guardado nem registrado.
 */

const VERSAO = 1;
/** Diferença aceita entre o X-Kiro-Timestamp e o relógio daqui (segundos). */
const JANELA_DO_RELOGIO = 300;
/** Quanto tempo um nonce fica guardado para não ser usado de novo (segundos). */
const VALIDADE_DO_NONCE = 600;
const MAX_CORPO = 8 * 1024;
const DIA = 86_400_000;
/** Mudanças já confirmadas pelo bot são apagadas depois disso (a última sempre fica). */
const RETENCAO_DAS_CONFIRMADAS = 30 * DIA;
/** E-mails de mudanças que o bot nunca confirmou são apagados depois disso. */
const RETENCAO_DO_EMAIL = 90 * DIA;
const TEMPO_DO_DISCORD = 8000;
const LIMPEZA_A_CADA = 10 * 60_000;
/** O evento da Ereemby traz o produto inteiro (com a descrição em HTML): pode ser grande. */
const MAX_CORPO_WEBHOOK = 512 * 1024;
/** Avaliações do webhook ficam na fila por esse tempo (o bot lê a cada minuto). */
const RETENCAO_DAS_AVALIACOES = 30 * DIA;

const RE_EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
const RE_DISCORD = /^\d{15,21}$/;
const RE_CLIENTE = /^cus_[A-Za-z0-9_-]{1,64}$/;
const RE_NONCE = /^[A-Za-z0-9_-]{16,64}$/;
const RE_TOKEN = /^[A-Za-z0-9._~+/=-]{10,256}$/;
const SEGREDOS = ['KIRO_SEGREDO_SITE', 'KIRO_SEGREDO_BOT', 'KIRO_CHAVE_DOS_HASHES'];

export const ESQUEMA = [
	`CREATE TABLE IF NOT EXISTS vinculos (
		email_hash TEXT PRIMARY KEY,
		discord_id TEXT NOT NULL UNIQUE,
		ereemby_cliente_id TEXT,
		verificacao TEXT NOT NULL,
		email_discord_confere INTEGER,
		criado_em INTEGER NOT NULL,
		atualizado_em INTEGER NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS mudancas (
		seq INTEGER PRIMARY KEY AUTOINCREMENT,
		tipo TEXT NOT NULL CHECK (tipo IN ('vinculo', 'desvinculo')),
		email TEXT,
		email_hash TEXT NOT NULL,
		discord_id TEXT,
		ereemby_cliente_id TEXT,
		verificacao TEXT,
		em INTEGER NOT NULL,
		confirmada INTEGER NOT NULL DEFAULT 0
	)`,
	'CREATE INDEX IF NOT EXISTS mudancas_limpeza ON mudancas (confirmada, em)',
	'CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, em INTEGER NOT NULL)',
	`CREATE TABLE IF NOT EXISTS avaliacoes (
		seq INTEGER PRIMARY KEY AUTOINCREMENT,
		feedback_id TEXT NOT NULL UNIQUE,
		dados TEXT NOT NULL,
		em INTEGER NOT NULL
	)`,
	'CREATE INDEX IF NOT EXISTS avaliacoes_em ON avaliacoes (em)',
];

export default {
	async fetch(request, env, ctx) {
		try {
			return await atender(request, env, ctx);
		} catch (e) {
			console.error('kiro-points-api: erro interno:', e instanceof Error ? e.message : String(e));
			return erro(500, 'erro_interno', 'Erro interno. Tente de novo em instantes.');
		}
	},
	async scheduled(_evento, env, ctx) {
		if (configuracaoIncompleta(env)) return;
		ctx.waitUntil(prepararEsquema(env).then(() => limpar(env)));
	},
};

// ---------- Respostas ----------

const CABECALHOS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

function resposta(status, corpo, extras = {}) {
	return new Response(JSON.stringify(corpo), { status, headers: { ...CABECALHOS, ...extras } });
}
function erro(status, codigo, mensagem, extras) {
	return resposta(status, { ok: false, erro: codigo, mensagem }, extras);
}

const iso = (ms) => (typeof ms === 'number' ? new Date(ms).toISOString() : null);

function vinculoPublico(v) {
	return {
		discord_id: v.discord_id,
		ereemby_cliente_id: v.ereemby_cliente_id ?? null,
		verificacao: v.verificacao,
		email_discord_confere: v.email_discord_confere === null || v.email_discord_confere === undefined ? null : v.email_discord_confere === 1,
		criado_em: iso(v.criado_em),
		atualizado_em: iso(v.atualizado_em),
	};
}

// ---------- Rotas ----------

const ROTAS = {
	'/v1/saude': { GET: 'saude' },
	'/v1/vinculos': { POST: 'vincular' },
	'/v1/vinculos/consulta': { POST: 'consultar' },
	'/v1/vinculos/remover': { POST: 'remover' },
	'/v1/bot/mudancas': { GET: 'mudancas' },
	'/v1/bot/confirmar': { POST: 'confirmar' },
	'/v1/bot/avaliacoes': { GET: 'avaliacoes' },
	'/v1/ereemby/webhook': { POST: 'webhook' },
};

async function atender(request, env, ctx) {
	const url = new URL(request.url);
	const rota = url.pathname.replace(/\/+$/, '') || '/';
	const metodo = request.method.toUpperCase();
	if (!Object.hasOwn(ROTAS, rota)) return erro(404, 'nao_encontrado', 'Rota não encontrada.');
	const acao = Object.hasOwn(ROTAS[rota], metodo) ? ROTAS[rota][metodo] : null;
	if (!acao) return erro(405, 'metodo_nao_permitido', `Use ${Object.keys(ROTAS[rota]).join(' ou ')} nesta rota.`, { allow: Object.keys(ROTAS[rota]).join(', ') });
	if (acao === 'saude') return resposta(200, { ok: true, versao: VERSAO });

	const faltam = configuracaoIncompleta(env);
	if (faltam) {
		// Só os nomes vão para o registro, nunca os valores
		console.error(`kiro-points-api: configuração incompleta: ${faltam.join(', ')}`);
		return erro(500, 'configuracao_incompleta', 'A API de vínculos ainda não foi configurada (segredos ou banco D1).');
	}
	await prepararEsquema(env);

	if (acao === 'webhook') return receberWebhook(request, env);
	if (acao === 'avaliacoes') {
		if (!(await botAutorizado(request, env))) return erro(401, 'nao_autorizado', 'Segredo do bot ausente ou errado.');
		return listarAvaliacoes(env, url);
	}
	if (acao === 'mudancas' || acao === 'confirmar') {
		if (!(await botAutorizado(request, env))) return erro(401, 'nao_autorizado', 'Segredo do bot ausente ou errado.');
		if (acao === 'mudancas') return listarMudancas(env, url);
		const lido = await lerJson(request);
		if (lido.erro) return lido.erro;
		return confirmar(env, ctx, lido.dados);
	}

	const corpo = await lerCorpo(request);
	if (corpo === null) return erro(413, 'corpo_grande', `O corpo passa de ${MAX_CORPO} bytes.`);
	const recusa = await conferirAssinatura(request, env, url, metodo, corpo);
	if (recusa) return recusa;
	const dados = objetoJson(corpo);
	if (!dados) return erro(400, 'corpo_invalido', 'O corpo precisa ser um objeto JSON.');
	if (acao === 'vincular') return vincular(env, dados);
	if (acao === 'consultar') return consultar(env, dados);
	return remover(env, dados);
}

function configuracaoIncompleta(env) {
	const faltam = SEGREDOS.filter((n) => typeof env[n] !== 'string' || env[n].length < 32);
	if (!env.DB) faltam.push('DB (banco D1)');
	if (!faltam.length && env.KIRO_SEGREDO_SITE === env.KIRO_SEGREDO_BOT) faltam.push('KIRO_SEGREDO_SITE igual a KIRO_SEGREDO_BOT');
	return faltam.length ? faltam : null;
}

/** Cria as tabelas na primeira requisição (o schema.sql faz o mesmo, se preferir rodar à mão). */
const esquemas = new WeakMap();
function prepararEsquema(env) {
	let pronto = esquemas.get(env.DB);
	if (!pronto) {
		pronto = env.DB.batch(ESQUEMA.map((sql) => env.DB.prepare(sql))).catch((e) => {
			esquemas.delete(env.DB);
			throw e;
		});
		esquemas.set(env.DB, pronto);
	}
	return pronto;
}

// ---------- Corpo, assinatura e segredos ----------

const codificador = new TextEncoder();

async function lerCorpo(request, max = MAX_CORPO) {
	const tamanho = Number(request.headers.get('content-length') ?? '0');
	if (tamanho > max) return null;
	const texto = await request.text();
	return codificador.encode(texto).length > max ? null : texto;
}

function objetoJson(texto) {
	try {
		const v = JSON.parse(texto);
		return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
	} catch {
		return null;
	}
}

async function lerJson(request) {
	const corpo = await lerCorpo(request);
	if (corpo === null) return { erro: erro(413, 'corpo_grande', `O corpo passa de ${MAX_CORPO} bytes.`) };
	const dados = objetoJson(corpo);
	return dados ? { dados } : { erro: erro(400, 'corpo_invalido', 'O corpo precisa ser um objeto JSON.') };
}

const chaves = new Map();
function chaveHmac(segredo) {
	let chave = chaves.get(segredo);
	if (!chave) {
		chave = crypto.subtle.importKey('raw', codificador.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
		chaves.set(segredo, chave);
	}
	return chave;
}

const paraHex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
function deHex(hex) {
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return bytes;
}

/** Compara dois segredos sem vazar, pelo tempo, onde eles diferem. */
async function iguais(a, b) {
	const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', codificador.encode(a)), crypto.subtle.digest('SHA-256', codificador.encode(b))]);
	const ba = new Uint8Array(x);
	const bb = new Uint8Array(y);
	let diferenca = 0;
	for (let i = 0; i < ba.length; i++) diferenca |= ba[i] ^ bb[i];
	return diferenca === 0;
}

async function botAutorizado(request, env) {
	const m = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('authorization') ?? '');
	return !!m && (await iguais(m[1], env.KIRO_SEGREDO_BOT));
}

/**
 * Confere a assinatura do site. Mensagem assinada (separada por \n):
 *   timestamp \n nonce \n MÉTODO \n caminho?query \n corpo
 * X-Kiro-Assinatura: sha256=<hex do HMAC-SHA256 da mensagem com KIRO_SEGREDO_SITE>
 */
async function conferirAssinatura(request, env, url, metodo, corpo) {
	const ts = request.headers.get('x-kiro-timestamp') ?? '';
	const nonce = request.headers.get('x-kiro-nonce') ?? '';
	const assinatura = request.headers.get('x-kiro-assinatura') ?? '';
	if (!/^\d{9,11}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > JANELA_DO_RELOGIO) {
		return erro(401, 'timestamp_invalido', 'X-Kiro-Timestamp ausente ou fora da janela de 5 minutos (horário Unix em segundos).');
	}
	if (!RE_NONCE.test(nonce)) return erro(401, 'nonce_invalido', 'X-Kiro-Nonce precisa ter de 16 a 64 caracteres (letras, números, - e _).');
	const m = /^sha256=([0-9a-fA-F]{64})$/.exec(assinatura);
	if (!m) return erro(401, 'assinatura_invalida', 'X-Kiro-Assinatura ausente ou fora do formato sha256=<hex>.');
	const mensagem = `${ts}\n${nonce}\n${metodo}\n${url.pathname}${url.search}\n${corpo}`;
	const valida = await crypto.subtle.verify('HMAC', await chaveHmac(env.KIRO_SEGREDO_SITE), deHex(m[1]), codificador.encode(mensagem));
	if (!valida) return erro(401, 'assinatura_invalida', 'A assinatura não confere.');
	// Só guarda o nonce depois da assinatura valer (assim ninguém de fora enche a tabela)
	const r = await env.DB.prepare('INSERT OR IGNORE INTO nonces (nonce, em) VALUES (?, ?)').bind(nonce, Date.now()).run();
	if (!r.meta?.changes) return erro(401, 'nonce_repetido', 'Esse X-Kiro-Nonce já foi usado. Gere um novo a cada requisição.');
	return null;
}

function normalizarEmail(v) {
	if (typeof v !== 'string') return null;
	const email = v.trim().toLowerCase();
	return email.length <= 254 && RE_EMAIL.test(email) ? email : null;
}

async function hashDoEmail(env, email) {
	return paraHex(await crypto.subtle.sign('HMAC', await chaveHmac(env.KIRO_CHAVE_DOS_HASHES), codificador.encode(`email:${email}`)));
}

/** O usuário dono do access token (GET /users/@me do Discord). O token não é guardado. */
async function usuarioDoDiscord(token) {
	let r;
	try {
		r = await fetch('https://discord.com/api/v10/users/@me', {
			headers: { authorization: `Bearer ${token}`, 'user-agent': 'KiroPointsAPI/1' },
			signal: AbortSignal.timeout(TEMPO_DO_DISCORD),
		});
	} catch {
		return { recusa: erro(502, 'discord_indisponivel', 'Não consegui falar com o Discord agora. Tente de novo.') };
	}
	if (r.status === 401 || r.status === 403) return { recusa: erro(403, 'discord_token_invalido', 'O Discord recusou o access token (expirado, revogado ou sem o escopo identify).') };
	if (!r.ok) return { recusa: erro(502, 'discord_indisponivel', `O Discord respondeu com o erro ${r.status}. Tente de novo.`) };
	const u = await r.json().catch(() => null);
	if (!u || typeof u.id !== 'string' || !RE_DISCORD.test(u.id)) return { recusa: erro(502, 'discord_indisponivel', 'O Discord mandou uma resposta inesperada.') };
	return { id: u.id, email: typeof u.email === 'string' && u.email ? u.email : null };
}

// ---------- Vínculos (site) ----------

const SELECIONAR = 'SELECT email_hash, discord_id, ereemby_cliente_id, verificacao, email_discord_confere, criado_em, atualizado_em FROM vinculos';
const INSERIR_MUDANCA = 'INSERT INTO mudancas (tipo, email, email_hash, discord_id, ereemby_cliente_id, verificacao, em) VALUES (?, ?, ?, ?, ?, ?, ?)';

async function vincular(env, d) {
	const email = normalizarEmail(d.email);
	if (!email) return erro(400, 'email_invalido', 'Mande "email" com o e-mail da conta da loja.');
	if (d.ereemby_cliente_id != null && (typeof d.ereemby_cliente_id !== 'string' || !RE_CLIENTE.test(d.ereemby_cliente_id))) {
		return erro(400, 'cliente_invalido', '"ereemby_cliente_id" precisa ser o ID do cliente na Ereemby (cus_...), ou ficar de fora.');
	}
	if (d.substituir != null && typeof d.substituir !== 'boolean') return erro(400, 'corpo_invalido', '"substituir" precisa ser true ou false.');
	if (d.discord_id != null && (typeof d.discord_id !== 'string' || !RE_DISCORD.test(d.discord_id))) return erro(400, 'discord_id_invalido', '"discord_id" precisa ser o ID numérico da conta do Discord.');

	let discordId = d.discord_id ?? null;
	let verificacao = 'site';
	let confere = null;
	if (d.discord_access_token != null) {
		if (typeof d.discord_access_token !== 'string' || !RE_TOKEN.test(d.discord_access_token)) return erro(403, 'discord_token_invalido', '"discord_access_token" não parece um access token do Discord.');
		const u = await usuarioDoDiscord(d.discord_access_token);
		if (u.recusa) return u.recusa;
		if (discordId && discordId !== u.id) return erro(403, 'discord_id_nao_confere', 'O "discord_id" enviado não é o dono do access token.');
		discordId = u.id;
		verificacao = 'oauth2';
		confere = u.email ? (u.email.trim().toLowerCase() === email ? 1 : 0) : null;
	} else if ((env.KIRO_EXIGIR_TOKEN_DISCORD ?? '1') !== '0') {
		return erro(400, 'discord_token_obrigatorio', 'Mande "discord_access_token" (do login com o Discord) para provar a conta.');
	}
	if (!discordId) return erro(400, 'discord_id_invalido', 'Mande "discord_id" ou "discord_access_token".');

	const hash = await hashDoEmail(env, email);
	const clienteId = d.ereemby_cliente_id ?? null;
	const agora = Date.now();
	const doEmail = await env.DB.prepare(`${SELECIONAR} WHERE email_hash = ?`).bind(hash).first();
	const doDiscord = await env.DB.prepare(`${SELECIONAR} WHERE discord_id = ?`).bind(discordId).first();
	if (doEmail && doEmail.discord_id !== discordId && d.substituir !== true) {
		return erro(409, 'email_ja_vinculado', 'Esse e-mail já está vinculado a outra conta do Discord. Mande "substituir": true para trocar.');
	}
	if (doDiscord && doDiscord.email_hash !== hash && d.substituir !== true) {
		return erro(409, 'discord_ja_vinculado', 'Essa conta do Discord já está vinculada a outro e-mail. Mande "substituir": true para trocar.');
	}

	const comandos = [];
	// Vínculos antigos que saem (o e-mail com outro Discord, ou o Discord com outro e-mail)
	const saem = [doEmail, doDiscord].filter((v, i, todos) => v && !(v.email_hash === hash && v.discord_id === discordId) && todos.findIndex((x) => x?.email_hash === v.email_hash) === i);
	for (const v of saem) {
		comandos.push(env.DB.prepare('DELETE FROM vinculos WHERE email_hash = ? AND discord_id = ?').bind(v.email_hash, v.discord_id));
		comandos.push(env.DB.prepare(INSERIR_MUDANCA).bind('desvinculo', v.email_hash === hash ? email : null, v.email_hash, v.discord_id, v.ereemby_cliente_id, v.verificacao, agora));
	}
	const mesmo = doEmail && doEmail.discord_id === discordId;
	if (mesmo) {
		comandos.push(
			env.DB.prepare(
				"UPDATE vinculos SET ereemby_cliente_id = COALESCE(?, ereemby_cliente_id), verificacao = CASE WHEN verificacao = 'oauth2' THEN verificacao ELSE ? END, email_discord_confere = COALESCE(?, email_discord_confere), atualizado_em = ? WHERE email_hash = ? AND discord_id = ?",
			).bind(clienteId, verificacao, confere, agora, hash, discordId),
		);
	} else {
		comandos.push(
			env.DB.prepare('INSERT INTO vinculos (email_hash, discord_id, ereemby_cliente_id, verificacao, email_discord_confere, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(
				hash,
				discordId,
				clienteId,
				verificacao,
				confere,
				agora,
				agora,
			),
		);
	}
	// Toda chamada que deu certo vira uma mudança (mesmo sem nada novo): o bot confere de novo
	comandos.push(
		env.DB.prepare(
			"INSERT INTO mudancas (tipo, email, email_hash, discord_id, ereemby_cliente_id, verificacao, em) SELECT 'vinculo', ?, email_hash, discord_id, ereemby_cliente_id, verificacao, ? FROM vinculos WHERE email_hash = ? AND discord_id = ?",
		).bind(email, agora, hash, discordId),
	);
	try {
		await env.DB.batch(comandos);
	} catch (e) {
		if (/constraint|UNIQUE|PRIMARY KEY/i.test(e instanceof Error ? e.message : String(e))) {
			return erro(409, 'conflito', 'Outro pedido mudou esse vínculo ao mesmo tempo. Tente de novo.');
		}
		throw e;
	}

	const v = await env.DB.prepare(`${SELECIONAR} WHERE email_hash = ?`).bind(hash).first();
	let status = 'criado';
	if (saem.length) status = 'substituido';
	else if (mesmo) {
		const mudou =
			(clienteId !== null && clienteId !== doEmail.ereemby_cliente_id) ||
			v.verificacao !== doEmail.verificacao ||
			(v.email_discord_confere ?? null) !== (doEmail.email_discord_confere ?? null);
		status = mudou ? 'atualizado' : 'inalterado';
	}
	return resposta(status === 'criado' ? 201 : 200, { ok: true, status, vinculo: vinculoPublico(v) });
}

/** O vínculo pedido por "email" ou por "discord_id" (só um dos dois). */
async function acharVinculo(env, d) {
	const temEmail = d.email != null;
	const temDiscord = d.discord_id != null;
	if (temEmail === temDiscord) return { recusa: erro(400, 'corpo_invalido', 'Mande "email" ou "discord_id" (só um dos dois).') };
	if (temEmail) {
		const email = normalizarEmail(d.email);
		if (!email) return { recusa: erro(400, 'email_invalido', '"email" não parece um e-mail.') };
		const v = await env.DB.prepare(`${SELECIONAR} WHERE email_hash = ?`).bind(await hashDoEmail(env, email)).first();
		return { v, email };
	}
	if (typeof d.discord_id !== 'string' || !RE_DISCORD.test(d.discord_id)) return { recusa: erro(400, 'discord_id_invalido', '"discord_id" precisa ser o ID numérico da conta do Discord.') };
	return { v: await env.DB.prepare(`${SELECIONAR} WHERE discord_id = ?`).bind(d.discord_id).first(), email: null };
}

async function consultar(env, d) {
	const r = await acharVinculo(env, d);
	if (r.recusa) return r.recusa;
	if (!r.v) return erro(404, 'nao_encontrado', 'Nenhum vínculo encontrado.');
	return resposta(200, { ok: true, vinculo: vinculoPublico(r.v) });
}

async function remover(env, d) {
	const r = await acharVinculo(env, d);
	if (r.recusa) return r.recusa;
	if (!r.v) return erro(404, 'nao_encontrado', 'Nenhum vínculo encontrado.');
	const v = r.v;
	const agora = Date.now();
	const [apagou] = await env.DB.batch([
		env.DB.prepare('DELETE FROM vinculos WHERE email_hash = ? AND discord_id = ?').bind(v.email_hash, v.discord_id),
		env.DB.prepare(INSERIR_MUDANCA).bind('desvinculo', r.email, v.email_hash, v.discord_id, v.ereemby_cliente_id, v.verificacao, agora),
	]);
	if (!apagou?.meta?.changes) return erro(409, 'conflito', 'Outro pedido mudou esse vínculo ao mesmo tempo. Tente de novo.');
	return resposta(200, { ok: true, status: 'removido', vinculo: vinculoPublico(v) });
}

// ---------- Mudanças (bot) ----------

function inteiro(texto, min, max) {
	if (!/^\d{1,16}$/.test(texto)) return null;
	const n = Number(texto);
	return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

async function listarMudancas(env, url) {
	const depois = inteiro(url.searchParams.get('depois') ?? '0', 0, Number.MAX_SAFE_INTEGER);
	const limite = inteiro(url.searchParams.get('limite') ?? '100', 1, 100);
	if (depois === null || limite === null) return erro(400, 'parametro_invalido', '"depois" precisa ser um número de 0 para cima e "limite" de 1 a 100.');
	const { results } = await env.DB.prepare('SELECT seq, tipo, email, discord_id, ereemby_cliente_id, verificacao, em FROM mudancas WHERE seq > ? ORDER BY seq LIMIT ?').bind(depois, limite).all();
	const ultimo = await env.DB.prepare('SELECT MAX(seq) AS ultimo FROM mudancas').first();
	return resposta(200, {
		ok: true,
		itens: (results ?? []).map((m) => ({ seq: m.seq, tipo: m.tipo, email: m.email ?? null, discord_id: m.discord_id ?? null, ereemby_cliente_id: m.ereemby_cliente_id ?? null, verificacao: m.verificacao ?? null, em: iso(m.em) })),
		// Se o bot está depois disso, o banco foi recriado: ele volta a ler do começo
		ultimo_seq: ultimo?.ultimo ?? 0,
	});
}

let ultimaLimpeza = 0;
async function confirmar(env, ctx, d) {
	const ate = typeof d.ate_seq === 'number' && Number.isSafeInteger(d.ate_seq) && d.ate_seq >= 0 ? d.ate_seq : null;
	if (ate === null) return erro(400, 'corpo_invalido', 'Mande "ate_seq" com o número da última mudança lida.');
	const r = await env.DB.prepare('UPDATE mudancas SET email = NULL, confirmada = 1 WHERE seq <= ? AND confirmada = 0').bind(ate).run();
	if (Date.now() - ultimaLimpeza > LIMPEZA_A_CADA) {
		ultimaLimpeza = Date.now();
		const limpeza = limpar(env).catch((e) => console.error('kiro-points-api: limpeza falhou:', e instanceof Error ? e.message : String(e)));
		if (ctx?.waitUntil) ctx.waitUntil(limpeza);
		else await limpeza;
	}
	return resposta(200, { ok: true, confirmadas: r.meta?.changes ?? 0 });
}

/** Apaga nonces vencidos, mudanças confirmadas antigas (menos a última) e e-mails antigos. */
export async function limpar(env, agora = Date.now()) {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM nonces WHERE em < ?').bind(agora - VALIDADE_DO_NONCE * 1000),
		env.DB.prepare('DELETE FROM mudancas WHERE confirmada = 1 AND em < ? AND seq < (SELECT MAX(seq) FROM mudancas)').bind(agora - RETENCAO_DAS_CONFIRMADAS),
		env.DB.prepare('UPDATE mudancas SET email = NULL WHERE email IS NOT NULL AND em < ?').bind(agora - RETENCAO_DO_EMAIL),
		env.DB.prepare('DELETE FROM avaliacoes WHERE em < ? AND seq < (SELECT MAX(seq) FROM avaliacoes)').bind(agora - RETENCAO_DAS_AVALIACOES),
	]);
}

// ---------- Webhook da Ereemby (avaliações) ----------

const textoLimpo = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const idLimpo = (v) => {
	const t = typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : textoLimpo(v, 80);
	return t && /^[A-Za-z0-9_-]{1,80}$/.test(t) ? t : null;
};
const linkLimpo = (v) => {
	const t = textoLimpo(v, 1000);
	try {
		return t && new URL(t).protocol === 'https:' ? t : null;
	} catch {
		return null;
	}
};

/**
 * Só o que vai para o Discord, do evento feedback_create: a nota, o comentário, as opções, as fotos,
 * se é anônima ou aprovada, o produto (ID, nome e imagem), a opção e o ID do pedido (para o bot achar,
 * pela API da loja, o Discord que o cliente ligou). Nunca o e-mail, o valor, o pagamento ou o produto inteiro.
 */
export function avaliacaoDoEvento(evento) {
	const p = evento && typeof evento === 'object' ? (evento.payload && typeof evento.payload === 'object' ? evento.payload : evento) : null;
	const f = p && typeof p.feedback === 'object' && p.feedback ? p.feedback : null;
	if (!f) return null;
	const id = idLimpo(f.id);
	const nota = typeof f.star === 'number' ? Math.round(f.star) : NaN;
	if (!id || !(nota >= 1 && nota <= 5)) return null;
	const carrinho = p.carrinho && typeof p.carrinho === 'object' ? p.carrinho : {};
	const produto = p.produto && typeof p.produto === 'object' ? p.produto : {};
	const variante = p.variante && typeof p.variante === 'object' ? p.variante : {};
	const pedido = p.pedido && typeof p.pedido === 'object' ? p.pedido : {};
	const criada = Date.parse(typeof f.createdAt === 'string' ? f.createdAt : '');
	return {
		id,
		nota,
		comentario: textoLimpo(f.comment, 2000),
		opcoes: Array.isArray(f.tags) ? f.tags.map((t) => textoLimpo(t, 60)).filter(Boolean).slice(0, 10) : [],
		imagens: Array.isArray(f.images) ? [...new Set(f.images.map(linkLimpo).filter(Boolean))].slice(0, 10) : [],
		anonima: f.is_anonymous === true,
		aprovada: f.is_approved === true,
		produto_id: idLimpo(f.product) ?? idLimpo(carrinho.produto) ?? idLimpo(produto.id),
		variante_id: idLimpo(f.variant) ?? idLimpo(carrinho.variante) ?? idLimpo(variante.id),
		produto_nome: textoLimpo(carrinho.nome, 200) ?? textoLimpo(produto.nome, 200),
		variante_nome: textoLimpo(variante.nome, 200) ?? textoLimpo(variante.name, 200),
		imagem: linkLimpo(carrinho.imagem),
		pedido_id: idLimpo(pedido.id) ?? idLimpo(carrinho.pedido),
		criada_em: Number.isFinite(criada) ? new Date(criada).toISOString() : null,
	};
}

async function receberWebhook(request, env) {
	const segredo = env.EREEMBY_SEGREDO_WEBHOOK;
	if (typeof segredo !== 'string' || segredo.length < 16) {
		console.error('kiro-points-api: falta o segredo EREEMBY_SEGREDO_WEBHOOK');
		return erro(503, 'webhook_sem_segredo', 'O segredo do webhook da Ereemby ainda não foi gravado no Worker.');
	}
	const corpo = await lerCorpo(request, MAX_CORPO_WEBHOOK);
	if (corpo === null) return erro(413, 'corpo_grande', `O corpo passa de ${MAX_CORPO_WEBHOOK} bytes.`);
	// HMAC-SHA256 do corpo bruto com o segredo do webhook, em hex (como a Ereemby assina)
	const m = /^(?:sha256=)?([0-9a-fA-F]{64})$/.exec((request.headers.get('x-webhook-signature') ?? '').trim());
	if (!m) return erro(401, 'assinatura_invalida', 'x-webhook-signature ausente ou fora do formato.');
	const valida = await crypto.subtle.verify('HMAC', await chaveHmac(segredo), deHex(m[1]), codificador.encode(corpo));
	if (!valida) return erro(401, 'assinatura_invalida', 'A assinatura não confere.');
	const evento = objetoJson(corpo);
	if (!evento) return erro(400, 'corpo_invalido', 'O corpo precisa ser um objeto JSON.');
	const nome = evento.payload?.event_name ?? evento.event_name ?? evento.event ?? null;
	// Outros eventos (vendas, chat): aceitos e ignorados, para a Ereemby não reenviar
	if (nome !== 'feedback_create') return resposta(200, { ok: true, ignorado: true });
	const a = avaliacaoDoEvento(evento);
	if (!a) return erro(400, 'evento_invalido', 'O evento não tem o ID e a nota da avaliação.');
	// A Ereemby pode mandar o mesmo evento de novo: a avaliação entra uma vez só
	const r = await env.DB.prepare('INSERT OR IGNORE INTO avaliacoes (feedback_id, dados, em) VALUES (?, ?, ?)').bind(a.id, JSON.stringify(a), Date.now()).run();
	return resposta(200, { ok: true, nova: (r.meta?.changes ?? 0) > 0 });
}

async function listarAvaliacoes(env, url) {
	const ultimo = await env.DB.prepare('SELECT MAX(seq) AS ultimo FROM avaliacoes').first();
	const ultimas = url.searchParams.has('ultimas') ? inteiro(url.searchParams.get('ultimas'), 1, 25) : undefined;
	let results;
	if (ultimas !== undefined) {
		if (ultimas === null) return erro(400, 'parametro_invalido', '"ultimas" precisa ser de 1 a 25.');
		({ results } = await env.DB.prepare('SELECT seq, dados, em FROM avaliacoes ORDER BY seq DESC LIMIT ?').bind(ultimas).all());
		results = (results ?? []).reverse();
	} else {
		const depois = inteiro(url.searchParams.get('depois') ?? '0', 0, Number.MAX_SAFE_INTEGER);
		const limite = inteiro(url.searchParams.get('limite') ?? '100', 1, 100);
		if (depois === null || limite === null) return erro(400, 'parametro_invalido', '"depois" precisa ser um número de 0 para cima e "limite" de 1 a 100.');
		({ results } = await env.DB.prepare('SELECT seq, dados, em FROM avaliacoes WHERE seq > ? ORDER BY seq LIMIT ?').bind(depois, limite).all());
	}
	return resposta(200, {
		ok: true,
		itens: (results ?? []).map((x) => ({ seq: x.seq, recebida_em: iso(x.em), ...objetoJson(x.dados) })),
		ultimo_seq: ultimo?.ultimo ?? 0,
	});
}
