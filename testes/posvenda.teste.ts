/* Sistema de Entregas e Sistema de Feedback: da compra paga à DM, aos lembretes e à avaliação, contra uma loja, um site e um Discord de mentira. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, Collection, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, ate, banco, canal, cargo, checarModal, checarPainel, clicar, client, comoJson, conferir, criarServidor, dms, erroDoDiscord, esperar, foraDoAr, idsDe, igual, membro, novoId, ok, usuario, usuarios } from './apoio/discord';

Object.assign(process.env, { EREEMBY_API_KEY: 'chave-de-teste', KIRO_API_URL: 'https://kiro.exemplo.workers.dev', KIRO_API_SEGREDO: 'k'.repeat(40), LOJA_URL: 'https://pedidos.exemplo.workers.dev', BOT_SEGREDO: 's'.repeat(40) });
for (const v of ['RDN_API_URL', 'RDN_API_KEY', 'LOJA_SEGREDO']) delete process.env[v];

let desvio = 0;
const relogioDeVerdade = Date.now;
Date.now = () => relogioDeVerdade() + desvio;
const MINUTO = 60_000, HORA = 60 * MINUTO, DIA = 24 * HORA;
const andar = (ms: number) => void (desvio += ms);
const iso = (ms = Date.now()) => new Date(ms).toISOString();

const dados = require(`${SRC}/posvenda/dados`);
const entregas = require(`${SRC}/posvenda/entregas`);
const rodada = require(`${SRC}/posvenda/rodada`);
const siteDoBot = require(`${SRC}/posvenda/site`);
const { formatoDe, linkDaEntrega } = require(`${SRC}/posvenda/formatos`);
const pedidosDoSite = require(`${SRC}/pedidos/dados`);
const permissoes = require(`${SRC}/permissoes`);
const dadosTk = require(`${SRC}/tickets/dados`);
const integracao = require(`${SRC}/clientes/dados`);
const apiDoSiteRdn = require(`${SRC}/clientes/api`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
entregas.ritmo.pausa = 0;
Object.assign(apiDoSiteRdn.ritmo, { entreTentativas: 1, maiorEspera: 2, depoisDeCair: 0, repetida: 0 });
require(`${SRC}/util/baixar`)._paraTestar({ procurar: async () => [{ address: '203.0.113.9', family: 4 }] });

// ---------- O mundo de mentira ----------

const LOJA = 'https://loja.exemplo.com';
const loja = { fora: false, pedidos: new Map<string, any>(), leituras: 0 };
const kiro = { fora: false, fila: [] as any[], leituras: 0 };
/** `rota`: o site já tem as rotas do depois da compra? */
const site = { rota: true, fora: false, sabe: {} as Record<string, any>, resultados: [] as any[], semAssinatura: 0, perguntas: 0 };
const rdn: Record<string, string[]> = {};
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
let assinar: any;
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (url.hostname === 'api.ereemby.app') {
		if (loja.fora) throw foraDoAr();
		const p = url.pathname.replace('/api/v2', '');
		if (p === '/orders') {
			loja.leituras++;
			const depois = url.searchParams.get('updated_after');
			const status = (url.searchParams.get('payment_status') ?? '').split(',');
			const itens = [...loja.pedidos.values()].filter((o) => status.includes(o.payment_status) && (!depois || o.updated_at > depois)).sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1));
			const de = Number(url.searchParams.get('cursor') ?? 0), n = 3;
			// Páginas pequenas: a leitura precisa seguir o cursor
			return json({ items: itens.slice(de, de + n), next_cursor: de + n < itens.length ? String(de + n) : null });
		}
		const um = /^\/orders\/([^/]+)$/.exec(p);
		if (um) return loja.pedidos.has(um[1]) ? json(loja.pedidos.get(um[1])) : json({ detail: 'x' }, 404);
		if (p === '/shop' || p === '/store') return json({ id: 'loja_1', name: 'Rei Dos Nitros', url: LOJA, icon: `${LOJA}/icone.png`, banner_url: null });
		if (p.includes('categories')) return json({ items: [{ id: 'cat_contas', name: 'Contas', parent_id: null }], next_cursor: null });
		if (p.includes('products')) return json({ items: [{ id: 'prod_nitro', name: 'Nitro Gaming', active: true, url: `${LOJA}/products/nitro`, category_id: null, has_variants: false, unit_amount: 1000, images: [], currency: 'BRL' }], next_cursor: null });
		return json({ items: [], next_cursor: null });
	}
	if (url.hostname === 'kiro.exemplo.workers.dev') {
		kiro.leituras++;
		if (kiro.fora) throw foraDoAr();
		const ultimo_seq = kiro.fila.at(-1)?.seq ?? 0;
		if (url.searchParams.has('ultimas')) return json({ itens: kiro.fila.slice(-1), ultimo_seq });
		return json({ itens: kiro.fila.filter((x) => x.seq > Number(url.searchParams.get('depois'))).slice(0, Number(url.searchParams.get('limite'))), ultimo_seq });
	}
	if (url.hostname === 'pedidos.exemplo.workers.dev') {
		if (!url.pathname.startsWith('/v1/bot/posvenda/')) return json({ eventos: [], pedidos: [] });
		if (site.fora) throw foraDoAr();
		if (!site.rota) return json({ erro: 'nao_encontrado' }, 404);
		const h = init.headers;
		if (h['webhook-signature'] !== assinar('s'.repeat(40), h['webhook-id'], h['webhook-timestamp'], `POST ${url.pathname}\n${init.body}`)) return site.semAssinatura++, json({ erro: 'assinatura' }, 401);
		const corpo = JSON.parse(init.body);
		if (url.pathname.endsWith('/resultado')) return site.resultados.push(...corpo.resultados), json({ ok: true });
		site.perguntas++;
		return json({ pedidos: corpo.pedidos.filter((id: string) => site.sabe[id]).map((id: string) => ({ id, ...site.sabe[id] })) });
	}
	if (url.hostname === 'site.exemplo.com') {
		const m = /customers\/(\d+)(\/orders)?$/.exec(url.pathname);
		const lista = m && rdn[m[1]];
		if (!lista) return json({ error: 'not_found' }, 404);
		return m![2] ? json({ orders: lista.map((id) => ({ id, number: id, created_at: iso(), payment_status: 'paid', delivery_status: 'delivered', total_cents: 1, items: [] })), next_cursor: null }) : json({ customer: { discord_id: m![1], name: 'x', email: 'x@exemplo.com', connected_at: iso() } });
	}
	return new Response('', { status: 404 });
}) as any;

