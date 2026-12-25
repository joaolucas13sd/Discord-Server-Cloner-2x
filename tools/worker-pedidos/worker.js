/**
 * Worker de pedidos (Cloudflare): recebe o que o site manda (o formulário "Peça a conta do seu jeito" e
 * os prêmios da Raspadinha Pix e da Roleta Robux) e guarda numa fila (banco D1) até o bot do Discord vir
 * buscar. A hospedagem do bot não recebe requisições de fora, por isso é ele quem pergunta. Também são daqui as
 * páginas do Auth: para onde o Discord devolve quem se verifica e a página de contingência.
 *
 * Rotas:
 *   POST /                         o formulário da loja (as mesmas respostas de sempre: { ok } ou { erro })
 *   POST /resgate                  a página da raspadinha ou da roleta: o código e para onde vai o prêmio
 *   POST /v1/site/premio           uma compra confirmada, assinada pelo servidor do site com SEGREDO_SITE
 *   GET  /v1/saude                 diz se o Worker está pronto para o bot
 *   GET  /v1/bot/fila?depois=&limite=   só o bot (Authorization: Bearer SEGREDO_BOT)
 *   POST /v1/bot/confirmar         { "ate_seq": n }: apaga os dados do que o bot já guardou
 *   GET  /auth/retorno             a URL de retorno do login do Discord (a que vai no Developer Portal)
 *   GET  /auth/estado?s=           a página do login pergunta aqui se o bot já terminou
 *   GET  /auth/contingencia        a página do servidor reserva (o botão só aparece quando o bot liga)
 *   GET  /auth/entrar              começa o login da página de contingência
 *   GET  /v1/bot/auth              só o bot: os logins que voltaram e esperam por ele
 *   POST /v1/bot/auth/resultado    só o bot: o que a página mostra, e apaga o código do login
 *   POST /v1/bot/auth/pagina       só o bot: o nome da loja e a página de contingência
 *
 * Segredos (tipo "Secret", nunca no código nem no wrangler.toml):
 *   SEGREDO_BOT       32 caracteres ou mais; o mesmo que você cola no painel do bot
 *   SEGREDO_SITE      opcional, 32 caracteres ou mais e diferente do SEGREDO_BOT: só para /v1/site/premio
 *   DISCORD_WEBHOOK   opcional: a webhook usada enquanto o bot não está lendo a fila
 * Variáveis opcionais (tipo "Text"):
 *   ALLOWED_ORIGINS   sites que podem enviar, separados por vírgula. Padrão: https://blast.erbystores.com
 *   LOJA              nome que aparece na webhook. Padrão: Rei dos Nitros
 *
 * Sem o banco ou sem SEGREDO_BOT, o Worker funciona como antes: manda direto para a webhook.
 */

const VERSAO = 4;
const JOGOS = ['Fortnite', 'Steam', 'Epic Games', 'Ubisoft', 'Rockstar / GTA', 'EA', 'Minecraft', 'Valorant', 'Roblox', 'Outro'];
const ORCAMENTOS = ['Prefiro não dizer', 'Até R$ 50', 'R$ 50 a R$ 100', 'R$ 100 a R$ 200', 'R$ 200 a R$ 500', 'Acima de R$ 500'];
const MAX_CORPO = 5000;
const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
/** Por endereço IP. */
const POR_MINUTO = 3;
const POR_HORA = 10;
/** Somando todo mundo, em cada tipo: um ataque não enche o canal nem atrapalha o outro formulário. */
const TOTAL_POR_HORA = 120;
/** O mesmo pedido enviado de novo dentro desse tempo (clique duplo, nova tentativa) conta uma vez só. */
const MESMO_PEDIDO = 10 * MINUTO;
/** Sem o bot ler a fila por esse tempo, a webhook (se houver) avisa. */
const BOT_SUMIDO = 10 * MINUTO;
/** Diferença aceita entre o X-Kiro-Timestamp e o relógio daqui (segundos). */
const JANELA_DO_RELOGIO = 300;
const PRODUTOS = { pix: 'pix', raspadinha_pix: 'pix', robux: 'robux', roleta_robux: 'robux' };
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
	// Os logins do Discord que voltaram: `dados` (o código) some assim que o bot responde
	'CREATE TABLE IF NOT EXISTS auth (id TEXT PRIMARY KEY, dados TEXT, resultado TEXT, em INTEGER NOT NULL)',
	'CREATE INDEX IF NOT EXISTS auth_em ON auth (em)',
	'CREATE TABLE IF NOT EXISTS textos (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)',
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
	if (rota.startsWith('/auth/')) return rotaDoAuth(request, env, url, rota);

	const { h, origin, permitido } = corsDe(request, env);
	if (request.method === 'OPTIONS') return new Response(null, { status: permitido ? 204 : 403, headers: h });
	if (request.method !== 'POST') return json({ erro: 'Use POST.' }, 405, h);
	if (!permitido) return json({ erro: 'Origem não permitida.' }, 403, h);
	if (rota === '/resgate') return resgate(request, env, h);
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
			const r = await enfileirar(env, 'encomenda', pedido, [pedido.jogo, pedido.descricao, pedido.orcamento, pedido.whatsapp], ip);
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
const demaisNaMemoria = (ip, limite = POR_MINUTO) => ultimosDo(ip).length >= limite;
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

