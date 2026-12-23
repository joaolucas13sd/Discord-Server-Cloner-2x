import { DIA, HORA, MINUTO, endereco, idDoItem, inteiro, json, lerCorpo, sha256, umaLinha } from './comum.js';
import { paginaDaEspera } from './pagina.js';

/**
 * A Lista de espera inteligente: quem espera por cada produto, o ranking, a prioridade de reposição e os gráficos.
 * Tudo sai dos pedidos, reposições e DMs guardados pelo restock.js. Só a equipe entra: o bot cria um link de uso
 * único para quem tem a função no Discord, e o link vira uma sessão de poucas horas neste navegador.
 */

const LINK_VALE = 10 * MINUTO;
const SESSAO_VALE = 4 * HORA;
const COOKIE = '__Host-espera';
const POR_PAGINA = 25;
const HISTORICO = 50;
/** Os dias da loja começam à meia-noite de Brasília (UTC-3, sem horário de verão). */
const FUSO = 3 * HORA;
const diaDe = (ms) => Math.floor((ms - FUSO) / DIA);
const DIA_SQL = (coluna) => `CAST((${coluna} - ${FUSO}) / ${DIA} AS INTEGER)`;

// ---------- Prioridade e tendência ----------

export const CRITERIOS = { alta: 20, media: 5, crescimento: 50, minimo: 3 };
const LIMITES = { alta: [2, 100_000], media: [1, 99_999], crescimento: [1, 1000], minimo: [1, 1000] };

async function lerAjuste(env, chave) {
	const r = await env.DB.prepare('SELECT valor FROM restock_ajustes WHERE chave = ?').bind(chave).first();
	try {
		return r ? JSON.parse(r.valor) : null;
	} catch {
		return null;
	}
}
const gravarAjuste = (env, chave, valor) => env.DB.prepare('INSERT INTO restock_ajustes (chave, valor) VALUES (?1, ?2) ON CONFLICT (chave) DO UPDATE SET valor = ?2').bind(chave, JSON.stringify(valor));
const lerCriterios = async (env) => ({ ...CRITERIOS, ...(await lerAjuste(env, 'prioridade')) });

const NIVEIS = ['baixa', 'media', 'alta'];
const pessoas = (n) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;

/** Compara os pedidos dos últimos 7 dias com os 7 anteriores. Sem histórico para comparar, digo isso. */
function tendenciaDe(l, comecou, agora) {
	const { novos, antes } = l;
	if (!comecou || agora - comecou < 14 * DIA) return { sentido: null, novos, antes, texto: 'Dados insuficientes: preciso de 14 dias de histórico.' };
	if (novos + antes < 3) return { sentido: null, novos, antes, texto: 'Dados insuficientes: menos de 3 pedidos em 14 dias.' };
	const variacao = antes ? Math.round(((novos - antes) / antes) * 100) : null;
	const sentido = novos > antes ? 'subindo' : novos < antes ? 'caindo' : 'estavel';
	return { sentido, novos, antes, variacao, texto: `${novos} em 7 dias, contra ${antes} nos 7 anteriores${variacao === null ? '' : ` (${variacao > 0 ? '+' : ''}${variacao}%)`}.` };
}

/** A regra inteira, com o motivo escrito: nada de nota escondida. */
function prioridadeDe(l, t, c) {
	if (!l.ativo) return { nivel: null, motivo: 'Saiu da loja.' };
	if (l.disponivel) return { nivel: null, motivo: 'Tem estoque.' };
	if (!l.espera) return { nivel: null, motivo: 'Ninguém está esperando.' };
	let n = l.espera >= c.alta ? 2 : l.espera >= c.media ? 1 : 0;
	const motivos = [`${pessoas(l.espera)} esperando (${n === 2 ? `alta a partir de ${c.alta}` : n === 1 ? `média a partir de ${c.media}` : `média só a partir de ${c.media}`})`];
	const cresceu = t.sentido === 'subindo' && t.novos >= c.minimo && (t.antes === 0 || t.variacao >= c.crescimento);
	if (cresceu && n < 2) {
		n++;
		motivos.push(`subiu um nível: ${t.antes ? `os pedidos cresceram ${t.variacao}% em 7 dias` : `${t.novos} pedidos em 7 dias, contra nenhum antes`}`);
	}
	return { nivel: NIVEIS[n], motivo: `${motivos.join('; ')}.` };
}