let n = 0;
/** Uma compra na loja. `conteudo`: o que foi entregue (null = ainda não). */
function comprar(pessoa: string | null, conteudo: string | null, mais: any = {}) {
	const id = `ord_T${String(++n).padStart(4, '0')}`;
	const { itens, ...resto } = mais;
	loja.pedidos.set(id, {
		id, payment_status: 'paid', fulfillment_status: conteudo ? 'fulfilled' : 'unfulfilled', paid_at: iso(), created_at: iso(), updated_at: iso(), amount_total: 1990,
		customer: { discord_id: pessoa, email: 'cliente@exemplo.com' },
		line_items: itens ?? [{ id: 'li_1', product_id: 'prod_nitro', name: 'Nitro Gaming', quantity: 1, unit_amount: 1990, deliveries: conteudo ? [{ id: 'dlv_1', content: conteudo, created_at: iso() }] : [] }],
		...resto,
	});
	return id;
}
const naLoja = (id: string, mudar: any) => Object.assign(loja.pedidos.get(id), { updated_at: iso() }, mudar);
const entregarNaLoja = (id: string, conteudo: string) => naLoja(id, { fulfillment_status: 'fulfilled', line_items: loja.pedidos.get(id).line_items.map((l: any) => ({ ...l, deliveries: [{ id: 'dlv_1', content: conteudo, created_at: iso() }] })) });
const avaliar = (pedido: string) => kiro.fila.push({ seq: (kiro.fila.at(-1)?.seq ?? 0) + 1, id: `av_${kiro.fila.length}`, nota: 5, criada_em: iso(), aprovada: false, pedido_id: pedido });

/** Um cliente com a DM de verdade: guarda o que chegou, para o bot poder procurar. */
const est = { fechada: new Set<string>(), some: new Set<string>(), foraAntes: new Set<string>(), foraDepois: new Set<string>() };
function cliente(nome: string) {
	const id = novoId();
	const chegou: any[] = [];
	const u = usuario(id, nome, {
		chegou,
		send: async (p: any) => {
			if (est.fechada.has(id)) throw erroDoDiscord(50007, 403);
			if (est.foraAntes.has(id)) throw foraDoAr();
			const m = { id: novoId(), author: { id: BOT_ID }, createdTimestamp: Date.now(), components: p.components, p };
			chegou.unshift(m);
			dms.push({ para: id, p });
			// O Discord entregou, mas a resposta não chegou
			if (est.foraDepois.delete(id)) throw foraDoAr();
			return m;
		},
		createDM: async () => ({ messages: { fetch: async () => new Collection(chegou.map((m) => [m.id, m])) } }),
	});
	return u;
}
client.users.fetch = async (id: string) => {
	if (est.some.has(id) || !usuarios.has(id)) throw erroDoDiscord(10013, 404);
	return usuarios.get(id);
};
const rodar = () => rodada.rodadaDaPosVenda(client);
const registroDe = (id: string) => dados.verPedido(id);
const textoDe = (m: any) => comoJson(m.p);
const entregues = (u: any) => u.chegou.filter((m: any) => /PEDIDO ENTREGUE/.test(textoDe(m)));
const pedidas = (u: any) => u.chegou.filter((m: any) => /AVALIAÇÃO É IMPORTANTE/.test(textoDe(m)));

const cl = async (...a: any[]) => {
	const r = await (clicar as any)(...a);
	r.texto = [r.texto, ...[...r.respostas, ...r.followUps, ...r.edicoes].map((p: any) => (typeof p?.content === 'string' ? p.content : comoJson(p)))].join('\n');
	return r;
};

