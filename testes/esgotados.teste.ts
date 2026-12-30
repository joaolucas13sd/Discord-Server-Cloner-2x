/* Alertas de estoque esgotado: um alerta por esgotamento e por variação, sem repetir, sem perder num reinício, e a edição do estoque na variação certa. */
import { ChannelType, DIA, HORA, MINUTO, andar, cl, iso, podeTudo } from './apoio/site';
import { DONO, SRC, banco, botaoDe, botoesDe, canal, cargo, checarModal, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, foraDoAr, igual, membro, menusDe, novoId, ok, textos } from './apoio/discord';
import { tela } from './apoio/entregas';

const D = require(`${SRC}/esgotados/dados`), M = require(`${SRC}/esgotados/motor`);
const { verificarCompras } = require(`${SRC}/compras/canal`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { PermissionFlagsBits: P } = require('discord.js');

type Reg = Record<string, any>;
// ---------- A loja de mentira ----------
const auto = { type: 'lines', automatic: true };
const manual = { type: 'manual', automatic: false };
const base = { active: true, inventory_tracked: true, unit_amount: 1000, compare_at_amount: null, currency: 'BRL', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
const produto = (id: string, name: string, mais: Reg = {}): Reg => ({ ...base, id, name, url: `https://loja.exemplo.com/${id}`, category_id: 'cat_1', has_variants: true, available_quantity: null, delivery: null, images: [], ...mais });
const variacao = (id: string, product_id: string, name: string, q: number, delivery: Reg = auto, mais: Reg = {}): Reg => ({ ...base, id, product_id, name, available_quantity: q, delivery, image: null, position: 1, ...mais });
const loja = {
	produtos: [] as Reg[],
	variacoes: [] as Reg[],
	eventos: [] as Reg[],
	pedidos: [] as Reg[],
	/** O conteúdo das unidades que entraram, por item, e as escritas recebidas. */
	entradas: [] as { id: string; linhas: string[]; chave: string }[],
	escritas: [] as { metodo: string; rota: string; corpo: any; versao: string | null }[],
	fora: false,
	semPermissao: new Set<string>(),
	/** O estoque que a lista mostra, quando está atrasada. */
	lista: null as Reg[] | null,
	/** Uma vez só: responde depois de gravar, como numa queda. */
	caiDepois: 0,
	antesDeGravar: null as (() => void) | null,
	leituras: [] as string[],
};
const versoes = new Map<string, number>();
const acharItem = (id: string) => loja.variacoes.find((v) => v.id === id) ?? loja.produtos.find((p) => p.id === id);
const etag = (id: string) => `"v${versoes.get(id) ?? 1}"`;
let n = 0;
const json = (o: unknown, status = 200, h: Reg = {}) => new Response(status === 204 ? null : JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...h } });
const semEssa = (p: string) => loja.semPermissao.has(p) && json({ error: { code: 'forbidden' } }, 403);
globalThis.fetch = (async (u: unknown, init: any = {}) => {
	const url = new URL(String(u));
	if (url.hostname === 'cdn.exemplo') return new Response(url.pathname === '/ruim.txt' ? Buffer.from([0, 1, 2]) : 'conta-arquivo-1\r\nconta-arquivo-2\r\n');
	if (url.hostname !== 'api.ereemby.app') return new Response('', { status: 404 });
	if (loja.fora) throw foraDoAr();
	const rota = url.pathname.replace('/api/v2', '');
	const metodo = init.method ?? 'GET';
	if (rota === '/store') return json({ id: 'loja', name: 'Rei dos Nitros', url: 'https://loja.exemplo.com', icon: null, currency: 'BRL' });
	if (rota === '/categories') return json({ items: [{ id: 'cat_1', name: '🟣 Streamings', url: 'https://loja.exemplo.com/c' }, { id: 'cat_2', name: 'Contas', url: 'https://loja.exemplo.com/d' }], next_cursor: null });
	if (rota === '/events') return semEssa('webhooks:read') || json({ items: loja.eventos.filter((e) => e.type === url.searchParams.get('type') && e.created_at > url.searchParams.get('created_after')!).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)), next_cursor: null });
	if (rota === '/orders') return json({ items: loja.pedidos.filter((p) => p.paid_at > url.searchParams.get('paid_after')!), next_cursor: null });
	if (rota === '/products') return json({ items: loja.produtos, next_cursor: null });
	if (rota === '/variants') return json({ items: loja.lista ?? loja.variacoes, next_cursor: null });
	const [, tipo, id, estoque] = /^\/(products|variants)\/([^/]+)(\/stock)?$/.exec(rota) ?? [];
	const x = tipo && acharItem(id);
	if (!x) return json({ error: { code: 'not_found' } }, 404);
	if (metodo === 'GET') {
		if (estoque) throw new Error('o conteúdo do estoque não pode ser lido');
		return loja.leituras.push(id), json(x, 200, { etag: etag(id) });
	}
	const corpo = JSON.parse(init.body);
	loja.escritas.push({ metodo, rota, corpo, versao: init.headers['If-Match'] ?? null });
	loja.antesDeGravar?.();
	if (metodo === 'PATCH') {
		if (semEssa('products:write')) return semEssa('products:write');
		if (init.headers['If-Match'] && init.headers['If-Match'] !== etag(id)) return json({ error: { code: 'precondition_failed' } }, 412);
		if (x.delivery?.type === 'lines') return json({ error: { code: 'automatic_delivery' } }, 422);
		x.available_quantity = corpo.manual_stock_quantity;
		versoes.set(id, (versoes.get(id) ?? 1) + 1);
		return json(x);
	}
	if (semEssa('stock:write')) return semEssa('stock:write');
	const chave = init.headers['Idempotency-Key'];
	if (!loja.entradas.some((e) => e.chave === chave)) {
		loja.entradas.push({ id, linhas: corpo.lines, chave });
		x.available_quantity += corpo.lines.length;
	}
	if (loja.caiDepois) return loja.caiDepois--, json({}, 503);
	return json({ added: corpo.lines.length }, 201);
}) as typeof fetch;
const estoqueDe = (id: string, q: number) => void (acharItem(id)!.available_quantity = q);
const aviso = (id: string, em = Date.now(), evt = `evt_${++n}`) => {
	const v = loja.variacoes.find((x) => x.id === id);
	loja.eventos.push({ id: evt, object: 'event', type: 'stock_level.depleted', created_at: iso(em), livemode: true, data: { object: { object: 'stock_level', product_id: v?.product_id ?? id, variant_id: v ? id : null, available_quantity: 0, threshold: null } } });
};
const venda = (id: string, q = 1) => {
	const v = loja.variacoes.find((x) => x.id === id);
	acharItem(id)!.available_quantity -= q;
	loja.pedidos.push({ id: `ord_${++n}`, payment_status: 'paid', paid_at: iso(), amount_total: 1000, currency: 'BRL', payment_method: 'pix', customer: {}, line_items: [{ product_id: v?.product_id ?? id, variant_id: v ? id : null, name: 'Item', unit_amount: 1000, quantity: q }] });
};