/** Guarda o item uma vez só (`mesmo`: o que faz dois envios serem o mesmo). Devolve o id, 'repetido' ou 'demais'. */
async function enfileirar(env, tipo, dados, mesmo, ip) {
	const agora = Date.now();
	const origem = await resumir(env, 'ip', ip);
	const resumo = await resumir(env, tipo === 'encomenda' ? 'pedido' : tipo, ...mesmo);
	const repetido = await env.DB.prepare('SELECT 1 AS sim FROM fila WHERE resumo = ? AND em > ? LIMIT 1').bind(resumo, agora - MESMO_PEDIDO).first();
	if (repetido) return 'repetido';
	const n = await env.DB.prepare('SELECT COUNT(*) AS todos, SUM(CASE WHEN origem = ?1 THEN 1 ELSE 0 END) AS dele, SUM(CASE WHEN origem = ?1 AND em > ?2 THEN 1 ELSE 0 END) AS minuto FROM fila WHERE em > ?3 AND tipo = ?4')
		.bind(origem, agora - MINUTO, agora - HORA, tipo)
		.first();
	if ((n?.todos ?? 0) >= TOTAL_POR_HORA || (n?.dele ?? 0) >= POR_HORA || (n?.minuto ?? 0) >= POR_MINUTO) return 'demais';
	const id = crypto.randomUUID();
	// Conferido de novo dentro do INSERT: dois envios ao mesmo tempo viram um só
	const r = await env.DB.prepare('INSERT INTO fila (id, tipo, dados, resumo, origem, em) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM fila WHERE resumo = ?4 AND em > ?7)')
		.bind(id, tipo, JSON.stringify(dados), resumo, origem, agora, agora - MESMO_PEDIDO)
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
	await limparLogins(env);
}

// ---------- Os prêmios ----------

const umaLinha = (v, n) => corta(v, n).replace(/\n/g, ' ') || null;
const codigoDe = (v) => {
	const c = typeof v === 'string' ? v.trim().toUpperCase() : '';
	return /^[A-Z0-9][A-Z0-9_-]{4,38}[A-Z0-9]$/.test(c) ? c : null;
};
/** Reais (10 ou 10.5) viram centavos; Robux continuam inteiros. undefined = não veio; null = não vale. */
function valorDe(v, emReais) {
	if (v === undefined || v === null || v === '') return undefined;
	if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1_000_000) return null;
	const n = emReais ? Math.round(v * 100) : v;
	return Number.isSafeInteger(n) && (!emReais || Math.abs(n - v * 100) < 1e-6) ? n : null;
}