conferir('entregas por DM e pedidos de avaliação', async () => {
	({ assinar } = await import(`file://${SRC}/pedidos/rdn-loja.mjs`));
	const G = criarServidor('770000000000000001', 'Rei dos Nitros', DONO);
	const G2 = criarServidor('770000000000000002', 'Outro', DONO);
	const cConf = cargo(G, novoId(), 'Depois da compra', 3, 0n), cSup = cargo(G, novoId(), 'Suporte', 3, 0n);
	const dono = membro(G, DONO, []), conf = membro(G, novoId(), [cConf]), sup = membro(G, novoId(), [cSup]);
	permissoes.salvarCargosDoTipo(G.id, 'suporte', [cSup.id]);
	permissoes.salvarCargosDaFuncao(G.id, 'posvenda', [cConf.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const todoMundo = (id: string, nome: string) => {
		const c = canal(G, id, nome, ChannelType.GuildText);
		c.permissionsFor = (x: any) => new PermissionsBitField(x?.id === BOT_ID ? PermissionsBitField.All : 0n);
		return c;
	};
	const logs = todoMundo(novoId(), 'registros'), geral = todoMundo(novoId(), 'geral');
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m)).join('\n'));

	// ---------- Formatos ----------
	const f = (nome: string, conteudos: string[], categoria: string | null = null, escolhidos = {}) => formatoDe({ produtoId: 'p1', nome, categoria, conteudos }, escolhidos);
	igual([f('Gift Card Steam', ['ABCD-1234-EFGH']), f('Spotify Premium', ['joao@exemplo.com:senha123']), f('Conta Valorant', ['dados no chat']), f('Nitro mensal', ['https://discord.gift/abc123']), f('Pack de texturas', ['https://arquivos.exemplo.com/pack.zip']), f('Netflix mensal', ['Ativado na sua conta']), f('Produto', ['obrigado'])], ['codigo', 'conta', 'conta', 'assinatura', 'arquivo', 'assinatura', 'outro'], 'reconhece cada formato');
	igual([f('Item 7', ['x'], 'Contas'), f('Gift Card', ['ABCD-1234-EFGH'], null, { p1: 'assinatura' }), f('Gift Card', ['ABCD-1234-EFGH'], null, { p1: 'constructor' })], ['conta', 'assinatura', 'codigo'], 'a categoria ajuda, a escolha da equipe manda, um formato que não existe não vale');
	igual([linkDaEntrega(' https://a.exemplo.com/x '), linkDaEntrega('http://a.exemplo.com'), linkDaEntrega('https://u:s@a.exemplo.com'), linkDaEntrega('javascript:alert(1)'), linkDaEntrega('veja https://a.exemplo.com')], ['https://a.exemplo.com/x', null, null, null, null], 'só link https sem credencial vira botão');

	// ---------- Painel, permissão e ligar ----------
	let x = await cl(G, 'botao', 'pve:inicio', conf);
	checarPainel('Sistema de Entregas', x.ultimo, { emojiDoUsuario: true });
	ok(/SISTEMA DE ENTREGAS/.test(x.texto) && /desligadas/.test(x.texto), 'a tela das entregas abre para a função');
	checarPainel('Sistema de Feedback', (await cl(G, 'botao', 'pvf:inicio', conf)).ultimo, { emojiDoUsuario: true });
	for (const id of ['pve:inicio', 'pve:ligar:sim', 'pvf:inicio', 'pvf:ligar:sim', 'pve:lista:falhas:0']) ok(!/SISTEMA DE|Entregas ·/.test((await cl(G, 'botao', id, sup)).texto), `${id}: o suporte não usa`);
	ok(!dados.lerEntregas(G.id).ativo && !dados.lerFeedback(G.id).ativo, 'e nada ligou');
	const antiga = cliente('Antigo');
	const velha = comprar(antiga.id, 'VELHO-1234-ABCD');
	await rodar();
	igual([loja.leituras, dms.length], [0, 0], 'desligado: não lê a loja nem manda nada');
	andar(HORA);
	x = await cl(G, 'botao', 'pve:ligar', conf);
	checarPainel('Ligar entregas', x.ultimo, { emojiDoUsuario: true });
	ok(/compras antigas não são enviadas/.test(x.texto) && !dados.lerEntregas(G.id).ativo, 'ligar pede confirmação');
	await cl(G, 'botao', 'pve:ligar:sim', conf);
	x = await cl(G, 'botao', 'pvf:ligar', conf);
	checarPainel('Ligar feedback', x.ultimo, { emojiDoUsuario: true });
	await cl(G, 'botao', 'pvf:ligar:sim', conf);
	ok(dados.lerEntregas(G.id).ativo && dados.lerFeedback(G.id).ativo, 'ligou os dois');
	x = await cl(G2, 'botao', 'pve:ligar:sim', membro(G2, DONO, []));
	ok(/no outro servidor/.test(x.texto) && !dados.lerEntregas(G2.id).ativo, 'dois servidores não entregam a mesma compra');
	await rodar();

	// ---------- Compra aprovada → entrega → DM ----------
	pedidosDoSite.receberNesteServidor(G.id);
	const ana = cliente('Ana');
	membro(G, ana.id, []);
	const p1 = comprar(ana.id, null);
	await rodar();
	igual([registroDe(p1)?.entrega.estado, ana.chegou.length], ['esperando', 0], 'paga, mas a loja ainda não entregou: espera');
	const CODIGO = 'NITRO-7777-SEGREDO';
	andar(5 * MINUTO);
	// A compra antiga muda na loja depois de ligar: continua de fora
	naLoja(velha, {});
	entregarNaLoja(p1, CODIGO);
	await rodar();
	igual([entregues(ana).length, registroDe(p1).entrega.estado, antiga.chegou.length], [1, 'enviada', 0], 'entregue na loja: vai para a DM; a compra antiga não');
	const dm = entregues(ana)[0];
	checarPainel('DM da entrega', dm.p, { emojiDoUsuario: true });
	const t = textoDe(dm);
	ok(['👑 REI DOS NITROS | PEDIDO ENTREGUE', 'Olá, Ana! Sua compra foi processada', 'INFORMAÇÕES DO PEDIDO', 'Nitro Gaming', p1, '🎁 SEU PRODUTO', CODIGO, 'Copie o código', 'Agradecemos por escolher a Rei Dos Nitros!'].every((s) => t.includes(s)), 'a mensagem segue o modelo', t);
	ok(/⭐ Avaliar produto/.test(t) && t.includes(`${LOJA}/account/my_purchases?pedido=${p1}`) && idsDe(dm.p).includes(`pvdm:pedido:${p1}`) && !t.includes('pvdm:ticket'), 'os botões levam o pedido; sem assunto de ticket, o de atendimento não aparece');
	const r1 = site.resultados.find((r) => r.tipo === 'entrega');
	igual([r1?.pedido, r1?.discord_id, r1?.mensagem_id, r1?.status, Math.abs(Date.parse(r1?.em) - Date.now()) < MINUTO, site.semAssinatura], [p1, ana.id, dm.id, 'entregue', true, 0], 'o site recebe a confirmação assinada');
	ok(!JSON.stringify(site.resultados).includes(CODIGO), 'sem o conteúdo');

	// ---------- Feedback: a primeira, os lembretes e a avaliação ----------
	igual([pedidas(ana).length, registroDe(p1).feedback.status, registroDe(p1).feedback.enviados], [1, 'pendente', 1], 'o primeiro pedido de avaliação sai depois da entrega');
	ok(ana.chegou.indexOf(pedidas(ana)[0]) < ana.chegou.indexOf(dm), 'nesta ordem');
	const af = pedidas(ana)[0];
	checarPainel('DM do feedback', af.p, { emojiDoUsuario: true });
	ok(/⭐ AVALIAR PRODUTO/.test(textoDe(af)) && textoDe(af).includes(`my_purchases?pedido=${p1}`) && !textoDe(af).includes('pvdm:parar'), 'o botão leva para a compra');
	const c1 = registroDe(p1).feedback;
	ok(c1.primeiroEm && c1.ultimoEm === c1.primeiroEm && c1.proximoEm === c1.ultimoEm + 5 * HORA, 'guarda o primeiro, o último e o próximo');
	await rodar();
	andar(5 * HORA - MINUTO);
	await rodar();
	igual(pedidas(ana).length, 1, 'antes das 5 horas, nada');
	andar(2 * MINUTO);
	await rodar();
	await rodar();
	igual([pedidas(ana).length, registroDe(p1).feedback.enviados], [2, 2], 'depois de 5 horas, um lembrete só');
	andar(30 * HORA);
	await rodar();
	await rodar();
	igual(pedidas(ana).length, 3, 'o bot parado por muito tempo não acumula lembretes');
	avaliar(p1);
	andar(6 * HORA);
	await rodar();
	igual([pedidas(ana).length, registroDe(p1).feedback.status, registroDe(p1).feedback.proximoEm], [3, 'concluido', null], 'avaliou: para na hora');
	andar(3 * DIA);
	await rodar();
	igual([ana.chegou.length, entregues(ana).length], [4, 1], 'e nada mais sai');
	ok(site.resultados.some((r) => r.tipo === 'feedback' && r.pedido === p1 && r.status === 'concluido'), 'o site fica sabendo do fim');

	// Avaliou antes da primeira mensagem, com o ID sem o "ord_"
	const bia = cliente('Bia');
	const p2 = comprar(bia.id, null);
	await rodar();
	avaliar(p2.replace('ord_', ''));
	loja.pedidos.set(p2.replace('ord_', ''), undefined);
	loja.pedidos.delete(p2.replace('ord_', ''));
	andar(5 * MINUTO);
	entregarNaLoja(p2, 'BIAA-1111-2222');
	await rodar();
	igual([entregues(bia).length, pedidas(bia).length, registroDe(p2).feedback?.status], [1, 0, 'concluido'], 'quem já avaliou não recebe nem a primeira');

	// O site diz que avaliou, sem o aviso da loja
	const caio = cliente('Caio');
	const p3 = comprar(caio.id, 'CAIO-1111-2222');
	await rodar();
	site.sabe[p3] = { discord_id: caio.id, liberado: true, avaliado: true };
	andar(6 * HORA);
	await rodar();
	igual([pedidas(caio).length, registroDe(p3).feedback.status], [1, 'concluido'], 'a resposta do site também para');

	// As duas respostas mudam entre uma conferência e o lembrete
	const cadu = cliente('Cadu'), cida = cliente('Cida');
	const p3b = comprar(cadu.id, 'CADU-1111-2222'), p3c = comprar(cida.id, 'CIDA-1111-2222');
	await rodar();
	andar(5 * HORA - 5 * MINUTO);
	// Uma compra mais nova leva a leitura da loja adiante
	comprar(null, null);
	await rodar();
	site.sabe[p3b] = { avaliado: true };
	loja.pedidos.get(p3c).payment_status = 'refunded';
	andar(6 * MINUTO);
	await rodar();
	igual([pedidas(cadu).length, registroDe(p3b).feedback.status, pedidas(cida).length, registroDe(p3c).feedback.status], [1, 'concluido', 1, 'cancelado'], 'antes de cada lembrete, pergunto de novo ao site e à loja');

	// ---------- Avaliações fora do ar ----------
	const davi = cliente('Davi');
	const p4 = comprar(davi.id, 'DAVI-1111-2222');
	await rodar();
	kiro.fora = true;
	andar(6 * HORA);
	for (let k = 0; k < 3; k++) await rodar();
	igual(pedidas(davi).length, 1, 'sem saber se avaliou, não manda lembrete');
	ok(rodada.falhaDaPosVenda('avaliacoes'), 'e o painel mostra o problema');
	ok(/O envio dos pedidos de avaliação está com problema/.test(await registrado()), 'com um registro na terceira falha');
	avaliar(p4);
	kiro.fora = false;
	await rodar();
	igual([pedidas(davi).length, registroDe(p4).feedback.status, rodada.falhaDaPosVenda('avaliacoes')], [1, 'concluido', null], 'voltou: vê a avaliação antes de mandar');

	// ---------- A loja e o site fora do ar ----------
	const eva = cliente('Eva');
	loja.fora = true;
	const p5 = comprar(eva.id, 'EVAA-1111-2222');
	await rodar();
	igual([eva.chegou.length, !!rodada.falhaDaPosVenda('loja')], [0, true], 'loja fora: espera');
	loja.fora = false;
	site.fora = true;
	await rodar();
	igual(eva.chegou.length, 0, 'site fora: sem a liberação dele, não manda');
	site.fora = false;
	andar(3 * MINUTO);
	await rodar();
	igual([entregues(eva).length, registroDe(p5).entrega.estado], [1, 'enviada'], 'voltaram: entrega uma vez');

	// ---------- Entrega manual: o site segura ----------
	const fabi = cliente('Fabi');
	const p6 = comprar(fabi.id, 'FABI-1111-2222');
	site.sabe[p6] = { discord_id: fabi.id, liberado: false, avaliado: false };
	await rodar();
	igual([fabi.chegou.length, registroDe(p6).entrega.estado, registroDe(p6).entrega.motivo], [0, 'esperando', 'o site ainda não liberou esta entrega'], 'não liberado: não manda');
	site.sabe[p6].liberado = true;
	andar(5 * MINUTO);
	await rodar();
	igual(entregues(fabi).length, 1, 'liberou: manda');

	est.foraAntes.add(fabi.id);
	const p6b = comprar(fabi.id, 'FABI-3333-4444');
	await rodar();
	est.foraAntes.delete(fabi.id);
	site.sabe[p6b] = { discord_id: fabi.id, liberado: false };
	andar(5 * MINUTO);
	await rodar();
	igual([entregues(fabi).length, registroDe(p6b).entrega.estado], [1, 'esperando'], 'o site segurou depois de entrar na fila: confiro na hora de mandar');

	// ---------- Sem Discord e Discord errado ----------
	const gabi = cliente('Gabi'), hugo = cliente('Hugo');
	const p7 = comprar(null, 'GABI-SEGR-2222');
	await rodar();
	igual([registroDe(p7).entrega.estado, registroDe(p7).pessoa], ['sem_vinculo', null], 'sem Discord ligado: não manda para ninguém');
	ok(/Cliente sem Discord ligado/.test(await registrado()), 'a equipe é avisada');
	naLoja(p7, { customer: { discord_id: gabi.id } });
	andar(2 * HORA);
	await rodar();
	igual([entregues(gabi).length, registroDe(p7).entrega.estado], [1, 'enviada'], 'ligou o Discord: recebe');
	const p8 = comprar(gabi.id, 'HUGO-SEGR-2222');
	site.sabe[p8] = { discord_id: hugo.id, liberado: true };
	await rodar();
	igual([gabi.chegou.filter((m: any) => textoDe(m).includes(p8)).length, hugo.chegou.length, registroDe(p8).entrega.estado], [0, 0, 'sem_vinculo'], 'a loja e o site discordam: ninguém recebe');
	const p8b = comprar('123', 'TORT-SEGR-2222');
	await rodar();
	igual(registroDe(p8b).entrega.estado, 'sem_vinculo', 'um ID torto não vale');

	// Com a integração do site ligada, o pedido precisa estar na conta daquele Discord
	integracao.mudarIntegracao((d: any) => Object.assign(d, { ativo: true, guildId: G.id }));
	Object.assign(process.env, { RDN_API_URL: 'https://site.exemplo.com', RDN_API_KEY: 'credencial-de-mentira-0001' });
	if (integracao.integracaoAqui(G.id)) {
		const iris = cliente('Iris');
		const p9 = comprar(iris.id, 'IRIS-1111-2222');
		await rodar();
		igual([iris.chegou.length, registroDe(p9).entrega.estado], [0, 'sem_vinculo'], 'conta não conectada no site: não manda');
		rdn[iris.id] = [];
		andar(5 * MINUTO);
		await rodar();
		ok(iris.chegou.length === 0 && /não mostra este pedido/.test(registroDe(p9).entrega.motivo), 'o pedido não está na conta dela: não manda');
		rdn[iris.id] = [p9];
		andar(10 * MINUTO);
		await rodar();
		igual(entregues(iris).length, 1, 'confirmado pelo site: manda');
	} else ok(false, 'a integração não ligou no teste');
	for (const v of ['RDN_API_URL', 'RDN_API_KEY']) delete process.env[v];
	integracao.mudarIntegracao((d: any) => Object.assign(d, { ativo: false }));

	// ---------- DM fechada e reenvio ----------
	const joao = cliente('Joao');
	est.fechada.add(joao.id);
	const p10 = comprar(joao.id, 'JOAO-SEGR-2222');
	await rodar();
	igual([joao.chegou.length, registroDe(p10).entrega.estado], [0, 'falhou'], 'DM fechada: falhou, e não entregue');
	const r10 = site.resultados.filter((r) => r.pedido === p10 && r.tipo === 'entrega');
	igual(r10.map((r) => [r.status, r.motivo, r.mensagem_id]), [['falhou', 'dm_fechada', null]], 'o site sabe que falhou');
	ok(/Peça ao cliente para abrir a DM/.test(await registrado()), 'e a equipe sabe o que fazer');
	igual([registroDe(p10).feedback.status, registroDe(p10).feedback.dmFechada, registroDe(p10).feedback.proximoEm], ['pendente', true, null], 'o feedback fica pendente, sem insistir');
	andar(2 * DIA);
	await rodar();
	igual(joao.chegou.length, 0, 'não insiste na DM fechada');
	x = await cl(G, 'botao', 'pve:lista:falhas:0', conf);
	checarPainel('Falhas', x.ultimo, { emojiDoUsuario: true });
	ok(x.texto.includes(p10) && !x.texto.includes('JOAO-SEGR'), 'a lista mostra o pedido, sem o conteúdo');
	x = await cl(G, 'lista', 'pve:abrir', conf, { values: [p10] });
	checarPainel('Pedido', x.ultimo, { emojiDoUsuario: true });
	ok(idsDe(x.ultimo).includes(`pve:reenviar:${p10}`) && !x.texto.includes('JOAO-SEGR'), 'o pedido abre com o reenvio');
	est.fechada.delete(joao.id);
	await cl(G, 'botao', `pve:reenviar:${p10}`, sup);
	igual(registroDe(p10).entrega.estado, 'falhou', 'o suporte não reenvia');
	await cl(G, 'botao', `pve:reenviar:${p10}`, conf);
	await ate(() => entregues(joao).length);
	await rodar();
	igual([entregues(joao).length, registroDe(p10).entrega.estado], [1, 'enviada'], 'a equipe reenvia e chega');
	avaliar(p10);
	await rodar();
	igual(registroDe(p10).feedback.status, 'concluido', 'a avaliação de quem tinha a DM fechada ainda conta');

	x = await cl(G, 'botao', `pve:reenviar:${p10}`, conf);
	checarPainel('Reenviar de novo', x.ultimo, { emojiDoUsuario: true });
	ok(/já recebeu/.test(x.texto) && entregues(joao).length === 1, 'reenviar o que já chegou pede confirmação');
	await cl(G, 'botao', `pve:reenviarsim:${p10}`, conf);
	await ate(() => entregues(joao).length === 2);
	await rodar();
	igual([entregues(joao).length, registroDe(p10).entrega.reenvios], [2, 1], 'confirmado: uma nova mensagem');

	// ---------- Sem repetir ----------
	const kaka = cliente('Kaka');
	est.foraDepois.add(kaka.id);
	const p11 = comprar(kaka.id, 'KAKA-1111-2222');
	await rodar();
	igual([entregues(kaka).length, registroDe(p11).entrega.estado, !!registroDe(p11).entrega.tentando], [1, 'pendente', true], 'chegou, mas a resposta se perdeu: não sei no que deu');
	ok(!site.resultados.some((r) => r.pedido === p11 && r.status === 'entregue'), 'ainda não digo que entregou');
	andar(5 * MINUTO);
	await rodar();
	igual([entregues(kaka).length, registroDe(p11).entrega.estado, registroDe(p11).entrega.mensagemId], [1, 'enviada', entregues(kaka)[0].id], 'acha a mensagem na DM e não repete');
	est.foraAntes.add(kaka.id);
	const p12 = comprar(kaka.id, 'KAKA-3333-4444');
	for (let k = 0; k < 12; k++) (await rodar(), andar(2 * HORA));
	igual([entregues(kaka).length, registroDe(p12).entrega.estado, registroDe(p12).entrega.falhas], [1, 'falhou', 10], 'Discord fora por muito tempo: tenta com espera e desiste com aviso');
	est.foraAntes.delete(kaka.id);

	// Várias compras juntas, inclusive da mesma pessoa, e duas rodadas ao mesmo tempo
	const varios = Array.from({ length: 8 }, (_, k) => cliente(`Junto${k}`));
	const juntos = varios.map((u, k) => comprar(u.id, `JUNT-${k}${k}${k}${k}-ABCD`));
	juntos.push(comprar(varios[0].id, 'JUNT-9999-ABCD'));
	await Promise.all([rodar(), rodar(), rodar()]);
	await rodar();
	igual(varios.map((u) => entregues(u).length), [2, 1, 1, 1, 1, 1, 1, 1], 'compras ao mesmo tempo: uma DM para cada pedido');
	ok(varios.every((u, k) => entregues(u).every((m: any) => /JUNT-(\d)\1{3}/.exec(textoDe(m)) && (k === 0 || textoDe(m).includes(`JUNT-${k}${k}${k}${k}`)))), 'cada um recebe só o que é dele');
	igual(juntos.filter((id) => registroDe(id).feedback?.enviados !== 1), [], 'e um ciclo de avaliação por pedido');

	// ---------- Reembolso e cancelamento ----------
	const lia = cliente('Lia');
	const p13 = comprar(lia.id, 'LIAA-1111-2222'), p14 = comprar(lia.id, null);
	await rodar();
	naLoja(p13, { payment_status: 'refunded' });
	naLoja(p14, { payment_status: 'refunded' });
	andar(6 * HORA);
	await rodar();
	igual([pedidas(lia).length, registroDe(p13).feedback.status, registroDe(p14).entrega.estado, registroDe(p14).feedback], [1, 'cancelado', 'cancelada', null], 'devolvido: para os lembretes e a entrega');
	x = await cl(G, 'botao', `pve:reenviar:${p14}`, conf);
	ok(/cancelado ou reembolsado/.test(x.texto), 'e não dá para reenviar');
	igual(loja.pedidos.get(p13).payment_status, 'refunded', 'o bot não mexe no pedido');

	// ---------- Entregas grandes, com vários itens e com link ----------
	const mel = cliente('Mel');
	comprar(mel.id, 'x', { itens: [{ id: 'a', product_id: 'prod_a', name: 'Conta @everyone', quantity: 2, unit_amount: 1, deliveries: [{ content: 'a@exemplo.com:s1' }, { content: 'b@exemplo.com:s2' }] }, { id: 'b', product_id: 'prod_b', name: 'Pack', quantity: 1, unit_amount: 1, deliveries: [{ content: 'https://arquivos.exemplo.com/pack.zip' }] }] });
	comprar(mel.id, 'linha com ``` no meio');
	comprar(mel.id, 'L'.repeat(6000));
	await rodar();
	const [grande, crase, varia] = entregues(mel);
	for (const [k, m] of [['vários itens', varia], ['com crases', crase], ['grande', grande]] as const) checarPainel(`DM: ${k}`, m.p, { emojiDoUsuario: true });
	ok(['a@exemplo.com:s1', 'b@exemplo.com:s2', 'Abrir o link', 'Entre com os dados', 'Abra o link acima'].every((s) => textoDe(varia).includes(s)), 'junta os itens e as instruções de cada formato');
	igual([crase.p.files.length, String(crase.p.files[0].attachment), grande.p.files.length, String(grande.p.files[0].attachment).length], [1, 'linha com ``` no meio', 1, 6000], 'o que não cabe vai num arquivo, inteiro');
	ok(entregues(mel).every((m: any) => JSON.stringify(m.p.allowedMentions) === '{"parse":[]}'), 'nenhuma menção vale');
	const parcial = comprar(mel.id, 'x', { itens: [{ id: 'a', product_id: 'p', name: 'A', quantity: 1, unit_amount: 1, deliveries: [{ content: 'AAAA-1111' }] }, { id: 'b', product_id: 'q', name: 'B', quantity: 1, unit_amount: 1, deliveries: [] }] });
	await rodar();
	igual([entregues(mel).length, registroDe(parcial).entrega.estado], [3, 'esperando'], 'falta um item: espera a entrega inteira');

	// ---------- Os botões da DM ----------
	const op = { dm: true };
	const anaNoServidor = { user: ana, id: ana.id, permissions: new PermissionsBitField(0n) };
	x = await cl(G, 'botao', `pvdm:pedido:${p1}`, anaNoServidor, op);
	checarPainel('Meu pedido', x.ultimo, { emojiDoUsuario: true });
	ok(/Meu pedido/.test(x.texto) && x.texto.includes(p1) && /R\$/.test(x.texto) && !x.texto.includes(CODIGO), 'Meu pedido mostra a situação, sem o conteúdo');
	igual(Number(x.adiado.flags), 64, 'só para quem clicou');
	const outro = { user: bia, id: bia.id, permissions: new PermissionsBitField(0n) };
	for (const b of ['pedido', 'ticket', 'parar']) ok(/só de quem fez a compra/.test((await cl(G, 'botao', `pvdm:${b}:${p1}`, outro, op)).texto), `${b}: outra pessoa não usa`);
	loja.fora = true;
	ok(/A loja não respondeu/.test((await cl(G, 'botao', `pvdm:pedido:${p1}`, anaNoServidor, op)).texto), 'loja fora: diz para tentar de novo');
	loja.fora = false;
	ok(/não está disponível/.test((await cl(G, 'botao', `pvdm:ticket:${p1}`, anaNoServidor, op)).texto), 'sem assunto de ticket: explica');

	const cat = canal(G, novoId(), 'Tickets', ChannelType.GuildCategory);
	const tk = dadosTk.lerTickets(G.id);
	const opc = (nome: string, mais: any = {}) => ({ ...dadosTk.opcaoPadrao(nome), ...mais });
	const pn = { ...dadosTk.painelPadrao(dadosTk.novoIdDePainel(tk)), opcoes: [opc('Dúvidas'), opc('Compras', { compras: true }), opc('Gamepass', { gamepass: true })] };
	tk.paineis.push(pn);
	tk.config.categoriaId = cat.id;
	dadosTk.salvarTickets(G.id, tk);
	x = await cl(G, 'botao', 'pve:botoes', conf);
	checarPainel('Botões', x.ultimo, { emojiDoUsuario: true });
	ok(/Compras/.test(x.texto) && !/Gamepass/.test(x.texto), 'os assuntos que servem');
	x = await cl(G, 'botao', `pvdm:ticket:${p1}`, anaNoServidor, op);
	const aberto = Object.values(dadosTk.lerTickets(G.id).abertos ?? dadosTk.lerTickets(G.id).tickets ?? {}).find((k: any) => k.donoId === ana.id) as any;
	ok(/Atendimento aberto/.test(x.texto) && /discord\.com\/channels/.test(x.texto) && JSON.stringify(aberto ?? '').includes(p1), 'Atendimento abre um ticket de verdade com o pedido', x.texto);
	ok(/ticket/i.test((await cl(G, 'botao', `pvdm:ticket:${p1}`, anaNoServidor, op)).texto), 'o limite de tickets continua valendo');
	ok(/precisa estar no nosso servidor/.test((await cl(G, 'botao', `pvdm:ticket:${p2}`, outro, op)).texto), 'fora do servidor: explica');

	// ---------- Ajustes das entregas ----------
	x = await cl(G, 'botao', 'pve:mensagem', conf);
	checarPainel('Mensagem', x.ultimo, { emojiDoUsuario: true });
	checarModal('textos', (await cl(G, 'botao', 'pve:editar', conf)).modal);
	checarModal('instruções', (await cl(G, 'lista', 'pve:instrucoes', conf, { values: ['conta'] })).modal);
	checarModal('nomes', (await cl(G, 'botao', 'pve:nomes', conf)).modal);
	await cl(G, 'modal', 'pve:m:mensagem', conf, { campos: { titulo: 'Chegou, {USUARIO}', abertura: 'Pedido {PEDIDO} da {LOJA}: {PRODUTO} {NADA}', agradecimento: '' } });
	await cl(G, 'modal', 'pve:m:instrucoes:codigo', conf, { campos: { instrucoes: 'Resgate em {LOJA}.' } });
	await cl(G, 'modal', 'pve:m:botoes', conf, { campos: { avaliar: 'Dar nota', ticket: 'Ajuda', pedido: 'Ver pedido' } });
	await cl(G, 'botao', 'pve:alternar:pedido', conf);
	const nina = cliente('Nina {PEDIDO}');
	const p15 = comprar(nina.id, 'NINA-1111-2222');
	await rodar();
	const tn = textoDe(entregues(nina)[0] ?? nina.chegou.find((m: any) => textoDe(m).includes('SEU PRODUTO')));
	ok([`Pedido ${p15} da Rei Dos Nitros: Nitro Gaming {NADA}`, 'Resgate em Rei Dos Nitros.', 'Dar nota', 'Ajuda', `pvdm:ticket:${p15}`].every((s) => tn.includes(s)) && !tn.includes('pvdm:pedido') && !tn.includes('Agradecemos') && tn.includes('Nina {PEDIDO}'), 'a mensagem usa os ajustes, e um nome não vira variável', tn);
	ok(/não podem ficar vazios/.test((await cl(G, 'modal', 'pve:m:mensagem', conf, { campos: { titulo: ' ', abertura: '', agradecimento: '' } })).texto), 'título vazio não salva');
	await cl(G, 'botao', 'pve:padrao', conf);
	igual([dados.lerEntregas(G.id).titulo, dados.lerEntregas(G.id).instrucoes], [dados.PADRAO_DA_ENTREGA.titulo, {}], 'volta ao padrão');
	await cl(G, 'lista', `pve:formato:${p15}:0`, conf, { values: ['assinatura'] });
	igual(dados.lerEntregas(G.id).formatos, { prod_nitro: 'assinatura' }, 'o formato do produto');
	await cl(G, 'lista', `pve:formato:${p15}:0`, conf, { values: ['auto'] });
	igual(dados.lerEntregas(G.id).formatos, {}, 'e volta a reconhecer sozinho');
	const escolha = dadosTk.lerTickets(G.id).paineis[0];
	await cl(G, 'lista', 'pve:opcao', conf, { values: [`${escolha.id}:${escolha.opcoes[0].id}`] });
	igual(dados.lerEntregas(G.id).ticket, { painelId: escolha.id, opcaoId: escolha.opcoes[0].id }, 'escolhe o assunto do ticket');
	await cl(G, 'botao', 'pve:conferir', conf);
	igual(dados.lerEntregas(G.id).conferirNoSite, false, 'a conferência no site desliga');
	await cl(G, 'botao', 'pve:conferir', conf);
	const antesDoTeste = dms.length;
	x = await cl(G, 'botao', 'pve:testar', dono);
	ok(/Mandei o exemplo/.test(x.texto) && dms.length === antesDoTeste + 1 && dms.at(-1)!.para === DONO && comoJson(dms.at(-1)!.p).includes('EXEMPLO-1234-ABCD'), 'o teste vai para quem pediu');
	checarPainel('DM de teste', dms.at(-1)!.p, { emojiDoUsuario: true });
	for (const fl of ['concluidas', 'pendentes', 'falhas', 'toString']) checarPainel(`Lista ${fl}`, (await cl(G, 'botao', `pve:lista:${fl}:1`, conf)).ultimo, { emojiDoUsuario: true });

	// ---------- Ajustes do feedback ----------
	checarModal('lembretes', (await cl(G, 'botao', 'pvf:lembretes', conf)).modal);
	checarModal('mensagem do feedback', (await cl(G, 'botao', 'pvf:mensagem', conf)).modal);
	for (const c of [{ intervalo: '0', maximo: '0' }, { intervalo: '5', maximo: '-1' }, { intervalo: 'x', maximo: '0' }]) await cl(G, 'modal', 'pvf:m:lembretes', conf, { campos: c });
	igual([dados.lerFeedback(G.id).intervalo, dados.lerFeedback(G.id).maximo], [5, 0], 'valores tortos não entram');
	const cicloDaNina = registroDe(p15).feedback;
	await cl(G, 'modal', 'pvf:m:lembretes', conf, { campos: { intervalo: '10', maximo: '2' } });
	igual(registroDe(p15).feedback.proximoEm, cicloDaNina.ultimoEm + 10 * HORA, 'os ciclos abertos seguem o intervalo novo');
	andar(9 * HORA);
	await rodar();
	igual(pedidas(nina).length, 1, '9 horas: ainda não');
	andar(2 * HORA);
	await rodar();
	andar(2 * DIA);
	await rodar();
	igual([pedidas(nina).length, registroDe(p15).feedback.status, registroDe(p15).feedback.proximoEm], [2, 'pendente', null], 'o máximo é respeitado, e a avaliação continua pendente');
	avaliar(p15);
	await rodar();
	igual(registroDe(p15).feedback.status, 'concluido', 'e ainda conta quando chega');
	await cl(G, 'modal', 'pvf:m:lembretes', conf, { campos: { intervalo: '5', maximo: '0' } });
	await cl(G, 'lista', 'pvf:destino', conf, { values: ['produto'] });
	await cl(G, 'botao', 'pvf:parar', conf);
	await cl(G, 'botao', 'pvf:primeira', conf);
	const otto = cliente('Otto');
	const p16 = comprar(otto.id, 'OTTO-1111-2222');
	await rodar();
	igual([entregues(otto).length, pedidas(otto).length], [1, 0], 'sem a primeira mensagem, ela espera um intervalo');
	andar(5 * HORA + MINUTO);
	await rodar();
	const to = textoDe(pedidas(otto)[0]);
	ok(to.includes(`${LOJA}/products/nitro?pedido=${p16}#avaliacoes`) && to.includes(`pvdm:parar:${p16}`), 'o botão leva ao produto com o pedido, e dá para parar', to);
	x = await cl(G, 'botao', `pvdm:parar:${p16}`, { user: otto, id: otto.id, permissions: new PermissionsBitField(0n) }, op);
	andar(DIA);
	await rodar();
	igual([/não mando mais lembretes/.test(x.texto), pedidas(otto).length, registroDe(p16).feedback.status], [true, 1, 'cancelado'], 'parou os lembretes');
	for (const fl of ['pendentes', 'avaliados', 'parados']) checarPainel(`Feedback ${fl}`, (await cl(G, 'botao', `pvf:lista:${fl}:0`, conf)).ultimo, { emojiDoUsuario: true });
	checarPainel('Feedback ligado', (await cl(G, 'botao', 'pvf:inicio', conf)).ultimo, { emojiDoUsuario: true });
	await cl(G, 'modal', 'pvf:m:mensagem', conf, { campos: { titulo: 'Oi {USUARIO}', texto: '', botao: '' } });
	igual([dados.lerFeedback(G.id).titulo, dados.lerFeedback(G.id).botao], ['Oi {USUARIO}', dados.PADRAO_DO_FEEDBACK.botao], 'vazio volta ao padrão');
	x = await cl(G, 'botao', 'pvf:testar', dono);
	ok(/Mandei o exemplo/.test(x.texto), 'testa o pedido de avaliação');
	checarPainel('DM de teste do feedback', dms.at(-1)!.p, { emojiDoUsuario: true });
	dados.mudarFeedback(G.id, (c: any) => Object.assign(c, dados.padraoFeedback(), { ativo: true, desde: c.desde }));

	// Conta apagada
	const sumiu = cliente('Sumiu');
	const p17 = comprar(sumiu.id, 'SUMI-1111-2222');
	est.some.add(sumiu.id);
	await rodar();
	igual([registroDe(p17).entrega.estado, registroDe(p17).feedback.status], ['falhou', 'erro'], 'a conta não existe mais: falha e erro, sem insistir');

	// ---------- O site sem as rotas novas ----------
	site.rota = false;
	const bento = cliente('Bento');
	comprar(bento.id, 'BENT-1111-2222');
	await rodar();
	igual(bento.chegou.length, 0, 'a rota que já respondia sumiu: seguro, porque o site pode ter prendido o pedido');
	await cl(G, 'botao', 'pve:ligar', conf);
	await cl(G, 'botao', 'pve:ligar:sim', conf);
	andar(3 * MINUTO);
	await rodar();
	igual([entregues(bento).length, dados.verFila().siteResponde], [1, false], 'desligar e ligar procura as rotas de novo');
	const rui = cliente('Rui');
	const p18 = comprar(rui.id, 'RUII-1111-2222');
	await rodar();
	igual([entregues(rui).length, pedidas(rui).length, siteDoBot.situacaoDoSite(G.id)], [1, 1, 'sem_rota'], 'sem as rotas do site, funciona com a loja');
	ok(/ainda não tem a rota/.test((await cl(G, 'botao', 'pve:inicio', conf)).texto), 'e o painel diz');
	ok(dados.verFila().resultados.some((r: any) => r.pedido === p18), 'o resultado fica guardado');
	site.rota = true;
	andar(11 * MINUTO);
	await rodar();
	ok(site.resultados.some((r) => r.pedido === p18 && r.status === 'entregue') && !dados.verFila().resultados.length, 'e vai quando a rota existir');
	const ids = site.resultados.filter((r) => r.tipo === 'entrega' && r.status === 'entregue').map((r) => r.id);
	igual(new Set(ids).size, ids.length, 'cada confirmação tem um ID só');

	// ---------- Só DM, sem segredo nos registros nem no disco ----------
	await registrado();
	igual(geral.mensagens.length, 0, 'nada em canal público');
	const escritos = logs.mensagens.map((m: any) => comoJson(m)).join('\n');
	banco.salvarPendencias();
	const disco = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	const conteudos = [CODIGO, 'JOAO-SEGR', 'GABI-SEGR', 'JUNT-', 'a@exemplo.com:s1', 'arquivos.exemplo.com', 'cliente@exemplo.com'];
	igual(conteudos.filter((s) => escritos.includes(s) || disco.includes(s) || JSON.stringify(site.resultados).includes(s)), [], 'o conteúdo e o e-mail não ficam nos registros, no disco nem vão ao site');
	ok(!/AVALIAR PRODUTO|PEDIDO ENTREGUE/.test(escritos), 'o canal de registros não pede avaliação');

	// ---------- Reinício ----------
	const sol = cliente('Sol'), tito = cliente('Tito');
	const p19 = comprar(sol.id, 'SOLL-1111-2222');
	await rodar();
	est.foraDepois.add(tito.id);
	const p20 = comprar(tito.id, 'TITO-1111-2222');
	await rodar();
	banco.salvarPendencias();
	rodada.pararPosVenda();
	for (const k of Object.keys(require.cache)) if (k.startsWith(path.resolve(SRC))) delete require.cache[k];
	const de = (m: string) => require(`${SRC}/posvenda/${m}`);
	const novos = { dados: de('dados'), rodada: de('rodada') };
	de('entregas').ritmo.pausa = 0;
	ok(novos.dados !== dados && novos.dados.verPedido(p19)?.feedback.enviados === 1, 'o bot novo lê tudo do disco');
	andar(5 * MINUTO);
	await novos.rodada.rodadaDaPosVenda(client);
	igual([entregues(sol).length, pedidas(sol).length, entregues(tito).length, novos.dados.verPedido(p20).entrega.estado], [1, 1, 1, 'enviada'], 'depois do reinício nada se repete, nem o que estava no meio');
	andar(5 * HORA);
	// Vários clientes esperam lembrete: saem aos poucos, do mais atrasado para o mais novo
	for (let k = 0; k < 5; k++) await novos.rodada.rodadaDaPosVenda(client);
	igual(pedidas(sol).length, 2, 'e os lembretes continuam na hora certa');
	andar(5 * HORA);
	avaliar(p19);
	for (let k = 0; k < 5; k++) await novos.rodada.rodadaDaPosVenda(client);
	igual([pedidas(sol).length, novos.dados.verPedido(p19).feedback.status], [2, 'concluido'], 'e param com a avaliação');
	andar(200 * DIA);
	novos.dados.limparFila();
	ok(!novos.dados.verPedido(p1), 'os pedidos terminados há muito tempo saem');
	ok(velha && !novos.dados.verPedido(velha), 'e a compra antiga nunca entrou');
}, { errosEsperados: /Unknown|fetch failed/ });
