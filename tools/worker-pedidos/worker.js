/**
 * Worker de pedidos (Cloudflare): recebe o formulário "Peça a conta do seu jeito" da loja e guarda cada
 * encomenda numa fila (banco D1) até o bot do Discord vir buscar. A hospedagem do bot não recebe
 * requisições de fora, por isso é ele quem pergunta, a cada poucos segundos.
 *
 * Rotas:
 *   POST /                         o formulário da loja (as mesmas respostas de sempre: { ok } ou { erro })
 *   GET  /v1/saude                 diz se o Worker está pronto para o bot
 *   GET  /v1/bot/fila?depois=&limite=   só o bot (Authorization: Bearer SEGREDO_BOT)
 *   POST /v1/bot/confirmar         { "ate_seq": n }: apaga os dados do que o bot já guardou
 *
 * Segredos (tipo "Secret", nunca no código nem no wrangler.toml):
 *   SEGREDO_BOT       32 caracteres ou mais; o mesmo que você cola no painel do bot
 *   DISCORD_WEBHOOK   opcional: a webhook usada enquanto o bot não está lendo a fila
 * Variáveis opcionais (tipo "Text"):
 *   ALLOWED_ORIGINS   sites que podem enviar, separados por vírgula. Padrão: https://blast.erbystores.com
 *   LOJA              nome que aparece na webhook. Padrão: Rei dos Nitros
 *
 * Sem o banco ou sem SEGREDO_BOT, o Worker funciona como antes: manda direto para a webhook.
 */

const VERSAO = 2;
const JOGOS = ['Fortnite', 'Steam', 'Epic Games', 'Ubisoft', 'Rockstar / GTA', 'EA', 'Minecraft', 'Valorant', 'Roblox', 'Outro'];
const ORCAMENTOS = ['Prefiro não dizer', 'Até R$ 50', 'R$ 50 a R$ 100', 'R$ 100 a R$ 200', 'R$ 200 a R$ 500', 'Acima de R$ 500'];
const MAX_CORPO = 5000;
const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
/** Por endereço IP. */
const POR_MINUTO = 3;
const POR_HORA = 10;
/** Somando todo mundo: um ataque não enche o canal. */
const TOTAL_POR_HORA = 120;
/** O mesmo pedido enviado de novo dentro desse tempo (clique duplo, nova tentativa) conta uma vez só. */
const MESMO_PEDIDO = 10 * MINUTO;
/** Sem o bot ler a fila por esse tempo, a webhook (se houver) avisa. */
const BOT_SUMIDO = 10 * MINUTO;
const RETENCAO_DO_LIDO = DIA;
const RETENCAO_DO_NAO_LIDO = 30 * DIA;

export const ESQUEMA = [
	`CREATE TABLE IF NOT EXISTS fila (
		seq INTEGER PRIMARY KEY AUTOINCREMENT,
		id TEXT NOT NULL UNIQUE,
		tipo TEXT NOT NULL,
		dados TEXT,
		resumo TEXT NOT NULL,
		origem TEXT NOT NULL,
		avisado INTEGER NOT NULL DEFAULT 0,
		confirmada INTEGER NOT NULL DEFAULT 0,
		em INTEGER NOT NULL
	)`,
	'CREATE INDEX IF NOT EXISTS fila_em ON fila (em)',
	'CREATE TABLE IF NOT EXISTS estado (chave TEXT PRIMARY KEY, valor INTEGER NOT NULL)',
];

export default {
	async fetch(request, env, ctx) {
		try {
			return await atender(request, env, ctx);
		} catch (e) {
			// Nunca o pedido: só o tipo do problema
			console.error('worker-pedidos: erro interno:', e instanceof Error ? e.message : String(e));
			return json({ erro: 'Não foi possível enviar agora.' }, 500, corsDe(request, env).h);
		}
	},
	async scheduled(_evento, env, ctx) {
		if (temFila(env)) ctx.waitUntil(prepararEsquema(env).then(() => limpar(env)));
	},
};

const temFila = (env) => !!env.DB && typeof env.SEGREDO_BOT === 'string' && env.SEGREDO_BOT.length >= 32;