/** A página da raspadinha ou da roleta. A resposta nunca diz se o código vale: quem confere é o bot, com o estoque e a compra. */
async function resgate(request, env, h) {
	if (!temFila(env)) return json({ erro: 'O resgate ainda não foi configurado.' }, 503, h);
	const ip = request.headers.get('CF-Connecting-IP') || 'desconhecido';
	if (demaisNaMemoria(`resgate ${ip}`)) return json({ erro: 'Muitas tentativas. Tente de novo em um minuto.' }, 429, h);
	const lido = await lerCorpo(request);
	if (lido.erro) return json({ erro: lido.erro }, lido.status, h);
	const d = lido.dados;
	if (d.site) return json({ ok: true }, 200, h);
	const produto = Object.hasOwn(PRODUTOS, d.produto) ? PRODUTOS[d.produto] : null;
	const codigo = codigoDe(d.codigo);
	const contato = umaLinha(d.contato, 80);
	const valor = valorDe(d.valor, produto === 'pix');
	if (!produto || valor === null) return json({ erro: 'Formato inválido.' }, 400, h);
	if (!codigo) return json({ erro: 'Código inválido.' }, 400, h);
	if (!contato || contato.length < 3) return json({ erro: produto === 'pix' ? 'Informe a sua chave Pix.' : 'Informe o seu usuário do Roblox.' }, 400, h);
	await prepararEsquema(env);
	const dados = { produto, codigo, contato, nome: umaLinha(d.nome, 80), valor_premio: valor ?? null };
	const r = await enfileirar(env, 'resgate', dados, [produto, codigo, contato.toLowerCase()], ip);
	if (r === 'demais') return json({ erro: 'Muitas tentativas. Tente de novo mais tarde.' }, 429, h);
	contarNaMemoria(`resgate ${ip}`);
	return json({ ok: true }, 200, h);
}

const segredoDoSite = (env) => (typeof env.SEGREDO_SITE === 'string' && env.SEGREDO_SITE.length >= 32 && env.SEGREDO_SITE !== env.SEGREDO_BOT ? env.SEGREDO_SITE : null);

/**
 * Uma compra confirmada, de servidor para servidor. A mensagem assinada é:
 *   timestamp \n POST \n /v1/site/premio \n corpo
 * X-Kiro-Timestamp: horário Unix em segundos · X-Kiro-Assinatura: sha256=<hex do HMAC-SHA256 com SEGREDO_SITE>
 * O campo "evento" é único: o mesmo evento, mandado de novo, conta uma vez só.
 */
