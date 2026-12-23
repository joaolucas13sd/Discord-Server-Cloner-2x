import { DIA, HORA, MINUTO, corta, endereco, idDoItem, inteiro, json, lerCorpo, resumir, umaLinha } from './comum.js';
import { criarEntrada, fichaDoItem, resumoDaEspera } from './espera.js';

/**
 * Os avisos de reposição. O cliente toca em "Avise-me" num produto esgotado e o pedido fica guardado aqui, com o
 * Discord dele. O bot conta o estoque (ou o servidor do site manda uma reposição assinada): quando um item volta, o
 * evento entra na fila, o bot avisa cada um por DM e conta o que aconteceu. Nenhum pedido é apagado: o histórico é a
 * base da Lista de espera (espera.js).
 */

export const ESQUEMA_RESTOCK = [
	// Os itens da loja: uma opção de um produto, ou o produto sem opções
	`CREATE TABLE IF NOT EXISTS restock_itens (
		id TEXT PRIMARY KEY,
		produto TEXT NOT NULL,
		nome TEXT NOT NULL,
		imagem TEXT,
		url TEXT,
		categoria TEXT,
		estoque INTEGER,
		disponivel INTEGER NOT NULL,
		ativo INTEGER NOT NULL DEFAULT 1,
		esgotado_em INTEGER,
		reposto_em INTEGER,
		visto INTEGER NOT NULL DEFAULT 0
	)`,
	`CREATE TABLE IF NOT EXISTS restock_pedidos (
		seq INTEGER PRIMARY KEY AUTOINCREMENT,
		id TEXT NOT NULL UNIQUE,
		discord_id TEXT NOT NULL,
		item TEXT NOT NULL,
		nome TEXT NOT NULL,
		em INTEGER NOT NULL,
		situacao TEXT NOT NULL DEFAULT 'esperando',
		fim INTEGER,
		envio TEXT NOT NULL DEFAULT 'pendente',
		envio_em INTEGER,
		motivo TEXT
	)`,
	// Uma pessoa espera por um item uma vez só
	"CREATE UNIQUE INDEX IF NOT EXISTS restock_um_por_pessoa ON restock_pedidos (discord_id, item) WHERE situacao = 'esperando'",
	'CREATE INDEX IF NOT EXISTS restock_pedidos_item ON restock_pedidos (item, situacao, seq)',
	'CREATE INDEX IF NOT EXISTS restock_pedidos_em ON restock_pedidos (em)',
	'CREATE INDEX IF NOT EXISTS restock_pedidos_fim ON restock_pedidos (fim)',
	`CREATE TABLE IF NOT EXISTS restock_eventos (
		id TEXT PRIMARY KEY,
		item TEXT NOT NULL,
		nome TEXT NOT NULL,
		quantidade INTEGER,
		interessados INTEGER NOT NULL,
		em INTEGER NOT NULL
	)`,
	'CREATE INDEX IF NOT EXISTS restock_eventos_item ON restock_eventos (item, em)',
	'CREATE INDEX IF NOT EXISTS restock_eventos_em ON restock_eventos (em)',
	`CREATE TABLE IF NOT EXISTS restock_envios (
		pedido TEXT NOT NULL,
		evento TEXT NOT NULL,
		item TEXT NOT NULL,
		status TEXT NOT NULL,
		motivo TEXT,
		em INTEGER NOT NULL,
		PRIMARY KEY (pedido, evento)
	)`,
	'CREATE INDEX IF NOT EXISTS restock_envios_item ON restock_envios (item, em)',
	'CREATE INDEX IF NOT EXISTS restock_envios_em ON restock_envios (em)',
	'CREATE INDEX IF NOT EXISTS restock_envios_evento ON restock_envios (evento, status)',
	'CREATE TABLE IF NOT EXISTS restock_ajustes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)',
	'CREATE TABLE IF NOT EXISTS restock_operacoes (seq INTEGER PRIMARY KEY AUTOINCREMENT, em INTEGER NOT NULL, quem TEXT NOT NULL, nome TEXT NOT NULL, acao TEXT NOT NULL, detalhe TEXT)',
	'CREATE TABLE IF NOT EXISTS restock_sessoes (hash TEXT PRIMARY KEY, tipo TEXT NOT NULL, quem TEXT NOT NULL, nome TEXT NOT NULL, expira INTEGER NOT NULL)',
];

