/**
 * Worker de pedidos (Cloudflare): recebe o que o site manda (o formulário "Peça a conta do seu jeito" e
 * os prêmios da Raspadinha Pix e da Roleta Robux) e guarda numa fila (banco D1) até o bot do Discord vir
 * buscar. A hospedagem do bot não recebe requisições de fora, por isso é ele quem pergunta.
 *
 * Rotas:
 *   POST /                         o formulário da loja (as mesmas respostas de sempre: { ok } ou { erro })
 *   POST /resgate                  a página da raspadinha ou da roleta: o código e para onde vai o prêmio
 *   POST /v1/site/premio           uma compra confirmada, assinada pelo servidor do site com SEGREDO_SITE
 *   /restock/...                   o "Avise-me" do site: inscrever, cancelar e ver os avisos (restock.js)
 *   POST /v1/site/restock          um produto reposto, assinado pelo servidor do site com SEGREDO_SITE
 *   /admin/lista-de-espera         o painel da equipe, aberto por um link de uso único que o bot cria
 *   /v1/bot/restock/...            o estoque, os interessados e os resultados das DMs (só o bot)
 *   GET  /v1/saude                 diz se o Worker está pronto para o bot
 *   GET  /v1/bot/fila?depois=&limite=   só o bot (Authorization: Bearer SEGREDO_BOT)
 *   POST /v1/bot/confirmar         { "ate_seq": n }: apaga os dados do que o bot já guardou
 *
 * Segredos (tipo "Secret", nunca no código nem no wrangler.toml):
 *   SEGREDO_BOT       32 caracteres ou mais; o mesmo que você cola no painel do bot
 *   SEGREDO_SITE      opcional, 32 caracteres ou mais e diferente do SEGREDO_BOT: só para /v1/site/premio e /v1/site/restock
 *   DISCORD_WEBHOOK   opcional: a webhook usada enquanto o bot não está lendo a fila
 * Variáveis opcionais (tipo "Text"):
 *   ALLOWED_ORIGINS   sites que podem enviar, separados por vírgula. Padrão: https://blast.erbystores.com
 *   LOJA              nome que aparece na webhook. Padrão: Rei dos Nitros
 *   CONTA_API         o serviço da Minha Conta RDN. Padrão: https://pedidos-loja.reidosnitros.workers.dev
 * Ligação opcional (Bindings, "Service binding"):
 *   CONTA             o Worker da Minha Conta RDN (pedidos-loja): é por ele que sei de quem é o Discord
 *
 * Sem o banco ou sem SEGREDO_BOT, o Worker funciona como antes: manda direto para a webhook.
 */

import { DIA, HORA, MAX_CORPO, MINUTO, codificador, corta, iguais, json, lerCorpo, resumir, umaLinha } from './comum.js';
import { painelDaListaDeEspera } from './espera.js';
import { ESQUEMA_RESTOCK, avisosDoCliente, limparRestock, reposicaoDoSite, restockDoBot } from './restock.js';

const VERSAO = 4;
const JOGOS = ['Fortnite', 'Steam', 'Epic Games', 'Ubisoft', 'Rockstar / GTA', 'EA', 'Minecraft', 'Valorant', 'Roblox', 'Outro'];
const ORCAMENTOS = ['Prefiro não dizer', 'Até R$ 50', 'R$ 50 a R$ 100', 'R$ 100 a R$ 200', 'R$ 200 a R$ 500', 'Acima de R$ 500'];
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
	...ESQUEMA_RESTOCK,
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
		if (temFila(env)) ctx.waitUntil(prepararEsquema(env).then(() => Promise.all([limpar(env), limparRestock(env)])));
	},
};

const temFila = (env) => !!env.DB && typeof env.SEGREDO_BOT === 'string' && env.SEGREDO_BOT.length >= 32;

async function atender(request, env, ctx) {
	const url = new URL(request.url);
	const rota = url.pathname.replace(/\/+$/, '');
	if (rota.startsWith('/v1/')) return rotaDoBot(request, env, ctx, url, rota);

	if (rota.startsWith('/admin')) {
		if (!temFila(env)) return json({ erro: 'Falta o banco ou o segredo do bot.' }, 503);
		try {
			await prepararEsquema(env);
			return await painelDaListaDeEspera(request, env, url, rota);
		} catch (e) {
			console.error('worker-pedidos: o painel falhou:', e instanceof Error ? e.message : String(e));
			return json({ erro: 'Não consegui ler o banco agora. Tente de novo em instantes.' }, 500);
		}
	}

	const { h, origin, permitido } = corsDe(request, env);
	if (request.method === 'OPTIONS') return new Response(null, { status: permitido ? 204 : 403, headers: h });
	if (rota.startsWith('/restock/')) {
		if (!permitido) return json({ erro: 'Origem não permitida.' }, 403, h);
		if (!temFila(env)) return json({ erro: 'Os avisos ainda não foram configurados.' }, 503, h);
		await prepararEsquema(env);
		return avisosDoCliente(request, env, rota, h);
	}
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
		? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
		: { Vary: 'Origin' };
	return { h, origin, permitido };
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
}

