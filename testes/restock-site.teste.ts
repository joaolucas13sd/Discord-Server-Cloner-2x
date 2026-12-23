/* A Lista de espera no site: quem pode pedir, a reposição assinada, o painel da equipe, a prioridade e os gráficos. */
import { createHmac } from 'node:crypto';
import { conferir, igual, ok } from './apoio/discord';
import { HORA, LOJA, MIN, SEGREDO_SITE, SITE, andar, cliente, conta, doBot, env, esquecer, linhas, montarSite, noSite } from './apoio/restock';

const DIA = 24 * HORA;
const pessoa = (n: number) => `78000000000000${String(n).padStart(4, '0')}`;
const item = (id: string, estoque: number | null, mais: any = {}) => ({ id, produto: id, nome: `Produto ${id}`, imagem: null, link: `${LOJA}/products/${id}`, categoria: 'Streaming', estoque, ativo: true, exato: true, ...mais });
const contar = async (itens: any[], mais: any = {}) => {
	const r = await doBot('estoque', { itens, vez: 0, fim: false, ...mais });
	esquecer();
	return { status: r.status, ...((await r.json()) as any) };
};
const ler = async (r: Response | Promise<Response>) => ((await (await r).json()) as any);
/** Pedidos de outros dias, direto no banco. */
let seq = 0;
const pedidos = (qual: string, quantos: number, diasAtras: number, mais: any = {}) => {
	for (let k = 0; k < quantos; k++) env.DB.db.prepare('INSERT INTO restock_pedidos (id, discord_id, item, nome, em, situacao, fim) VALUES (?, ?, ?, ?, ?, ?, ?)').run(`pedido-${++seq}`, pessoa(5000 + seq), qual, `Produto ${qual}`, Date.now() - diasAtras * DIA, mais.situacao ?? 'esperando', mais.fim ?? null);
	esquecer();
};