async function atender(request, env, ctx) {
	const url = new URL(request.url);
	const rota = url.pathname.replace(/\/+$/, '');
	if (rota.startsWith('/v1/')) return rotaDoBot(request, env, ctx, url, rota);

	const { h, origin, permitido } = corsDe(request, env);
	if (request.method === 'OPTIONS') return new Response(null, { status: permitido ? 204 : 403, headers: h });
	if (request.method !== 'POST') return json({ erro: 'Use POST.' }, 405, h);
	if (!permitido) return json({ erro: 'Origem não permitida.' }, 403, h);
	if (!temFila(env) && !env.DISCORD_WEBHOOK) return json({ erro: 'O recebimento de pedidos ainda não foi configurado.' }, 500, h);

	const ip = request.headers.get('CF-Connecting-IP') || 'desconhecido';
	if (demaisNaMemoria(ip)) return json({ erro: 'Muitos pedidos. Tente de novo em um minuto.' }, 429, h);

	const lido = await lerCorpo(request);
	if (lido.erro) return json({ erro: lido.erro }, lido.status, h);
	if (lido.dados.site) return json({ ok: true }, 200, h); // armadilha de robô preenchida: finge que deu certo
	const { pedido, erro } = validar(lido.dados, origin);
	if (erro) return json({ erro }, 400, h);

	if (temFila(env)) {
		try {
			await prepararEsquema(env);
			const r = await enfileirar(env, pedido, ip);
			if (r === 'demais') return json({ erro: 'Muitos pedidos. Tente de novo mais tarde.' }, 429, h);
			contarNaMemoria(ip);
			if (r !== 'repetido') await avisarSeOBotSumiu(env, r, pedido);
			return json({ ok: true }, 200, h);
		} catch (e) {
			console.error('worker-pedidos: a fila falhou:', e instanceof Error ? e.message : String(e));
			if (!env.DISCORD_WEBHOOK) return json({ erro: 'Não foi possível enviar agora.' }, 500, h);
		}
	}
	if (!(await mandarNaWebhook(env, pedido))) return json({ erro: 'Não foi possível enviar ao Discord.' }, 502, h);
	contarNaMemoria(ip);
	return json({ ok: true }, 200, h);
}

// ---------- O formulário ----------

function corsDe(request, env) {
	const origin = request.headers.get('Origin') || '';
	const lista = (env.ALLOWED_ORIGINS || 'https://blast.erbystores.com').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
	const permitido = lista.includes(origin);
	const h = permitido
		? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
		: { Vary: 'Origin' };
	return { h, origin, permitido };
}

function json(corpo, status = 200, headers = {}) {
	return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
}

async function lerCorpo(request) {
	if (Number(request.headers.get('Content-Length') || 0) > MAX_CORPO * 4) return { erro: 'Pedido grande demais.', status: 413 };
	const txt = await request.text();
	if (txt.length > MAX_CORPO) return { erro: 'Pedido grande demais.', status: 413 };
	try {
		const dados = JSON.parse(txt);
		if (dados && typeof dados === 'object' && !Array.isArray(dados)) return { dados };
	} catch {}
	return { erro: 'Formato inválido.', status: 400 };
}

