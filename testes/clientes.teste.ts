/* Integração com a Rei dos Nitros: o cliente reconhecido pelo Discord, contra uma API do site de mentira. */
import fs from 'node:fs';
import path from 'node:path';
import { PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, ate, banco, canal, cargo, checarModal, checarPainel, clicar, comoJson, conferir, criarServidor, esperar, foraDoAr, igual, membro, ok } from './apoio/discord';

const api = require(`${SRC}/clientes/api`);
const dados = require(`${SRC}/clientes/dados`);
const painelRdn = require(`${SRC}/clientes/painel`);
const idf = require(`${SRC}/identificacao/dados`);
const pedido = require(`${SRC}/identificacao/pedido`);
const dadosTk = require(`${SRC}/tickets/dados`);
const registroCentral = require(`${SRC}/registro/registro`);
const permissoes = require(`${SRC}/permissoes`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { _paraTestar } = require(`${SRC}/util/baixar`);

for (const v of ['RDN_API_URL', 'RDN_API_KEY', 'EREEMBY_API_KEY', 'COFRE_CHAVE']) delete process.env[v];
Object.assign(api.ritmo, { entreTentativas: 1, maiorEspera: 2, depoisDeCair: 0, repetida: 0 });
_paraTestar({ procurar: async (n: string) => [{ address: n === 'interno.exemplo.com' ? '10.0.0.5' : '203.0.113.9', family: 4 }] });

const CHAVE = 'credencial-de-mentira-0001';
const API = 'https://site.exemplo.com';
const PAGINA = 'https://site.exemplo.com/conta/discord';
/** Horas atrás. */
const ha = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const item = (nome: string, mais: any = {}) => ({ id: `it-${nome}`, product_id: 'p1', name: nome, quantity: 1, unit_price_cents: 1500, total_cents: 1500, delivery_status: 'delivered', delivered_at: ha(1), ...mais });
const ped = (n: number, nomes: any[], mais: any = {}) => ({ id: `ped-${n}`, number: String(n), created_at: ha(n - 1000), payment_status: 'paid', delivery_status: 'delivered', delivered_at: ha(1), total_cents: 1500 * nomes.length, items: nomes.map((x) => (typeof x === 'string' ? item(x) : x)), ...mais });
const site: Record<string, { cliente: any; pedidos: any[] }> = {};
const est = { fora: false, status: 0, html: false, cabecalhos: {} as any, corpo: undefined as any, erro: undefined as any, falhas: 0, demora: 0, porPagina: 50 };
const zerar = () => Object.assign(est, { fora: false, status: 0, html: false, cabecalhos: {}, corpo: undefined, erro: undefined, falhas: 0, demora: 0, porPagina: 50 });
const loja = { fora: false, pedidos: [] as any[] };
const naLoja: string[] = [];
const chamadas: { url: URL; init: any }[] = [];
const json = (st: number, c: any, h: any = {}) => new Response(JSON.stringify(c), { status: st, headers: { 'content-type': 'application/json', ...h } });
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (url.hostname === 'api.ereemby.app') {
		naLoja.push(url.pathname);
		if (loja.fora) throw foraDoAr();
		const o = loja.pedidos.find((x) => url.pathname === `/api/v2/orders/${x.id}`);
		return url.pathname.endsWith('/orders') ? json(200, { items: loja.pedidos, next_cursor: null }) : o ? json(200, o) : json(404, {});
	}
	if (url.origin !== API) throw new Error(`fetch inesperado: ${url.origin}`);
	chamadas.push({ url, init });
	if (est.demora) await esperar(est.demora);
	if (est.fora || est.falhas-- > 0) throw foraDoAr();
	if (est.html) return new Response('<html>não achei</html>', { status: 404, headers: { 'content-type': 'text/html' } });
	if (est.status) return json(est.status, est.erro ?? { error: 'x' }, est.cabecalhos);
	if (est.corpo !== undefined) return json(200, est.corpo);
	if (init.headers.Authorization !== `Bearer ${CHAVE}`) return json(401, { error: 'unauthorized' });
	const m = /^\/api\/integrations\/discord\/customers\/(\d+)(\/orders)?$/.exec(url.pathname);
	const c = m && site[m[1]];
	if (!c) return json(404, { error: 'not_found' });
	if (!m[2]) return json(200, { customer: c.cliente });
	const de = Number(url.searchParams.get('cursor') ?? 0);
	return json(200, { orders: c.pedidos.slice(de, de + est.porPagina), next_cursor: de + est.porPagina < c.pedidos.length ? String(de + est.porPagina) : null });
}) as any;
const conta = (id: string, nome: string, pedidos: any[]) => (site[id] = { cliente: { discord_id: id, name: nome, email: `${nome.toLowerCase()}@exemplo.com`, connected_at: ha(100) }, pedidos });