async function compraDoSite(request, env, rota) {
	const segredo = segredoDoSite(env);
	if (!segredo || !temFila(env)) return json({ erro: 'Falta o segredo SEGREDO_SITE (32 caracteres ou mais, diferente do SEGREDO_BOT) ou o banco.' }, 503);
	if (Number(request.headers.get('Content-Length') || 0) > MAX_CORPO * 4) return json({ erro: 'Evento grande demais.' }, 413);
	const corpo = await request.text();
	if (corpo.length > MAX_CORPO) return json({ erro: 'Evento grande demais.' }, 413);
	const ts = request.headers.get('X-Kiro-Timestamp') || '';
	if (!/^\d{9,11}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > JANELA_DO_RELOGIO) return json({ erro: 'X-Kiro-Timestamp ausente ou fora da janela de 5 minutos.' }, 401);
	const m = /^sha256=([0-9a-f]{64})$/i.exec(request.headers.get('X-Kiro-Assinatura') || '');
	const chave = await crypto.subtle.importKey('raw', codificador.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
	const bytes = m && new Uint8Array(m[1].match(/../g).map((x) => parseInt(x, 16)));
	if (!bytes || !(await crypto.subtle.verify('HMAC', chave, bytes, codificador.encode(`${ts}\nPOST\n${rota}\n${corpo}`)))) return json({ erro: 'A assinatura não confere.' }, 401);

	let d;
	try {
		d = JSON.parse(corpo);
	} catch {}
	if (!d || typeof d !== 'object' || Array.isArray(d)) return json({ erro: 'Formato inválido.' }, 400);
	const produto = Object.hasOwn(PRODUTOS, d.produto) ? PRODUTOS[d.produto] : null;
	const invalidos = [];
	if (typeof d.evento !== 'string' || !/^[\w-]{8,100}$/.test(d.evento)) invalidos.push('evento');
	if (!produto) invalidos.push('produto');
	if (typeof d.pedido !== 'string' || !/^[\w-]{1,80}$/.test(d.pedido)) invalidos.push('pedido');
	const codigo = codigoDe(d.codigo);
	if (!codigo) invalidos.push('codigo');
	const premio = valorDe(d.valor_premio, produto === 'pix');
	const pago = valorDe(d.valor_pago, true);
	if (premio === null || premio === undefined) invalidos.push('valor_premio');
	if (pago === null) invalidos.push('valor_pago');
	if (d.data !== undefined && !Number.isFinite(Date.parse(d.data))) invalidos.push('data');
	if (invalidos.length) return json({ erro: `Campos inválidos: ${invalidos.join(', ')}.` }, 400);
	await prepararEsquema(env);
	const id = `ev_${await resumir(env, 'evento', d.evento)}`;
	const dados = { produto, pedido: d.pedido, codigo, nome: umaLinha(d.cliente, 80), contato: umaLinha(d.contato, 80), valor_premio: premio, valor_pago: pago ?? null, data: d.data ?? null };
	const r = await env.DB.prepare('INSERT OR IGNORE INTO fila (id, tipo, dados, resumo, origem, em) VALUES (?, ?, ?, ?, ?, ?)').bind(id, 'premio', JSON.stringify(dados), id, 'site', Date.now()).run();
	return json({ ok: true, repetido: !r.meta?.changes });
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

// ---------- Auth: o login do Discord ----------

/*
 * A pessoa autoriza na página do Discord e volta para /auth/retorno. Aqui só confiro o endereço (assinatura, prazo e uso
 * único) e guardo o código para o bot, que é quem tem o Client Secret: este Worker nunca vê o segredo nem um token. A
 * página espera o bot terminar e mostra o que ele responder, sem dado de ninguém.
 *
 * O endereço de cada login (o "state" do OAuth2) é `<id>.<validade>.<assinatura>`: "v" + 22 letras quando a pessoa
 * começou no bot, "c" + 22 letras quando começou na página de contingência. Só quem tem o SEGREDO_BOT assina.
 */
const VALE_O_LOGIN = 10 * MINUTO;
/** Por este tempo, abrir a página de novo ainda mostra o resultado. Depois a linha é apagada. */
const RETENCAO_DO_LOGIN = HORA;
/** Somando todo mundo: um ataque não enche o banco. */
const LOGINS_POR_HORA = 3000;
const ESTADO_DO_LOGIN = /^([vc][\w-]{22})\.([0-9a-z]{5,9})\.([\w-]{22})$/;
const EMISSOR = 'https://discord.com';
const COOKIE_DO_LOGIN = '__Host-rdn-login';

const emBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sortear = (n) => emBase64(crypto.getRandomValues(new Uint8Array(n)));

/** O bot faz a mesma conta (src/auth/site.ts): uma chave só para isto, tirada do SEGREDO_BOT. */
async function assinarLogin(env, corpo) {
	const hmac = async (chave, t) => crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', chave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), codificador.encode(t));
	const chave = await hmac(codificador.encode(env.SEGREDO_BOT), 'auth:state');
	return emBase64((await hmac(chave, corpo)).slice(0, 16));
}
async function lerLogin(env, estado) {
	const m = ESTADO_DO_LOGIN.exec(estado ?? '');
	if (!m || !(await iguais(m[3], await assinarLogin(env, `${m[1]}.${m[2]}`)))) return null;
	return { estado, id: m[1], daPagina: m[1][0] === 'c', ate: parseInt(m[2], 36) * 1000 };
}

const limparLogins = (env) => env.DB.prepare('DELETE FROM auth WHERE em < ?').bind(Date.now() - RETENCAO_DO_LOGIN).run();

/** O que o bot publicou: { nome, retorno, contingencia: { client_id, titulo, texto } | null }. */
async function lerPagina(env) {
	const linha = await env.DB.prepare("SELECT valor FROM textos WHERE chave = 'auth'").first();
	const p = linha ? JSON.parse(linha.valor) : {};
	return { nome: p.nome || env.LOJA || 'Rei dos Nitros', retorno: p.retorno ?? null, contingencia: p.contingencia ?? null };
}

const VOLTE = 'Volte ao Discord e toque no botão de novo.';
const RECADOS = {
	invalido: { tipo: 'erro', titulo: 'Esse link não vale', texto: `Ele está incompleto ou não foi feito por nós. ${VOLTE}` },
	venceu: { tipo: 'erro', titulo: 'O tempo acabou', texto: `Cada link vale por 10 minutos. ${VOLTE}` },
	cancelou: { tipo: 'aviso', titulo: 'Você não autorizou', texto: `Nada mudou na sua conta. Foi sem querer? ${VOLTE}` },
	navegador: { tipo: 'erro', titulo: 'Comece de novo por aqui', texto: 'Para a sua segurança, o login precisa começar e terminar no mesmo navegador.', botao: { rotulo: 'Começar de novo', href: '/auth/contingencia' } },
	cheio: { tipo: 'aviso', titulo: 'Muita gente ao mesmo tempo', texto: 'Espere um minuto e tente de novo.' },
	desligado: { tipo: 'aviso', titulo: 'O login ainda não está ligado', texto: 'A loja ainda está preparando esta página.' },
	falhou: { tipo: 'erro', titulo: 'Algo deu errado aqui', texto: `Espere um minuto. ${VOLTE}` },
	esperando: { tipo: 'esperando', titulo: 'Conferindo com o Discord…', texto: 'Leva só alguns segundos. Não feche esta página.' },
	normal: {
		tipo: 'aviso',
		titulo: 'Nenhuma mudança de servidor agora',
		texto: 'Esta página abre quando a loja precisa levar os clientes para o servidor reserva do Discord.\n\nO servidor sumiu ou saiu do ar? Volte aqui daqui a pouco: o botão para receber o seu convite aparece quando a equipe começar a mudança.',
	},
};

async function rotaDoAuth(request, env, url, rota) {
	const soDados = rota === '/auth/estado';
	const responder = (recado, status, pagina) => (soDados ? json({ situacao: 'erro', titulo: recado.titulo, texto: recado.texto }, status) : paginaDoAuth(pagina ?? { nome: env.LOJA || 'Rei dos Nitros' }, recado, status));
	if (request.method !== 'GET') return json({ erro: 'Use GET.' }, 405, { Allow: 'GET' });
	if (!temFila(env)) return responder(RECADOS.desligado, 503);
	try {
		const chave = `${rota} ${request.headers.get('CF-Connecting-IP') || 'desconhecido'}`;
		if (demaisNaMemoria(chave, soDados ? 120 : 30)) return soDados ? json({ situacao: 'esperando' }, 429) : responder(RECADOS.cheio, 429);
		contarNaMemoria(chave);
		await prepararEsquema(env);
		if (soDados) return await estadoDoLogin(env, url, responder);
		const pagina = await lerPagina(env);
		if (rota === '/auth/retorno') return await voltarDoDiscord(request, env, url, (recado, status = 200, headers) => paginaDoAuth(pagina, recado, status, headers));
		const c = pagina.contingencia;
		if (rota === '/auth/contingencia')
			return paginaDoAuth(
				pagina,
				c
					? {
							tipo: 'aviso',
							titulo: c.titulo,
							texto: c.texto,
							botao: { rotulo: 'Autorizar e entrar com o Discord', href: '/auth/entrar' },
							nota: 'Ao continuar, você autoriza a loja a mandar um convite do servidor reserva para a sua conta. Só recebo o seu nome e o seu ID: nada de senha, e-mail ou mensagens. Quem entra no servidor é você, pelo convite.',
						}
					: RECADOS.normal,
			);
		if (rota === '/auth/entrar') return c ? await entrarPelaPagina(env, url, pagina, c) : paginaDoAuth(pagina, RECADOS.normal);
		return paginaDoAuth(pagina, { tipo: 'erro', titulo: 'Página não encontrada', texto: 'Confira o endereço.' }, 404);
	} catch (e) {
		// Nunca o endereço: ele tem o código do login
		console.error('worker-pedidos: erro no login:', e instanceof Error ? e.message : String(e));
		return soDados ? json({ situacao: 'esperando' }, 500) : responder(RECADOS.falhou, 500);
	}
}

/** O Discord devolveu a pessoa: com um código, ou com o motivo de não ter autorizado. */
async function voltarDoDiscord(request, env, url, mostrar) {
	const q = url.searchParams;
	const chegando = q.has('state');
	const login = await lerLogin(env, q.get(chegando ? 'state' : 's'));
	if (!login || (q.has('iss') && q.get('iss') !== EMISSOR)) return mostrar(RECADOS.invalido, 400);
	const comoEsta = async () => {
		const linha = await env.DB.prepare('SELECT resultado FROM auth WHERE id = ?').bind(login.id).first();
		return linha && mostrar(linha.resultado ? doBot(JSON.parse(linha.resultado)) : { ...RECADOS.esperando, login: login.estado });
	};
	// A página aberta de novo só mostra como está: o primeiro retorno é o que vale
	const antes = await comoEsta();
	if (antes) return antes;
	if (!chegando || Date.now() > login.ate) return mostrar(RECADOS.venceu, 410);

	const apagar = { 'Set-Cookie': `${COOKIE_DO_LOGIN}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0` };
	const dados = {};
	if (login.daPagina) {
		// O login da página só termina no navegador em que começou
		const [id, verificador] = (new RegExp(`(?:^|;\\s*)${COOKIE_DO_LOGIN}=([\\w.-]+)`).exec(request.headers.get('Cookie') || '')?.[1] ?? '').split('.');
		if (!(await iguais(id || '', login.id)) || !verificador) return mostrar(RECADOS.navegador, 400);
		dados.verificador = verificador;
	}
	if (q.has('error')) {
		if (login.daPagina) return mostrar({ ...RECADOS.cancelou, texto: 'Nada mudou na sua conta.', botao: { rotulo: 'Tentar de novo', href: '/auth/contingencia' } }, 200, apagar);
		dados.erro = q.get('error') === 'access_denied' ? 'negado' : 'outro';
	} else {
		if (!/^[\w-]{10,200}$/.test(q.get('code') ?? '')) return mostrar(RECADOS.invalido, 400);
		dados.codigo = q.get('code');
	}
	const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM auth WHERE em > ?').bind(Date.now() - HORA).first())?.n ?? 0;
	if (n >= LOGINS_POR_HORA) return mostrar(RECADOS.cheio, 429);
	// Conferido de novo aqui: dois retornos ao mesmo tempo viram um só
	const r = await env.DB.prepare('INSERT OR IGNORE INTO auth (id, dados, em) VALUES (?, ?, ?)').bind(login.id, JSON.stringify(dados), Date.now()).run();
	if (!r.meta?.changes) return (await comoEsta()) ?? mostrar(RECADOS.venceu, 410);
	return dados.erro ? mostrar(RECADOS.cancelou) : mostrar({ ...RECADOS.esperando, login: login.estado }, 200, login.daPagina ? apagar : {});
}

async function estadoDoLogin(env, url, responder) {
	const login = await lerLogin(env, url.searchParams.get('s'));
	if (!login) return responder(RECADOS.invalido, 400);
	const linha = await env.DB.prepare('SELECT resultado FROM auth WHERE id = ?').bind(login.id).first();
	if (!linha) return responder(RECADOS.venceu, 410);
	return json(linha.resultado ? JSON.parse(linha.resultado) : { situacao: 'esperando' });
}

/** Começa um login pela página de contingência (não há clique no bot: quem prova que é a mesma pessoa é o cookie). */
async function entrarPelaPagina(env, url, pagina, c) {
	const retorno = pagina.retorno ?? `${url.origin}/auth/retorno`;
	// O cookie só vale no endereço que o criou: começo no mesmo em que o Discord devolve
	if (new URL(retorno).host !== url.host) return new Response(null, { status: 302, headers: { Location: new URL('/auth/entrar', retorno).href, ...SEM_GUARDAR } });
	const id = `c${sortear(16)}`;
	const verificador = sortear(32);
	const corpo = `${id}.${Math.floor((Date.now() + VALE_O_LOGIN) / 1000).toString(36)}`;
	const q = new URLSearchParams({
		response_type: 'code',
		client_id: c.client_id,
		scope: 'identify',
		state: `${corpo}.${await assinarLogin(env, corpo)}`,
		redirect_uri: retorno,
		code_challenge: emBase64(await crypto.subtle.digest('SHA-256', codificador.encode(verificador))),
		code_challenge_method: 'S256',
	});
	return new Response(null, {
		status: 302,
		headers: { Location: `https://discord.com/oauth2/authorize?${q}`, 'Set-Cookie': `${COOKIE_DO_LOGIN}=${id}.${verificador}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${VALE_O_LOGIN / 1000}`, ...SEM_GUARDAR },
	});
}

const linkDoDiscord = (v) => (typeof v === 'string' && /^https:\/\/discord\.(?:com|gg)\/[\w/-]{1,150}$/.test(v) ? v : null);
const doBot = (r) => ({ tipo: r.situacao, titulo: r.titulo, texto: r.texto, ...(r.link ? { botao: { rotulo: r.rotulo || 'Voltar ao Discord', href: r.link } } : {}) });

/** As rotas do bot: buscar os logins que voltaram, dizer no que deu e publicar os textos da página. */
async function authDoBot(request, env, ctx, rota) {
	if (rota === '/v1/bot/auth') {
		const linhas = (await env.DB.prepare('SELECT id, dados, em FROM auth WHERE dados IS NOT NULL ORDER BY em LIMIT 25').all()).results ?? [];
		return json({ ok: true, itens: linhas.map((l) => ({ id: l.id, em: l.em, dados: JSON.parse(l.dados) })) });
	}
	const { dados: d, erro, status } = await lerCorpo(request);
	if (erro) return json({ erro }, status);
	if (rota === '/v1/bot/auth/resultado') {
		if (typeof d.id !== 'string' || !/^[vc][\w-]{22}$/.test(d.id) || typeof d.certo !== 'boolean') return json({ erro: 'id ou certo inválido.' }, 400);
		const resultado = { situacao: d.certo ? 'certo' : 'erro', titulo: umaLinha(d.titulo, 100) ?? (d.certo ? 'Tudo certo' : 'Não deu certo'), texto: corta(d.texto, 600), link: linkDoDiscord(d.link), rotulo: umaLinha(d.rotulo, 60) };
		const r = await env.DB.prepare('UPDATE auth SET resultado = ?, dados = NULL WHERE id = ?').bind(JSON.stringify(resultado), d.id).run();
		ctx.waitUntil(limparLogins(env).catch(() => {}));
		return json({ ok: true, achou: !!r.meta?.changes });
	}
	const c = d.contingencia ?? null;
	const retorno = typeof d.retorno === 'string' && URL.canParse(d.retorno) && /^https:\/\/[^/?#@]+\/auth\/retorno$/.test(d.retorno) ? d.retorno : null;
	if (c && (typeof c !== 'object' || typeof c.client_id !== 'string' || !/^\d{15,22}$/.test(c.client_id) || !umaLinha(c.titulo, 100))) return json({ erro: 'contingencia inválida.' }, 400);
	const valor = { nome: umaLinha(d.nome, 60), retorno, contingencia: c && { client_id: c.client_id, titulo: umaLinha(c.titulo, 100), texto: corta(c.texto, 1500) } };
	await env.DB.prepare("INSERT INTO textos (chave, valor) VALUES ('auth', ?1) ON CONFLICT (chave) DO UPDATE SET valor = ?1").bind(JSON.stringify(valor)).run();
	return json({ ok: true });
}

// ---------- As páginas do Auth ----------

const SEM_GUARDAR = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' };
const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const DESENHO = {
	certo: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
	erro: '<path d="M7 7l10 10M17 7L7 17"/>',
	aviso: '<path d="M12 6v7M12 17.2v.1"/>',
	esperando: '<path d="M12 4a8 8 0 1 0 8 8"/>',
};
const ESTILO = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:20px;background:#0f1014;color:#e8e9ee;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:420px;padding:32px 26px;text-align:center;background:#191b22;border:1px solid #2a2d38;border-radius:18px}
.loja{margin:0 0 22px;color:#a6a9b8;font-size:14px;font-weight:600}h1{margin:0 0 10px;font-size:22px;line-height:1.25}p{margin:0 0 12px;color:#c4c7d4;white-space:pre-line;overflow-wrap:anywhere}
.sinal{width:64px;height:64px;margin:0 auto 18px;padding:14px;border-radius:50%;background:#23262f;color:#a6a9b8}.sinal svg{display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
[data-tipo=certo] .sinal{color:#4ade80;background:#16301f}[data-tipo=erro] .sinal{color:#f87171;background:#351b1d}[data-tipo=aviso] .sinal{color:#facc15;background:#332c12}[data-tipo=esperando] svg{animation:girar 1s linear infinite}
a.botao{display:block;margin-top:20px;padding:13px 18px;border-radius:11px;background:#5865f2;color:#fff;font-weight:650;text-decoration:none}a.botao:hover{background:#4752c4}a.botao:focus-visible{outline:3px solid #a5adff;outline-offset:3px}
.nota{margin:18px 0 0;font-size:13px;color:#9a9eae}[hidden]{display:none!important}@keyframes girar{to{transform:rotate(1turn)}}@media(prefers-reduced-motion:reduce){[data-tipo=esperando] svg{animation-duration:4s}}`;
/** Pergunta de tempos em tempos se o bot terminou. Só escreve texto puro na página, e tira o código do endereço. */
const SCRIPT = `(()=>{const m=document.querySelector('main'),s=m.dataset.login,q='?s='+encodeURIComponent(s),fim=Date.now()+90000,um=(x)=>m.querySelector(x);let n=0;
try{history.replaceState(null,'','/auth/retorno'+q)}catch{}
const mostrar=(r)=>{m.dataset.tipo=r.situacao;um('.sinal svg').innerHTML=DESENHO[r.situacao];um('h1').textContent=r.titulo;um('.texto').textContent=r.texto;const a=um('a.botao');if(r.link&&/^https:\\/\\/discord\\.(com|gg)\\//.test(r.link)){a.href=r.link;a.textContent=r.rotulo||'Voltar ao Discord';a.hidden=false}};
const olhar=async()=>{let r;try{r=await(await fetch('/auth/estado'+q,{cache:'no-store'})).json()}catch{}if(r&&(r.situacao==='certo'||r.situacao==='erro'))return mostrar(r);if(Date.now()>fim)return mostrar({situacao:'aviso',titulo:'Está demorando mais que o normal',texto:'Pode fechar esta página. Quando terminar, a resposta aparece no Discord.'});setTimeout(olhar,Math.min(4000,1000+300*n++))};
setTimeout(olhar,1200)})()`.replace('DESENHO', JSON.stringify(DESENHO));

/** Uma página só, para tudo: nada vem de fora, e todo texto é escapado. */
function paginaDoAuth({ nome }, r, status = 200, headers = {}) {
	const nonce = sortear(16);
	const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapar(r.titulo)} · ${escapar(nome)}</title><style nonce="${nonce}">${ESTILO}</style></head>
<body><main data-tipo="${r.tipo}"${r.login ? ` data-login="${escapar(r.login)}"` : ''}><p class="loja">👑 ${escapar(nome)}</p><div class="sinal" aria-hidden="true"><svg viewBox="0 0 24 24">${DESENHO[r.tipo]}</svg></div>
<div role="status"><h1>${escapar(r.titulo)}</h1><p class="texto">${escapar(r.texto)}</p></div>${r.login ? '<noscript><p>Pode voltar ao Discord: a resposta aparece lá.</p></noscript>' : ''}
<a class="botao"${r.botao ? ` href="${escapar(r.botao.href)}"` : ' hidden'}>${escapar(r.botao?.rotulo ?? '')}</a>${r.nota ? `<p class="nota">${escapar(r.nota)}</p>` : ''}</main>${r.login ? `<script nonce="${nonce}">${SCRIPT}</script>` : ''}</body></html>`;
	return new Response(html, {
		status,
		headers: {
			'Content-Type': 'text/html; charset=utf-8',
			'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
			...SEM_GUARDAR,
			...headers,
		},
	});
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
	if (rota === '/v1/saude') return metodo === 'GET' ? json({ ok: true, servico: 'pedidos', versao: VERSAO, pronto: temFila(env), auth: temFila(env), compras_assinadas: temFila(env) && !!segredoDoSite(env) }) : json({ erro: 'Use GET.' }, 405);
	if (rota === '/v1/site/premio') return metodo === 'POST' ? compraDoSite(request, env, rota) : json({ erro: 'Use POST.' }, 405, { Allow: 'POST' });
	const certo = { '/v1/bot/fila': 'GET', '/v1/bot/confirmar': 'POST', '/v1/bot/auth': 'GET', '/v1/bot/auth/resultado': 'POST', '/v1/bot/auth/pagina': 'POST' }[rota];
	if (!certo) return json({ erro: 'Rota não encontrada.' }, 404);
	if (metodo !== certo) return json({ erro: `Use ${certo}.` }, 405, { Allow: certo });
	if (!temFila(env)) return json({ erro: 'Falta o banco D1 (DB) ou o segredo SEGREDO_BOT com 32 caracteres ou mais.' }, 503);
	const m = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('Authorization') || '');
	if (!m || !(await iguais(m[1], env.SEGREDO_BOT))) return json({ erro: 'Segredo do bot ausente ou errado.' }, 401);
	await prepararEsquema(env);

	if (rota.startsWith('/v1/bot/auth')) return authDoBot(request, env, ctx, rota);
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