// ---------- Os números ----------

/** As contas de todos os itens, guardadas por instantes: trocar de página, ordem ou filtro não consulta o banco de novo. */
let contas = null;
export const _esquecerContas = () => void (contas = null);

async function contarTudo(env) {
	const agora = Date.now();
	if (contas && agora - contas.em < 15_000) return contas;
	const r = await env.DB.prepare(`SELECT i.id, i.produto, i.nome, i.imagem, i.url, i.categoria, i.estoque, i.disponivel, i.ativo, i.esgotado_em, i.reposto_em,
			COALESCE(a.espera, 0) AS espera, COALESCE(a.total, 0) AS total, COALESCE(a.novos, 0) AS novos, COALESCE(a.antes, 0) AS antes, a.ultimo, a.primeiro,
			COALESCE(v.enviadas, 0) AS enviadas, COALESCE(v.falhas, 0) AS falhas, COALESCE(e.reposicoes, 0) AS reposicoes
		FROM restock_itens i
		LEFT JOIN (SELECT item, SUM(situacao = 'esperando') AS espera, COUNT(*) AS total, SUM(em >= ?1) AS novos, SUM(em >= ?2 AND em < ?1) AS antes, MAX(em) AS ultimo, MIN(em) AS primeiro FROM restock_pedidos GROUP BY item) a ON a.item = i.id
		LEFT JOIN (SELECT item, SUM(status = 'enviada') AS enviadas, SUM(status = 'falhou') AS falhas FROM restock_envios GROUP BY item) v ON v.item = i.id
		LEFT JOIN (SELECT item, COUNT(*) AS reposicoes FROM restock_eventos GROUP BY item) e ON e.item = i.id
		WHERE i.ativo = 1 OR a.total > 0`)
		.bind(agora - 7 * DIA, agora - 14 * DIA)
		.all();
	const linhas = r.results ?? [];
	contas = { em: agora, linhas, comecou: linhas.reduce((m, l) => (l.primeiro && (!m || l.primeiro < m) ? l.primeiro : m), null) };
	return contas;
}

async function itensDaEspera(env) {
	const { linhas, comecou } = await contarTudo(env);
	const c = await lerCriterios(env);
	const agora = Date.now();
	const itens = linhas.map((l) => {
		const tendencia = tendenciaDe(l, comecou, agora);
		return { ...l, ativo: l.ativo === 1, disponivel: l.disponivel === 1, tendencia, prioridade: prioridadeDe(l, tendencia, c) };
	});
	return { itens, criterios: c, comecou };
}