// ---------- Os prêmios ----------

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
 * O que o servidor do site manda assinado (uma compra confirmada, um produto reposto). A mensagem assinada é:
 *   timestamp \n POST \n <a rota, como /v1/site/premio> \n corpo
 * X-Kiro-Timestamp: horário Unix em segundos · X-Kiro-Assinatura: sha256=<hex do HMAC-SHA256 com SEGREDO_SITE>
 * O campo "evento" é único: o mesmo evento, mandado de novo, conta uma vez só.
 */
async function lerAssinado(request, env, rota) {
	const segredo = segredoDoSite(env);
	if (!segredo || !temFila(env)) return { recusa: json({ erro: 'Falta o segredo SEGREDO_SITE (32 caracteres ou mais, diferente do SEGREDO_BOT) ou o banco.' }, 503) };
	if (Number(request.headers.get('Content-Length') || 0) > MAX_CORPO * 4) return { recusa: json({ erro: 'Evento grande demais.' }, 413) };
	const corpo = await request.text();
	if (corpo.length > MAX_CORPO) return { recusa: json({ erro: 'Evento grande demais.' }, 413) };
	const ts = request.headers.get('X-Kiro-Timestamp') || '';
	if (!/^\d{9,11}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > JANELA_DO_RELOGIO) return { recusa: json({ erro: 'X-Kiro-Timestamp ausente ou fora da janela de 5 minutos.' }, 401) };
	const m = /^sha256=([0-9a-f]{64})$/i.exec(request.headers.get('X-Kiro-Assinatura') || '');
	const chave = await crypto.subtle.importKey('raw', codificador.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
	const bytes = m && new Uint8Array(m[1].match(/../g).map((x) => parseInt(x, 16)));
	if (!bytes || !(await crypto.subtle.verify('HMAC', chave, bytes, codificador.encode(`${ts}\nPOST\n${rota}\n${corpo}`)))) return { recusa: json({ erro: 'A assinatura não confere.' }, 401) };

	let d;
	try {
		d = JSON.parse(corpo);
	} catch {}
	if (!d || typeof d !== 'object' || Array.isArray(d)) return { recusa: json({ erro: 'Formato inválido.' }, 400) };
	return { d };
}

async function compraDoSite(request, env, rota) {
	const { d, recusa } = await lerAssinado(request, env, rota);
	if (recusa) return recusa;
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

// ---------- O bot ----------

async function rotaDoBot(request, env, ctx, url, rota) {
	const metodo = request.method;
	if (rota === '/v1/saude') return metodo === 'GET' ? json({ ok: true, servico: 'pedidos', versao: VERSAO, pronto: temFila(env), compras_assinadas: temFila(env) && !!segredoDoSite(env) }) : json({ erro: 'Use GET.' }, 405);
	if (rota === '/v1/site/premio') return metodo === 'POST' ? compraDoSite(request, env, rota) : json({ erro: 'Use POST.' }, 405, { Allow: 'POST' });
	if (rota === '/v1/site/restock') {
		if (metodo !== 'POST') return json({ erro: 'Use POST.' }, 405, { Allow: 'POST' });
		const { d, recusa } = await lerAssinado(request, env, rota);
		if (recusa) return recusa;
		await prepararEsquema(env);
		return reposicaoDoSite(env, d);
	}
	const doRestock = rota.startsWith('/v1/bot/restock/');
	const certo = doRestock ? metodo : { '/v1/bot/fila': 'GET', '/v1/bot/confirmar': 'POST' }[rota];
	if (!certo) return json({ erro: 'Rota não encontrada.' }, 404);
	if (metodo !== certo) return json({ erro: `Use ${certo}.` }, 405, { Allow: certo });
	if (!temFila(env)) return json({ erro: 'Falta o banco D1 (DB) ou o segredo SEGREDO_BOT com 32 caracteres ou mais.' }, 503);
	const m = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('Authorization') || '');
	if (!m || !(await iguais(m[1], env.SEGREDO_BOT))) return json({ erro: 'Segredo do bot ausente ou errado.' }, 401);
	await prepararEsquema(env);
	if (doRestock) return restockDoBot(request, env, url, rota.slice('/v1/bot/restock/'.length));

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
