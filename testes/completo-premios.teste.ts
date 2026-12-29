/* Prêmios: loja de mentira, Worker de verdade, estoque, pagamentos e painéis. */
import fs from 'node:fs';
import path from 'node:path';
import { PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, botaoDe, botoesDe, campos, canal, cargo, checagens, checarModal, checarPainel, clicar, client, conferir, criarServidor, errosNoConsole, falhas, idsDe, igual, membro, menusDe, ok, registro, textos } from './apoio/discord';

const R = SRC;
const permissoes = require(`${SRC}/permissoes`);
const { pathToFileURL } = require('node:url');
const crypto = require('node:crypto');
process.env.EREEMBY_API_KEY = 'sk_teste_da_loja_de_mentira';
const fila = require(`${SRC}/site/fila`);
const B = require(`${SRC}/premios/banco`);
const F = require(`${SRC}/premios/formatos`);
const RG = require(`${SRC}/premios/regras`);
const C = require(`${SRC}/premios/canal`);
const L = require(`${SRC}/premios/loja`);
const PN = require(`${SRC}/premios/painel`);
const PG = require(`${SRC}/premios/pagamentos`);
const { ID_PRM, ID_PRP } = require(`${SRC}/premios/ids`);
require(`${SRC}/premios/site`);
const armazem = require(`${SRC}/armazenamento`);
const registroCentral = require(`${SRC}/registro/registro`);
const conferirReg = require(`${SRC}/registro/conferir`);
const perm = require(`${SRC}/permissoes`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const URL_DO_WORKER = 'https://pedidos.teste.workers.dev';
const LOJA = 'https://blast.erbystores.com';
const SEGREDO = 'segredo-do-bot-com-mais-de-32-caracteres';
const SEGREDO_SITE = 'segredo-do-site-com-mais-de-32-caracteres';
let worker: any, env: any, W: any, D1: any;
const ctx = { waitUntil: () => {} };
const loja = { fora: false, pedidos: [] as any[], chamadas: [] as string[] };
const produtos = [
	{ id: 'prod_rasp', name: 'Raspadinha Pix', unit_amount: 500 },
	{ id: 'prod_rol', name: 'Roleta Robux', unit_amount: 1000 },
	{ id: 'prod_jogo', name: 'Conta Fortnite', unit_amount: 9000 },
].map((p) => ({ ...p, category_id: null, active: true, currency: 'BRL', has_variants: false, inventory_tracked: true, available_quantity: 5, delivery: null, images: [], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', slug: p.id, description: '' }));
const resposta = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (url.origin === URL_DO_WORKER) {
		const { signal, redirect, ...resto } = init;
		return worker.fetch(new Request(url, resto), env, ctx);
	}
	if (url.host === 'cdn.discordapp.com') return new Response('RN-ARQU-IVO1 1.000\r\nRN-ARQU-IVO2\n');
	if (url.host === 'api.ereemby.app') {
		loja.chamadas.push(`${init.method ?? 'GET'} ${url.pathname}${url.search}`);
		if (loja.fora) return resposta({ error: { message: 'fora' } }, 503);
		const rota = url.pathname.replace('/api/v2', '');
		if (rota === '/products') return resposta({ items: produtos, next_cursor: null });
		if (rota === '/orders') {
			const depois = Date.parse(url.searchParams.get('updated_after') ?? '1970-01-01T00:00:00Z');
			const status = (url.searchParams.get('payment_status') ?? '').split(',');
			const todos = loja.pedidos.filter((p) => status.includes(p.payment_status) && Date.parse(p.updated_at) > depois).sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at));
			const n = Number(url.searchParams.get('cursor') ?? 0);
			const max = Number(url.searchParams.get('page_size') ?? 20);
			return resposta({ items: todos.slice(n, n + max), next_cursor: todos.length > n + max ? String(n + max) : null });
		}
		if (rota.startsWith('/orders/')) {
			const p = loja.pedidos.find((x) => x.id === rota.slice(8));
			return p ? resposta(p) : resposta({ error: { code: 'not_found', message: 'x' } }, 404);
		}
		return resposta({ items: [], next_cursor: null });
	}
	throw new Error(`fetch inesperado: ${url.host}`);
}) as any;