conferir('lista de espera no site', async () => {
	await montarSite();

	// ---------- O cliente ----------
	await contar([item('disney', 0), item('nitro', 0, { categoria: 'Nitro' }), item('cheio', 5)]);
	igual((await cliente(null, 'inscrever', 'disney')).status, 401, 'sem entrar na conta não pede');
	igual((await cliente('abc', 'inscrever', 'disney')).status, 401, 'sessão inventada não');
	const golpe = await cliente(pessoa(1), 'inscrever', 'disney', { origem: 'https://golpe.com' });
	ok(golpe.cors !== 'https://golpe.com', 'outro site não lê a resposta', golpe);
	env.DB.db.exec('DELETE FROM restock_pedidos');
	igual((await cliente(pessoa(1), 'inscrever', 'disney', { mais: { discord_id: pessoa(2), nome: '<b>falso</b>' } })).status, 200, 'pede o aviso');
	igual(linhas('SELECT discord_id, nome, situacao, envio FROM restock_pedidos'), [{ discord_id: pessoa(1), nome: 'Produto disney', situacao: 'esperando', envio: 'pendente' }], 'com o Discord da sessão e o nome da loja, nunca os do navegador');
	igual((await cliente(pessoa(1), 'inscrever', 'naoexiste')).status, 404, 'produto que não existe');
	for (const bruto of ['{torto', '[]', '{"item":{"a":1}}', '{"item":"a b; DROP TABLE x"}']) igual((await cliente(pessoa(1), 'inscrever', undefined, { bruto })).status, 400, `corpo que não serve: ${bruto}`);
	igual((await cliente(pessoa(1), 'meus')).avisos.map((a: any) => a.item), ['disney'], 'vê os seus');
	igual((await cliente(pessoa(2), 'meus')).avisos, [], 'e só os seus');
	await cliente(pessoa(2), 'cancelar', 'disney');
	igual((await cliente(pessoa(1), 'meus')).avisos.length, 1, 'ninguém cancela o de outra pessoa');
	let ultimo: any;
	for (let k = 0; k < 25; k++) ultimo = await cliente(pessoa(3), k % 2 ? 'cancelar' : 'inscrever', 'disney');
	igual(ultimo.status, 429, 'muitos toques seguidos: espera');
	const tudo = await Promise.all([1, 2, 3, 4].map(() => cliente(pessoa(4), 'inscrever', 'disney')));
	ok(tudo.every((x) => x.status === 200) && linhas('SELECT COUNT(*) AS n FROM restock_pedidos WHERE discord_id = ?', pessoa(4))[0].n === 1, 'quatro toques ao mesmo tempo: um pedido');
	igual(linhas("SELECT name FROM sqlite_master WHERE sql LIKE '%token%' OR sql LIKE '%email%'").filter((x) => x.name.startsWith('restock')), [], 'o banco não guarda e-mail nem sessão do cliente');

	// ---------- Só o bot usa as rotas do bot ----------
	for (const rota of ['estoque', 'interessados', 'conferir', 'resultados', 'resumo', 'item', 'entrar']) for (const segredo of ['errado', SEGREDO_SITE]) igual((await doBot(rota, undefined, segredo)).status, 401, `${rota} sem o segredo do bot`);
	igual((await noSite('/v1/bot/restock/resumo')).status, 401, 'nem sem segredo nenhum');
	igual((await doBot('nada')).status, 404, 'rota que não existe');
	igual((await doBot('estoque', { itens: 'x' })).status, 400, 'estoque torto');
	igual((await contar([item('', 1), { id: 'z' }, item('meio', 1.5), item('novo', 1)])).recusados, 3, 'item torto não entra');

	// ---------- A reposição assinada pelo site ----------
	const assinada = (d: any, { segredo = SEGREDO_SITE, ts = Math.floor(Date.now() / 1000), rota = '/v1/site/restock', trocar = '' } = {}) => {
		const corpo = JSON.stringify(d);
		const mac = createHmac('sha256', segredo).update(`${ts}\nPOST\n${rota}\n${corpo}`).digest('hex');
		return noSite('/v1/site/restock', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kiro-Timestamp': String(ts), 'X-Kiro-Assinatura': `sha256=${mac}` }, body: trocar || corpo });
	};
	const ev = { evento: 'evento-0001', produto: 'disney', nome: 'Disney+ Premium', imagem: 'https://img.exemplo.com/d.png', link: `${LOJA}/products/disney`, quantidade: 8, data: new Date().toISOString() };
	const filaDe = () => linhas("SELECT dados FROM fila WHERE tipo = 'restock'").map((x) => JSON.parse(x.dados));
	igual((await noSite('/v1/site/restock', { method: 'POST', body: JSON.stringify(ev) })).status, 401, 'sem assinatura');
	igual((await assinada(ev, { segredo: 'outro-segredo-com-mais-de-32-caracteres!!' })).status, 401, 'assinatura de outro segredo');
	igual((await assinada(ev, { ts: Math.floor(Date.now() / 1000) - 600 })).status, 401, 'assinatura velha');
	igual((await assinada(ev, { rota: '/v1/site/compra' })).status, 401, 'assinatura de outra rota');
	igual((await assinada(ev, { trocar: JSON.stringify({ ...ev, link: 'https://golpe.com' }) })).status, 401, 'corpo trocado depois de assinar');
	for (const torto of [{ evento: 'x' }, { produto: '' }, { quantidade: 0 }, { quantidade: -3 }, { link: 'http://x.com' }, { link: 'javascript:alert(1)' }, { imagem: 'data:x' }, { data: '2020-01-01' }]) igual((await assinada({ ...ev, ...torto })).status, 400, `campo que não serve: ${JSON.stringify(torto)}`);
	igual(filaDe().length, 0, 'nada disso virou aviso');
	igual(await ler(assinada(ev)), { ok: true, repetido: false, interessados: 2 }, 'a certa entra, com os interessados');
	igual(filaDe().map((d) => [d.item, d.nome, d.quantidade, d.link, d.interessados]), [['disney', 'Disney+ Premium', 8, ev.link, 2]], 'e vai para a fila do bot com os dados do produto');
	igual((await ler(assinada(ev))).repetido, true, 'o mesmo evento outra vez é repetido');
	await assinada({ ...ev, evento: 'evento-0002' });
	await contar([item('disney', 8)]);
	igual(filaDe().length, 1, 'a mesma reposição, por outro evento ou pelo estoque: um aviso só');
	esquecer();

	// ---------- A equipe ----------
	const abrir = async (quem = pessoa(900)) => (await ler(doBot('entrar', { quem, nome: 'Equipe', logo: null }))).link.split('entrar=')[1];
	const api = (nome: string, cookie = '', op: any = {}) => noSite(`/admin/lista-de-espera/api/${nome}`, { method: op.corpo ? 'POST' : 'GET', headers: { ...(cookie ? { Cookie: cookie } : {}), ...(op.corpo ? { Origin: op.origem ?? SITE, 'Content-Type': 'application/json' } : {}) }, ...(op.corpo ? { body: JSON.stringify(op.corpo) } : {}) });
	const pagina = await noSite('/admin/lista-de-espera');
	const html = await pagina.text();
	ok(pagina.status === 200 && !/\d{17,20}/.test(html) && /nonce-/.test(pagina.headers.get('Content-Security-Policy')!) && /noindex/.test(pagina.headers.get('X-Robots-Tag')!), 'a página abre sem nenhum dado');
	for (const nome of ['geral', 'produtos', 'produto?id=disney', 'operacoes']) for (const c of ['', `__Host-espera=${'a'.repeat(64)}`]) igual((await api(nome, c)).status, 401, `${nome} sem sessão`);
	igual((await api('prioridade', '', { corpo: { alta: 1 } })).status, 401, 'nem mudar a prioridade');
	const codigo = await abrir();
	igual((await api('entrar', '', { corpo: { codigo }, origem: 'https://golpe.com' })).status, 403, 'outro site não usa o link');
	const e = await api('entrar', '', { corpo: { codigo } });
	const cookie = e.headers.get('Set-Cookie')!;
	ok(e.status === 200 && /HttpOnly; Secure; SameSite=Strict/.test(cookie), 'entra com o link', cookie);
	const s = cookie.split(';')[0];
	igual((await api('entrar', '', { corpo: { codigo } })).status, 401, 'o link vale uma vez');
	const velho = await abrir();
	andar(11 * MIN);
	igual((await api('entrar', '', { corpo: { codigo: velho } })).status, 401, 'e dez minutos');
	ok(!linhas('SELECT hash FROM restock_sessoes').some((x) => cookie.includes(x.hash)), 'no banco fica só o resumo da sessão');

	// ---------- Os números ----------
	env.DB.db.exec('DELETE FROM restock_pedidos; DELETE FROM restock_eventos; DELETE FROM restock_envios');
	esquecer();
	let g = await ler(api('geral?periodo=30', s));
	igual([g.totais.esperando, g.ranking, g.graficos.espera, g.inteligencia.semTendencia], [0, [], [], true], 'sem pedidos: zeros de verdade, e diz que não há tendência');
	await contar([item('disney', 0), item('nitro', 0, { categoria: 'Nitro' }), item('spotify', 0), item('cheio', 5), item('vpn', 0, { categoria: null })]);
	pedidos('nitro', 4, 1);
	g = await ler(api('geral', s));
	igual([g.ranking[0].prioridade.nivel, g.ranking[0].tendencia.sentido, /insuficientes/.test(g.ranking[0].tendencia.texto)], ['baixa', null, true], 'um dia de histórico: sem tendência inventada');
	pedidos('disney', 12, 20);
	pedidos('disney', 9, 10);
	pedidos('spotify', 2, 10);
	pedidos('spotify', 4, 2);
	pedidos('vpn', 6, 9);
	pedidos('vpn', 3, 3, { situacao: 'cancelado', fim: Date.now() - DIA });
	g = await ler(api('geral?periodo=30', s));
	igual(g.ranking.map((i: any) => [i.id, i.espera, i.prioridade.nivel]), [['disney', 21, 'alta'], ['spotify', 6, 'alta'], ['vpn', 6, 'media'], ['nitro', 4, 'media']], 'o ranking e a prioridade, com o crescimento subindo um nível');
	ok(/subiu um nível: os pedidos cresceram 100% em 7 dias/.test(g.ranking[1].prioridade.motivo) && /21 pessoas esperando \(alta a partir de 20\)/.test(g.ranking[0].prioridade.motivo), 'com o motivo escrito', g.ranking.map((i: any) => i.prioridade.motivo));
	igual(g.graficos.categorias, [{ nome: 'Streaming', n: 27 }, { nome: 'Sem categoria', n: 9 }, { nome: 'Nitro', n: 4 }], 'pedidos por categoria');
	igual(g.graficos.desejados.map((x: any) => [x.id, x.n]), [['disney', 21], ['vpn', 9], ['spotify', 6], ['nitro', 4]], 'mais desejados');
	igual([g.graficos.espera.length, g.graficos.espera.at(-1).espera, g.graficos.espera[0].espera], [21, 37, 12], 'o gráfico começa no primeiro pedido e termina em quem espera agora');
	igual((await ler(api('geral?periodo=7', s))).graficos.desejados.map((x: any) => [x.id, x.n]), [['nitro', 4], ['spotify', 4], ['vpn', 3]], 'sete dias');
	igual(g.totais.esperando, 37, 'cancelado não conta');
	igual((await api('geral?periodo=5', s)).status, 400, 'período inventado');

	const tabela = async (q: string) => ler(api(`produtos?${q}`, s));
	igual((await tabela('')).itens.map((i: any) => i.id), ['disney', 'spotify', 'vpn', 'nitro'], 'a tabela: mais interessados');
	igual((await tabela('ordem=menos')).itens.map((i: any) => i.id)[0], 'nitro', 'menos interessados');
	igual((await tabela('ordem=recentes')).itens.map((i: any) => i.id)[0], 'nitro', 'mais recentes');
	igual((await tabela('ordem=antigos')).itens.map((i: any) => i.id)[0], 'disney', 'mais antigos');
	igual((await tabela('ordem=categoria')).itens.map((i: any) => i.id), ['nitro', 'disney', 'spotify', 'vpn'], 'por categoria');
	igual((await tabela('ordem=esgotados&situacao=todos')).itens.at(-1).disponivel, true, 'esgotados primeiro');
	igual([(await tabela('busca=SPOT')).total, (await tabela('busca=%25')).total, (await tabela('categoria=Nitro')).total, (await tabela('prioridade=alta')).total, (await tabela('situacao=disponiveis')).total], [1, 0, 1, 2, 2], 'busca e filtros');
	for (const q of ['ordem=constructor', 'situacao=x', 'prioridade=x', 'pagina=0', 'pagina=x', `busca=${'x'.repeat(81)}`]) igual((await api(`produtos?${q}`, s)).status, 400, `filtro que não serve: ${q.slice(0, 20)}`);
	await contar(Array.from({ length: 60 }, (_, k) => item(`muitos${k}`, 1)));
	const p3 = await tabela('situacao=todos&pagina=3');
	igual([p3.total, p3.paginas, p3.itens.length], [66, 3, 16], 'paginação');

	// ---------- A reposição muda tudo sozinha ----------
	await contar([item('disney', 10)]);
	const evento = filaDe().at(-1).evento;
	const inter = await ler(doBot(`interessados?evento=${evento}&depois=0`));
	igual(inter.interessados.length, 21, 'os interessados da reposição');
	const resultados = inter.interessados.map((x: any, k: number) => ({ pedido: x.pedido, evento, status: k < 18 ? 'enviada' : 'falhou', motivo: k < 18 ? undefined : 'DM fechada', em: Date.now() }));
	await doBot('resultados', { resultados });
	await doBot('resultados', { resultados: resultados.map((x: any) => ({ ...x, status: 'falhou', motivo: 'repetido' })) });
	esquecer();
	g = await ler(api('geral', s));
	igual([g.totais.enviadas, g.totais.falhas, g.totais.reposicoes, g.ranking.find((i: any) => i.id === 'disney').espera], [18, 3, 1, 3], 'enviadas, falhas, reposições e ranking: um resultado enviado não volta a ser falha');
	let d = await ler(api('produto?id=disney&periodo=tudo', s));
	igual([d.clientes.total, d.clientes.paginas, d.clientes.lista.length, d.eventos[0].enviadas, d.eventos[0].falhas, d.envios.length], [21, 1, 21, 18, 3, 21], 'o histórico continua inteiro depois do aviso');
	igual(await Promise.all(['notificado', 'esperando', 'falhou', 'cancelado'].map(async (x) => (await ler(api(`produto?id=disney&periodo=tudo&status=${x}`, s))).clientes.total)), [18, 3, 3, 0], 'filtro por situação');
	d = await ler(api('produto?id=disney&periodo=7', s));
	igual([d.clientes.total, d.eventos.length], [0, 1], 'filtro por período');
	igual([(await api('produto?id=naoexiste', s)).status, (await api('produto?id=disney&status=x', s)).status], [404, 400], 'produto e filtro que não existem');
	igual(linhas("SELECT estoque FROM restock_itens WHERE id = 'disney'")[0].estoque, 10, 'o painel não mexe no estoque');

	// ---------- A prioridade é da equipe ----------
	const mudar = (corpo: any, op: any = {}) => api('prioridade', s, { corpo, ...op });
	for (const c of [{ alta: 5, media: 5, crescimento: 50, minimo: 3 }, { alta: 'x', media: 5, crescimento: 50, minimo: 3 }, { alta: 20, media: 0, crescimento: 50, minimo: 3 }, {}]) igual((await mudar(c)).status, 400, `critério que não serve: ${JSON.stringify(c)}`);
	igual((await mudar({ alta: 4, media: 2, crescimento: 50, minimo: 3 }, { origem: 'https://golpe.com' })).status, 403, 'outro site não muda');
	igual((await mudar({ alta: 4, media: 2, crescimento: 1000, minimo: 3 })).status, 200, 'muda');
	esquecer();
	igual((await ler(api('geral', s))).ranking.map((i: any) => [i.id, i.prioridade.nivel]), [['spotify', 'alta'], ['vpn', 'alta'], ['nitro', 'alta'], ['disney', null]], 'e a lista muda junto (o que tem estoque fica sem prioridade)');
	const ops = (await ler(api('operacoes', s))).operacoes;
	igual([...new Set(ops.map((o: any) => o.acao))].sort(), ['entrou no painel', 'mudou a prioridade', 'viu os interessados'], 'as operações ficam registradas');
	ok(/alta 20 → 4/.test(ops.find((o: any) => o.acao === 'mudou a prioridade').detalhe), 'com o antes e o depois');
	igual([(await api('sair', s, { corpo: {} })).status, (await api('geral', s)).status], [200, 401], 'sair encerra a sessão');
	const outra = (await api('entrar', '', { corpo: { codigo: await abrir() } })).headers.get('Set-Cookie')!.split(';')[0];
	andar(5 * HORA);
	igual((await api('geral', outra)).status, 401, 'a sessão termina em quatro horas');

	conta.fora = true;
	igual((await cliente(pessoa(77), 'inscrever', 'disney')).status, 502, 'sem confirmar o Discord, não guarda');
}, { errosEsperados: /Discord ID/ });