const cl = async (...a: any[]) => {
	const r = await (clicar as any)(...a);
	r.texto = [r.texto, ...[...r.respostas, ...r.followUps, ...r.edicoes].map((p: any) => (typeof p?.content === 'string' ? p.content : comoJson(p)))].join('\n');
	return r;
};
const erroDe = async (f: () => Promise<any>): Promise<any> => f().then(() => null, (e) => e);

conferir('integração com a Rei dos Nitros', async () => {
	const G = criarServidor('760000000000000001', 'Rei dos Nitros', DONO);
	const G2 = criarServidor('760000000000000002', 'Outro', DONO);
	const cSup = cargo(G, '760000000000000010', 'Suporte', 3, 0n), cConf = cargo(G, '760000000000000011', 'Config', 3, 0n), cCons = cargo(G, '760000000000000012', 'Consulta', 3, 0n);
	const dono = membro(G, DONO, []);
	const sup = membro(G, '760000000000000020', [cSup]), conf = membro(G, '760000000000000021', [cConf]), consulta = membro(G, '760000000000000022', [cCons]);
	const [ana, beto, caio, duda, eva] = [30, 31, 32, 33, 34].map((n) => membro(G, `7600000000000000${n}`, []));
	permissoes.salvarCargosDoTipo(G.id, 'suporte', [cSup.id]);
	permissoes.salvarCargosDaFuncao(G.id, 'identificacao', [cConf.id]);
	registroCentral.carregarRegistro();
	const logs = canal(G, '760000000000000046', 'registros', 0);
	logs.permissionsFor = (x: any) => new PermissionsBitField(x?.id === BOT_ID ? PermissionsBitField.All : 0n);
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async () => (await esperar(20), await _filasVazias?.(), logs.mensagens.map((m: any) => comoJson(m)).join('\n'));

	// ---------- Configuração ----------
	let x = await cl(G, 'botao', 'cfg:inicio', dono);
	checarPainel('Configurações', x.ultimo, { emojiDoUsuario: true });
	ok(x.texto.includes('rdn:inicio') && /não conectada/.test(x.texto), 'está nas Configurações');
	x = await cl(G, 'botao', 'rdn:inicio', dono);
	checarPainel('Integração', x.ultimo, { emojiDoUsuario: true });
	ok(/INTEGRAÇÃO COM A REI DOS NITROS/.test(x.texto) && /Falta a URL da API/.test(x.texto), 'o painel diz o que falta');
	ok(!/INTEGRAÇÃO COM/.test((await cl(G, 'botao', 'rdn:inicio', sup)).texto) && /INTEGRAÇÃO COM/.test((await cl(G, 'botao', 'rdn:inicio', conf)).texto), 'só quem configura abre');
	x = await cl(G, 'botao', 'rdn:conexao', conf);
	ok(!x.modal && /Só o dono do bot/.test(x.texto), 'só o dono do bot conecta');
	const conectar = (quem: any, campos: any = {}) => cl(G, 'modal', 'rdn:m:conexao', quem, { campos: { url: API, chave: CHAVE, pagina: PAGINA, ...campos } });
	ok(/Só o dono do bot/.test((await conectar(conf)).texto) && !dados.conexao(), 'nem mandando o formulário');
	checarModal('conexão', (await cl(G, 'botao', 'rdn:conexao', dono)).modal);
	for (const url of ['http://site.exemplo.com', 'site.exemplo.com', 'https://a:b@site.exemplo.com', 'https://site.exemplo.com?x=1', 'https://localhost']) ok(/não salvei/i.test((await conectar(dono, { url })).texto) && !dados.conexao(), `endereço que não serve: ${url}`);
	ok(/não parece certa/.test((await conectar(dono, { chave: 'com espaço aqui' })).texto) && /página de conexão/.test((await conectar(dono, { pagina: 'javascript:alert(1)' })).texto), 'credencial e página tortas');
	x = await cl(G, 'botao', 'rdn:ligar', dono);
	ok(!dados.lerIntegracao().ativo && /falta a URL/i.test(x.texto), 'sem conexão não liga');
	x = await conectar(dono, { url: `${API}/` });
	ok(/Conexão salva/.test(x.texto) && /aceitou a credencial/.test(x.texto) && !x.texto.includes(CHAVE), 'conecta e testa', x.texto);
	igual(dados.conexao().url, API, 'sem a barra do fim');
	const formulario = JSON.stringify((await cl(G, 'botao', 'rdn:conexao', dono)).modal.toJSON());
	ok(!formulario.includes(CHAVE) && formulario.includes(PAGINA), 'a credencial não volta no formulário');
	ok(/cole a credencial de novo/.test((await conectar(dono, { url: 'https://outro.exemplo.com', chave: '' })).texto) && dados.conexao().url === API, 'a credencial não vai para outro endereço');
	await conectar(dono, { chave: '' });
	igual(dados.conexao().chave, CHAVE, 'vazio mantém a credencial');
	x = await cl(G, 'botao', 'rdn:ligar', dono);
	ok(dados.integracaoAqui(G.id) && !dados.integracaoAqui(G2.id), 'liga só neste servidor');
	ok(/outro servidor/.test((await cl(G2, 'botao', 'rdn:conexao', membro(G2, DONO, []))).texto), 'o outro servidor não mexe');
	checarModal('ajustes', (await cl(G, 'botao', 'rdn:ajustes', conf)).modal);
	const ajustar = (cache: string, espera: string, tentativas: string) => cl(G, 'modal', 'rdn:m:ajustes', conf, { campos: { cache, espera, tentativas } });
	ok(/não salvei/i.test((await ajustar('0', '8', '3')).texto) && /não salvei/i.test((await ajustar('5', '99', '3')).texto) && dados.lerIntegracao().cache === 5, 'ajustes fora do limite');
	await ajustar('10', '9', '2');
	igual([dados.lerIntegracao().cache, dados.lerIntegracao().espera, dados.lerIntegracao().tentativas], [10, 9, 2], 'ajustes salvos');
	checarPainel('desconectar', (await cl(G, 'botao', 'rdn:desconectar', dono)).ultimo, { emojiDoUsuario: true });
	process.env.RDN_API_KEY = 'credencial-do-env-000';
	igual([dados.conexao().chave, dados.conexao().origem], ['credencial-do-env-000', 'env'], 'o .env vale mais que o painel');
	delete process.env.RDN_API_KEY;
	igual(registroCentral.moduloDeclarado('clientes').problemas(G).length > 0, true, 'o Diagnóstico mostra o que falta');

	// ---------- Leitura ----------
	const ler = (mais: any) => api.lerPedidoDoSite({ ...ped(1001, ['A']), ...mais });
	igual([ler({ id: '' }), ler({ created_at: 'x' }), ler({ total_cents: 1.5 }), ler({ payment_status: null }), api.lerPedidoDoSite(null), ler({ id: 'a b' })], [null, null, null, null, null, null], 'pedido torto não entra');
	igual([ler({ delivery_status: 'qualquer' }), ler({ delivery_status: null }), ler({}), ler({ payment_status: 'reembolsado' }), ler({ delivery_status: 'constructor' })].map(api.situacaoDoPedido), ['pendente', 'pendente', 'entregue', 'cancelado', 'pendente'], 'só é entregue quando o site diz');
	igual(ler({ delivery_status: 'partial', items: [{ name: 'X', total_cents: 1 }] }).itens[0].entrega, 'unfulfilled', 'entrega em parte sem dizer qual: não conta como entregue');
	igual([ler({ number: '#77' }).numero, ler({ items: [] }).itens[0].nome], ['77', 'Compra no site'], 'número e pedido sem itens');

	// ---------- API ----------
	conta(ana.id, 'Ana', [ped(1001, ['NitroX 3 Meses'])]);
	chamadas.length = 0;
	const f = await api.buscarFicha(G, ana.id);
	igual([f.cliente.nome, f.pedidos.length, f.pedidos[0].numero], ['Ana', 1, '1001'], 'cadastro e pedidos');
	igual(chamadas.map((c) => c.url.pathname), [`/api/integrations/discord/customers/${ana.id}`, `/api/integrations/discord/customers/${ana.id}/orders`], 'os dois endpoints');
	ok(chamadas.every((c) => c.init.redirect === 'manual' && c.init.signal && (c.init.method ?? 'GET') === 'GET' && !c.url.href.includes(CHAVE)), 'só leitura, com limite de tempo, sem seguir redirecionamento');
	await api.buscarFicha(G, ana.id);
	igual(chamadas.length, 2, 'cache: não consulta de novo');
	await api.buscarFicha(G, ana.id, { fresco: true });
	igual(chamadas.length, 4, 'fresco: pergunta agora');
	api.esquecerClientes();
	chamadas.length = 0;
	est.demora = 15;
	await Promise.all([1, 2, 3, 4, 5].map(() => api.buscarFicha(G, ana.id)));
	igual(chamadas.length, 2, 'cinco consultas ao mesmo tempo viram uma');
	const emVoo = api.buscarFicha(G, ana.id, { fresco: true });
	await esperar(2);
	api.esquecerClientes();
	await emVoo;
	igual(api.clientesNaMemoria(), 0, 'o cache limpo no meio da consulta continua limpo');
	zerar();
	for (const id of ['123', 'abc', `${ana.id}/orders`, '../store', '1'.repeat(25)]) igual((await erroDe(() => api.buscarFicha(G, id)))?.tipo, 'config', `Discord ID que não serve: ${id}`);
	igual((await erroDe(() => api.buscarFicha(G2, ana.id)))?.tipo, 'config', 'outro servidor não consulta');
	site[beto.id] = { cliente: { discord_id: ana.id, name: 'Trocada', email: 'x@exemplo.com' }, pedidos: [] };
	igual((await erroDe(() => api.buscarFicha(G, beto.id)))?.tipo, 'resposta', 'nunca aceita o cadastro de outra pessoa');
	delete site[beto.id];
	conta(caio.id, 'Caio', [ped(1001, ['Certo']), { ...ped(1002, ['De outro']), discord_id: ana.id }, { id: 'torto' }]);
	igual((await api.buscarFicha(G, caio.id)).pedidos.map((p: any) => p.id), ['ped-1001'], 'pedidos tortos ou de outra pessoa ficam fora');
	conta(caio.id, 'Caio', Array.from({ length: 7 }, (_, n) => ped(1001 + n, [`P${n}`])));
	est.porPagina = 3;
	igual((await api.buscarFicha(G, caio.id, { fresco: true })).pedidos.length, 7, 'junta as páginas');
	zerar();
	api.esquecerClientes();
	est.falhas = 1;
	igual((await api.buscarFicha(G, ana.id)).pedidos.length, 1, 'uma queda rápida: tenta de novo');
	const falha = async (mudar: any) => {
		api.esquecerClientes();
		zerar();
		Object.assign(est, mudar);
		chamadas.length = 0;
		const e = await erroDe(() => api.buscarFicha(G, ana.id));
		const n = chamadas.length;
		zerar();
		return [e?.tipo ?? null, n];
	};
	igual(await falha({ fora: true }), ['fora', 2], 'fora do ar: tenta o combinado');
	igual(await falha({ status: 500 }), ['fora', 2], 'erro 500: tenta de novo');
	igual(await falha({ status: 401 }), ['chave', 1], 'credencial inválida: não insiste');
	igual(await falha({ status: 302 }), ['config', 1], 'redirecionamento: não segue');
	igual(await falha({ html: true }), ['config', 1], '404 em HTML é endereço errado, e não cliente sem conta');
	igual(await falha({ corpo: [] }), ['resposta', 1], 'resposta num formato estranho');
	igual(await falha({ status: 404, erro: { erro: 'rota', mensagem: 'não encontrado' } }), ['config', 1], '"rota não encontrada" é endereço errado, e não cliente sem conta');
	igual(await falha({ status: 404, erro: { error: 'route_not_found' } }), ['config', 1], 'em inglês também');
	igual((await falha({ status: 404, erro: { erro: 'cliente', mensagem: 'sem vínculo' } }))[0], null, 'e o cliente sem conta continua sem conta');
	for (const fim of ['', '/', '/api', '/api/', '/api/auth/discord/callback', '/api/integrations/discord/customers']) igual(dados.lerEndereco(`${API}${fim}`), API, `endereço colado com ${fim || 'nada'}`);
	igual([dados.lerEndereco(`${API}/loja/api/x`), dados.lerEndereco(`${API}/apitos`)], [`${API}/loja`, `${API}/apitos`], 'só o que vem de /api em diante sai');
	dados.mudarIntegracao((d: any) => void (d.url = `${API}/api/auth/discord/callback`));
	igual([dados.conexao().url, (await erroDe(() => api.buscarFicha(G, ana.id)))], [API, null], 'o endereço errado que já estava guardado se conserta sozinho');
	ok(/Conexão salva/.test((await conectar(dono, { chave: '' })).texto), 'e dá para salvar sem colar a credencial de novo');
	igual((await falha({ corpo: { linked: false } }))[0], null, 'linked: false é cliente sem conta');
	igual(await falha({ status: 429, cabecalhos: { 'retry-after': '60' } }), ['limite', 1], 'limite de consultas: não insiste');
	igual([(await erroDe(() => api.buscarFicha(G, ana.id)))?.tipo, chamadas.length], ['limite', 1], 'e espera o tempo que o site pediu');
	api.esquecerClientes();
	dados.salvarConexao({ url: 'https://interno.exemplo.com', chave: CHAVE, pagina: PAGINA }, G.id);
	igual((await erroDe(() => api.buscarFicha(G, ana.id)))?.tipo, 'config', 'endereço da rede interna não vale');
	dados.salvarConexao({ url: API, chave: CHAVE, pagina: PAGINA }, G.id);
	api.esquecerClientes();

	// ---------- Tickets ----------
	idf.mudarConfig(G.id, (c: any) => void Object.assign(c, { ativo: true }));
	const T = canal(G, '760000000000000060', 'abrir-ticket', 0);
	const q = { id: 'q1', titulo: 'O que houve', dica: '', longo: false, obrigatorio: true };
	dadosTk.mudarTickets(G.id, (d: any) => {
		d.paineis.push({ ...dadosTk.painelPadrao('pn1'), canalId: T.id, estilo: 'botoes', opcoes: [{ ...dadosTk.opcaoPadrao('Suporte'), id: 'op1', perguntas: [q], compras: true }] });
		d.config.limitePorPessoa = 20;
		d.config.espera = 0;
	});
	igual(registroCentral.moduloDeclarado('clientes').problemas(G), [], 'tudo certo: nada no Diagnóstico');
	const abertos = () => Object.values(dadosTk.verTickets(G.id).abertos) as any[];
	const etapa = (t: any) => idf.verAndamento(G.id, t.canalId)?.etapa;
	const cartao = (t: any) => G.channels.cache.get(t.canalId).mensagens.filter((m: any) => /"idt:/.test(comoJson(m))).at(-1);
	const txt = (t: any) => comoJson(cartao(t));
	const abrir = async (quem: any) => {
		const n = abertos().length;
		await cl(G, 'modal', 'tkt:form:pn1:op1', quem, { campos: { q1: 'não funciona' } });
		const t = abertos().length > n ? abertos().at(-1) : null;
		if (t) await ate(() => cartao(t));
		return t;
	};
	const no = async (t: any, tipo: any, id: string, quem: any, op: any = {}) => {
		const r = await cl(G, tipo, id, quem, { channelId: t.canalId, ...op });
		await esperar(20);
		return r;
	};
	x = await cl(G, 'botao', 'tkt:abrir:pn1:op1', ana);
	checarModal('abertura', x.modal);
	ok(!JSON.stringify(x.modal.toJSON()).includes('compra_email'), 'o formulário não pergunta o e-mail');

	// Uma compra, entregue
	let t = await abrir(ana);
	igual(etapa(t), 'escolher', 'reconhecida ao abrir');
	checarPainel('uma compra', cartao(t).p, { emojiDoUsuario: true });
	ok(/#1001/.test(txt(t)) && /NitroX 3 Meses/.test(txt(t)) && /Entregue/.test(txt(t)), 'a compra no cartão', txt(t));
	ok(!/ana@/.test(txt(t)), 'sem o e-mail no canal');
	ok(/Só quem abriu/.test((await no(t, 'lista', 'idt:escolher', beto, { values: ['0'] })).texto) && etapa(t) === 'escolher', 'outra pessoa não escolhe');
	chamadas.length = 0;
	await no(t, 'lista', 'idt:escolher', ana, { values: ['0'] });
	ok(etapa(t) === 'pedido' && chamadas.length === 2, 'ao escolher, confere de novo no site');
	checarPainel('escolhida', cartao(t).p, { emojiDoUsuario: true });
	ok(/#1001/.test(txt(t)) && /NitroX 3 Meses/.test(txt(t)) && !/idt:entregue/.test(txt(t)), 'cartão da compra, sem botão de conteúdo que o site não tem', txt(t));
	igual([idf.verAndamento(G.id, t.canalId).escolhida.pedido, idf.verAndamento(G.id, t.canalId).escolhida.numero], ['ped-1001', '1001'], 'a compra fica no ticket');
	ok(await ate(() => /nitrox-3-meses/.test(G.channels.cache.get(t.canalId).name)), 'o canal leva o nome do produto', G.channels.cache.get(t.canalId).name);
	ok(dadosTk.verTickets(G.id).abertos[t.canalId].respostas.some((r: any) => /#1001/.test(r.resposta)), 'e entra nas respostas do ticket');
	site[ana.id].pedidos[0].payment_status = 'refunded';
	await no(t, 'botao', 'idt:atualizar', ana);
	ok(txt(t).includes(idf.lerConfig(G.id).status.cancelado), 'Atualizar mostra o status de agora', txt(t));

	// Várias, com entrega pendente
	conta(beto.id, 'Beto', [ped(1005, ['Conta Netflix'], { delivery_status: 'pending', delivered_at: null, items: [item('Conta Netflix', { delivery_status: 'pending', delivered_at: null })] }), ped(1006, ['Robux', 'Gift Card']), ped(1007, ['Steam'])]);
	t = await abrir(beto);
	const lista = idf.verAndamento(G.id, t.canalId).compras;
	igual(lista.map((c: any) => [c.nome, c.situacao]), [['Conta Netflix', 'pendente'], ['Robux', 'entregue'], ['Gift Card', 'entregue'], ['Steam', 'entregue']], 'várias compras, das mais novas');
	ok(/1 item ainda não foi entregue/.test(txt(t)), 'diz o que está pendente');
	await no(t, 'lista', 'idt:escolher', beto, { values: ['2'] });
	igual(idf.verAndamento(G.id, t.canalId).escolhida.nome, 'Gift Card', 'escolhe qualquer uma');
	await no(t, 'botao', 'idt:trocar', beto);
	await no(t, 'lista', 'idt:escolher', beto, { values: ['0'] });
	ok(txt(t).includes(idf.lerConfig(G.id).status.aguardando) && /Conta Netflix/.test(txt(t)), 'pago e sem entrega: aguardando');
	igual(pedido.temConteudo((await pedido.carregarCompra(G.id, 'ped-1007', undefined, { guild: G, donoId: beto.id }))), false, 'o site não tem conteúdo para mostrar');
	igual(await pedido.carregarCompra(G.id, 'ped-1001', undefined, { guild: G, donoId: beto.id }), null, 'o pedido de outra pessoa não abre');

	// Equipe, no ticket
	x = await no(t, 'botao', 'idt:consultar', sup);
	checarPainel('consulta', x.ultimo, { emojiDoUsuario: true });
	ok(/be•••@e•••\.com/.test(x.texto) && !/beto@exemplo/.test(x.texto) && /#1006/.test(x.texto) && /Compra deste ticket/.test(x.texto), 'a equipe vê o histórico, com o e-mail escondido', x.texto);
	ok(/beto@exemplo\.com/.test((await no(t, 'botao', 'idt:consultar', dono)).texto), 'administrador vê o e-mail inteiro');
	ok(/Só a equipe/.test((await no(t, 'botao', 'idt:consultar', beto)).texto) && /Só a equipe/.test((await no(t, 'lista', 'idt:usar', beto, { values: ['ped-1006|0'] })).texto), 'o cliente não abre a consulta da equipe');
	await no(t, 'lista', 'idt:usar', sup, { values: ['ped-1006|1'] });
	igual(idf.verAndamento(G.id, t.canalId).escolhida.nome, 'Gift Card', 'a equipe escolhe pelo cliente');
	ok(/não está mais na lista/.test((await no(t, 'lista', 'idt:usar', sup, { values: ['ped-1001|0'] })).texto), 'só uma compra deste cliente');
	ok(!/ana@|Histórico/.test((await no(t, 'botao', `cli:atualizar:${ana.id}`, sup)).texto) && /Histórico/.test((await no(t, 'botao', `cli:atualizar:${beto.id}`, sup)).texto), 'quem atende só consulta o dono do ticket');
	ok(!/Histórico/.test((await no(t, 'botao', `cli:pag:${beto.id}:0`, beto)).texto), 'nem o próprio cliente pelo botão da equipe');

	// Sem conta ligada
	t = await abrir(duda);
	igual(etapa(t), 'conectar', 'sem conta: convida a conectar');
	checarPainel('conectar', cartao(t).p, { emojiDoUsuario: true });
	ok(/CONECTE SUA CONTA RDN/.test(txt(t)) && txt(t).includes(PAGINA) && /Conectar Discord/.test(txt(t)), 'botão com a página oficial', txt(t));
	for (const m of [ana, sup]) ok(/informa a conta/.test((await no(t, 'botao', 'idt:conectei', m)).texto), 'ninguém, nem a equipe, diz que conectou pelo cliente');
	ok(!/ainda não achei/i.test(txt(t)), 'e nada muda no cartão');
	await no(t, 'botao', 'idt:conectei', duda);
	ok(etapa(t) === 'conectar' && /ainda não achei/i.test(txt(t)), 'ainda sem conta');
	conta(duda.id, 'Duda', [ped(1010, ['Spotify'])]);
	await no(t, 'botao', 'idt:conectei', duda);
	ok(etapa(t) === 'escolher' && /Spotify/.test(txt(t)), 'conectou: as compras aparecem na hora, sem esperar o cache');
	ok(/não está ligado/.test((await cl(G, 'comando', 'cliente', dono, { commandName: 'cliente', opcoes: { sub: 'consultar', id: eva.id } })).texto), '/cliente consultar de quem não conectou');
	conta(eva.id, 'Eva', []);
	api.esquecerClientes();
	t = await abrir(eva);
	ok(etapa(t) === 'fora' && /não achei compras/i.test(txt(t)), 'conta sem compras');

	// API com problema: o ticket abre de qualquer jeito
	for (const m of [ana, beto]) await api.buscarFicha(G, m.id);
	est.fora = true;
	t = await abrir(ana);
	ok(t && etapa(t) === 'escolher' && /última consulta/.test(txt(t)) === false, 'com o cache valendo, nem percebe');
	const relogio = Date.now;
	Date.now = () => relogio() + 11 * 60_000;
	t = await abrir(beto);
	ok(t && etapa(t) === 'escolher' && /última consulta/.test(txt(t)), 'API fora: usa a última consulta e avisa', t && txt(t));
	x = await no(t, 'lista', 'idt:escolher', beto, { values: ['0'] });
	ok(etapa(t) === 'escolher' && !idf.verAndamento(G.id, t.canalId).escolhida, 'mas não afirma um status que não conferiu', x.texto);
	Date.now = relogio;
	api.esquecerClientes();
	t = await abrir(ana);
	ok(t && etapa(t) === 'conectar' && /não consegui consultar/i.test(txt(t)), 'API fora e nada guardado: o ticket abre');
	await cl(G, 'lista', 'rdn:semapi', conf, { values: ['equipe'] });
	api.esquecerClientes();
	t = await abrir(ana);
	ok(t && etapa(t) === 'fora', 'ou segue direto com a equipe');
	await cl(G, 'lista', 'rdn:semapi', conf, { values: ['email'] });
	zerar();
	est.status = 401;
	api.esquecerClientes();
	t = await abrir(ana);
	ok(t && etapa(t) === 'conectar', 'credencial inválida: o ticket abre');
	ok(/recusou a credencial/.test((await cl(G, 'botao', 'rdn:inicio', dono)).texto) && /API/.test(registroCentral.moduloDeclarado('clientes').problemas(G).join()), 'e o painel e o Diagnóstico mostram');
	zerar();
	igual(await erroDe(() => api.buscarFicha(G, ana.id)), null, 'voltou');
	igual(api.falhaDoSite(), null, 'a falha some quando volta');

	// Dois ao mesmo tempo
	api.esquecerClientes();
	chamadas.length = 0;
	est.demora = 10;
	const antes = abertos().length;
	await Promise.all([ana, beto, duda].map((m) => cl(G, 'modal', 'tkt:form:pn1:op1', m, { campos: { q1: 'x' } })));
	ok(await ate(() => abertos().length === antes + 3 && abertos().slice(-3).every((y) => cartao(y))), 'três tickets ao mesmo tempo');
	igual(abertos().slice(-3).map((y) => idf.verAndamento(G.id, y.canalId).compras[0].nome).sort(), ['Conta Netflix', 'NitroX 3 Meses', 'Spotify'], 'cada um com as compras do seu dono');
	zerar();

	// ---------- Com a loja (Ereemby) conectada junto ----------
	process.env.EREEMBY_API_KEY = 'chave-de-mentira-da-loja';
	const naEreemby = (id: string, nome: string, entregue: boolean) => ({ id, created_at: ha(5), paid_at: ha(5), payment_status: 'paid', fulfillment_status: entregue ? 'fulfilled' : 'unfulfilled', amount_total: 1500, customer: { email: 'fulano@exemplo.com' }, line_items: [{ id: 'li_9', name: nome, unit_amount: 1500, quantity: 1, deliveries: entregue ? [{ id: 'd1', content: 'conteudo-secreto', created_at: ha(4) }] : [] }] });
	loja.pedidos.push(naEreemby('ord_abc1', 'Conta Max', true));
	conta(duda.id, 'Duda', [ped(1020, ['Conta Max'], { id: 'ord_abc1' }), ped(1021, ['Só no site'], { id: 'ord_abc2' })]);
	const de = (nome?: string) => ({ guild: G, donoId: duda.id, nome });
	let s = await pedido.carregarCompra(G.id, 'ord_abc1', 'it-Conta Max', de('Conta Max'));
	igual([s.fonte, s.item.id, pedido.temConteudo(s)], ['loja', 'li_9', true], 'o pedido que a loja conhece vem dela, com o item certo');
	s = await pedido.carregarCompra(G.id, 'ord_abc2', 'it-Só no site', de('Só no site'));
	igual([s.fonte, s.numero, pedido.temConteudo(s)], ['site', '1021', false], 'o que ela não conhece vem do site');
	loja.fora = true;
	igual((await pedido.carregarCompra(G.id, 'ord_abc1', 'it-Conta Max', de('Conta Max'))).fonte, 'site', 'com a loja fora, o site responde');
	est.fora = true;
	ok(/loja|Ereemby|site/i.test((await erroDe(() => pedido.carregarCompra(G.id, 'ord_abc1', undefined, de())))?.message ?? ''), 'com os dois fora, conta a falha');
	loja.fora = false;
	zerar();
	naLoja.length = 0;
	await pedido.carregarCompra(G.id, 'ped-1005', undefined, { guild: G, donoId: beto.id });
	igual(naLoja, [], 'um número que não é da loja nem vai para ela');
	api.esquecerClientes();
	t = await abrir(duda);
	await no(t, 'lista', 'idt:escolher', duda, { values: ['0'] });
	ok(/#1020/.test(txt(t)) && /idt:entregue/.test(txt(t)) && !/conteudo-secreto/.test(txt(t)), 'cartão com o número do site e o botão do produto entregue da loja', txt(t));
	ok(/conteudo-secreto/.test((await no(t, 'botao', 'idt:entregue', dono)).texto) && !/conteudo-secreto/.test((await no(t, 'botao', 'idt:entregue', sup)).texto), 'o conteúdo só para administradores');
	// Robux em pacotes: a loja vendeu 1× 100 e 2× 20, e o site mostra um item só, "140 Robux"
	const pacotes: any = { ...naEreemby('ord_abc3', '100 Robux', false), amount_total: 644, line_items: [{ id: 'li_1', name: '100 Robux', unit_amount: 460, quantity: 1, deliveries: [] }, { id: 'li_2', name: '20 Robux', unit_amount: 92, quantity: 2, deliveries: [] }] };
	loja.pedidos.push(pacotes);
	conta(duda.id, 'Duda', [ped(1022, ['140 Robux'], { id: 'ord_abc3' })]);
	api.esquecerClientes();
	t = await abrir(duda);
	x = await no(t, 'lista', 'idt:escolher', duda, { values: ['0'] });
	ok(!/não existe mais/.test(x.texto) && /140 Robux/.test(x.texto) && /140 Robux/.test(txt(t)) && idf.verAndamento(G.id, t.canalId).escolhida?.pedido === 'ord_abc3', 'a compra em pacotes abre, com o nome que o site mostra', x.texto);
	ok(/140 Robux/.test((await no(t, 'botao', 'idt:atualizar', duda), txt(t))), 'e Atualizar continua achando');
	pacotes.payment_status = 'refunded';
	const juntos = () => pedido.carregarCompra(G.id, 'ord_abc3', 'it-140 Robux', de('140 Robux'));
	s = await juntos();
	igual([s.fonte, s.compra.itens.length, s.status], ['site', 1, 'cancelado'], 'vale o pagamento que a loja registrou');
	api.esquecerClientes();
	est.fora = true;
	ok(await erroDe(juntos), 'com o site fora, conta a falha em vez de dizer que o pedido não existe');
	zerar();
	conta(duda.id, 'Duda', []);
	api.esquecerClientes();
	igual(await juntos(), null, 'e, se o site não tem mais o pedido, aí sim ele não existe');
	delete site[caio.id];
	api.esquecerClientes();
	idf.cadastrarEmail(G.id, caio.id, 'fulano@exemplo.com');
	t = await abrir(caio);
	ok(etapa(t) === 'escolher' && /Conta Max/.test(txt(t)), 'sem conta ligada, mas com o e-mail já confirmado: segue como antes', txt(t));
	est.fora = true;
	api.esquecerClientes();
	t = await abrir(caio);
	ok(etapa(t) === 'escolher', 'e também com a API do site fora');
	zerar();
	delete process.env.EREEMBY_API_KEY;

	// ---------- /cliente ----------
	idf.mudarConfig(G.id, (c: any) => void (c.cargos = [cCons.id]));
	x = await cl(G, 'comando', 'cliente', consulta, { commandName: 'cliente', opcoes: { sub: 'consultar', id: beto.id } });
	checarPainel('/cliente', x.ultimo, { emojiDoUsuario: true });
	ok(/Histórico/.test(x.texto) && !/idt:usar/.test(x.texto), 'cargo escolhido consulta pelo ID');
	for (const m of [sup, ana]) ok(!/Histórico/.test((await cl(G, 'comando', 'cliente', m, { commandName: 'cliente', opcoes: { sub: 'consultar', id: beto.id } })).texto), 'os outros não');
	ok(/não parece certo/.test((await cl(G, 'comando', 'cliente', dono, { commandName: 'cliente', opcoes: { sub: 'consultar', id: '12345678901234567x' } })).texto) && /escolha a pessoa/i.test((await cl(G, 'comando', 'cliente', dono, { commandName: 'cliente', opcoes: { sub: 'consultar' } })).texto), 'ID torto e vazio');
	conta(caio.id, 'Caio', Array.from({ length: 14 }, (_, n) => ped(1001 + n, [`P${n}`])));
	api.esquecerClientes();
	x = await cl(G, 'comando', 'cliente', dono, { commandName: 'cliente', opcoes: { sub: 'consultar', id: caio.id } });
	ok(/1 de 3/.test(x.texto) && x.texto.includes(`cli:pag:${caio.id}:1`), 'histórico em páginas');
	x = await cl(G, 'botao', `cli:pag:${caio.id}:2`, dono);
	ok(/3 de 3/.test(x.texto) && /#1014/.test(x.texto), 'última página');

	// ---------- Registros ----------
	const tudo = await registrado();
	for (const nome of ['Cliente identificado', 'Cliente sem vinculação', 'Cliente consultado pela equipe', 'Falha na API', 'Erro de autenticação', 'Falha de sincronização', 'Conexão e ajustes', 'A API do site voltou']) ok(tudo.includes(nome), `registro: ${nome}`);
	ok(!tudo.includes('Comunicação com a API'), 'cada consulta só entra se ligarem');
	ok(!tudo.includes(CHAVE) && !tudo.includes('conteudo-secreto') && !/@exemplo\.com/.test(tudo), 'os registros nunca têm a credencial nem o e-mail');
	await banco.salvarPendencias?.();
	const disco = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	ok(!disco.includes(CHAVE) && !/@exemplo\.com/.test(disco), 'nem o disco');

	// ---------- Desligar ----------
	await cl(G, 'botao', 'rdn:desconectarsim', dono);
	ok(!dados.conexao() && !dados.integracaoAqui(G.id) && painelRdn.resumoDaIntegracao(G.id) === 'não conectada', 'desconecta');
	ok(/desligada/.test((await cl(G, 'comando', 'cliente', dono, { commandName: 'cliente', opcoes: { sub: 'consultar', id: beto.id } })).texto), '/cliente avisa que está desligada');
}, { errosEsperados: /./ });