let nPedido = 0;
const iso = (ms = Date.now()) => new Date(ms).toISOString();
/** Um pedido da loja. entregas: os conteúdos entregues. */
const pedido = (produto: string, entregas: string[], op: any = {}) => {
	const id = op.id ?? `ord_T${++nPedido}`;
	const p = {
		id, payment_status: op.status ?? 'paid', paid_at: op.pagoEm ?? iso(), updated_at: op.alterado ?? iso(), amount_total: op.total ?? 550, currency: 'BRL', customer_banned: op.banido ?? false,
		customer: { name: op.nome === undefined ? 'Maria Silva' : op.nome, email: 'maria@segredo.com' },
		line_items: [
			{ id: `li_${id}`, product_id: produto, name: 'x', unit_amount: 500, quantity: op.quantidade ?? 1, deliveries: entregas.map((content, k) => ({ id: `dlv_${id}_${k}`, content })), checkout_fields: op.campos ?? [] },
			...(op.junto ? [{ id: `li_${id}b`, product_id: 'prod_jogo', name: 'y', unit_amount: 9000, quantity: 1, deliveries: [{ id: 'dlv_jogo', content: 'login:senha-da-conta-9999' }], checkout_fields: [] }] : []),
		],
	};
	loja.pedidos.push(p);
	return p;
};
const pix = (value: string | null) => [{ name: 'Sua chave Pix', value }];
let desloca = 0;
const agoraReal = Date.now;
const andar = (ms: number) => { desloca += ms; Date.now = () => agoraReal() + desloca; };
const MIN = 60_000;
const premios = () => B.premios().premios;
const chaves = () => B.premios().chaves;
const doPedido = (id: string) => premios().filter((p: any) => p.pedidoId === id);
const chaveDe = (final: string) => chaves().find((c: any) => c.final === final);
let ip = 0;
const resgatar = (dados: any, op: any = {}) =>
	worker.fetch(new Request(`${URL_DO_WORKER}/resgate`, { method: op.metodo ?? 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': op.ip ?? `10.1.0.${++ip}`, ...(op.origin === null ? {} : { Origin: op.origin ?? LOJA }) }, ...(op.metodo ? {} : { body: JSON.stringify(dados) }) }), op.e ?? env, ctx) as Promise<Response>;
const assinar = (corpo: string, op: any = {}) => {
	const ts = String(op.ts ?? Math.floor(Date.now() / 1000));
	return { 'X-Kiro-Timestamp': ts, 'X-Kiro-Assinatura': `sha256=${crypto.createHmac('sha256', op.segredo ?? SEGREDO_SITE).update(`${ts}\nPOST\n/v1/site/premio\n${corpo}`).digest('hex')}` };
};
const comprar = (dados: any, op: any = {}) => {
	const corpo = JSON.stringify(dados);
	return worker.fetch(new Request(`${URL_DO_WORKER}/v1/site/premio`, { method: 'POST', headers: { ...assinar(op.assinado ?? corpo, op), ...(op.cabecalhos ?? {}) }, body: corpo }), op.e ?? env, ctx) as Promise<Response>;
};
const naFila = () => { try { return env.DB.tudo('SELECT * FROM fila ORDER BY seq'); } catch { return []; } };

setInterval(() => {}, 1000);
(async () => {
	W = await import(pathToFileURL(path.join(SRC, '../tools/worker-pedidos/worker.js')).href);
	worker = W.default;
	D1 = (await import(pathToFileURL(path.join(__dirname, 'apoio/d1.mjs')).href)).D1Falso;
	env = { DB: new D1(), SEGREDO_BOT: SEGREDO, SEGREDO_SITE };

	console.log('Formatos');
	for (const [t, v] of [['10', 1000], ['10,50', 1050], ['R$ 1.234,56', 123456], ['10.5', 1050], ['1.234', 123400], ['0,01', 1], ['5 reais', 500]] as any) igual(F.lerValor('pix', t), v, `R$ "${t}"`);
	for (const t of ['0', '-1', 'abc', '10,555', '1,2,3', '', '99999999']) igual(F.lerValor('pix', t), null, `R$ "${t}" não vale`);
	for (const [t, v] of [['1000', 1000], ['1.000', 1000], ['500 Robux', 500]] as any) igual(F.lerValor('robux', t), v, `Robux "${t}"`);
	for (const t of ['10,5', '0', '1.00']) igual(F.lerValor('robux', t), null, `Robux "${t}" não vale`);
	const PIXES: any = { '529.982.247-25': ['CPF', '52998224725'], '11.222.333/0001-81': ['CNPJ', '11222333000181'], '(11) 98765-4321': ['telefone', '+5511987654321'], '+55 11 98765-4321': ['telefone', '+5511987654321'], 'Joao@Email.com': ['e-mail', 'joao@email.com'], '123E4567-e89b-12d3-a456-426614174000': ['aleatória', '123e4567-e89b-12d3-a456-426614174000'] };
	for (const [t, [tipo, chave]] of Object.entries(PIXES) as any) {
		const lida = F.lerChavePix(t);
		ok(lida?.tipo === tipo && lida.chave === chave, `Pix ${tipo}`, lida);
		const e = F.esconderPix(t);
		ok(!e.includes(chave) && e.includes('•••') && e.replace(/\D/g, '').length <= 4, `Pix ${tipo} escondido`, e);
	}
	for (const t of ['111.111.111-11', '529.982.247-26', '1234', 'joao@', 'nada', '', 'https://golpe.com']) igual(F.lerChavePix(t), null, `Pix "${t}" não vale`);
	for (const t of ['Player_1', '@Player1']) ok(F.lerRoblox(t), `Roblox ${t}`);
	for (const t of ['ab', '_abc', 'abc_', 'com espaço', 'x'.repeat(21)]) igual(F.lerRoblox(t), null, `Roblox "${t}" não vale`);
	igual(F.codigosNoTexto('Seu código: PX-ABCD-1234. Boa sorte').includes('PX-ABCD-1234'), false, 'com ponto colado não é o código exato');
	igual(F.palpiteDoCodigo('Seu código: PX-ABCD-1234 boa sorte!'), 'PX-ABCD-1234', 'acha o código no meio do texto');

	// ---------- Servidor ----------
	const G = criarServidor('720000000000000001', 'Rei dos Nitros', DONO);
	const cGestor = cargo(G, '720000000000000010', 'Gestor', 5, 0n);
	const cPagador = cargo(G, '720000000000000011', 'Pagador', 4, 0n);
	const cSuporte = cargo(G, '720000000000000012', 'Suporte', 3, 0n);
	const dono = G.members.cache.get(DONO);
	const gestor = membro(G, '720000000000000020', [cGestor]);
	const pagador = membro(G, '720000000000000021', [cPagador]);
	const suporte = membro(G, '720000000000000022', [cSuporte]);
	const cliente = membro(G, '720000000000000023', []);
	perm.salvarCargosDaFuncao(G.id, 'premios', [cGestor.id]);
	perm.salvarCargosDaFuncao(G.id, 'premios_pagamentos', [cPagador.id]);
	perm.salvarCargosDoTipo(G.id, 'suporte', [cSuporte.id]);
	const soEquipe = (c: any) => (c.permissionsFor = (x: any) => new PermissionsBitField(x?.id === BOT_ID ? PermissionsBitField.All : 0n));
	const cx: any = {};
	['robux', 'pix', 'pagamentos', 'estoque'].forEach((q, k) => soEquipe((cx[q] = canal(G, `72000000000000003${k}`, `logs-${q}`, 0))));
	const publico = canal(G, '720000000000000039', 'geral', 0);
	const emojis = require(`${SRC}/emojis`);
	const remotos: any[] = [];
	let idEmoji = 880000000000000000n;
	await emojis.sincronizarIcones({ get: async () => ({ items: remotos.map((e) => ({ ...e })) }), post: async (_r: string, { body }: any) => (remotos.push({ id: String(idEmoji++), name: body.name, animated: false }), remotos.at(-1)), delete: async () => {} }, BOT_ID);
	emojis.marcarTemaEscolhido();
	registroCentral.carregarRegistro();
	const modulo = registroCentral.moduloDeclarado('premios');
	const listaDeCanais = () => conferirReg.dependenciasDe(G, modulo, 'canais').itens;
	for (const n of ['Logs de Roleta Robux', 'Logs de Raspadinha Pix', 'Logs de pagamentos de prêmios', 'Logs de alterações no estoque']) ok(listaDeCanais().some((x: any) => x.nome === n), `Configurações → Canais: ${n}`);

	console.log('Ligar');
	let x: any = await clicar(G, 'botao', ID_PRM.inicio, gestor);
	ok(/Falta escolher o servidor/.test(x.texto) && botaoDe(x.ultimo, ID_PRM.aqui).disabled, 'sem servidor escolhido: só explica', x.texto);
	await clicar(G, 'botao', ID_PRM.aqui, gestor);
	igual(B.premios().guildId, null, 'a gestão não escolhe o servidor');
	x = await clicar(G, 'botao', ID_PRM.inicio, dono);
	ok(!botaoDe(x.ultimo, ID_PRM.aqui).disabled, 'o dono do bot escolhe');
	await clicar(G, 'botao', ID_PRM.aqui, dono);
	igual(B.premios().guildId, G.id, 'escolhido');
	x = await clicar(G, 'botao', ID_PRM.ligar, gestor);
	ok(!B.premios().config.ativo && /Falta/.test(x.texto), 'não liga sem produto', x.texto);
	x = await clicar(G, 'botao', `${ID_PRM.produtos}:pix`, gestor);
	checarPainel('produtos', x.ultimo);
	ok(menusDe(x.ultimo)[0].options[0].value === 'prod_rasp', 'a raspadinha vem primeiro');
	await clicar(G, 'lista', `${ID_PRM.escolher}:pix`, gestor, { values: ['prod_rasp'] });
	x = await clicar(G, 'botao', `${ID_PRM.produtos}:robux`, gestor);
	ok(!menusDe(x.ultimo)[0].options.some((o: any) => o.value === 'prod_rasp'), 'o mesmo produto não serve para os dois');
	await clicar(G, 'lista', `${ID_PRM.escolher}:robux`, gestor, { values: ['prod_rol', 'prod_rasp'] });
	igual(B.premios().config.produtos.robux.map((p: any) => p.id), ['prod_rol'], 'nem mandando direto');
	x = await clicar(G, 'modal', `${ID_PRM.modal}:buscar:robux`, gestor, { campos: { nome: 'fort' } });
	ok(menusDe(x.ultimo)[0].options.some((o: any) => o.value === 'prod_jogo') && menusDe(x.ultimo)[0].options.some((o: any) => o.value === 'prod_rol' && o.default), 'busca, mantendo o escolhido');
	x = await clicar(G, 'botao', ID_PRM.canais, gestor);
	checarPainel('canais', x.ultimo);
	for (const q of ['robux', 'pagamentos', 'estoque']) await clicar(G, 'canais', `${ID_PRM.canal}:${q}`, gestor, { values: [cx[q].id] });
	await clicar(G, 'canais', `${ID_PRM.canal}:pix`, gestor, { values: [publico.id] });
	x = await clicar(G, 'botao', ID_PRM.ligar, gestor);
	ok(!B.premios().config.ativo && /todo mundo/.test(x.texto), 'canal que cliente vê não serve', x.texto);
	await listaDeCanais().find((d: any) => d.nome === 'Logs de Raspadinha Pix').salvar([cx.pix.id], {});
	igual(B.canaisDosPremios(G.id).pix, cx.pix.id, 'escolhido por Configurações → Canais');
	pedido('prod_rasp', ['PX-ANTE-0000'], { pagoEm: iso(Date.now() - 3600_000), alterado: iso() });
	x = await clicar(G, 'botao', ID_PRM.ligar, gestor);
	ok(B.premios().config.ativo && !/Falta/.test(x.texto), 'liga', x.texto);
	checarPainel('início', x.ultimo);
	igual(premios().length, 0, 'compra de antes de ligar fica de fora');

	console.log('Reabastecer');
	x = await clicar(G, 'botao', `${ID_PRM.reabastecer}:pix`, gestor);
	checarModal('reabastecer', x.modal);
	x = await clicar(G, 'modal', `${ID_PRM.modal}:reabastecer:pix`, gestor, { campos: { chaves: 'px-aaaa-0001 10,00\nPX-AAAA-0002;5\nPX-AAAA-0003\nPX-AAAA-0001 20\nruim!! 10\nPX-AAAA-0009 dez\n\nPX-AAAA-0004 R$ 20', valor: '1,00' } });
	checarPainel('conferir', x.ultimo);
	ok(/Chaves novas\*\* · 4/.test(x.texto) && /R\$ 36,00/.test(x.texto) && /Repetidas.*· 1/.test(x.texto) && /não entendi\*\* · 2/.test(x.texto) && /linha 5/.test(x.texto) && /curtos/.test(x.texto), 'mostra o que vai entrar, repetidas e linhas ruins', x.texto);
	ok(!/AAAA/.test(x.texto), 'sem mostrar os códigos');
	igual(chaves().length, 0, 'nada gravado antes de confirmar');
	const lote = idsDe(x.ultimo).find((id: string) => id.startsWith(`${ID_PRM.confirmar}:`));
	await clicar(G, 'botao', lote, dono);
	igual(chaves().length, 0, 'a lista é de quem enviou');
	const enviarLote = async (tipo: string, chavesTxt: string, valor = '', arquivo?: any) => {
		const y: any = await clicar(G, 'modal', `${ID_PRM.modal}:reabastecer:${tipo}`, gestor, { campos: { chaves: chavesTxt, valor, ...(arquivo ? { arquivo: [arquivo] } : {}) } });
		const id = idsDe(y.ultimo).find((k: string) => k.startsWith(`${ID_PRM.confirmar}:`));
		return { conferir: y, id, final: id && !botaoDe(y.ultimo, id).disabled ? await clicar(G, 'botao', id, gestor) : null } as any;
	};
	let q = await enviarLote('pix', 'PX-AAAA-0001 10,00\nPX-AAAA-0002;5\nPX-AAAA-0003\nPX-AAAA-0004 R$ 20', '1,00');
	ok(chaves().length === 4 && /Adicionei 4 chaves \(R\$ 36,00\).*Disponíveis agora: 4/.test(q.final.texto), 'adiciona e mostra o estoque', q.final.texto);
	checarPainel('estoque', q.final.ultimo);
	ok(/R\$ 20,00\*\* · 1 chave/.test(q.final.texto) && /R\$ 1,00\*\* · 1 chave/.test(q.final.texto), 'quantas por prêmio');
	igual(new Set(chaves().map((c: any) => c.numero)).size, 4, 'cada chave com o seu número');
	await clicar(G, 'botao', q.id, gestor);
	igual(chaves().length, 4, 'clicar de novo não duplica');
	q = await enviarLote('pix', 'px-aaaa-0002 50\nPX-AAAA-0005 2');
	ok(/Já cadastradas.*· 1/.test(q.conferir.texto) && /#CHAVE-0002/.test(q.conferir.texto) && chaves().length === 5 && chaveDe('0002').valor === 500, 'já cadastrada fica de fora, com o valor de antes', q.conferir.texto);
	q = await enviarLote('robux', 'PX-AAAA-0001 1000', '500', { url: 'https://cdn.discordapp.com/x.txt', size: 40 });
	ok(chaves().filter((c: any) => c.tipo === 'robux').length === 3 && chaveDe('IVO2').valor === 500 && chaveDe('IVO1').valor === 1000, 'arquivo .txt; o mesmo código em outro produto é outra chave');
	const ao = [RG.lerLista('pix', 'PX-JUNT-0001 3', null).novas, RG.lerLista('pix', 'PX-JUNT-0001 9', null).novas];
	RG.reabastecer('pix', ao[0], gestor.id);
	igual(RG.reabastecer('pix', ao[1], gestor.id).adicionadas, 0, 'dois lotes conferidos ao mesmo tempo: a chave entra uma vez');
	igual(chaveDe('0001').valor, 1000, 'valor certo');
	const disco = () => fs.readFileSync(path.join(process.env.DATA_DIR!, 'premios.json'), 'utf8');
	ok(!/AAAA|JUNT|ARQU/.test(disco()), 'nenhum código legível no disco');

	console.log('Compra da Raspadinha');
	const p1 = pedido('prod_rasp', ['PX-AAAA-0001'], { campos: pix('529.982.247-25'), junto: true, total: 9999 });
	await Promise.all([L.lerLojaJa(client), L.lerLojaJa(client)]);
	await L.lerLojaJa(client);
	let [a] = doPedido(p1.id);
	ok(doPedido(p1.id).length === 1 && a.status === 'aguardando' && a.valor === 1000 && a.chave === chaveDe('0001').numero && a.pago === 500, 'reconhecida uma vez, com o valor cadastrado', a);
	igual(chaveDe('0001').status, 'reservada', 'chave reservada');
	igual(B.ganhadorDo(a), { nome: 'Maria Silva', contato: '52998224725', outro: null }, 'cliente e chave Pix');
	await C.postarPremios(G);
	await _filasVazias();
	const posts = cx.pix.mensagens;
	igual(posts.length, 1, 'um aviso no canal');
	const tp = textos(posts[0].p);
	for (const y of [p1.id, 'Maria Silva', '#CHAVE-0001', 'R$ 10,00', 'R$ 5,00', 'Aguardando pagamento', '<t:']) ok(tp.includes(y), `o aviso tem ${y}`, tp);
	checarPainel('aviso', posts[0].p);
	ok(/Chave reservada/.test(textos(cx.estoque.mensagens.at(-1).p)) || cx.estoque.mensagens.some((m: any) => /Chave reservada/.test(textos(m.p))), 'registro da reserva');
	ok(!loja.chamadas.some((c) => !c.startsWith('GET ')), 'a loja só é lida');

	console.log('Compra da Roleta');
	const p2 = pedido('prod_rol', ['Seu código RN-ARQU-IVO1 obrigado'], { campos: [{ name: 'Usuário do Roblox', value: '@Player_1' }] });
	await L.lerLojaJa(client);
	await C.postarPremios(G);
	const [rb] = doPedido(p2.id);
	ok(rb.tipo === 'robux' && rb.valor === 1000 && rb.status === 'aguardando' && rb.pago === 550, 'roleta reconhecida sem confundir', rb);
	const tr = textos(cx.robux.mensagens.at(-1).p);
	ok(tr.includes('`Player_1`') && /1\.000 Robux/.test(tr) && /Aguardando entrega/.test(tr) && posts.length === 1, 'aviso no canal da roleta', tr);

	console.log('Divergências');
	const ver = async (p: any) => (await L.lerLojaJa(client), doPedido(p.id));
	[a] = await ver(pedido('prod_rasp', ['PX-NAOO-7777'], { campos: pix('529.982.247-25') }));
	ok(a.status === 'analise' && a.valor === null && /não está cadastrado/.test(a.motivo), 'código fora do estoque: em análise, sem inventar valor', a);
	const orfao = a.numero;
	[a] = await ver(pedido('prod_rasp', ['PX-AAAA-0001'], { nome: 'Outro' }));
	ok(a.status === 'analise' && a.chave === null && /já está no prêmio #PREMIO-0001/.test(a.motivo), 'chave repetida em outro pedido não vira outro prêmio', a);
	[a] = await ver(pedido('prod_rol', ['PX-AAAA-0002']));
	ok(a.status === 'analise' && a.chave === null && chaveDe('0002').status === 'disponivel', 'código da raspadinha na roleta não vale', a);
	[a] = await ver(pedido('prod_rasp', ['PX-AAAA-0002'], { campos: pix('123') }));
	ok(a.status === 'analise' && a.valor === 500 && /chave Pix informada na compra não vale/.test(a.motivo), 'chave Pix torta: em análise', a);
	const p0003 = pedido('prod_rasp', ['PX-AAAA-0003'], { banido: true });
	[a] = await ver(p0003);
	ok(a.status === 'analise' && /banidos/.test(a.motivo), 'comprador banido', a);
	await _filasVazias();
	ok(cx.pix.mensagens.some((m: any) => /Prêmio em análise/.test(textos(m.p))), 'a equipe é avisada');
	q = await enviarLote('pix', 'PX-NAOO-7777 20');
	a = premios().find((p: any) => p.numero === orfao);
	ok(a.status === 'aguardando' && a.valor === 2000 && /1 compra que esperava/.test(q.final.texto), 'reabastecer identifica quem esperava', a);

	console.log('Entrega atrasada e reembolso');
	const tarde = pedido('prod_rasp', [], { quantidade: 2 });
	igual((await ver(tarde)).length, 0, 'sem o código ainda: espera');
	ok(B.premios().esperando[tarde.id], 'na lista de espera');
	andar(31 * MIN);
	await L.lerLojaJa(client);
	igual(doPedido(tarde.id).map((p: any) => p.status), ['analise', 'analise'], '30 minutos depois, a equipe fica sabendo');
	tarde.line_items[0].deliveries = [{ id: 'dlv_t0', content: 'PX-AAAA-0004' }, { id: 'dlv_t1', content: 'PX-AAAA-0005' }];
	await L.lerLojaJa(client);
	igual(doPedido(tarde.id).map((p: any) => [p.status, p.valor]), [['aguardando', 2000], ['aguardando', 200]], 'o código chega e completa os mesmos prêmios');
	ok(!B.premios().esperando[tarde.id], 'sai da espera');
	tarde.payment_status = 'refunded';
	tarde.updated_at = iso();
	await L.lerLojaJa(client);
	ok(doPedido(tarde.id).every((p: any) => p.status === 'analise' && p.reembolsado && /reembolsada/.test(p.motivo)), 'reembolso vai para análise');

	console.log('Falha da loja');
	loja.fora = true;
	for (let k = 0; k < 3; k++) await L.lerLojaJa(client);
	await _filasVazias();
	ok(cx.pix.mensagens.some((m: any) => /Erro de integração/.test(textos(m.p))) && L.leituraDosPremios().motivo, 'erro de integração registrado');
	const naQueda = pedido('prod_rasp', ['PX-JUNT-0001'], { nome: null });
	loja.fora = false;
	[a] = await ver(naQueda);
	ok(a.valor === 300 && a.status === 'aguardando', 'a compra feita na queda é reconhecida depois', a);

	console.log('Pagamentos');
	const n1 = premios()[0].numero;
	for (const quem of [cliente, suporte]) {
		x = await clicar(G, 'botao', `${ID_PRP.ver}:${n1}`, quem);
		ok(/Só quem cuida dos prêmios/.test(x.texto + JSON.stringify(x.respostas)) && !/Maria|52998224725/.test(x.texto + JSON.stringify(x.respostas)), 'sem a função não vê nada');
		await clicar(G, 'botao', `${ID_PRP.mudar}:${n1}:processando`, quem);
		await clicar(G, 'modal', `${ID_PRP.modal}:mudar:${n1}:pago`, quem, { campos: { valor: '10', nota: '' } });
		x = await clicar(G, 'botao', `${ID_PRP.contato}:${n1}`, quem);
		ok(!JSON.stringify([x.respostas, x.followUps]).includes('52998224725'), 'nem a chave Pix');
		for (const id of [ID_PRM.inicio, `${ID_PRM.codigo}:1`, `${ID_PRM.reabastecer}:pix`]) {
			x = await clicar(G, 'botao', id, quem);
			ok(!x.modal && !/PX-AAAA|Reconhecimento/.test(JSON.stringify(x.respostas) + x.texto), `nem ${id}`);
		}
	}
	igual(premios()[0].status, 'aguardando', 'ninguém de fora mudou');
	x = await clicar(G, 'botao', `${ID_PRM.reabastecer}:pix`, pagador);
	ok(!x.modal, 'quem só paga não reabastece');
	x = await clicar(G, 'botao', `${ID_PRP.ver}:${n1}`, pagador);
	checarPainel('pagamento', x.ultimo);
	ok(!JSON.stringify(x.ultimo).includes('52998224725'), 'a chave Pix aparece escondida no painel');
	x = await clicar(G, 'botao', `${ID_PRP.contato}:${n1}`, pagador);
	ok(JSON.stringify([x.respostas, x.followUps]).includes('52998224725'), 'quem paga vê a chave inteira, só para ele');
	await clicar(G, 'botao', `${ID_PRP.mudar}:${n1}:processando`, pagador);
	igual(premios()[0].status, 'processando', 'em processamento');
	x = await clicar(G, 'botao', `${ID_PRP.mudar}:${n1}:pago`, pagador);
	checarModal('pago', x.modal);
	ok(premios()[0].status === 'processando', 'pago só com a confirmação');
	x = await clicar(G, 'modal', `${ID_PRP.modal}:mudar:${n1}:pago`, pagador, { campos: { valor: '100', nota: '' } });
	ok(premios()[0].status === 'processando' && /não é o do prêmio/.test(x.texto), 'valor digitado errado não passa', x.texto);
	await clicar(G, 'modal', `${ID_PRP.modal}:mudar:${n1}:pago`, pagador, { campos: { valor: '10,00', nota: 'E2E123' } });
	const pg = premios()[0];
	ok(pg.status === 'pago' && pg.historico.at(-1).por === pagador.id && pg.historico.at(-1).em > 0 && chaveDe('0001').status === 'utilizada', 'pago, com quem e quando, e a chave utilizada', pg.historico);
	await _filasVazias();
	ok(cx.pagamentos.mensagens.some((m: any) => /Pagamento atualizado/.test(textos(m.p)) && textos(m.p).includes(pagador.id)), 'registro do pagamento');
	ok(cx.estoque.mensagens.some((m: any) => /Chave utilizada/.test(textos(m.p))), 'registro da chave utilizada');
	const rejeita = (f: () => any, r: RegExp, nome: string) => { try { f(); ok(false, nome); } catch (e: any) { ok(e instanceof B.ErroDoPremio && r.test(e.message), nome, e.message); } };
	rejeita(() => RG.mudarStatus(n1, 'aguardando', dono.id), /não dá para ir direto/, 'pago não volta para aguardando');
	rejeita(() => RG.mudarStatus(n1, 'cancelado', dono.id, { nota: 'x' }), /não dá/, 'pago não é cancelado');
	rejeita(() => RG.informarContato(n1, dono.id, null, 'x@y.com'), /já foi pago/, 'nem troca a chave Pix');
	rejeita(() => RG.editarValor(1, 5, dono.id), /histórico dela não muda/, 'chave vendida não muda de valor');
	rejeita(() => RG.removerChave(1, dono.id), /histórico/, 'nem é removida');
	rejeita(() => RG.ativarChave(1, false, dono.id), /histórico/, 'nem desativada');
	const semPix = doPedido(naQueda.id)[0];
	rejeita(() => RG.mudarStatus(semPix.numero, 'pago', dono.id, { valorConferido: 300 }), /falta a chave Pix/, 'sem chave Pix não vira pago');
	x = await clicar(G, 'modal', `${ID_PRP.modal}:informar:${semPix.numero}`, pagador, { campos: { contato: '11 98765-4321', nome: 'Zé' } });
	ok(B.ganhadorDo(premios().find((p: any) => p.numero === semPix.numero)).contato === '+5511987654321', 'a equipe informa', x.texto);
	rejeita(() => RG.mudarStatus(semPix.numero, 'cancelado', dono.id), /motivo/, 'cancelar pede motivo');
	await clicar(G, 'modal', `${ID_PRP.modal}:mudar:${semPix.numero}:cancelado`, pagador, { campos: { nota: 'fraude' } });
	igual(chaves().find((c: any) => c.numero === semPix.chave).status, 'desativada', 'cancelado: a chave não volta para o estoque');
	const an = doPedido(p0003.id)[0];
	rejeita(() => RG.mudarStatus(an.numero, 'pago', dono.id, { valorConferido: 100 }), /não dá/, 'em análise não vai direto para pago');
	await C.postarPremios(G);
	ok(/Pago/.test(textos(cx.pix.mensagens.find((m: any) => m.id === pg.mensagemId || textos(m.p).includes(p1.id)).p)), 'o aviso do canal acompanha');
	x = await clicar(G, 'botao', `${ID_PRP.lista}:pix:todos:0`, pagador);
	checarPainel('histórico', x.ultimo);
	x = await clicar(G, 'lista', `${ID_PRP.filtro}:pix`, pagador, { values: ['pago'] });
	ok(/Pago: 1 · R\$ 10,00/.test(x.texto), 'filtra e soma', x.texto);
	checarPainel('entregas', (await clicar(G, 'botao', `${ID_PRP.lista}:robux:abertos:0`, pagador)).ultimo);

	console.log('Chaves');
	x = await clicar(G, 'lista', ID_PRM.abrir, gestor, { values: [String(pg.chave)] });
	ok(botaoDe(x.ultimo, `${ID_PRM.valor}:${pg.chave}`).disabled && botaoDe(x.ultimo, `${ID_PRM.remover}:${pg.chave}`).disabled, 'chave usada: sem editar nem remover');
	x = await clicar(G, 'botao', `${ID_PRP.painel}:${pg.numero}`, gestor);
	ok(/#PREMIO-0001/.test(x.texto), 'da chave para o prêmio');
	const nova = RG.reabastecer('pix', RG.lerLista('pix', 'PX-LIVR-8888 7', null).novas, gestor.id) && chaveDe('8888');
	x = await clicar(G, 'lista', ID_PRM.abrir, gestor, { values: [String(nova.numero)] });
	checarPainel('chave', x.ultimo);
	checarModal('valor', (await clicar(G, 'botao', `${ID_PRM.valor}:${nova.numero}`, gestor)).modal);
	await clicar(G, 'modal', `${ID_PRM.modal}:valor:${nova.numero}`, gestor, { campos: { valor: '8,50' } });
	igual(chaveDe('8888').valor, 850, 'edita o valor');
	await clicar(G, 'botao', `${ID_PRM.ativar}:${nova.numero}:0`, gestor);
	igual(chaveDe('8888').status, 'desativada', 'desativa');
	[a] = await ver(pedido('prod_rasp', ['PX-LIVR-8888'], { campos: pix('a@b.com') }));
	ok(a.status === 'analise' && /desativada/.test(a.motivo) && a.chave === null, 'desativada não é distribuída', a);
	await clicar(G, 'botao', `${ID_PRM.ativar}:${nova.numero}:1`, gestor);
	a = premios().find((p: any) => p.numero === a.numero);
	ok(a.status === 'aguardando' && a.valor === 850, 'reativada: liga a compra que esperava', a);
	x = await clicar(G, 'botao', `${ID_PRM.codigo}:${nova.numero}`, gestor);
	ok(JSON.stringify(x.respostas).includes('PX-LIVR-8888'), 'ver o código, só para quem pediu');
	RG.reabastecer('pix', RG.lerLista('pix', 'PX-REMO-9999 7', null).novas, gestor.id);
	const rem = chaveDe('9999').numero;
	checarPainel('remover', (await clicar(G, 'botao', `${ID_PRM.remover}:${rem}`, gestor)).ultimo);
	await clicar(G, 'botao', `${ID_PRM.removerSim}:${rem}`, gestor);
	ok(!chaveDe('9999'), 'remove a que não foi usada');
	x = await clicar(G, 'botao', `${ID_PRM.historico}:pix:0`, gestor);
	checarPainel('histórico do estoque', x.ultimo);
	ok(/removida do estoque/.test(x.texto), 'a remoção fica no histórico');
	checarPainel('chaves', (await clicar(G, 'botao', `${ID_PRM.chaves}:pix:todas:0`, gestor)).ultimo);

	console.log('Remover todas');
	const doTipo = (t: string) => B.premios().chaves.filter((k: any) => k.tipo === t);
	RG.reabastecer('robux', RG.lerLista('robux', 'RN-TODA-0001 100\nRN-TODA-0002 200\nRN-TODA-0003 300', null).novas, gestor.id);
	RG.reabastecer('pix', RG.lerLista('pix', 'PX-FICA-6262 5', null).novas, gestor.id);
	const [pixAntes, premiosAntes] = [JSON.stringify(doTipo('pix')), JSON.stringify(premios())];
	const presas = doTipo('robux').filter((k: any) => k.premio !== null);
	const livres = doTipo('robux').length - presas.length;
	ok(presas.length > 0 && livres >= 3, 'há chaves usadas e livres', [presas.length, livres]);
	const antesDoSim = async () => {
		x = await clicar(G, 'botao', `${ID_PRM.limpar}:robux`, gestor);
		checarPainel('remover todas', x.ultimo);
		return botoesDe(x.ultimo)[0].custom_id as string;
	};
	const sim = await antesDoSim();
	ok(x.texto.includes(String(livres)) && doTipo('robux').length === presas.length + livres, 'pergunta antes, com a quantidade, sem tirar nada', x.texto);
	// Outra pessoa cadastra uma chave antes do "sim"
	RG.reabastecer('robux', RG.lerLista('robux', 'RN-NOVA-7171 400', null).novas, gestor.id);
	x = await clicar(G, 'botao', sim, gestor);
	igual(doTipo('robux').map((k: any) => k.numero).sort(), [...presas.map((k: any) => k.numero), chaveDe('7171')?.numero].sort(), 'saem todas as livres; ficam as usadas e a que chegou depois');
	igual([JSON.stringify(doTipo('pix')), JSON.stringify(premios())], [pixAntes, premiosAntes], 'as da Raspadinha e os prêmios não mudam');
	ok(x.texto.includes(`Removi ${livres} chaves`), 'diz quantas saíram', x.texto);
	await clicar(G, 'botao', await antesDoSim(), gestor);
	igual(doTipo('robux').length, presas.length, 'de novo: sai a que faltava');
	x = await clicar(G, 'botao', `${ID_PRM.chaves}:robux:todas:0`, gestor);
	ok(botaoDe(x.ultimo, `${ID_PRM.limpar}:robux`).disabled, 'sem chave livre, o botão fica apagado');
	x = await clicar(G, 'botao', sim, gestor);
	ok(/não há mais chave/i.test(x.texto) && doTipo('robux').length === presas.length, 'um "sim" antigo não tira mais nada', x.texto);
	ok(/removeu \d+ chaves do estoque de uma vez/.test((await clicar(G, 'botao', `${ID_PRM.historico}:robux:0`, gestor)).texto), 'fica no histórico do estoque');

	// ---------- Site ----------
	console.log('Worker: resgate');
	RG.reabastecer('pix', RG.lerLista('pix', ['PX-PAGI-0001 5', 'PX-PAGI-0002 5', 'PX-PAGI-0003 5', 'PX-PAGI-0004 5', 'PX-SITE-0001 20', 'PX-SITE-0002 20'].join('\n'), null).novas, gestor.id);
	const rg = { produto: 'pix', codigo: 'px-pagi-0001', contato: 'joao@email.com', valor: 5 };
	let r = await resgatar(rg);
	ok(r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === LOJA, 'a página envia');
	igual((await resgatar(null, { metodo: 'OPTIONS' })).status, 204, 'preflight');
	for (const o of ['https://golpe.com', null]) igual((await resgatar(rg, { origin: o })).status, 403, `origem ${o}`);
	igual((await resgatar(rg, { e: { DISCORD_WEBHOOK: 'x' } })).status, 503, 'sem fila');
	for (const [k, v] of [['produto', 'x'], ['produto', '__proto__'], ['codigo', '<b>'], ['contato', ''], ['valor', -1], ['valor', '5'], ['valor', 5.555]] as any) igual((await resgatar({ ...rg, [k]: v })).status, 400, `${k} = ${v}`);
	ok(naFila().length === 1 && JSON.parse(naFila()[0].dados).valor_premio === 500, 'só o certo entrou, em centavos');
	await resgatar(rg);
	igual(naFila().length, 1, 'clique duplo conta uma vez');
	igual((await resgatar({ ...rg, codigo: 'PX-ROBO-0001', site: 'x' })).status, 200, 'robô: finge que deu certo');
	const st: number[] = [];
	for (let k = 0; k < 5; k++) st.push((await resgatar({ ...rg, codigo: `PX-TENT-000${k}` }, { ip: '7.7.7.7' })).status);
	igual(st, [200, 200, 200, 429, 429], 'quem fica tentando códigos é segurado');
	env.DB = new D1();
	W._esquecerLimites();

	console.log('Worker: compra assinada');
	const ev = { evento: 'evento-00001', produto: 'raspadinha_pix', pedido: 'ord_SITE1', cliente: 'Ana', contato: 'ana@email.com', codigo: 'PX-SITE-0001', valor_premio: 20, valor_pago: 5.5, data: iso() };
	igual((await comprar(ev, { segredo: 'outro' })).status, 401, 'outro segredo');
	igual((await comprar(ev, { assinado: JSON.stringify({ ...ev, valor_premio: 1 }) })).status, 401, 'corpo mexido');
	igual((await comprar(ev, { ts: Math.floor(Date.now() / 1000) - 400 })).status, 401, 'evento velho repetido');
	igual((await comprar(ev, { cabecalhos: { 'X-Kiro-Assinatura': 'sha256=zz' } })).status, 401, 'assinatura torta');
	igual((await comprar(ev, { e: { ...env, SEGREDO_SITE: undefined } })).status, 503, 'sem o segredo configurado');
	igual((await comprar(ev, { e: { ...env, SEGREDO_SITE: SEGREDO }, segredo: SEGREDO })).status, 503, 'o mesmo segredo do bot não serve');
	for (const k of ['evento', 'produto', 'pedido', 'codigo', 'valor_premio']) igual((await comprar({ ...ev, [k]: undefined })).status, 400, `sem ${k}`);
	igual(naFila().length, 0, 'nada disso entrou');
	igual(await (await comprar(ev)).json(), { ok: true, repetido: false }, 'aceita');
	igual(await (await comprar(ev)).json(), { ok: true, repetido: true }, 'o mesmo evento conta uma vez');

	console.log('Bot lê o site');
	fila.salvarConexaoDoSite({ url: URL_DO_WORKER, segredo: SEGREDO }, G.id);
	await fila.lerFila(client);
	[a] = doPedido('ord_SITE1');
	ok(a?.status === 'aguardando' && a.valor === 2000 && a.pago === 550 && a.origem === 'site' && B.ganhadorDo(a).nome === 'Ana', 'compra do site reconhecida', a);
	ok(naFila().every((l: any) => l.dados === null), 'o Worker apagou os dados');
	loja.pedidos.push({ ...pedido('prod_rasp', ['PX-SITE-0001'], { id: 'ord_SITE1' }) });
	loja.pedidos.pop();
	await L.lerLojaJa(client);
	igual(doPedido('ord_SITE1').length, 1, 'o mesmo pedido, lido na loja, não vira outro prêmio');
	await comprar({ ...ev, evento: 'evento-00002', pedido: 'ord_SITE2', codigo: 'PX-SITE-0002', valor_premio: 50 });
	await fila.lerFila(client);
	[a] = doPedido('ord_SITE2');
	ok(a.status === 'analise' && a.valor === 2000 && /o site mostrou R\$ 50,00, mas o cadastro da chave diz R\$ 20,00/.test(a.motivo), 'valor diferente do cadastro: vale o cadastro, em análise', a.motivo);

	// Resgate depois da compra
	const comCompra = pedido('prod_rasp', ['PX-PAGI-0001']);
	await L.lerLojaJa(client);
	await resgatar(rg);
	await fila.lerFila(client);
	[a] = doPedido(comCompra.id);
	ok(B.ganhadorDo(a).contato === 'joao@email.com' && a.status === 'aguardando' && a.resgatadoEm, 'o resgate junta a chave Pix à compra', a);
	W._esquecerLimites();
	await resgatar({ ...rg, contato: 'ladrao@email.com' });
	await fila.lerFila(client);
	[a] = doPedido(comCompra.id);
	ok(a.status === 'analise' && B.ganhadorDo(a).contato === 'joao@email.com' && B.ganhadorDo(a).outro === 'ladrao@email.com', 'outra chave Pix para o mesmo código: em análise, sem trocar', a);
	// Resgate antes da compra
	await resgatar({ ...rg, codigo: 'PX-PAGI-0002' });
	await fila.lerFila(client);
	a = premios().at(-1);
	ok(a.origem === 'pagina' && a.status === 'analise' && a.pedidoId === null && a.avisarEm > Date.now(), 'sem compra: nunca vai sozinho para pagamento', a);
	const antes = cx.pix.mensagens.length;
	await C.postarPremios(G);
	igual(cx.pix.mensagens.length, antes, 'espera a compra aparecer antes de avisar');
	const logo = pedido('prod_rasp', ['PX-PAGI-0002'], { nome: 'João' });
	await L.lerLojaJa(client);
	[a] = doPedido(logo.id);
	ok(a.origem === 'loja' && a.status === 'aguardando' && B.ganhadorDo(a).nome === 'João' && doPedido(logo.id).length === 1, 'a compra confirma o resgate', a);
	await resgatar({ ...rg, codigo: 'PX-PAGI-0003' });
	await fila.lerFila(client);
	andar(20 * MIN);
	await C.postarPremios(G);
	const golpe = pedido('prod_rasp', ['PX-PAGI-0003']);
	await L.lerLojaJa(client);
	[a] = doPedido(golpe.id);
	ok(a.status === 'analise' && /antes desta compra/.test(a.motivo), 'código usado muito antes da compra: em análise', a.motivo);

	console.log('Falhas e reprocessar');
	W._esquecerLimites();
	await resgatar({ ...rg, codigo: 'PX-FALT-0001', contato: 'segredo@email.com' });
	await fila.lerFila(client);
	igual(B.premios().falhas.length, 1, 'código que não existe vira falha');
	ok(!disco().includes('segredo@email.com'), 'cifrada no disco');
	const fid = B.premios().falhas[0].id;
	x = await clicar(G, 'botao', `${ID_PRM.falhas}:0`, gestor);
	checarPainel('falhas', x.ultimo);
	checarPainel('falha', (await clicar(G, 'lista', ID_PRM.falha, gestor, { values: [fid] })).ultimo);
	await clicar(G, 'botao', `${ID_PRM.reprocessar}:${fid}`, gestor);
	igual(B.premios().falhas.length, 1, 'continua enquanto o motivo existir');
	RG.reabastecer('pix', RG.lerLista('pix', 'PX-FALT-0001 5', null).novas, gestor.id);
	await clicar(G, 'botao', `${ID_PRM.reprocessar}:${fid}`, gestor);
	ok(B.premios().falhas.length === 0 && premios().at(-1).final === '0001' && premios().at(-1).origem === 'pagina', 'reprocessada');
	B.transacao((e: any) => { for (let k = 0; k < 300; k++) e.falhas.push({ id: `f${k}`, em: 1, tipo: 'pix', daPagina: k !== 0, motivo: 'x', evento: '' }); });
	RG.guardarFalha('nova', 'pix', true, 'y', {});
	ok(B.premios().falhas.length === 300 && B.premios().falhas.some((f: any) => f.id === 'f0') && !B.premios().falhas.some((f: any) => f.id === 'f1'), 'lista cheia: saem primeiro as da página');
	await clicar(G, 'botao', `${ID_PRM.dispensar}:nova`, gestor);
	igual(B.premios().falhas.length, 299, 'dispensar');
	B.transacao((e: any) => void (e.falhas = []));

	console.log('Disco e reinício');
	RG.reabastecer('pix', RG.lerLista('pix', 'PX-DISC-0001 5\nPX-DISC-0002 5', null).novas, gestor.id);
	const semDisco = pedido('prod_rasp', ['PX-DISC-0001'], { campos: pix('a@b.com') });
	const tmp = path.join(process.env.DATA_DIR!, 'premios.json.tmp');
	fs.mkdirSync(tmp);
	const errosAntes = errosNoConsole.length;
	await L.lerLojaJa(client);
	ok(doPedido(semDisco.id).length === 0 && chaves().filter((c: any) => c.status === 'disponivel' && c.final === '0001' && c.valor === 500).length >= 1, 'disco cheio: nada reservado pela metade');
	fs.rmdirSync(tmp);
	errosNoConsole.length = errosAntes;
	B._esquecerPremios();
	await L.lerLojaJa(client);
	igual(doPedido(semDisco.id).map((p: any) => p.status), ['aguardando'], 'com o disco de volta, reconhece uma vez');
	const total = premios().length;
	B.transacao((e: any) => void (e.marca = iso(0)));
	B._esquecerPremios();
	await L.lerLojaJa(client);
	igual(premios().length, total, 'reler tudo depois de reiniciar não duplica nada');
	const usadas = premios().map((p: any) => p.chave).filter((c: any) => c !== null);
	igual(new Set(usadas).size, usadas.length, 'nenhuma chave em dois prêmios');
	ok(chaves().every((c: any) => (c.premio === null) === (c.status === 'disponivel' || (c.status === 'desativada' && c.premio === null))), 'status e prêmio combinam');

	console.log('Avisos');
	const qtd = () => cx.pix.mensagens.length;
	await C.postarPremios(G);
	await _filasVazias();
	const bomEnvio = cx.pix.send;
	const novoP = pedido('prod_rasp', ['PX-DISC-0002'], { campos: pix('a@b.com') });
	await L.lerLojaJa(client);
	await _filasVazias();
	const q0 = qtd();
	cx.pix.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All);
	await C.postarPremios(G);
	igual(qtd(), q0, 'canal que ficou público não recebe');
	ok(/todo mundo/.test(C.ultimoErroDosAvisos()?.motivo ?? ''), 'e o motivo aparece', C.ultimoErroDosAvisos());
	soEquipe(cx.pix);
	C._esquecerAvisos();
	await Promise.all([C.postarPremios(G), C.postarPremios(G)]);
	ok(cx.pix.mensagens.filter((m: any) => textos(m.p).includes(novoP.id)).length >= 1 && doPedido(novoP.id)[0].aviso === 'ok' && qtd() === q0 + 1, 'canal arrumado: sai uma vez');
	const depois = qtd();
	await C.postarPremios(G);
	igual(qtd(), depois, 'e não repete');

	console.log('Pedido antigo, desligar e outro servidor');
	const antigo = pedido('prod_rasp', ['PX-ANTI-0001'], { pagoEm: '2026-01-01T00:00:00Z', alterado: '2026-01-01T00:00:00Z' });
	RG.reabastecer('pix', RG.lerLista('pix', 'PX-ANTI-0001 5', null).novas, gestor.id);
	checarModal('pedido', (await clicar(G, 'botao', ID_PRM.pedido, gestor)).modal);
	for (const [id, m] of [['ord_NADA', /não achei/i], ['lixo/../', /não achei/i], [tarde.id, /reembolsado/], [pedido('prod_jogo', ['conta']).id, /nenhum dos produtos/]] as any) {
		x = await clicar(G, 'modal', `${ID_PRM.modal}:pedido`, gestor, { campos: { id } });
		ok(m.test(x.texto), `buscar ${id}`, x.texto.slice(0, 300));
	}
	await clicar(G, 'modal', `${ID_PRM.modal}:pedido`, gestor, { campos: { id: antigo.id } });
	igual(doPedido(antigo.id).length, 1, 'traz um pedido antigo');
	await clicar(G, 'botao', ID_PRM.ligar, gestor);
	W._esquecerLimites();
	igual(B.premios().config.ativo, false, 'desliga');
	const G2 = criarServidor('820000000000000001', 'Outro Servidor', DONO);
	x = await clicar(G2, 'botao', ID_PRM.inicio, G2.members.cache.get(DONO));
	ok(/em outro servidor/.test(x.texto), 'outro servidor não vê nada', x.texto);
	for (const id of [`${ID_PRP.lista}:pix:todos:0`, `${ID_PRP.contato}:${n1}`, `${ID_PRP.ver}:${n1}`, `${ID_PRM.chaves}:pix:todas:0`, `${ID_PRM.codigo}:1`]) {
		x = await clicar(G2, 'botao', id, G2.members.cache.get(DONO));
		ok(!/Maria|52998224725|PX-AAAA|#PREMIO|#CHAVE/.test(JSON.stringify([x.respostas, x.followUps]) + x.texto), `nem por ${id}`);
	}
	x = await clicar(G, 'botao', 'cfg:inicio', dono);
	checarPainel('Configurações', x.ultimo);
	ok(idsDe(x.ultimo).includes(ID_PRM.inicio), 'Configurações → Prêmios');
	x = await clicar(G, 'botao', 'painel:ir:configuracoes', pagador);
	ok(/Pagamentos de prêmios/.test(x.texto), 'quem só paga entra direto nos pagamentos', x.texto);

	console.log('Dados à vista');
	await _filasVazias();
	const todas = Object.values(cx).flatMap((c: any) => c.mensagens.map((m: any) => textos(m.p) + JSON.stringify(m.p))).join('\n') + publico.mensagens.length;
	for (const y of ['52998224725', '529.982.247-25', 'joao@email.com', 'ladrao@email.com', '11987654321', 'PX-AAAA', 'PX-PAGI', 'maria@segredo.com', 'senha-da-conta']) {
		ok(!todas.includes(y), `nenhum canal tem ${y}`);
		ok(!disco().includes(y) && !registro.some((l: string) => l.includes(y)), `nem o disco e os registros`);
	}
	igual(publico.mensagens.length, 0, 'nada no canal público');

	console.log('Arquivo estragado');
	const arq = path.join(process.env.DATA_DIR!, 'premios.json');
	const numero = premios().length;
	B.transacao((e: any) => void (e.config.ativo = true));
	B.transacao((e: any) => void (e.marca = e.marca));
	fs.writeFileSync(arq, '{estragado');
	B._esquecerPremios();
	ok(premios().length === numero && B.premios().config.ativo === false && fs.readdirSync(process.env.DATA_DIR!).some((n: string) => n.startsWith('premios.json.corrompido')), 'recupera da cópia, desligado para conferir');
	fs.writeFileSync(arq, '{estragado');
	fs.rmSync(`${arq}.bak`, { force: true });
	fs.rmSync(path.join(process.env.DATA_DIR!, 'backups-premios'), { recursive: true, force: true });
	B._esquecerPremios();
	let erro = '';
	try { B.premios(); } catch (e: any) { erro = e.message; }
	ok(/não consegui ler/.test(erro), 'sem cópia: para, em vez de esquecer as chaves usadas');
	ok(/não consigo ler/.test((await clicar(G, 'botao', 'cfg:inicio', dono)).texto), 'e as Configurações continuam abrindo');
	ok(!errosNoConsole.filter((e) => !/SQLite is an experimental/.test(e)).length, 'nenhum erro no console', errosNoConsole.slice(0, 3));
	console.log(`\n${falhas ? `${falhas} falhas em ` : ''}${checagens} conferências${falhas ? '' : ' certas'}`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('❌ parou:', e);
	process.exit(1);
});