/** Texto do cliente: sem caracteres de controle e no tamanho certo. */
function corta(v, n) {
	const s = (typeof v === 'string' || typeof v === 'number' ? String(v) : '')
		.replace(/\r\n?/g, '\n')
		.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
		.replace(/[ ]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
	return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function validar(d, origin) {
	const descricao = corta(d.descricao, 1000);
	const whatsapp = String(d.whatsapp ?? '').replace(/\D/g, '');
	if (descricao.length < 8) return { erro: 'Conte um pouco mais sobre a conta.' };
	if (!/^[1-9]\d{9,10}$/.test(whatsapp)) return { erro: 'WhatsApp inválido.' };
	return {
		pedido: {
			jogo: JOGOS.includes(d.jogo) ? d.jogo : 'Outro',
			descricao,
			orcamento: ORCAMENTOS.includes(d.orcamento) ? d.orcamento : 'Prefiro não dizer',
			nome: corta(d.nome, 60).replace(/\n/g, ' ') || null,
			whatsapp,
			pagina: corta(String(d.pagina ?? '').replace(/[^\w\-./]/g, ''), 120) || origin,
		},
	};
}

/** ip -> horários, por instância do Worker: segura a rajada antes de gastar o banco. */
const recentes = new Map();
const ultimosDo = (ip) => (recentes.get(ip) || []).filter((t) => Date.now() - t < MINUTO);
const demaisNaMemoria = (ip) => ultimosDo(ip).length >= POR_MINUTO;
function contarNaMemoria(ip) {
	if (recentes.size > 5000) recentes.clear();
	recentes.set(ip, [...ultimosDo(ip), Date.now()]);
}
export const _esquecerLimites = () => recentes.clear();

// ---------- A fila ----------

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

const codificador = new TextEncoder();
/** Um resumo que não dá para desfazer sem o segredo: nem o IP nem o telefone ficam escritos na fila. */
async function resumir(env, ...partes) {
	const chave = await crypto.subtle.importKey('raw', codificador.encode(env.SEGREDO_BOT), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	const r = await crypto.subtle.sign('HMAC', chave, codificador.encode(JSON.stringify(partes)));
	return [...new Uint8Array(r)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

/** Guarda o pedido uma vez só. Devolve o id, 'repetido' ou 'demais'. */
async function enfileirar(env, pedido, ip) {
	const agora = Date.now();
	const origem = await resumir(env, 'ip', ip);
	const resumo = await resumir(env, 'pedido', pedido.jogo, pedido.descricao, pedido.orcamento, pedido.whatsapp);
	const repetido = await env.DB.prepare('SELECT 1 AS sim FROM fila WHERE resumo = ? AND em > ? LIMIT 1').bind(resumo, agora - MESMO_PEDIDO).first();
	if (repetido) return 'repetido';
	const n = await env.DB.prepare('SELECT COUNT(*) AS todos, SUM(CASE WHEN origem = ?1 THEN 1 ELSE 0 END) AS dele, SUM(CASE WHEN origem = ?1 AND em > ?2 THEN 1 ELSE 0 END) AS minuto FROM fila WHERE em > ?3')
		.bind(origem, agora - MINUTO, agora - HORA)
		.first();
	if ((n?.todos ?? 0) >= TOTAL_POR_HORA || (n?.dele ?? 0) >= POR_HORA || (n?.minuto ?? 0) >= POR_MINUTO) return 'demais';
	const id = crypto.randomUUID();
	// Conferido de novo dentro do INSERT: dois envios ao mesmo tempo viram um só
	const r = await env.DB.prepare('INSERT INTO fila (id, tipo, dados, resumo, origem, em) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM fila WHERE resumo = ?4 AND em > ?7)')
		.bind(id, 'encomenda', JSON.stringify(pedido), resumo, origem, agora, agora - MESMO_PEDIDO)
		.run();
	return r.meta?.changes ? id : 'repetido';
}

const botVistoEm = async (env) => (await env.DB.prepare("SELECT valor FROM estado WHERE chave = 'bot_visto'").first())?.valor ?? 0;

/** Com o bot fora do ar (ou ainda não conectado), a webhook avisa a equipe. O bot guarda depois, sem avisar de novo. */
async function avisarSeOBotSumiu(env, id, pedido) {
	if (!env.DISCORD_WEBHOOK) return;
	try {
		if (Date.now() - (await botVistoEm(env)) < BOT_SUMIDO) return;
		// Marca antes de mandar: se o bot voltar bem agora, não sai repetido
		const r = await env.DB.prepare('UPDATE fila SET avisado = 1 WHERE id = ? AND confirmada = 0').bind(id).run();
		if (r.meta?.changes && !(await mandarNaWebhook(env, pedido))) await env.DB.prepare('UPDATE fila SET avisado = 0 WHERE id = ?').bind(id).run();
	} catch (e) {
		// O pedido já está na fila: quem comprou não precisa saber deste problema
		console.error('worker-pedidos: a webhook de reserva falhou:', e instanceof Error ? e.message : String(e));
	}
}

async function limpar(env) {
	const agora = Date.now();
	// A última linha fica: é por ela que o bot sabe onde parou
	await env.DB.prepare('DELETE FROM fila WHERE seq < (SELECT MAX(seq) FROM fila) AND ((confirmada = 1 AND em < ?) OR em < ?)').bind(agora - RETENCAO_DO_LIDO, agora - RETENCAO_DO_NAO_LIDO).run();
	// E a última, se ninguém leu em 30 dias, perde os dados
	await env.DB.prepare('UPDATE fila SET dados = NULL WHERE em < ?').bind(agora - RETENCAO_DO_NAO_LIDO).run();
}

// ---------- A webhook de reserva ----------

async function mandarNaWebhook(env, p) {
	const num = p.whatsapp;
	const payload = {
		username: `${env.LOJA || 'Rei dos Nitros'} · Pedidos`,
		allowed_mentions: { parse: [] }, // ninguém é marcado, mesmo se o cliente escrever @everyone
		embeds: [
			{
				title: '🎮 Novo pedido de conta sob medida',
				color: 0x2ee86b,
				fields: [
					{ name: 'Jogo', value: p.jogo, inline: true },
					{ name: 'Orçamento', value: p.orcamento, inline: true },
					{ name: 'Nome', value: p.nome || 'Não informado', inline: true },
					{ name: 'Como quer a conta', value: p.descricao },
					{ name: 'WhatsApp', value: `+55 (${num.slice(0, 2)}) ${num.slice(2, -4)}-${num.slice(-4)}\nhttps://wa.me/55${num}` },
				],
				footer: { text: p.pagina },
				timestamp: new Date().toISOString(),
			},
		],
	};
	try {
		const r = await fetch(env.DISCORD_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(8000) });
		return r.ok;
	} catch {
		return false;
	}
}

// ---------- O bot ----------

/** Compara dois segredos sem vazar, pelo tempo, onde eles diferem. */
async function iguais(a, b) {
	const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', codificador.encode(s))));
	const [bx, by] = [new Uint8Array(x), new Uint8Array(y)];
	let diferenca = 0;
	for (let i = 0; i < bx.length; i++) diferenca |= bx[i] ^ by[i];
	return diferenca === 0;
}

async function rotaDoBot(request, env, ctx, url, rota) {
	const metodo = request.method;
	if (rota === '/v1/saude') return metodo === 'GET' ? json({ ok: true, servico: 'pedidos', versao: VERSAO, pronto: temFila(env) }) : json({ erro: 'Use GET.' }, 405);
	const certo = { '/v1/bot/fila': 'GET', '/v1/bot/confirmar': 'POST' }[rota];
	if (!certo) return json({ erro: 'Rota não encontrada.' }, 404);
	if (metodo !== certo) return json({ erro: `Use ${certo}.` }, 405, { Allow: certo });
	if (!temFila(env)) return json({ erro: 'Falta o banco D1 (DB) ou o segredo SEGREDO_BOT com 32 caracteres ou mais.' }, 503);
	const m = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('Authorization') || '');
	if (!m || !(await iguais(m[1], env.SEGREDO_BOT))) return json({ erro: 'Segredo do bot ausente ou errado.' }, 401);
	await prepararEsquema(env);

	if (rota === '/v1/bot/confirmar') {
		const lido = await lerCorpo(request);
		const ate = lido.dados?.ate_seq;
		if (!Number.isSafeInteger(ate) || ate < 0) return json({ erro: 'ate_seq inválido.' }, 400);
		const r = await env.DB.prepare('UPDATE fila SET confirmada = 1, dados = NULL WHERE seq <= ? AND confirmada = 0').bind(ate).run();
		ctx.waitUntil(limpar(env).catch(() => {}));
		return json({ ok: true, apagados: r.meta?.changes ?? 0 });
	}

	const numero = (nome, padrao, max) => {
		const v = url.searchParams.get(nome);
		return v === null ? padrao : /^\d{1,15}$/.test(v) ? Math.min(max, Number(v)) : null;
	};
	const depois = numero('depois', 0, Number.MAX_SAFE_INTEGER);
	const limite = numero('limite', 25, 50);
	if (depois === null || !limite) return json({ erro: 'depois ou limite inválido.' }, 400);
	// O teste do painel não conta como "o bot está lendo"
	if (url.searchParams.get('teste') !== '1' && Date.now() - (await botVistoEm(env)) > MINUTO) {
		await env.DB.prepare("INSERT INTO estado (chave, valor) VALUES ('bot_visto', ?1) ON CONFLICT (chave) DO UPDATE SET valor = ?1").bind(Date.now()).run();
	}
	const linhas = (await env.DB.prepare('SELECT seq, id, tipo, dados, avisado, em FROM fila WHERE seq > ? AND dados IS NOT NULL ORDER BY seq LIMIT ?').bind(depois, limite).all()).results ?? [];
	const ultimo = (await env.DB.prepare('SELECT MAX(seq) AS n FROM fila').first())?.n ?? 0;
	return json({ ok: true, itens: linhas.map((l) => ({ seq: l.seq, id: l.id, tipo: l.tipo, avisado: l.avisado === 1, em: l.em, dados: JSON.parse(l.dados) })), ultimo_seq: ultimo });
}