const MAX_POR_PESSOA = 50;
const POR_MINUTO_DO_CLIENTE = 20;
const MAX_ITENS_POR_VEZ = 200;
const MAX_CORPO_DO_BOT = 400_000;

export async function limparRestock(env) {
	await env.DB.prepare('DELETE FROM restock_sessoes WHERE expira < ?').bind(Date.now()).run();
}

// ---------- O cliente, no site ----------

/** sessão (resumida) -> de quem é, por instância do Worker e por pouco tempo. */
const conhecidos = new Map();
const cliques = new Map();
export const _esquecerClientes = () => (conhecidos.clear(), cliques.clear());

/**
 * De quem é a sessão da Minha Conta RDN: quem responde é o serviço que fez o login com o Discord. O navegador nunca
 * diz o próprio Discord ID. A sessão não é guardada nem registrada.
 */
async function quemE(request, env) {
	const m = /^Bearer\s+([\w.~+/=-]{16,1000})\s*$/i.exec(request.headers.get('Authorization') || '');
	if (!m) return { erro: 'sessao' };
	const chave = await resumir(env, 'sessao', m[1]);
	const sei = conhecidos.get(chave);
	if (sei && Date.now() - sei.em < 2 * MINUTO) return { id: sei.id };
	const base = endereco(env.CONTA_API || 'https://pedidos-loja.reidosnitros.workers.dev');
	if (!base) return { erro: 'fora' };
	let r;
	try {
		const pedido = new Request(`${base.replace(/\/+$/, '')}/api/account`, { headers: { Authorization: `Bearer ${m[1]}`, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(8000) });
		// Pela ligação direta entre os Workers: a Cloudflare pode barrar um fetch comum entre dois da mesma conta
		r = await (env.CONTA?.fetch ? env.CONTA.fetch(pedido) : fetch(pedido));
	} catch {
		return { erro: 'fora' };
	}
	if (r.status === 401) return { erro: 'sessao' };
	const j = r.ok ? await r.json().catch(() => null) : null;
	const id = j?.conta?.discord_id;
	if (typeof id !== 'string' || !/^\d{17,20}$/.test(id)) {
		console.error(`worker-pedidos: a Minha Conta RDN respondeu ${r.status} sem um Discord ID (falta a ligação CONTA?)`);
		return { erro: 'fora' };
	}
	if (conhecidos.size > 2000) conhecidos.clear();
	conhecidos.set(chave, { id, em: Date.now() });
	return { id };
}

const MENSAGEM = {
	sessao: ['Conecte o seu Discord na Minha Conta RDN para receber o aviso.', 401],
	fora: ['Não consegui confirmar o seu Discord agora. Tente de novo em instantes.', 502],
};

export async function avisosDoCliente(request, env, rota, h) {
	const metodo = { '/restock/meus': 'GET', '/restock/inscrever': 'POST', '/restock/cancelar': 'POST' }[rota];
	if (!metodo) return json({ erro: 'rota', mensagem: 'Rota não encontrada.' }, 404, h);
	if (request.method !== metodo) return json({ erro: 'metodo', mensagem: `Use ${metodo}.` }, 405, h);
	const quem = await quemE(request, env);
	if (quem.erro) return json({ erro: quem.erro, mensagem: MENSAGEM[quem.erro][0] }, MENSAGEM[quem.erro][1], h);
	if (rota === '/restock/meus') {
		const r = await env.DB.prepare("SELECT item, nome, em FROM restock_pedidos WHERE discord_id = ? AND situacao = 'esperando' ORDER BY seq DESC LIMIT ?").bind(quem.id, MAX_POR_PESSOA).all();
		return json({ ok: true, avisos: r.results ?? [] }, 200, h);
	}
	const agora = Date.now();
	const ultimos = (cliques.get(quem.id) ?? []).filter((t) => agora - t < MINUTO);
	if (ultimos.length >= POR_MINUTO_DO_CLIENTE) return json({ erro: 'limite', mensagem: 'Muitos toques seguidos. Espere um minuto.' }, 429, h);
	if (cliques.size > 5000) cliques.clear();
	cliques.set(quem.id, [...ultimos, agora]);
	const lido = await lerCorpo(request);
	if (lido.erro) return json({ erro: 'formato', mensagem: lido.erro }, lido.status, h);
	const item = idDoItem(lido.dados.item);
	if (!item) return json({ erro: 'item', mensagem: 'Não reconheci esse produto.' }, 400, h);

	if (rota === '/restock/cancelar') {
		await env.DB.prepare("UPDATE restock_pedidos SET situacao = 'cancelado', fim = ? WHERE discord_id = ? AND item = ? AND situacao = 'esperando'").bind(agora, quem.id, item).run();
		return json({ ok: true, ativo: false }, 200, h);
	}
	// O nome vem do catálogo da loja, nunca do navegador
	const i = await env.DB.prepare('SELECT nome FROM restock_itens WHERE id = ? AND ativo = 1').bind(item).first();
	if (!i) return json({ erro: 'item', mensagem: 'Ainda não conheço esse produto. Tente de novo em alguns minutos.' }, 404, h);
	const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM restock_pedidos WHERE discord_id = ? AND situacao = 'esperando' AND item <> ?").bind(quem.id, item).first();
	if ((n?.n ?? 0) >= MAX_POR_PESSOA) return json({ erro: 'limite', mensagem: `Você já tem ${MAX_POR_PESSOA} avisos. Cancele um para pedir outro.` }, 409, h);
	const r = await env.DB.prepare("INSERT INTO restock_pedidos (id, discord_id, item, nome, em) VALUES (?, ?, ?, ?, ?) ON CONFLICT (discord_id, item) WHERE situacao = 'esperando' DO NOTHING").bind(crypto.randomUUID(), quem.id, item, i.nome, agora).run();
	return json({ ok: true, ativo: true, repetido: !r.meta?.changes }, 200, h);
}

// ---------- A reposição ----------

const NOVOS = `SELECT x.value ->> 'id' AS id, x.value ->> 'produto' AS produto, x.value ->> 'nome' AS nome, x.value ->> 'imagem' AS imagem, x.value ->> 'url' AS url,
	x.value ->> 'categoria' AS categoria, x.value ->> 'estoque' AS estoque, x.value ->> 'disponivel' AS disponivel, x.value ->> 'ativo' AS ativo, x.value ->> 'evento' AS evento, x.value ->> 'exato' AS exato FROM json_each(?1) x`;
const ESPERANDO = (item) => `(SELECT COUNT(*) FROM restock_pedidos p WHERE p.item = ${item} AND p.situacao = 'esperando')`;

/**
 * Alguém pediu o aviso e nenhuma reposição veio depois: o produto acabou e voltou entre duas contagens do bot, e só o
 * site viu ele esgotado. Quem já teve a vez (a DM falhou, por exemplo) espera a próxima reposição.
 */
const SEM_AVISO = (item) => `EXISTS (SELECT 1 FROM restock_pedidos p WHERE p.item = ${item} AND p.situacao = 'esperando' AND p.em > COALESCE((SELECT MAX(em) FROM restock_eventos WHERE item = ${item}), 0))`;

/** Guarda o estoque de agora. Quem estava esgotado e voltou vira um evento (e vai para a fila do bot, se alguém espera). */
async function guardarItens(env, itens, visto) {
	const agora = Date.now();
	const lista = JSON.stringify(itens);
	await env.DB.batch([
		// Tudo numa transação: duas chamadas ao mesmo tempo não criam dois eventos da mesma reposição
		env.DB.prepare(`INSERT OR IGNORE INTO restock_eventos (id, item, nome, quantidade, interessados, em)
			SELECT n.evento, n.id, n.nome, n.estoque, ${ESPERANDO('n.id')}, ?2 FROM (${NOVOS}) n JOIN restock_itens i ON i.id = n.id WHERE n.disponivel = 1 AND (i.disponivel = 0 OR (n.exato = 1 AND ${SEM_AVISO('n.id')}))`).bind(lista, agora),
		env.DB.prepare(`INSERT INTO restock_itens (id, produto, nome, imagem, url, categoria, estoque, disponivel, ativo, esgotado_em, visto)
			SELECT n.id, n.produto, n.nome, n.imagem, n.url, n.categoria, n.estoque, n.disponivel, n.ativo, CASE WHEN n.disponivel = 0 THEN ?2 END, ?3 FROM (${NOVOS}) n WHERE true
			ON CONFLICT (id) DO UPDATE SET produto = excluded.produto, nome = excluded.nome, imagem = excluded.imagem, url = excluded.url, categoria = excluded.categoria, estoque = excluded.estoque, ativo = excluded.ativo,
				esgotado_em = CASE WHEN excluded.disponivel = 1 THEN NULL WHEN restock_itens.disponivel = 1 THEN ?2 ELSE restock_itens.esgotado_em END,
				reposto_em = CASE WHEN excluded.disponivel = 1 AND restock_itens.disponivel = 0 THEN ?2 ELSE restock_itens.reposto_em END,
				disponivel = excluded.disponivel, visto = MAX(restock_itens.visto, excluded.visto)`).bind(lista, agora, visto),
		paraAFila(env, lista),
	]);
}
/** Só vai para o bot o que tem alguém esperando; o resto fica no histórico das reposições. */
const paraAFila = (env, lista) =>
	env.DB.prepare(`INSERT OR IGNORE INTO fila (id, tipo, dados, resumo, origem, em)
		SELECT e.id, 'restock', json_object('evento', e.id, 'item', i.id, 'produto', i.produto, 'nome', e.nome, 'imagem', i.imagem, 'link', i.url, 'quantidade', e.quantidade, 'reposto_em', e.em, 'interessados', e.interessados), e.id, 'restock', e.em
		FROM (${NOVOS}) n JOIN restock_eventos e ON e.id = n.evento JOIN restock_itens i ON i.id = e.item WHERE e.interessados > 0`).bind(lista);

function lerItem(b) {
	const id = idDoItem(b?.id);
	const nome = umaLinha(b?.nome, 200);
	if (!id || !nome) return null;
	const estoque = b.estoque === null || b.estoque === undefined ? null : inteiro(b.estoque);
	if (estoque === null && b.estoque !== null && b.estoque !== undefined) return null;
	const ativo = b.ativo !== false;
	return { id, produto: umaLinha(b.produto, 100) ?? id, nome, imagem: endereco(b.imagem), url: endereco(b.link), categoria: umaLinha(b.categoria, 80), estoque, ativo: ativo ? 1 : 0, disponivel: ativo && (estoque === null || estoque > 0) ? 1 : 0, exato: b.exato === true ? 1 : 0, evento: `rs_${crypto.randomUUID()}` };
}

/**
 * Uma reposição avisada pelo servidor do site (assinada, veja lerAssinado no worker.js):
 * { evento, produto, nome, imagem, link, quantidade, data }. O mesmo evento conta uma vez só, e se o bot já tinha
 * percebido essa reposição pelo estoque, ela não avisa de novo.
 */
export async function reposicaoDoSite(env, d) {
	const invalidos = [];
	if (typeof d.evento !== 'string' || !/^[\w-]{8,100}$/.test(d.evento)) invalidos.push('evento');
	const id = idDoItem(d.produto);
	if (!id) invalidos.push('produto');
	const quantidade = d.quantidade === undefined || d.quantidade === null ? null : inteiro(d.quantidade);
	if ((d.quantidade ?? null) !== null && !quantidade) invalidos.push('quantidade');
	for (const k of ['imagem', 'link']) if (d[k] && !endereco(d[k])) invalidos.push(k);
	if (d.data !== undefined && !(Math.abs(Date.now() - Date.parse(d.data)) < DIA)) invalidos.push('data');
	if (invalidos.length) return json({ erro: `Campos inválidos: ${invalidos.join(', ')}.` }, 400);
	const tem = await env.DB.prepare('SELECT * FROM restock_itens WHERE id = ?').bind(id).first();
	const nome = umaLinha(d.nome, 200) ?? tem?.nome;
	if (!nome || !(d.link || tem?.url)) return json({ erro: 'Produto que ainda não conheço: mande também nome e link.' }, 400);
	const evento = `rs_${await resumir(env, 'restock', d.evento)}`;
	const agora = Date.now();
	if (await env.DB.prepare('SELECT 1 AS sim FROM restock_eventos WHERE id = ?').bind(evento).first()) return json({ ok: true, repetido: true });
	const item = { id, produto: tem?.produto ?? String(d.produto), nome, imagem: endereco(d.imagem) ?? tem?.imagem ?? null, url: endereco(d.link) ?? tem?.url, categoria: tem?.categoria ?? null, estoque: quantidade, ativo: 1, disponivel: 1, evento };
	const jaEstava = tem?.disponivel === 1;
	// Já estava à venda: só vira evento se alguém ainda espera e se não é a mesma reposição que o bot acabou de perceber
	if (jaEstava || !tem) await env.DB.prepare(`INSERT OR IGNORE INTO restock_eventos (id, item, nome, quantidade, interessados, em) SELECT ?1, ?2, ?3, ?4, ${ESPERANDO('?2')}, ?5 WHERE ${ESPERANDO('?2')} > 0 AND NOT EXISTS (SELECT 1 FROM restock_eventos WHERE item = ?2 AND em > ?5 - ${30 * MINUTO})`).bind(evento, id, nome, quantidade, agora).run();
	await guardarItens(env, [item], tem?.visto ?? 0);
	const e = await env.DB.prepare('SELECT interessados FROM restock_eventos WHERE id = ?').bind(evento).first();
	return json({ ok: true, repetido: false, interessados: e?.interessados ?? 0 });
}

// ---------- O bot ----------

async function receberEstoque(request, env) {
	const lido = await lerCorpo(request, MAX_CORPO_DO_BOT);
	if (lido.erro) return json({ erro: lido.erro }, lido.status);
	const { itens, vez, fim, manter = [] } = lido.dados;
	if (!Array.isArray(itens) || itens.length > MAX_ITENS_POR_VEZ || !Number.isSafeInteger(vez) || vez < 0 || !Array.isArray(manter)) return json({ erro: `Mande { itens, vez, fim, manter }, com até ${MAX_ITENS_POR_VEZ} itens.` }, 400);
	const bons = itens.flatMap((x) => lerItem(x) ?? []);
	if (bons.length) await guardarItens(env, bons, vez);
	// O bot mandou a loja inteira: o que não veio saiu do ar (menos o que ele ainda vai conferir)
	if (fim === true) await env.DB.prepare('UPDATE restock_itens SET ativo = 0, disponivel = 0, esgotado_em = COALESCE(esgotado_em, ?1) WHERE visto < ?2 AND ativo = 1 AND id NOT IN (SELECT value FROM json_each(?3))').bind(Date.now(), vez, JSON.stringify(manter.flatMap((x) => idDoItem(x) ?? []))).run();
	const r = await env.DB.prepare("SELECT DISTINCT i.produto FROM restock_pedidos p JOIN restock_itens i ON i.id = p.item WHERE p.situacao = 'esperando' AND i.ativo = 1 LIMIT 500").all();
	// Os produtos com alguém esperando: deles o bot confere o estoque exato a cada vez
	return json({ ok: true, recusados: itens.length - bons.length, vigiar: (r.results ?? []).map((x) => x.produto) });
}

async function interessados(env, url) {
	const evento = url.searchParams.get('evento') ?? '';
	const depois = Number(url.searchParams.get('depois') ?? 0);
	if (!/^[\w-]{8,64}$/.test(evento) || !Number.isSafeInteger(depois) || depois < 0) return json({ erro: 'evento ou depois inválido.' }, 400);
	const e = await env.DB.prepare('SELECT item, em FROM restock_eventos WHERE id = ?').bind(evento).first();
	if (!e) return json({ erro: 'Evento que não conheço.', codigo: 'evento' }, 409);
	const r = (await env.DB.prepare("SELECT seq, id, discord_id, em FROM restock_pedidos WHERE item = ? AND situacao = 'esperando' AND em <= ? AND seq > ? ORDER BY seq LIMIT 500").bind(e.item, e.em, depois).all()).results ?? [];
	return json({ ok: true, interessados: r.map((x) => ({ pedido: x.id, discord_id: x.discord_id, em: x.em })), proximo: r.length === 500 ? r.at(-1).seq : null });
}

const ID_DO_PEDIDO = /^[\w-]{8,64}$/;

/** Dos pedidos que o bot vai avisar agora, os que ninguém cancelou. */
async function conferir(request, env) {
	const lido = await lerCorpo(request, MAX_CORPO_DO_BOT);
	const ids = lido.dados?.pedidos;
	if (!Array.isArray(ids) || ids.length > 500 || !ids.every((x) => typeof x === 'string' && ID_DO_PEDIDO.test(x))) return json({ erro: 'pedidos inválido.' }, 400);
	const r = await env.DB.prepare("SELECT id FROM restock_pedidos WHERE situacao = 'esperando' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all();
	return json({ ok: true, esperando: (r.results ?? []).map((x) => x.id) });
}

/** O que aconteceu com cada DM. Repetir a mesma lista dá no mesmo. */
async function resultados(request, env) {
	const lido = await lerCorpo(request, MAX_CORPO_DO_BOT);
	const itens = lido.dados?.resultados;
	if (!Array.isArray(itens) || itens.length > 500) return json({ erro: 'resultados inválido.' }, 400);
	const agora = Date.now();
	const bons = itens.flatMap((x) => {
		if (!ID_DO_PEDIDO.test(x?.pedido ?? '') || !ID_DO_PEDIDO.test(x?.evento ?? '') || !['enviada', 'falhou'].includes(x.status)) return [];
		return [{ pedido: x.pedido, evento: x.evento, status: x.status, motivo: x.status === 'falhou' ? corta(x.motivo, 200) || null : null, em: inteiro(x.em) && x.em <= agora + HORA ? x.em : agora, sumiu: x.conta_inexistente === true ? 1 : 0 }];
	});
	if (bons.length) {
		const v = `SELECT x.value ->> 'pedido' AS pedido, x.value ->> 'evento' AS evento, x.value ->> 'status' AS status, x.value ->> 'motivo' AS motivo, x.value ->> 'em' AS em, x.value ->> 'sumiu' AS sumiu FROM json_each(?1) x`;
		const lista = JSON.stringify(bons);
		await env.DB.batch([
			env.DB.prepare(`INSERT INTO restock_envios (pedido, evento, item, status, motivo, em) SELECT r.pedido, r.evento, p.item, r.status, r.motivo, r.em FROM (${v}) r JOIN restock_pedidos p ON p.id = r.pedido JOIN restock_eventos e ON e.id = r.evento AND e.item = p.item WHERE true
				ON CONFLICT (pedido, evento) DO UPDATE SET status = excluded.status, motivo = excluded.motivo, em = excluded.em WHERE restock_envios.status <> 'enviada'`).bind(lista),
			// Avisado: o pedido termina. Falhou: ele continua esperando a próxima reposição, a não ser que a conta não exista mais
			env.DB.prepare(`UPDATE restock_pedidos SET envio = r.status, envio_em = r.em, motivo = r.motivo,
				situacao = CASE WHEN r.status = 'enviada' THEN 'notificado' WHEN r.sumiu = 1 THEN 'cancelado' ELSE restock_pedidos.situacao END,
				fim = CASE WHEN r.status = 'enviada' OR r.sumiu = 1 THEN r.em ELSE restock_pedidos.fim END
				FROM (${v}) r WHERE restock_pedidos.id = r.pedido AND restock_pedidos.situacao = 'esperando'`).bind(lista),
		]);
	}
	return json({ ok: true, guardados: bons.length });
}

export async function restockDoBot(request, env, url, rota) {
	const rotas = {
		estoque: ['POST', () => receberEstoque(request, env)],
		interessados: ['GET', () => interessados(env, url)],
		conferir: ['POST', () => conferir(request, env)],
		resultados: ['POST', () => resultados(request, env)],
		resumo: ['GET', async () => json({ ok: true, ...(await resumoDaEspera(env)) })],
		item: ['GET', () => fichaDoItem(env, url)],
		entrar: ['POST', () => criarEntrada(request, env, url)],
	};
	const r = Object.hasOwn(rotas, rota) ? rotas[rota] : null;
	if (!r) return json({ erro: 'Rota não encontrada.' }, 404);
	return request.method === r[0] ? r[1]() : json({ erro: `Use ${r[0]}.` }, 405, { Allow: r[0] });
}