const porEspera = (a, b) => b.espera - a.espera || b.novos - a.novos || (a.ultimo ?? 0) - (b.ultimo ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR');
const ranking = (itens) => itens.filter((i) => i.espera > 0).sort(porEspera);

async function totaisDe(env, itens) {
	const soma = (k) => itens.reduce((n, i) => n + i[k], 0);
	const p = await env.DB.prepare("SELECT COUNT(DISTINCT discord_id) AS n FROM restock_pedidos WHERE situacao = 'esperando'").first();
	const conta = (nivel) => itens.filter((i) => i.prioridade.nivel === nivel).length;
	return {
		esperando: soma('espera'),
		pessoas: p?.n ?? 0,
		produtos: itens.filter((i) => i.espera > 0).length,
		esgotados: itens.filter((i) => i.ativo && !i.disponivel).length,
		enviadas: soma('enviadas'),
		falhas: soma('falhas'),
		reposicoes: soma('reposicoes'),
		prioridades: { alta: conta('alta'), media: conta('media'), baixa: conta('baixa') },
	};
}

const EVENTOS = `SELECT e.id, e.item, e.nome, e.quantidade, e.interessados, e.em, COALESCE(SUM(v.status = 'enviada'), 0) AS enviadas, COALESCE(SUM(v.status = 'falhou'), 0) AS falhas
	FROM restock_eventos e LEFT JOIN restock_envios v ON v.evento = e.id`;
const tudo = async (consulta) => (await consulta.all()).results ?? [];

/** Para o painel do bot no Discord. */
export async function resumoDaEspera(env) {
	const { itens } = await itensDaEspera(env);
	const eventos = await tudo(env.DB.prepare(`${EVENTOS} GROUP BY e.id ORDER BY e.em DESC LIMIT 10`));
	return { totais: await totaisDe(env, itens), ranking: ranking(itens).slice(0, 25), eventos };
}

/** Um item e quem espera por ele, de 10 em 10 (para o painel do bot). */
export async function fichaDoItem(env, url) {
	const id = idDoItem(url.searchParams.get('id'));
	const pagina = Number(url.searchParams.get('pagina') ?? 0);
	if (!id || !inteiro(pagina + 1)) return json({ erro: 'id ou pagina inválido.' }, 400);
	const item = (await itensDaEspera(env)).itens.find((i) => i.id === id);
	if (!item) return json({ erro: 'Produto que não conheço.', codigo: 'item' }, 409);
	return json({
		ok: true,
		item,
		eventos: await tudo(env.DB.prepare(`${EVENTOS} WHERE e.item = ? GROUP BY e.id ORDER BY e.em DESC LIMIT 5`).bind(id)),
		interessados: await tudo(env.DB.prepare("SELECT discord_id, em, envio, motivo FROM restock_pedidos WHERE item = ? AND situacao = 'esperando' ORDER BY seq LIMIT 10 OFFSET ?").bind(id, pagina * 10)),
	});
}

const PERIODOS = { 7: 7, 30: 30, 90: 90, tudo: null };
const periodoDe = (url) => {
	const p = url.searchParams.get('periodo') ?? '30';
	return Object.hasOwn(PERIODOS, p) ? p : null;
};
/** O primeiro instante do período (0 = desde o começo). */
const desdeDe = (p, agora) => (PERIODOS[p] ? (diaDe(agora) - PERIODOS[p] + 1) * DIA + FUSO : 0);

/** Junta os dias em até 90 pontos. `ultimo` = fica o valor do último dia (um saldo); senão, soma. */
function pontos(porDia, de, ate, chaves, ultimo) {
	const passo = Math.max(1, Math.ceil((ate - de + 1) / 90));
	const saida = [];
	for (let d = de; d <= ate; d += passo) {
		const p = { dia: d * DIA + FUSO, ate: Math.min(ate, d + passo - 1) * DIA + FUSO };
		for (const k of chaves) p[k] = 0;
		for (let x = d; x < d + passo && x <= ate; x++) for (const k of chaves) p[k] = ultimo ? (porDia.get(x)?.[k] ?? 0) : p[k] + (porDia.get(x)?.[k] ?? 0);
		saida.push(p);
	}
	return saida;
}

/** Quantos esperavam no fim de cada dia, contando quem entrou e quem saiu. `filtro` limita a um item. */
async function esperaPorDia(env, desde, agora, item = null) {
	const e = item ? 'AND item = ?2' : '';
	const [antes, entradas, saidas] = (
		await env.DB.batch(
			[`SELECT (SELECT COUNT(*) FROM restock_pedidos WHERE em < ?1 ${e}) - (SELECT COUNT(*) FROM restock_pedidos WHERE fim < ?1 ${e}) AS n, (SELECT MIN(em) FROM restock_pedidos WHERE 1 = 1 ${e}) AS comecou`, `SELECT ${DIA_SQL('em')} AS dia, COUNT(*) AS n FROM restock_pedidos WHERE em >= ?1 ${e} GROUP BY dia`, `SELECT ${DIA_SQL('fim')} AS dia, COUNT(*) AS n FROM restock_pedidos WHERE fim >= ?1 ${e} GROUP BY dia`].map((q) => env.DB.prepare(q).bind(...(item ? [desde, item] : [desde]))),
		)
	).map((r) => r.results ?? []);
	const comecou = antes[0]?.comecou;
	if (!comecou) return { pontos: [], comecou: null };
	// O gráfico começa no primeiro pedido: antes dele não há história para mostrar
	const de = Math.max(diaDe(comecou), desde ? diaDe(desde) : 0);
	const ate = diaDe(agora);
	const entrou = new Map(entradas.map((x) => [x.dia, x.n]));
	const saiu = new Map(saidas.map((x) => [x.dia, x.n]));
	const porDia = new Map();
	let n = antes[0].n;
	for (let d = de; d <= ate; d++) {
		n += (entrou.get(d) ?? 0) - (saiu.get(d) ?? 0);
		porDia.set(d, { espera: n, pedidos: entrou.get(d) ?? 0 });
	}
	return { pontos: pontos(porDia, de, ate, ['espera'], true), pedidos: pontos(porDia, de, ate, ['pedidos'], false), comecou };
}

async function visaoGeral(env, url) {
	const periodo = periodoDe(url);
	if (!periodo) return json({ erro: 'Período inválido.' }, 400);
	const agora = Date.now();
	const desde = desdeDe(periodo, agora);
	const { itens, criterios, comecou } = await itensDaEspera(env);
	const espera = await esperaPorDia(env, desde, agora);
	const [envios, categorias, desejados] = (
		await env.DB.batch([
			env.DB.prepare(`SELECT ${DIA_SQL('em')} AS dia, SUM(status = 'enviada') AS enviadas, SUM(status = 'falhou') AS falhas FROM restock_envios WHERE em >= ? GROUP BY dia`).bind(desde),
			env.DB.prepare("SELECT COALESCE(i.categoria, 'Sem categoria') AS nome, COUNT(*) AS n FROM restock_pedidos p LEFT JOIN restock_itens i ON i.id = p.item WHERE p.em >= ? GROUP BY 1 ORDER BY 2 DESC, 1").bind(desde),
			env.DB.prepare('SELECT p.item AS id, COALESCE(i.nome, MAX(p.nome)) AS nome, COUNT(*) AS n FROM restock_pedidos p LEFT JOIN restock_itens i ON i.id = p.item WHERE p.em >= ? GROUP BY p.item ORDER BY 3 DESC, 2 LIMIT 10').bind(desde),
		])
	).map((r) => r.results ?? []);
	const primeiroEnvio = envios.length ? Math.min(...envios.map((x) => x.dia)) : null;
	const fora = itens.filter((i) => i.ativo && !i.disponivel);
	const cinco = (lista) => lista.slice(0, 5);
	const comTendencia = itens.filter((i) => i.tendencia.sentido === 'subindo');
	return json({
		ok: true,
		agora,
		comecou,
		criterios,
		padrao: CRITERIOS,
		logo: await lerAjuste(env, 'logo'),
		totais: await totaisDe(env, itens),
		ranking: ranking(itens).slice(0, 10),
		categorias: [...new Set(itens.flatMap((i) => i.categoria ?? []))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
		graficos: {
			espera: espera.pontos,
			envios: primeiroEnvio === null ? [] : pontos(new Map(envios.map((x) => [x.dia, x])), Math.max(primeiroEnvio, desde ? diaDe(desde) : 0), diaDe(agora), ['enviadas', 'falhas'], false),
			categorias: categorias.length > 8 ? [...categorias.slice(0, 7), { nome: `Outras (${categorias.length - 7})`, n: categorias.slice(7).reduce((n, x) => n + x.n, 0) }] : categorias,
			desejados,
		},
		inteligencia: {
			tempo: cinco(fora.filter((i) => i.esgotado_em).sort((a, b) => a.esgotado_em - b.esgotado_em || porEspera(a, b))),
			recentes: cinco(itens.filter((i) => i.novos > 0).sort((a, b) => b.novos - a.novos || porEspera(a, b))),
			crescimento: cinco(comTendencia.sort((a, b) => (b.tendencia.variacao ?? Infinity) - (a.tendencia.variacao ?? Infinity) || b.novos - a.novos || 0)),
			poucas: cinco(itens.filter((i) => i.total >= 3 && i.total > i.reposicoes * 3).sort((a, b) => b.total / (b.reposicoes + 1) - a.total / (a.reposicoes + 1) || porEspera(a, b))),
			semTendencia: !comecou || agora - comecou < 14 * DIA,
		},
	});
}

const ORDENS = {
	mais: porEspera,
	menos: (a, b) => -porEspera(a, b),
	recentes: (a, b) => (b.ultimo ?? 0) - (a.ultimo ?? 0) || porEspera(a, b),
	antigos: (a, b) => (a.ultimo ?? Infinity) - (b.ultimo ?? Infinity) || porEspera(a, b),
	categoria: (a, b) => (a.categoria ?? '\uffff').localeCompare(b.categoria ?? '\uffff', 'pt-BR') || porEspera(a, b),
	esgotados: (a, b) => a.disponivel - b.disponivel || porEspera(a, b),
};
const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const paginaDe = (url) => {
	const p = url.searchParams.get('pagina') ?? '1';
	return /^[1-9]\d{0,5}$/.test(p) ? Number(p) : null;
};

async function tabela(env, url) {
	const q = (k) => url.searchParams.get(k) ?? '';
	const pagina = paginaDe(url);
	const ordem = q('ordem') || 'mais';
	const situacao = q('situacao') || 'espera';
	const prioridade = q('prioridade');
	if (!pagina || !Object.hasOwn(ORDENS, ordem) || !['espera', 'todos', 'esgotados', 'disponiveis'].includes(situacao) || !['', ...NIVEIS].includes(prioridade) || q('busca').length > 80 || q('categoria').length > 80) return json({ erro: 'Filtro inválido.' }, 400);
	const busca = semAcento(q('busca').trim());
	const { itens } = await itensDaEspera(env);
	const lista = itens
		.filter((i) => (situacao === 'espera' ? i.espera > 0 : situacao === 'esgotados' ? i.ativo && !i.disponivel : situacao === 'disponiveis' ? i.disponivel : true))
		.filter((i) => (!prioridade || i.prioridade.nivel === prioridade) && (!q('categoria') || i.categoria === q('categoria')) && (!busca || semAcento(i.nome).includes(busca)))
		.sort(ORDENS[ordem]);
	const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
	const p = Math.min(pagina, paginas);
	return json({ ok: true, total: lista.length, pagina: p, paginas, itens: lista.slice((p - 1) * POR_PAGINA, p * POR_PAGINA) });
}

const STATUS = { esperando: "p.situacao = 'esperando'", notificado: "p.situacao = 'notificado'", cancelado: "p.situacao = 'cancelado'", falhou: "p.envio = 'falhou'" };

async function detalhe(env, url, quem) {
	const id = idDoItem(url.searchParams.get('id'));
	const periodo = periodoDe(url);
	const pagina = paginaDe(url);
	const status = url.searchParams.get('status') || 'todos';
	if (!id || !periodo || !pagina || (status !== 'todos' && !Object.hasOwn(STATUS, status))) return json({ erro: 'Filtro inválido.' }, 400);
	const item = (await itensDaEspera(env)).itens.find((i) => i.id === id);
	if (!item) return json({ erro: 'Não encontrei esse produto.' }, 404);
	const agora = Date.now();
	const desde = desdeDe(periodo, agora);
	const onde = `FROM restock_pedidos p WHERE p.item = ? AND p.em >= ?${status === 'todos' ? '' : ` AND ${STATUS[status]}`}`;
	const total = (await env.DB.prepare(`SELECT COUNT(*) AS n ${onde}`).bind(id, desde).first())?.n ?? 0;
	const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
	const p = Math.min(pagina, paginas);
	const [clientes, eventos, envios] = (
		await env.DB.batch([
			env.DB.prepare(`SELECT p.discord_id, p.em, p.situacao, p.fim, p.envio, p.envio_em, p.motivo ${onde} ORDER BY p.seq DESC LIMIT ? OFFSET ?`).bind(id, desde, POR_PAGINA, (p - 1) * POR_PAGINA),
			env.DB.prepare(`${EVENTOS} WHERE e.item = ? AND e.em >= ? GROUP BY e.id ORDER BY e.em DESC LIMIT ?`).bind(id, desde, HISTORICO),
			env.DB.prepare('SELECT p.discord_id, v.status, v.motivo, v.em FROM restock_envios v JOIN restock_pedidos p ON p.id = v.pedido WHERE v.item = ? AND v.em >= ? ORDER BY v.em DESC LIMIT ?').bind(id, desde, HISTORICO),
		])
	).map((r) => r.results ?? []);
	const dias = await esperaPorDia(env, desde, agora, id);
	if (pagina === 1 && status === 'todos') await anotar(env, quem, 'viu os interessados', item.nome).run();
	return json({ ok: true, agora, item, clientes: { total, pagina: p, paginas, lista: clientes }, eventos, envios, graficos: { espera: dias.pontos, pedidos: dias.pedidos ?? [] } });
}

// ---------- A equipe ----------

const anotar = (env, quem, acao, detalhe = null) => env.DB.prepare('INSERT INTO restock_operacoes (em, quem, nome, acao, detalhe) VALUES (?, ?, ?, ?, ?)').bind(Date.now(), quem.quem, quem.nome, acao, detalhe);
const novoToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
const TOKEN = /^[0-9a-f]{64}$/;
const guardarSessao = async (env, tipo, quem, vale) => {
	const t = novoToken();
	await env.DB.prepare('INSERT INTO restock_sessoes (hash, tipo, quem, nome, expira) VALUES (?, ?, ?, ?, ?)').bind(await sha256(t), tipo, quem.quem, quem.nome, Date.now() + vale).run();
	return t;
};

/** O bot pede um link para alguém da equipe (quem confere a função é o bot, com o Discord). */
export async function criarEntrada(request, env, url) {
	const lido = await lerCorpo(request);
	const quem = lido.dados?.quem;
	const nome = umaLinha(lido.dados?.nome, 80);
	if (typeof quem !== 'string' || !/^\d{17,20}$/.test(quem) || !nome) return json({ erro: 'quem ou nome inválido.' }, 400);
	const logo = endereco(lido.dados.logo);
	if (logo) await gravarAjuste(env, 'logo', logo).run();
	const t = await guardarSessao(env, 'link', { quem, nome }, LINK_VALE);
	// Depois do # o código não vai para nenhum servidor nem registro, e a prévia de links do Discord não o gasta
	return json({ ok: true, link: `${url.origin}/admin/lista-de-espera#entrar=${t}`, minutos: LINK_VALE / MINUTO });
}

const cookie = (valor, segundos) => ({ 'Set-Cookie': `${COOKIE}=${valor}; Path=/; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Strict` });

async function trocarLinkPorSessao(request, env) {
	const lido = await lerCorpo(request);
	const t = lido.dados?.codigo;
	// Apaga e lê de uma vez: o mesmo link não entra duas vezes
	const l = typeof t === 'string' && TOKEN.test(t) ? await env.DB.prepare("DELETE FROM restock_sessoes WHERE hash = ? AND tipo = 'link' AND expira > ? RETURNING quem, nome").bind(await sha256(t), Date.now()).first() : null;
	if (!l) return json({ erro: 'Este link já foi usado ou venceu. Peça outro no painel do bot.' }, 401);
	const s = await guardarSessao(env, 'sessao', l, SESSAO_VALE);
	await anotar(env, l, 'entrou no painel').run();
	return json({ ok: true }, 200, cookie(s, SESSAO_VALE / 1000));
}

async function sessaoDe(request, env) {
	const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(request.headers.get('Cookie') || '');
	if (!m) return null;
	const hash = await sha256(m[1]);
	const l = await env.DB.prepare("SELECT quem, nome FROM restock_sessoes WHERE hash = ? AND tipo = 'sessao' AND expira > ?").bind(hash, Date.now()).first();
	return l ? { ...l, hash } : null;
}

async function mudarCriterios(request, env, quem) {
	const lido = await lerCorpo(request);
	if (lido.erro) return json({ erro: lido.erro }, lido.status);
	const c = {};
	for (const [k, [min, max]] of Object.entries(LIMITES)) {
		const v = lido.dados[k];
		if (!Number.isSafeInteger(v) || v < min || v > max) return json({ erro: `${{ alta: 'Prioridade alta', media: 'Prioridade média', crescimento: 'Crescimento', minimo: 'Mínimo de pedidos novos' }[k]}: use um número inteiro de ${min} a ${max}.` }, 400);
		c[k] = v;
	}
	if (c.media >= c.alta) return json({ erro: 'A prioridade média precisa começar antes da alta.' }, 400);
	const antes = await lerCriterios(env);
	await env.DB.batch([gravarAjuste(env, 'prioridade', c), anotar(env, quem, 'mudou a prioridade', `alta ${antes.alta} → ${c.alta}, média ${antes.media} → ${c.media}, crescimento ${antes.crescimento}% → ${c.crescimento}%, mínimo ${antes.minimo} → ${c.minimo}`)]);
	return json({ ok: true, criterios: c });
}

const RAIZ = '/admin/lista-de-espera';

export async function painelDaListaDeEspera(request, env, url, rota) {
	if (rota === RAIZ) {
		if (request.method !== 'GET') return json({ erro: 'Use GET.' }, 405, { Allow: 'GET' });
		const nonce = novoToken().slice(0, 32);
		return new Response(paginaDaEspera(nonce), {
			headers: {
				'Content-Type': 'text/html; charset=utf-8',
				'Cache-Control': 'no-store',
				'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src https: data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
				'X-Content-Type-Options': 'nosniff',
				'Referrer-Policy': 'no-referrer',
				'X-Robots-Tag': 'noindex, nofollow',
				'Strict-Transport-Security': 'max-age=31536000',
			},
		});
	}
	const rotas = { entrar: 'POST', sair: 'POST', geral: 'GET', produtos: 'GET', produto: 'GET', operacoes: 'GET', prioridade: 'POST' };
	const nome = rota.startsWith(`${RAIZ}/api/`) ? rota.slice(RAIZ.length + 5) : '';
	if (!Object.hasOwn(rotas, nome)) return json({ erro: 'Rota não encontrada.' }, 404);
	if (request.method !== rotas[nome]) return json({ erro: `Use ${rotas[nome]}.` }, 405, { Allow: rotas[nome] });
	// Quem muda alguma coisa precisa vir desta página (o cookie já é SameSite=Strict)
	if (rotas[nome] === 'POST' && request.headers.get('Origin') !== url.origin) return json({ erro: 'Origem não permitida.' }, 403);
	if (nome === 'entrar') return trocarLinkPorSessao(request, env);
	const quem = await sessaoDe(request, env);
	if (!quem) return json({ erro: 'Sua sessão terminou. Peça um link novo no painel do bot.' }, 401);
	if (nome === 'sair') {
		await env.DB.batch([env.DB.prepare('DELETE FROM restock_sessoes WHERE hash = ?').bind(quem.hash), anotar(env, quem, 'saiu do painel')]);
		return json({ ok: true }, 200, cookie('', 0));
	}
	if (nome === 'geral') return visaoGeral(env, url);
	if (nome === 'produtos') return tabela(env, url);
	if (nome === 'produto') return detalhe(env, url, quem);
	if (nome === 'prioridade') return mudarCriterios(request, env, quem);
	return json({ ok: true, operacoes: await tudo(env.DB.prepare('SELECT em, quem, nome, acao, detalhe FROM restock_operacoes ORDER BY seq DESC LIMIT 50')) });
}