conferir('alertas de estoque esgotado', async () => {
	loja.produtos = [produto('prod_hbo', 'HBO MAX'), produto('prod_net', 'Netflix', { category_id: null }), produto('prod_conta', 'Contas únicas', { category_id: 'cat_2' }), produto('prod_man', 'Nitro Gaming', { has_variants: false, available_quantity: 5, delivery: manual }), produto('prod_inf', 'Guia', { has_variants: false, inventory_tracked: false, delivery: { type: 'text', automatic: true } })];
	loja.variacoes = [
		variacao('var_pin', 'prod_hbo', 'HBO MAX (TELA COM PIN)', 2),
		variacao('var_conta', 'prod_hbo', 'HBO MAX (CONTA COMPLETA)', 4),
		variacao('var_net', 'prod_net', '🔴 Tela *única*', 1),
		variacao('var_velha', 'prod_net', 'Tela antiga', 0),
		variacao('var_unica', 'prod_conta', 'Conta 01', 1),
		variacao('var_off', 'prod_net', 'Desativada', 3, auto, { active: false }),
	];
	const G = criarServidor('770000000000000051', 'Rei dos Nitros', DONO);
	const cAdm = cargo(G, novoId(), 'Administração', 4, 0n), cEst = cargo(G, novoId(), 'Repõe estoque', 3, 0n);
	const dono = membro(G, DONO, []), chefe = membro(G, novoId(), [cAdm]), repoe = membro(G, novoId(), [cEst]), comum = membro(G, novoId(), []);
	const permissoes = require(`${SRC}/permissoes`);
	permissoes.salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	permissoes.salvarCargosDaFuncao(G.id, 'esgotados', [cEst.id]);
	const registro = require(`${SRC}/registro/registro`);
	registro.carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n'));
	const criados: any[] = [];
	const criar = G.channels.create;
	G.channels.create = async (o: any) => (criados.push(o), podeTudo(await criar(o)));
	const rodar = async (ms = MINUTO + 1000) => (andar(ms), await M.rodadaDosEsgotados(client));
	const abrir = async (quem: any = chefe) => (await cl(G, 'botao', 'esg:inicio', quem)).ultimo;
	const config = () => D.lerConfig(G.id);

	// ---------- Desligado, permissão e ligar ----------
	await rodar();
	igual(loja.leituras.length + Object.keys(D.verEstoques().itens).length, 0, 'vem desligado: não lê a loja nem guarda nada');
	for (const quem of [comum]) for (const id of ['esg:inicio', 'esg:ligar', 'esg:editar:var_pin', 'esg:somar:var_pin', 'esg:mudar:prod_man']) {
		const r = await cl(G, 'botao', id, quem);
		ok(!/Estoque esgotado|Editar estoque|Estoque agora/.test(r.texto) && !r.modal, `cliente comum não usa ${id}`);
	}
	tela('Esgotados desligado', await abrir());
	let r = await cl(G, 'botao', 'esg:ligar', chefe);
	ok(!config().ativo && /só o dono do bot/i.test(r.texto), 'administrador de um servidor qualquer não liga: o estoque é da loja do dono do bot');
	loja.fora = true;
	r = await cl(G, 'botao', 'esg:ligar', dono);
	ok(!config().ativo && /não consegui ler o estoque/i.test(r.texto), 'com a loja fora do ar, não liga pela metade');
	loja.fora = false;
	r = await cl(G, 'botao', 'esg:ligar', dono);
	const adm = G.channels.cache.get(config().canalId);
	const novo = criados.find((o) => o.name === '📦・logs-estoque');
	const regra = (id: string) => novo.permissionOverwrites.find((o: any) => o.id === id);
	ok(config().ativo && adm && regra(G.roles.everyone.id).deny.includes(P.ViewChannel) && regra(cAdm.id).allow.includes(P.ViewChannel), 'liga e cria 📦・logs-estoque só para administradores');
	ok(/1 item já estava esgotado/.test(r.texto), 'conta o que já estava em zero', r.texto);
	igual(adm.mensagens.length, 0, 'e não alerta o que já estava em zero');
	tela('Esgotados ligado', r.ultimo);
	igual(Object.keys(D.verEstoques().itens).sort(), ['prod_man', 'var_conta', 'var_net', 'var_pin', 'var_unica', 'var_velha'], 'vigia cada variação; fora as sem limite e as desativadas');

	M.iniciarEsgotados(client);
	const alertas = () => adm.mensagens.map((m: any) => m.p ?? m);
	const ultimo = () => alertas().at(-1);
	const quantos = () => adm.mensagens.length;

	// ---------- Ainda há unidades ----------
	venda('var_pin');
	andar(MINUTO);
	await verificarCompras(client);
	await rodar();
	igual([quantos(), D.verEstoques().itens.var_pin.qtd], [0, 1], 'com unidades ainda, nada de alerta, e a quantidade acompanha a venda');

	// ---------- O esgotamento: a venda, o aviso da loja (repetido) e a conferência falam do mesmo ----------
	venda('var_pin');
	aviso('var_pin', Date.now() + 20_000, 'evt_pin');
	loja.eventos.push({ ...loja.eventos.at(-1)! });
	andar(MINUTO);
	await verificarCompras(client);
	await rodar();
	igual(quantos(), 1, 'um alerta só, com venda e avisos repetidos do mesmo esgotamento');
	const t = textos(ultimo());
	igual(['Alerta de estoque!', 'O estoque do produto **HBO MAX - (🟣) HBO MAX (TELA COM PIN)** acabou!', '**Produto**\nHBO MAX', '**Campo**\n(🟣) HBO MAX (TELA COM PIN)', '**Estoque anterior**\n1 unidade', '**Estoque atual**\n0 unidades', '**Horário**\n<t:'].filter((x) => !t.includes(x)), [], 'produto, variação, estoque anterior, atual e horário');
	ok(comoJson(ultimo()).includes(`"accent_color":${0xed4245}`), 'com a barra vermelha');
	igual([botaoDe(ultimo(), 'esg:editar:var_pin').label, botaoDe(ultimo(), 'esg:editar:var_pin').style], ['Editar estoque', 1], 'e o botão azul Editar estoque, da variação certa');
	igual([t.startsWith('@everyone'), ultimo().allowedMentions], [true, { parse: ['everyone'] }], 'marca @everyone, como na referência');
	ok(!t.includes('CONTA COMPLETA'), 'sem confundir com a outra variação');
	tela('Alerta de estoque', { ...ultimo(), allowedMentions: { parse: [] } });
	for (let k = 0; k < 4; k++) await rodar();
	aviso('var_pin', Date.now(), 'evt_pin');
	await rodar(HORA + MINUTO);
	igual(quantos(), 1, 'as rodadas seguintes, o mesmo aviso de novo e a conferência geral não repetem');
	igual(Object.keys(D.verEstoques().eventos), ['evt_pin'], 'o aviso tratado fica registrado');

	// ---------- Reinício ----------
	M.pararEsgotados();
	banco.salvarModulo('*', 'esgotados_estoques', JSON.parse(JSON.stringify(D.verEstoques())));
	estoqueDe('var_net', 0);
	aviso('var_net');
	andar(3 * HORA);
	M.iniciarEsgotados(client);
	await rodar();
	igual([quantos(), /Netflix - 🔴 Tela \\\*única\\\*/.test(textos(ultimo())) || textos(ultimo())], [2, true], 'o que esgotou com o bot parado sai quando ele volta, e o nome não vira formatação');
	ok(/<t:/.test(textos(ultimo())) && D.verAlertas(G.id).lista[1].em < Date.now() - 2 * HORA, 'com o horário em que acabou');

	// Caiu depois de mandar e antes de anotar: acha a mensagem no canal em vez de repetir
	banco.mudarModulo(G.id, 'esgotados_alertas', () => ({}), (d: any) => void delete d.lista[1].mensagem);
	await rodar();
	igual([quantos(), D.verAlertas(G.id).lista[1].mensagem?.id], [2, adm.mensagens[1].id], 'um reinício no meio do envio não manda de novo');

	// ---------- Reposição e novo esgotamento ----------
	estoqueDe('var_net', 3);
	for (let k = 0; k < 3; k++) await rodar();
	ok(/Estoque reposto/.test(textos(alertas()[1])) && textos(alertas()[1]).includes('3 unidades') && quantos() === 2 && !textos(alertas()[1]).includes('@everyone'), 'reposto pelo painel da loja: a mesma mensagem mostra a reposição');
	tela('Alerta reposto', alertas()[1]);
	estoqueDe('var_net', 0);
	aviso('var_net');
	await rodar();
	igual([quantos(), textos(ultimo()).includes('**Estoque anterior**\n3 unidades')], [3, true], 'esgotou de novo: um alerta novo');
	// Reposto e esgotado entre duas leituras: só o aviso da loja conta
	andar(HORA);
	aviso('var_net');
	await rodar();
	igual([quantos(), textos(ultimo()).includes('Não informado pela loja'), /veja o alerta mais recente/.test(textos(alertas()[2]))], [4, true, true], 'reposto e esgotado sem eu ver: alerta novo, sem inventar o estoque anterior');
	aviso('var_net');
	await rodar(3 * MINUTO);
	igual(quantos(), 4, 'dois avisos colados são do mesmo esgotamento');

	// ---------- Falso alarme e estoque mudado à mão no site ----------
	aviso('var_conta');
	await rodar();
	igual(quantos(), 4, 'um aviso de item que ainda tem unidades não vira alerta');
	estoqueDe('prod_man', 0);
	loja.lista = loja.variacoes.map((v) => ({ ...v, available_quantity: v.id === 'var_conta' ? 0 : v.available_quantity }));
	await rodar(HORA + MINUTO);
	igual([quantos(), /\*\*Nitro Gaming\*\* acabou/.test(textos(ultimo())), /Produto sem variações/.test(textos(ultimo()))], [5, true, true], 'zerado à mão no site: a conferência geral acha, também em produto sem variações');
	ok(!alertas().some((m: any) => textos(m).includes('CONTA COMPLETA')), 'e a lista atrasada, que dizia zero para um item com unidades, não engana');
	loja.lista = null;
	await rodar(HORA + MINUTO);

	// Um item novo na loja, que eu ainda não vigiava
	loja.variacoes.push(variacao('var_nova', 'prod_hbo', 'Vazia de início', 0));
	loja.produtos.push(produto('prod_novo', 'Produto novo'));
	loja.variacoes.push(variacao('var_rapida', 'prod_novo', 'Vendeu na hora', 0));
	await cl(G, 'botao', 'esg:editar:var_nova', chefe);
	await rodar();
	igual(quantos(), 5, 'um item novo, criado sem estoque, não é um esgotamento');
	aviso('var_rapida');
	await rodar();
	igual([quantos(), textos(ultimo()).includes('**Produto novo - (🟣) Vendeu na hora** acabou!')], [6, true], 'mas um que nasceu e vendeu tudo antes da conferência gera o alerta, com o nome certo');

	// ---------- Editar: por quantidade, numa mensagem antiga ----------
	andar(20 * DIA);
	for (const [quem, nome] of [[chefe, 'o administrador'], [repoe, 'o cargo liberado']] as const) ok(/Estoque agora:\*\* 0 unidades/.test((await cl(G, 'botao', 'esg:editar:prod_man', quem)).texto), `${nome} abre a edição pelo alerta antigo`);
	r = await cl(G, 'botao', 'esg:editar:prod_man', chefe);
	ok(r.adiado.flags && /Nitro Gaming/.test(r.texto) && botaoDe(r.ultimo, 'esg:mudar:prod_man'), 'só para quem clicou, com o produto e o estoque de agora');
	tela('Editar por quantidade', r.ultimo);
	r = await cl(G, 'botao', 'esg:mudar:prod_man', chefe);
	checarModal('Quantidade', r.modal);
	const escrever = (quantidade: string, id = 'prod_man') => cl(G, 'modal', `esg:m:qtd:${id}`, chefe, { campos: { quantidade }, efemera: true });
	for (const ruim of ['', '-1', '1,5', 'dez', '1000001', '9999999']) ok(/número inteiro/.test((await escrever(ruim)).texto) && !loja.escritas.length, `"${ruim}" não é uma quantidade`);
	r = await escrever('10');
	ok(/0 unidades → \*\*10 unidades/.test(r.texto) && !loja.escritas.length, 'mostra o antes e o depois, e nada muda sem confirmar');
	tela('Confirmar quantidade', r.ultimo);
	const sim = (p: any) => botoesDe(p).find((b: any) => b.custom_id.startsWith('esg:sim:')).custom_id;
	const id10 = sim(r.ultimo);
	ok(/venceu ou já foi usada/.test((await cl(G, 'botao', id10, repoe, { efemera: true })).texto) && !loja.escritas.length, 'a confirmação é de quem escreveu');
	// Uma venda ou outra edição no meio
	estoqueDe('prod_man', 2);
	r = await cl(G, 'botao', id10, chefe, { efemera: true });
	ok(/mudou na loja enquanto/.test(r.texto) && /2 unidades → \*\*10/.test(r.texto) && !loja.escritas.length, 'o estoque mudou antes de confirmar: mostro de novo, sem gravar');
	estoqueDe('prod_man', 0);
	r = await escrever('10');
	loja.antesDeGravar = () => (versoes.set('prod_man', 9), (loja.antesDeGravar = null));
	r = await cl(G, 'botao', sim(r.ultimo), chefe, { efemera: true });
	ok(/mudou na loja enquanto/.test(r.texto) && acharItem('prod_man')!.available_quantity === 0, 'e no instante da gravação, a loja recusa pela versão');
	const antesDeEditar = quantos();
	r = await cl(G, 'botao', sim(r.ultimo), chefe, { efemera: true });
	igual([/Estoque atualizado/.test(r.texto), acharItem('prod_man')!.available_quantity, loja.escritas.at(-1)], [true, 10, { metodo: 'PATCH', rota: '/products/prod_man', corpo: { manual_stock_quantity: 10 }, versao: '"v9"' }], 'confirmado: a loja recebe a quantidade do item certo');
	tela('Estoque atualizado', r.ultimo);
	await M.rodadaDosEsgotados(client);
	const doManual = alertas().find((m: any) => textos(m).includes('Nitro Gaming'));
	ok(textos(doManual).includes('10 unidades') && textos(doManual).includes(`por <@${chefe.id}>`) && quantos() === antesDeEditar, 'o alerta passa a mostrar a reposição e quem fez');
	ok(/Estoque editado/.test(await registrado()) && (await registrado()).includes('0 unidades → 10 unidades') && (await registrado()).includes(chefe.id), 'e fica nos registros: quem, qual e de quanto para quanto');
	venda('prod_man', 10);
	andar(MINUTO);
	await verificarCompras(client);
	await rodar();
	igual([quantos() - antesDeEditar, textos(ultimo()).includes('**Estoque anterior**\n10 unidades')], [1, true], 'esgotou de novo depois da edição: um alerta novo');

	// ---------- Editar: entrega automática, por conteúdo ----------
	r = await cl(G, 'botao', 'esg:editar:var_pin', repoe);
	ok(/HBO MAX \(TELA COM PIN\)/.test(r.texto) && /cada unidade é o conteúdo/.test(r.texto) && botaoDe(r.ultimo, 'esg:somar:var_pin') && !botaoDe(r.ultimo, 'esg:mudar:var_pin'), 'na entrega automática, pede o conteúdo e explica por quê');
	tela('Editar por conteudo', r.ultimo);
	r = await cl(G, 'botao', 'esg:somar:var_pin', repoe);
	checarModal('Unidades', r.modal);
	const colar = (unidades: string, arquivo?: any, id = 'var_pin') => cl(G, 'modal', `esg:m:uni:${id}`, repoe, { campos: { unidades, ...(arquivo ? { arquivo: [arquivo] } : {}) }, efemera: true });
	ok(/nenhuma unidade/i.test((await colar(' \n ')).texto), 'sem linhas, avisa');
	ok(/até 500/.test((await colar(Array.from({ length: 501 }, (_, k) => `c${k}`).join('\n'))).texto), 'mais de 500 linhas, pede em partes');
	ok(/passa de 5\.000/.test((await colar('x'.repeat(5001))).texto), 'uma linha comprida demais é recusada antes de ir');
	ok(/não consegui ler esse arquivo/i.test((await colar('', { size: 3, url: 'https://cdn.exemplo/ruim.txt' })).texto), 'um arquivo que não é texto também');
	r = await colar('conta-secreta-1\nconta-secreta-2\nconta-secreta-1\n', { size: 40, url: 'https://cdn.exemplo/lista.txt' });
	ok(/0 unidades → \*\*4 unidades/.test(r.texto) && /1 linha repetida/.test(r.texto) && !r.texto.includes('conta-'), 'confere: conta as novas, separa a repetida e não mostra o conteúdo');
	tela('Confirmar unidades', r.ultimo);
	loja.caiDepois = 2;
	const idUni = sim(r.ultimo);
	r = await cl(G, 'botao', idUni, repoe, { efemera: true });
	ok(/não confirmou a mudança/.test(r.texto) && botaoDe(r.ultimo, idUni), 'a loja caiu na resposta: digo que não sei e deixo tentar de novo');
	r = await cl(G, 'botao', idUni, repoe, { efemera: true });
	igual([/Estoque atualizado/.test(r.texto), acharItem('var_pin')!.available_quantity, acharItem('var_conta')!.available_quantity, loja.entradas.map((e) => [e.id, e.linhas])], [true, 4, 4, [['var_pin', ['conta-secreta-1', 'conta-secreta-2', 'conta-arquivo-1', 'conta-arquivo-2']]]], 'tentar de novo não duplica, e só a variação certa muda');
	ok(/venceu ou já foi usada/.test((await cl(G, 'botao', idUni, repoe, { efemera: true })).texto) && loja.entradas.length === 1, 'um segundo toque não manda de novo');
	ok(!(await registrado()).includes('conta-') && !JSON.stringify(banco.dadosDoServidor(G.id)).includes('conta-secreta') && !JSON.stringify(D.verEstoques()).includes('conta-'), 'o conteúdo não fica nos registros nem no disco');
	r = await colar('igual\nigual');
	await cl(G, 'botao', `${sim(r.ultimo)}:todas`, repoe, { efemera: true });
	igual([acharItem('var_pin')!.available_quantity, loja.entradas.at(-1)!.linhas], [6, ['igual', 'igual']], 'as repetidas entram só quando a pessoa pede');

	// ---------- Falhas da edição ----------
	loja.semPermissao.add('stock:write');
	r = await cl(G, 'botao', sim((await colar('outra')).ultimo), repoe, { efemera: true });
	ok(/não tem a permissão stock:write/.test(r.texto) && acharItem('var_pin')!.available_quantity === 6, 'sem a permissão na chave, diz qual falta');
	ok(/mudança de estoque falhou/.test(await registrado()), 'e a falha fica nos registros');
	loja.semPermissao.clear();
	r = await colar('mais uma');
	const parado = sim(r.ultimo);
	andar(16 * MINUTO);
	ok(/venceu/.test((await cl(G, 'botao', parado, repoe, { efemera: true })).texto) && acharItem('var_pin')!.available_quantity === 6, 'uma confirmação velha não grava');
	ok(/não existe mais na loja/.test((await cl(G, 'botao', 'esg:editar:var_sumiu', chefe)).texto), 'produto apagado: diz que não existe mais');
	ok(/não conta o estoque/.test((await cl(G, 'botao', 'esg:editar:prod_inf', chefe)).texto), 'sem limite: nada para mudar');
	loja.fora = true;
	ok(/não consegui ler o estoque/i.test((await cl(G, 'botao', 'esg:editar:var_pin', chefe)).texto), 'loja fora do ar: avisa');

	// ---------- A loja e o canal com problema ----------
	const antes = quantos();
	await rodar();
	ok(/com problema desde/.test(textos(await abrir())), 'o painel mostra que a loja não respondeu');
	loja.fora = false;
	estoqueDe('var_unica', 0);
	aviso('var_unica');
	adm.falharEnvio = foraDoAr();
	await rodar();
	igual([quantos() - antes, D.verAlertas(G.id).lista.filter((a: any) => !a.mensagem).length], [0, 1], 'com o Discord fora do ar, o alerta espera');
	ok(/1 alerta esperando/.test(textos(await abrir())) && config().erroDoCanal, 'e o painel mostra');
	adm.falharEnvio = undefined;
	await rodar(HORA);
	igual([quantos() - antes, config().erroDoCanal, textos(ultimo()).includes('(Contas) Conta 01')], [1, null, true], 'voltou: sai uma vez, com a categoria na frente');
	adm.falharEnvio = (p: any) => (/<:/.test(comoJson(p)) ? erroDoDiscord(50035, 'Invalid Form Body', 400) : null);
	estoqueDe('var_conta', 0);
	aviso('var_conta');
	await rodar();
	igual(quantos() - antes, 2, 'um alerta recusado pelo Discord sai na versão simples');
	adm.falharEnvio = undefined;

	// ---------- Chave sem os avisos da loja ----------
	loja.semPermissao.add('webhooks:read');
	await cl(G, 'botao', 'esg:atualizar', chefe);
	estoqueDe('var_conta', 1);
	for (let k = 0; k < 3; k++) await rodar();
	venda('var_conta');
	andar(MINUTO);
	await verificarCompras(client);
	await rodar();
	igual([quantos() - antes, /webhooks:read/.test(textos(await abrir()))], [3, true], 'sem a permissão dos avisos, as vendas bastam, e o painel diz o que falta');
	loja.semPermissao.clear();
	await cl(G, 'botao', 'esg:atualizar', chefe);
	ok(!/webhooks:read/.test(textos(await abrir())), 'com a chave certa, o aviso some');

	// ---------- Ajustes ----------
	r = await cl(G, 'botao', 'esg:lista:0', chefe);
	igual(menusDe(r.ultimo)[0].options.map((o: any) => o.value).sort(), ['prod_man', 'var_conta', 'var_net', 'var_nova', 'var_rapida', 'var_unica', 'var_velha'], '"Esgotados agora" lista tudo o que está em zero');
	tela('Esgotados agora', r.ultimo);
	ok(/Estoque agora/.test((await cl(G, 'lista', 'esg:abrir', chefe, { values: ['var_velha'], efemera: true })).texto), 'e abre a edição');
	r = await cl(G, 'botao', 'esg:produtos', chefe, { efemera: true });
	tela('Produtos sem alerta', r.ultimo);
	await cl(G, 'lista', 'esg:fora:0', chefe, { values: ['prod_conta'], efemera: true });
	igual(config().fora, ['prod_conta'], 'um produto pode ficar sem alerta');
	estoqueDe('var_unica', 1);
	for (let k = 0; k < 3; k++) await rodar();
	estoqueDe('var_unica', 0);
	aviso('var_unica');
	await rodar();
	igual(quantos() - antes, 3, 'e esgota em silêncio');
	await cl(G, 'botao', 'esg:todos', chefe);
	await cl(G, 'cargos', 'esg:cargo', chefe, { values: [cEst.id] });
	estoqueDe('var_net', 1);
	for (let k = 0; k < 3; k++) await rodar();
	estoqueDe('var_net', 0);
	aviso('var_net');
	await rodar();
	igual(ultimo().allowedMentions, { parse: [], roles: [cEst.id] }, 'marca só o cargo escolhido');
	await cl(G, 'botao', 'esg:testar', chefe);
	ok(/só um teste/.test(textos(ultimo())) && botoesDe(ultimo())[0].disabled && !textos(ultimo()).includes(`<@&`), 'o teste não marca ninguém e tem o botão apagado');
	adm.permissionsFor = () => new (require('discord.js').PermissionsBitField)(require('discord.js').PermissionsBitField.All);
	ok(/todo mundo do servidor vê esse canal/.test(textos(await abrir())), 'recusa um canal que todos veem');
	podeTudo(adm);

	// ---------- Desligar ----------
	const total = quantos();
	r = await cl(G, 'botao', 'esg:ligar', chefe);
	ok(!config().ativo && /Desliguei/.test(r.texto), 'desliga');
	ok(/estão desligados/.test((await cl(G, 'botao', 'esg:editar:var_pin', chefe)).texto), 'desligado, o botão antigo não edita');
	estoqueDe('var_pin', 0);
	aviso('var_pin');
	await rodar();
	await cl(G, 'botao', 'esg:ligar', dono);
	await rodar();
	igual(quantos(), total, 'o que esgotou com os alertas desligados não vira alerta depois');
	M.pararEsgotados();
});
