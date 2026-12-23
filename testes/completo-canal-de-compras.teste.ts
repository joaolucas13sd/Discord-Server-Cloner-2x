/* Canal de compras: leitura dos pedidos, comprovante, postagem e painel. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, MessageFlags, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, botoesDe, campos, canal, cargo, checagens, checarPainel, clicar, client, comoJson, criarServidor, escrever, esperar, falhas, idsDe, igual, membro, mensagem, novoId, ok, textos, usuario } from './apoio/discord';

const R = SRC;
const { PNG } = require('pngjs');
const jpegJs = require('jpeg-js');

/** Um PNG de uma cor só. */
function pngDeCor(rgb: number[], lado = 64): Buffer {
	const png = new PNG({ width: lado, height: lado });
	for (let i = 0; i < png.data.length; i += 4) {
		png.data[i] = rgb[0];
		png.data[i + 1] = rgb[1];
		png.data[i + 2] = rgb[2];
		png.data[i + 3] = 255;
	}
	return PNG.sync.write(png);
}
function jpgDeCor(rgb: number[], w = 300, h = 160): Buffer {
	const data = Buffer.alloc(w * h * 4);
	for (let i = 0; i < data.length; i += 4) {
		data[i] = rgb[0];
		data[i + 1] = rgb[1];
		data[i + 2] = rgb[2];
		data[i + 3] = 255;
	}
	return jpegJs.encode({ data, width: w, height: h }, 90).data;
}
/** A mesma imagem é conferida em muitos pontos: abro uma vez só. */
const imagensAbertas = new WeakMap<Buffer, any>();
const pixel = (jpg: Buffer, x: number, y: number) => {
	let img = imagensAbertas.get(jpg);
	if (!img) imagensAbertas.set(jpg, (img = jpegJs.decode(jpg, { useTArray: true })));
	const i = (y * img.width + x) * 4;
	return { w: img.width, h: img.height, rgb: [img.data[i], img.data[i + 1], img.data[i + 2]] };
};
const perto = (a: number[], b: number[], tol = 40) => a.every((v, k) => Math.abs(v - b[k]) <= tol);
const hexRgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

// ---------- Dados sensíveis de mentira: nenhum pode aparecer em lugar nenhum ----------
const SEGREDOS = [
	'cliente.secreto@exemplo.com',
	'123.456.789-00',
	'12.345.678/0001-99',
	'+5511999990000',
	'200.1.2.3',
	'00020126PIXSECRETO',
	'tok_SECRETO',
	'https://pagamento.exemplo.com/sessao-secreta',
	'Rua Secreta',
	'LOGIN:usuario SENHA:segredo123',
	'NickSecreto',
	'silva',
	'Silva',
	'cpn_SECRETO',
	'aff_SECRETO',
	'utm-secreta',
];
const saidaDoConsole: string[] = [];
for (const k of ['log', 'warn', 'error', 'info'] as const) {
	const original = console[k];
	console[k] = (...a: any[]) => {
		saidaDoConsole.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
		original(...a);
	};
}

// ---------- A loja de mentira ----------
const LOJA = { id: 'loja1', name: 'Loja Exemplo Games', url: 'https://lojaexemplo.com.br', icon: 'https://img.exemplo.com/icone.png', banner_url: null, currency: 'BRL' };
const produto = (id: string, nome: string, cat: string, preco: number, img: string | null, extra: any = {}) => ({
	id,
	name: nome,
	url: `https://lojaexemplo.com.br/p/${id}`,
	description: '',
	category_id: cat,
	unit_amount: preco,
	compare_at_amount: null,
	currency: 'BRL',
	active: true,
	has_variants: false,
	available_quantity: 10,
	inventory_tracked: true,
	delivery: { type: 'stock', automatic: true },
	images: img ? [{ url: img, position: 0 }] : [],
	created_at: '2026-01-01T00:00:00Z',
	updated_at: '2026-01-01T00:00:00Z',
	...extra,
});
const lojaFalsa: any = {
	semPedidos: false,
	limite: false,
	produtos: [
		produto('prod_robux', 'Robux 1000', 'cat_roblox', 3490, 'https://img.exemplo.com/robux.png'),
		produto('prod_nitro', 'Discord Nitro Mensal', 'cat_discord', 1990, 'https://img.exemplo.com/nitro.png'),
		produto('prod_gift', 'Gift Card Steam', 'cat_gift', 5000, 'https://img.exemplo.com/gift.webp', { has_variants: true }),
		produto('prod_spotify', 'Spotify Premium', 'cat_gift', 990, 'https://img.exemplo.com/spotify.jpg'),
	],
	variantes: [
		{
			id: 'var_gift50',
			product_id: 'prod_gift',
			name: 'R$ 50',
			description: '',
			unit_amount: 5200,
			compare_at_amount: null,
			currency: 'BRL',
			active: true,
			available_quantity: 5,
			inventory_tracked: true,
			delivery: null,
			image: 'https://img.exemplo.com/gift50.png',
			position: 0,
			created_at: '2026-01-01T00:00:00Z',
			updated_at: '2026-01-01T00:00:00Z',
		},
	],
	categorias: [
		{ id: 'cat_roblox', name: 'Roblox' },
		{ id: 'cat_discord', name: 'Produtos Discord' },
		{ id: 'cat_gift', name: 'Gift Cards' },
	],
	pedidos: [] as any[],
};
let numeroDoPedido = 0;
/** Um pedido como a Ereemby manda, com todos os dados sensíveis preenchidos. */
function pedido(pagoEm: number, itens: { produto: string; variante?: string; nome: string; preco: number; qtd?: number }[], op: { status?: string; discordId?: string | null; nome?: string | null; metodo?: string } = {}) {
	numeroDoPedido++;
	const id = `ord_${String(numeroDoPedido).padStart(4, '0')}abcd${numeroDoPedido.toString(16)}`;
	const total = itens.reduce((n, i) => n + i.preco * (i.qtd ?? 1), 0);
	const p = {
		id,
		object: 'order',
		created_at: new Date(pagoEm - 60_000).toISOString(),
		updated_at: new Date(pagoEm).toISOString(),
		payment_status: op.status ?? 'paid',
		fulfillment_status: 'fulfilled',
		amount_subtotal: total,
		amount_discount: 0,
		amount_fee: 0,
		amount_total: total,
		currency: 'BRL',
		payment_method: op.metodo ?? 'pix',
		gateway: 'efibank',
		coupon: { id: 'cpn_SECRETO', code: 'CUPOMSECRETO' },
		affiliate_id: 'aff_SECRETO',
		paid_manually: false,
		utm: { source: 'utm-secreta' },
		paid_at: op.status && op.status !== 'paid' ? null : new Date(pagoEm).toISOString(),
		refunded_at: null,
		expires_at: null,
		customer: {
			name: op.nome === undefined ? 'joão da silva' : op.nome,
			email: 'cliente.secreto@exemplo.com',
			discord_id: op.discordId === undefined ? null : op.discordId,
			cpf: '123.456.789-00',
			cnpj: '12.345.678/0001-99',
			phone: '+5511999990000',
			ip: '200.1.2.3',
			ip_country: 'BR',
			ip_region: 'BR-SP',
			address: { line1: 'Rua Secreta, 123', city: 'São Paulo' },
		},
		line_items: itens.map((i, k) => ({
			id: `li_${id}_${k}`,
			product_id: i.produto,
			variant_id: i.variante ?? null,
			name: i.nome,
			unit_amount: i.preco,
			quantity: i.qtd ?? 1,
			deliveries: [{ id: `dlv_${k}`, object: 'delivery', content: 'LOGIN:usuario SENHA:segredo123', created_at: new Date(pagoEm).toISOString() }],
			checkout_fields: [{ label: 'Nick no jogo', value: 'NickSecreto' }],
		})),
		pix_code: '00020126PIXSECRETO',
		payment_url: 'https://pagamento.exemplo.com/sessao-secreta',
		access_token: 'tok_SECRETO',
		chat_id: null,
		customer_banned: false,
	};
	lojaFalsa.pedidos.push(p);
	return p;
}

const pedidosALoja: { metodo: string; caminho: string; params: Record<string, string> }[] = [];
const imagensPedidas: string[] = [];
globalThis.fetch = (async (url: any, op: any = {}) => {
	const u = new URL(String(url));
	if (u.hostname !== 'api.ereemby.app') {
		imagensPedidas.push(u.href);
		if (u.pathname.endsWith('.png')) return new Response(pngDeCor(u.hostname.includes('discord') ? [30, 200, 120] : [220, 60, 60]), { status: 200 });
		if (u.pathname.endsWith('.jpg')) return new Response(jpgDeCor([240, 180, 40]), { status: 200 });
		if (u.pathname.endsWith('.webp')) return new Response(Buffer.from('RIFF0000WEBPVP8 nada'), { status: 200 });
		return new Response('', { status: 404 });
	}
	pedidosALoja.push({ metodo: op.method ?? 'GET', caminho: u.pathname, params: Object.fromEntries(u.searchParams) });
	const auth = String(op.headers?.Authorization ?? '');
	if (!auth.startsWith('Bearer ') || auth === 'Bearer chave-ruim') return new Response('{}', { status: 401 });
	if ((op.method ?? 'GET') !== 'GET') throw new Error('o canal de compras nunca deveria escrever na loja');
	if (/\/stock/.test(u.pathname)) throw new Error('o canal de compras nunca deveria ler o estoque');
	const pagina = (lista: any[]) => {
		const tam = Number(u.searchParams.get('page_size') ?? 20);
		const ini = Number(u.searchParams.get('cursor') ?? 0);
		return { items: lista.slice(ini, ini + tam), next_cursor: ini + tam < lista.length ? String(ini + tam) : null };
	};
	if (u.pathname === '/api/v2/orders') {
		if (lojaFalsa.semPedidos) return new Response(JSON.stringify({ error: { code: 'insufficient_scope' } }), { status: 403 });
		if (lojaFalsa.limite) return new Response('{}', { status: 429 });
		let lista = [...lojaFalsa.pedidos];
		const status = u.searchParams.get('payment_status');
		if (status) lista = lista.filter((p) => status.split(',').includes(p.payment_status));
		const depois = u.searchParams.get('paid_after');
		if (depois) {
			if (!/^\d{4}-\d{2}-\d{2}T/.test(depois)) return new Response('{}', { status: 400 });
			lista = lista.filter((p) => p.sempre || (p.paid_at && Date.parse(p.paid_at) > Date.parse(depois)));
		}
		if (u.searchParams.get('order_by') === '-paid_at') lista = lista.filter((p) => p.paid_at).sort((a, b) => Date.parse(b.paid_at) - Date.parse(a.paid_at));
		return new Response(JSON.stringify(pagina(lista)), { status: 200 });
	}
	const rotas: Record<string, () => any> = {
		'/api/v2/store': () => LOJA,
		'/api/v2/products': () => pagina(lojaFalsa.produtos),
		'/api/v2/variants': () => pagina(lojaFalsa.variantes),
		'/api/v2/categories': () => ({ items: lojaFalsa.categorias }),
	};
	const corpo = rotas[u.pathname]?.();
	if (!corpo) return new Response('{}', { status: 404 });
	return new Response(JSON.stringify(corpo), { status: 200 });
}) as any;
delete process.env.EREEMBY_API_KEY;

const pedidosDeCompras = () => pedidosALoja.filter((p) => p.caminho === '/api/v2/orders');

(async () => {
	const ereemby = require(`${SRC}/loja/ereemby`);
	const canal = require(`${SRC}/compras/canal`);
	const banner = require(`${SRC}/compras/banner`);
	const emojis = require(`${SRC}/emojis`);
	// Os ícones como emojis do aplicativo (numa API de mentira), para os painéis usarem
	let idEmoji = 300000000000000000n;
	const remotos: any[] = [];
	await emojis.sincronizarIcones(
		{
			get: async () => ({ items: remotos.map((e) => ({ ...e })) }),
			post: async (_r: string, { body }: any) => {
				const e = { id: String(idEmoji++), name: body.name, animated: false };
				remotos.push(e);
				return e;
			},
			delete: async () => {},
		},
		BOT_ID,
	);
	ok(/^<:\w+:\d+>$/.test(emojis.icone('carrinho')), 'ícones prontos');

	// ---------- Ler o pedido ----------
	console.log('Ler os pedidos');
	const bruto = pedido(Date.now() - 1000, [{ produto: 'prod_robux', nome: 'Robux 1000', preco: 3490, qtd: 2 }], { discordId: '600000000000000010' });
	lojaFalsa.pedidos.length = 0;
	const lida = ereemby.lerCompra(bruto);
	igual(Object.keys(lida).sort(), ['cliente', 'id', 'itens', 'metodo', 'moeda', 'pagoEm', 'total'], 'compra: só os campos do canal');
	igual(Object.keys(lida.itens[0]).sort(), ['nome', 'preco', 'produtoId', 'quantidade', 'varianteId'], 'item: sem o que foi entregue nem os campos do checkout');
	igual(Object.keys(lida.cliente).sort(), ['discordId', 'nome'], 'cliente: só o Discord e o nome');
	ok(!SEGREDOS.filter((s) => s !== 'silva').some((s) => JSON.stringify(lida).includes(s)), 'compra lida: nenhum dado sensível');
	igual([lida.total, lida.itens[0].quantidade, lida.metodo, lida.cliente.discordId], [6980, 2, 'pix', '600000000000000010'], 'compra: total, quantidade, pagamento e Discord');
	igual(ereemby.lerCompra({ ...bruto, payment_status: 'pending', paid_at: null }), null, 'pendente não conta');
	igual(ereemby.lerCompra({ ...bruto, payment_status: 'refunded' }), null, 'reembolsada não conta');
	igual(ereemby.lerCompra({ ...bruto, paid_at: null }), null, 'sem a data do pagamento não conta');
	igual(ereemby.lerCompra({ ...bruto, payment_method: 'boleto' }).metodo, null, 'forma de pagamento desconhecida fica de fora');
	igual(ereemby.lerCompra({ ...bruto, customer: { ...bruto.customer, discord_id: '<@everyone>' } }).cliente.discordId, null, 'Discord inválido fica de fora');
	igual(
		['joão da silva', 'MARIA', 'ana paula souza', 'fulano@x.com', 'Cliente 123', '  ', null].map((n) => canal.nomeCurto(n)),
		['João S.', 'Maria', 'Ana S.', null, null, null, null],
		'nome curto (nunca inteiro)',
	);
	igual(banner.codigoDoPedido('ord_8f2c1a9b7e4d'), '•••• 7E4D', 'código do pedido escondido');
	const b1 = banner.barrasDoPedido('ord_1', 236);
	ok(JSON.stringify(b1) === JSON.stringify(banner.barrasDoPedido('ord_1', 236)) && JSON.stringify(b1) !== JSON.stringify(banner.barrasDoPedido('ord_2', 236)), 'código de barras: o mesmo para o mesmo pedido, outro para outro');
	ok(b1.length > 15 && b1.every(([x, w]: number[]) => x >= 0 && x + w <= 236), 'código de barras: cabe na largura');
	{
		let passou = 0;
		for (let k = 0; k < 300; k++) for (const largura of [60, 101, 150, 236, 333]) passou += banner.barrasDoPedido(`ord_${k}x`, largura).filter(([x, w]: number[]) => x < 0 || x + w > largura).length;
		igual(passou, 0, 'código de barras: nenhuma barra passa da largura (300 pedidos, 5 larguras)');
	}

	// Várias páginas: todas as compras, da mais antiga para a mais nova
	banco.salvarModulo(banco.GLOBAL, 'loja', { chave: 'chave-boa' });
	for (let k = 0; k < 150; k++) pedido(Date.now() - 30_000 + k, [{ produto: 'prod_robux', nome: `Pagina ${k}`, preco: 100 }]);
	const paginas = await ereemby.buscarComprasPagas(Date.now() - 60_000);
	igual(paginas.length, 150, 'várias páginas: as 150 compras');
	ok(paginas.every((c: any, k: number) => c.itens[0].nome === `Pagina ${k}`), 'várias páginas: da mais antiga para a mais nova');
	lojaFalsa.pedidos.length = 0;

	// ---------- Comprovante ----------
	console.log('Comprovante');
	for (const cor of Object.keys(emojis.CORES_DO_TEMA)) {
		const t0 = Date.now();
		const jpg = banner.desenharComprovante({
			cor,
			loja: { nome: 'Loja Exemplo Games', dominio: 'lojaexemplo.com.br', icone: null },
			itens: [{ nome: 'Robux 1000', detalhe: null, total: 3490, imagem: null }],
			total: 3490,
			moeda: 'BRL',
			metodo: 'pix',
			cliente: null,
			pagoEm: Date.now(),
			pedido: 'ord_teste',
			fuso: 'America/Sao_Paulo',
		});
		const tempo = Date.now() - t0;
		const p = pixel(jpg, 1140, 230);
		ok(p.w === 1200 && p.h === 560, `${cor}: 1200×560`);
		ok(perto(p.rgb, hexRgb(emojis.CORES_DO_TEMA[cor].hex), 30), `${cor}: o canhoto na cor do tema (${p.rgb} × ${emojis.CORES_DO_TEMA[cor].hex})`);
		ok(pixel(jpg, 600, 152).rgb.every((v: number) => v > 15 && v < 50), `${cor}: o corpo do ingresso escuro (${pixel(jpg, 600, 152).rgb})`);
		ok(tempo < 3000, `${cor}: desenhado em ${tempo} ms`);
		// O total no canhoto: escuro nas cores claras, branco nas outras
		const linha = Array.from({ length: 160 }, (_, k) => pixel(jpg, 910 + k, 282).rgb.reduce((a: number, b: number) => a + b, 0) / 3);
		const claro = ['branco', 'cinza', 'amarelo', 'verde', 'turquesa', 'ciano'].includes(cor);
		ok(claro ? Math.min(...linha) < 70 : Math.max(...linha) > 235, `${cor}: o total ${claro ? 'escuro' : 'branco'} no canhoto`);
	}

	// ---------- Postar ----------
	console.log('Postar');
	const g = criarServidor('900000000000000001', 'Servidor Teste', DONO);
	const dono = g.members.cache.get(DONO);
	const canalCompras = canal_(g, 'compras');
	banco.salvarModulo(banco.GLOBAL, 'loja', { chave: 'chave-boa' });
	const lidasAntes = pedidosDeCompras().length;
	ok((await canal.verificarCompras(client)) === 0 && pedidosDeCompras().length === lidasAntes, 'desligado: não lê os pedidos');

	// Abre o painel de Produtos: a seção do canal de compras
	const prod = await clicar(g, 'botao', 'prod:inicio', dono);
	checarPainel('Produtos (com o canal de compras)', prod.ultimo);
	ok(/Canal de compras/.test(textos(prod.ultimo)) && idsDe(prod.ultimo).includes('cmp:abrir'), 'Produtos: seção do canal de compras');
	const p0 = await clicar(g, 'botao', 'cmp:abrir', dono);
	checarPainel('Canal de compras (desligado)', p0.ultimo);
	ok(botoesDe(p0.ultimo).find((b) => b.custom_id === 'cmp:ligar')?.disabled, 'sem canal: Ligar desativado');
	ok(/escolher o canal das compras/.test(textos(p0.ultimo)), 'sem canal: diz o que falta');
	ok(/orders:read/.test(textos(p0.ultimo)) && /customers:read/.test(textos(p0.ultimo)), 'painel: explica as permissões da chave');
	const pc = await clicar(g, 'canais', 'cmp:canal', dono, { values: [canalCompras.id] });
	ok(/vão aparecer em/.test(textos(pc.ultimo)) && !botoesDe(pc.ultimo).find((b) => b.custom_id === 'cmp:ligar')?.disabled, 'canal escolhido: Ligar liberado');

	// Ligar sem a permissão orders:read: não liga
	lojaFalsa.semPedidos = true;
	const semPerm = await clicar(g, 'botao', 'cmp:ligar', dono);
	ok(/Não liguei: a chave da API não tem a permissão orders:read/.test(textos(semPerm.ultimo)) && /Chave da loja/.test(textos(semPerm.ultimo)), 'sem orders:read: não liga e explica');
	igual(banco.lerModulo(g.id, 'compras', () => ({})).ativo, false, 'sem orders:read: continua desligado');
	lojaFalsa.semPedidos = false;

	// Uma compra de antes de ligar não aparece
	pedido(Date.now() - 5 * 60_000, [{ produto: 'prod_robux', nome: 'Robux 1000', preco: 3490 }]);
	const lig = await clicar(g, 'botao', 'cmp:ligar', dono);
	checarPainel('Canal de compras (ligado)', lig.ultimo);
	const cfg1 = banco.lerModulo(g.id, 'compras', () => ({}));
	ok(cfg1.ativo && Math.abs(cfg1.desde - Date.now()) < 5000, 'ligado: desde agora');
	ok(/Ligado/.test(textos(lig.ultimo)) && /a partir de agora/.test(textos(lig.ultimo)), 'ligado: avisa');
	const conferiu = pedidosDeCompras().at(-1)!;
	igual(conferiu.params.page_size, '1', 'ligar confere a chave pedindo um pedido só');

	await esperar(5);
	const a = pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux 1000', preco: 3490, qtd: 2 }], { discordId: '600000000000000010' });
	await esperar(5);
	const b = pedido(Date.now(), [
		{ produto: 'prod_gift', variante: 'var_gift50', nome: 'R$ 50', preco: 5200 },
		{ produto: 'prod_nitro', nome: 'Discord Nitro Mensal', preco: 1990 },
		{ produto: 'prod_spotify', nome: 'Spotify Premium', preco: 990, qtd: 3 },
		{ produto: 'prod_robux', nome: 'Robux 1000', preco: 3490 },
	]);
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux 1000', preco: 3490 }], { status: 'pending' });
	const antes = pedidosDeCompras().length;
	igual(await canal.verificarCompras(client), 3, 'três compras lidas (uma de antes de ligar, que não sai)');
	const consulta = pedidosDeCompras()[antes];
	igual([consulta.params.payment_status, consulta.params.order_by, consulta.params.page_size], ['paid', '-paid_at', '100'], 'consulta: só as pagas, das mais novas, 100 por página');
	ok(Date.parse(consulta.params.paid_after) <= cfg1.desde - 9 * 60_000, 'consulta: começa um pouco antes de ligar');
	igual(canalCompras.mensagens.length, 2, 'postou as duas (a de antes de ligar e a pendente não)');
	const [m1, m2] = canalCompras.mensagens.map((m: any) => m.p);
	ok(/Cliente Discord Um/.test(textos(m1)) && /Robux 1000/.test(textos(m1)), 'primeira: a mais antiga, com quem comprou (Discord)');
	ok(/João S\./.test(textos(m2)) && /e mais 3 itens/.test(textos(m2)), 'segunda: o nome curto e "e mais 3 itens"');
	for (const m of [m1, m2]) {
		ok(m.files?.[0]?.name === 'compra.jpg' && Buffer.isBuffer(m.files[0].attachment) && m.files[0].attachment[0] === 0xff, 'mensagem: o comprovante em JPG');
		ok(comoJson(m).includes('attachment://compra.jpg'), 'mensagem: o comprovante na galeria');
		igual(m.allowedMentions, { parse: [] }, 'mensagem: ninguém é marcado');
		ok(m.flags & MessageFlags.IsComponentsV2, 'mensagem: componentes novos');
		const json = m.components[0].toJSON();
		igual(json.accent_color, emojis.corDoTema(), 'mensagem: a barra na cor do tema');
		ok(idsDe(m).includes('https://lojaexemplo.com.br'), 'mensagem: Ir para a loja');
		checarPainel('Mensagem da compra', m);
	}
	ok(idsDe(m1).includes('https://lojaexemplo.com.br/p/prod_robux'), 'primeira: Ver produto leva ao produto');
	ok(/<t:\d+:R>/.test(textos(m1)), 'mensagem: quando foi');
	// Itens: o barrado pelas regras vira "Produto digital"; o detalhe da variação e das unidades
	ok(/Produto digital/.test(comoJson(m2)) && !/Nitro/.test(comoJson(m2)), 'regras do Discord: o Nitro vira "Produto digital"');
	ok(!idsDe(m2).some((u) => /prod_nitro/.test(u)), 'regras do Discord: sem link para o Nitro');
	{
		// Só um item barrado: o "Ver produto" não leva a ele
		const cru = pedido(Date.now(), [{ produto: 'prod_nitro', nome: 'Discord Nitro Mensal', preco: 1990 }]);
		lojaFalsa.pedidos.pop();
		const compra = ereemby.lerCompra(cru)!;
		const ctx = await canal.contextoDasCompras();
		const montada = await canal.montarCompra(client, compra, ctx, { mostrarCliente: false }, new Set());
		igual(montada.itens.map((i: any) => i.url), [null], 'regras do Discord: o barrado fica sem link');
		const so = canal.mensagemDaCompra(compra, montada, ctx);
		ok(!idsDe(so).some((u: string) => /prod_nitro|\/p\//.test(u)) && idsDe(so).includes('https://lojaexemplo.com.br'), 'regras do Discord: só o barrado, sem Ver produto');
	}
	ok(idsDe(m2).includes('https://lojaexemplo.com.br/p/prod_gift'), 'segunda: Ver produto do primeiro item');
	ok(/comprou \*\*Gift Card Steam\*\* \(R\$ 50\) e mais 3 itens/.test(textos(m2)), 'variação: o nome do produto e a variação');
	ok(/Comprovante: Gift Card Steam \(R\$ 50\), Produto digital, Spotify Premium, Robux 1000/.test(comoJson(m2)), 'descrição da imagem: todos os itens');

	// Nenhum dado sensível em mensagem, dados ou console
	const tudo = JSON.stringify(canalCompras.mensagens.map((m: any) => ({ c: comoJson(m.p), f: m.p.files?.map((f: any) => f.name) })));
	const vazados = SEGREDOS.filter((s) => tudo.includes(s));
	igual(vazados, [], 'mensagens: nenhum dado sensível');
	const dados = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	igual(SEGREDOS.filter((s) => dados.includes(s)), [], 'dados salvos: nenhum dado sensível');
	ok(!dados.includes('Cliente Discord Um') && !dados.includes('600000000000000010'), 'dados salvos: nem quem comprou');

	// De novo: nada repetido (a consulta pega um pouco da anterior)
	igual(await canal.verificarCompras(client), 0, 'sem compra nova: nada');
	igual(canalCompras.mensagens.length, 2, 'não posta de novo');
	const ultima = pedidosDeCompras().at(-1)!;
	ok(Date.now() - Date.parse(ultima.params.paid_after) > 9 * 60_000 && Date.now() - Date.parse(ultima.params.paid_after) < 11 * 60_000, 'consulta seguinte: 10 minutos antes da anterior');
	const leitura = banco.lerModulo(banco.GLOBAL, 'compras_leitura', () => ({}));
	ok(Object.hasOwn(leitura.vistas, a.id) && Object.hasOwn(leitura.vistas, b.id), 'leitura guardada: as compras vistas');

	// Muitas de uma vez: 15 por consulta, na ordem
	for (let k = 0; k < 20; k++) {
		pedido(Date.now() - 20 + k, [{ produto: 'prod_spotify', nome: `Spotify Premium ${k}`, preco: 990 }], { nome: null });
	}
	igual(await canal.verificarCompras(client), 15, 'muitas: 15 na primeira consulta');
	igual(await canal.verificarCompras(client), 5, 'muitas: as outras 5 na seguinte');
	igual(await canal.verificarCompras(client), 0, 'muitas: e mais nada');
	const nomes = canalCompras.mensagens.slice(2).map((m: any) => /Spotify Premium (\d+)/.exec(textos(m.p))?.[1]);
	igual(nomes, Array.from({ length: 20 }, (_, k) => String(k)), 'muitas: todas, da mais antiga para a mais nova');
	ok(canalCompras.mensagens.slice(2).every((m: any) => /Um cliente/.test(textos(m.p))), 'sem nome nem Discord: "Um cliente"');

	// O bot ficou 55 minutos desligado: as compras desse tempo saem (15 por vez), e as de mais de 1 hora não
	const cfgAntiga = banco.lerModulo(g.id, 'compras', () => ({}));
	cfgAntiga.desde = Date.now() - 2 * 60 * 60_000;
	banco.salvarModulo(g.id, 'compras', cfgAntiga);
	const lt = banco.lerModulo(banco.GLOBAL, 'compras_leitura', () => ({}));
	lt.ate = Date.now() - 55 * 60_000;
	banco.salvarModulo(banco.GLOBAL, 'compras_leitura', lt);
	const atrasadas = Array.from({ length: 20 }, (_, k) => pedido(Date.now() - 50 * 60_000 + k * 1000, [{ produto: 'prod_robux', nome: `Atrasada ${k}`, preco: 100 }]));
	const estragada = pedido(Date.now() - 90 * 60_000, [{ produto: 'prod_robux', nome: 'Robux Fora do Prazo', preco: 100 }]);
	estragada.sempre = true;
	const n0 = canalCompras.mensagens.length;
	igual(await canal.verificarCompras(client), 15, 'depois de desligado: 15 na primeira');
	const pa = pedidosDeCompras().at(-1)!.params.paid_after;
	ok(Date.now() - Date.parse(pa) <= 60 * 60_000 + 5000, 'depois de desligado: no máximo 1 hora para trás');
	igual(await canal.verificarCompras(client), 5, 'depois de desligado: as outras 5');
	igual(canalCompras.mensagens.slice(n0).map((m: any) => /Atrasada (\d+)/.exec(textos(m.p))?.[1]), Array.from({ length: 20 }, (_, k) => String(k)), 'depois de desligado: todas, na ordem');
	ok(!canalCompras.mensagens.some((m: any) => /Fora do Prazo/.test(textos(m.p))), 'de mais de 1 hora: não sai (mesmo se a API mandar)');
	await canal.verificarCompras(client);
	const lt2 = banco.lerModulo(banco.GLOBAL, 'compras_leitura', () => ({}));
	ok(!atrasadas.some((p) => Object.hasOwn(lt2.vistas, p.id)), 'as vistas antigas saem da lista');
	ok(Object.keys(lt2.vistas).length < 30, `a lista de vistas fica pequena (${Object.keys(lt2.vistas).length})`);

	// Palavrão no nome do item vira uma palavra parecida
	pedido(Date.now(), [{ produto: 'prod_sumiu', nome: 'Conta foda', preco: 100 }]);
	await canal.verificarCompras(client);
	ok(/Conta incrível/.test(textos(canalCompras.mensagens.at(-1).p)) && !/foda/.test(comoJson(canalCompras.mensagens.at(-1).p)), 'palavrão: trocado');

	// Uma compra aprovada há mais de uma hora (ex.: o bot estava desligado) não sai
	const velha = pedido(Date.now() - 2 * 60 * 60_000, [{ produto: 'prod_robux', nome: 'Robux Antigo', preco: 100 }]);
	await canal.verificarCompras(client);
	ok(!canalCompras.mensagens.some((m: any) => /Robux Antigo/.test(textos(m.p))), 'compra velha não sai');
	void velha;

	// Colocado de volta na Divulgação: o nome aparece
	banco.salvarModulo(g.id, 'divulgacao', { ...banco.lerModulo(g.id, 'divulgacao', () => ({})), liberados: ['prod_nitro'] });
	pedido(Date.now(), [{ produto: 'prod_nitro', nome: 'Discord Nitro Mensal', preco: 1990 }]);
	await canal.verificarCompras(client);
	ok(/Discord Nitro Mensal/.test(textos(canalCompras.mensagens.at(-1).p)), 'liberado na Divulgação: o nome aparece');

	// Esconder quem comprou
	const esc = await clicar(g, 'botao', 'cmp:cliente', dono);
	ok(/esconde quem comprou/.test(textos(esc.ultimo)), 'esconder: avisa');
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux 1000', preco: 3490 }], { discordId: '600000000000000010' });
	await canal.verificarCompras(client);
	ok(/Um cliente/.test(textos(canalCompras.mensagens.at(-1).p)) && !/Cliente Discord Um/.test(comoJson(canalCompras.mensagens.at(-1).p)), 'escondido: "Um cliente"');
	await clicar(g, 'botao', 'cmp:cliente', dono);

	// A cor do tema muda o comprovante e a barra
	const tema = emojis.lerTemaDosIcones();
	tema.cor = 'roxo';
	banco.salvarModulo(banco.GLOBAL, 'tema_icones', tema);
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux 1000', preco: 3490 }]);
	await canal.verificarCompras(client);
	const roxa = canalCompras.mensagens.at(-1).p;
	igual(roxa.components[0].toJSON().accent_color, parseInt(emojis.CORES_DO_TEMA.roxo.hex.slice(1), 16), 'tema roxo: a barra roxa');
	ok(perto(pixel(roxa.files[0].attachment, 1140, 230).rgb, hexRgb(emojis.CORES_DO_TEMA.roxo.hex), 30), 'tema roxo: o canhoto roxo');

	// Outro servidor ligado depois só recebe as compras dali em diante
	const g2 = criarServidor('900000000000000002', 'Outro Servidor', DONO);
	const canal2 = canal_(g2, 'vendas');
	await clicar(g2, 'canais', 'cmp:canal', g2.members.cache.get(DONO), { values: [canal2.id] });
	await clicar(g2, 'botao', 'cmp:ligar', g2.members.cache.get(DONO));
	await esperar(5);
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux Dois Servidores', preco: 3490 }]);
	await canal.verificarCompras(client);
	igual(canal2.mensagens.length, 1, 'segundo servidor: só a compra depois de ligar');
	ok(/Robux Dois Servidores/.test(textos(canalCompras.mensagens.at(-1).p)), 'primeiro servidor também recebe');

	// Sem permissão de anexar arquivos: não posta e avisa no painel
	const tudoMenosAnexo = new PermissionsBitField(PermissionsBitField.All).remove(PermissionFlagsBits.AttachFiles, PermissionFlagsBits.Administrator);
	canalCompras.permissionsFor = () => tudoMenosAnexo;
	const qtd = canalCompras.mensagens.length;
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux Sem Anexo', preco: 3490 }]);
	await canal.verificarCompras(client);
	igual(canalCompras.mensagens.length, qtd, 'sem Anexar arquivos: não posta');
	const pe = await clicar(g, 'botao', 'cmp:abrir', dono);
	ok(/Anexar arquivos/.test(textos(pe.ultimo)), 'sem Anexar arquivos: o painel avisa');
	checarPainel('Canal de compras (com problema)', pe.ultimo);
	canalCompras.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All);

	// Falha ao enviar: anota e segue (sem repetir a mesma compra)
	canalCompras.falharEnvio = new Error('falha de teste');
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux Falhou', preco: 3490 }]);
	await canal.verificarCompras(client);
	canalCompras.falharEnvio = null;
	ok(/falha de teste/.test(banco.lerModulo(g.id, 'compras', () => ({})).ultimoErro?.motivo ?? ''), 'falha ao enviar: anotada');
	await canal.verificarCompras(client);
	ok(!canalCompras.mensagens.some((m: any) => /Robux Falhou/.test(textos(m.p))), 'falha ao enviar: não repete');
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux Voltou', preco: 3490 }]);
	await canal.verificarCompras(client);
	ok(/Robux Voltou/.test(textos(canalCompras.mensagens.at(-1).p)) && !banco.lerModulo(g.id, 'compras', () => ({})).ultimoErro, 'depois da falha: volta a postar e limpa o aviso');

	// Um destino falha e o outro já recebeu: só o que falta é refeito, e nada se repete
	{
		const recebidas: string[] = [];
		let ouvinteFora = true;
		const parar = canal.ouvirCompras({
			nome: 'teste',
			servidores: () => [{ id: g.id, desde: 1 }],
			aoComprar: async (_g: any, c: any) => {
				recebidas.push(c.id);
				return !ouvinteFora;
			},
		});
		const leituraDe = () => banco.lerModulo(banco.GLOBAL, 'compras_leitura', () => ({ faltando: {} }));
		pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux Dois Destinos', preco: 3490 }]);
		const vezesNoCanal = () => canalCompras.mensagens.filter((m: any) => /Dois Destinos/.test(textos(m.p))).length;
		await canal.verificarCompras(client);
		const idCompra = recebidas[0];
		const espera = leituraDe().faltando[idCompra] ?? {};
		igual([vezesNoCanal(), recebidas.length, espera.destinos, espera.vezes], [1, 1, [`teste:${g.id}`], 1], 'dois destinos: o canal recebeu e só o outro fica esperando');
		const codigo = canalCompras.mensagens.at(-1).p.nonce;
		ok(typeof codigo === 'string' && codigo.length === 25 && canalCompras.mensagens.at(-1).p.enforceNonce, 'o comprovante leva o código que não deixa repetir');
		await canal.verificarCompras(client);
		igual([vezesNoCanal(), recebidas.length], [1, 1], 'dois destinos: antes da hora, não tento de novo');
		ouvinteFora = false;
		const l = leituraDe();
		l.faltando[idCompra].ate = Date.now() - 1;
		banco.salvarModulo(banco.GLOBAL, 'compras_leitura', l);
		await canal.verificarCompras(client);
		igual([vezesNoCanal(), recebidas.length, idCompra in leituraDe().faltando], [1, 2, false], 'dois destinos: na hora, só o que faltava é refeito');
		await canal.verificarCompras(client);
		igual([vezesNoCanal(), recebidas.length], [1, 2], 'dois destinos: e acabou');
		parar();
	}

	// A chave perde a permissão: espera e avisa no painel
	lojaFalsa.semPedidos = true;
	igual(await canal.verificarCompras(client), 0, 'sem orders:read: nada');
	igual(canal.erroDaLeitura?.tipo, 'permissao', 'sem orders:read: anota o erro');
	ok(/orders:read/.test(canal.erroDaLeitura?.motivo ?? ''), 'sem orders:read: diz a permissão');
	const n1 = pedidosDeCompras().length;
	await canal.verificarCompras(client);
	igual(pedidosDeCompras().length, n1, 'sem orders:read: espera antes de tentar de novo');
	const pp = await clicar(g, 'botao', 'cmp:abrir', dono);
	ok(/Não consegui ler as compras/.test(textos(pp.ultimo)) && /Chave da loja/.test(textos(pp.ultimo)), 'sem orders:read: o painel avisa e diz onde trocar a chave');
	ok(/com problema/.test(textos((await clicar(g, 'botao', 'prod:inicio', dono)).ultimo)), 'Produtos: "com problema"');
	// Trocou a chave: tenta de novo na hora
	lojaFalsa.semPedidos = false;
	banco.salvarModulo(banco.GLOBAL, 'loja', { chave: 'chave-nova' });
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux Chave Nova', preco: 3490 }]);
	await canal.verificarCompras(client);
	ok(/Robux Chave Nova/.test(textos(canalCompras.mensagens.at(-1).p)) && canal.erroDaLeitura === null, 'chave nova: volta na hora');

	// Muitas consultas: espera um pouco
	lojaFalsa.limite = true;
	await canal.verificarCompras(client);
	igual(canal.erroDaLeitura?.tipo, 'limite', 'limite da API: anotado');
	lojaFalsa.limite = false;

	// ---------- Painel ----------
	console.log('Painel');
	const pv = await clicar(g, 'botao', 'cmp:previa', dono);
	const prev = pv.followUps[0];
	ok(prev && prev.flags & MessageFlags.Ephemeral && prev.files?.[0]?.name === 'compra.jpg', 'Prévia: só para quem pediu, com o comprovante');
	ok(/Prévia/.test(textos(prev)) && /lê as compras/.test(textos(prev)), 'Prévia: diz que é prévia e que a chave lê as compras');
	ok(/Dono/.test(textos(prev)), 'Prévia: quem tocou aparece como cliente');
	checarPainel('Prévia da compra', prev);
	lojaFalsa.semPedidos = true;
	const pv2 = await clicar(g, 'botao', 'cmp:previa', dono);
	ok(/Ainda não consigo ler as compras/.test(textos(pv2.followUps[0])), 'Prévia sem orders:read: avisa');
	lojaFalsa.semPedidos = false;

	const comum = membro(g, '600000000000000021', []);
	const semPermissao = await clicar(g, 'botao', 'cmp:ligar', comum);
	ok(!semPermissao.atualizacoes.length && semPermissao.respostas.length === 1, 'sem permissão: não mexe');
	igual(banco.lerModulo(g.id, 'compras', () => ({})).ativo, true, 'sem permissão: continua ligado');
	const gerente = membro(g, '600000000000000022', [cargo(g, novoId(), 'Gerente', 4, PermissionFlagsBits.ManageGuild)]);
	const ge = await clicar(g, 'botao', 'cmp:abrir', gerente);
	ok(/Canal de compras/.test(textos(ge.ultimo)), 'Gerenciar servidor: abre');

	const des = await clicar(g, 'botao', 'cmp:ligar', dono);
	ok(/desligado/.test(textos(des.ultimo)), 'desligar: avisa');
	const qtdDesligado = canalCompras.mensagens.length;
	// (outra chave: sai da espera do limite da API)
	banco.salvarModulo(banco.GLOBAL, 'loja', { chave: 'chave-3' });
	pedido(Date.now(), [{ produto: 'prod_robux', nome: 'Robux Desligado', preco: 3490 }]);
	await canal.verificarCompras(client);
	igual(canalCompras.mensagens.length, qtdDesligado, 'desligado: não posta');
	ok(/Robux Desligado/.test(textos(canal2.mensagens.at(-1).p)), 'desligado aqui: o outro servidor continua recebendo');
	const volta = await clicar(g, 'botao', 'cmp:voltar', dono);
	ok(idsDe(volta.ultimo).includes('cmp:abrir'), 'Voltar: painel de Produtos');

	// ---------- O que nunca pode acontecer ----------
	console.log('Segurança');
	ok(pedidosALoja.every((p) => p.metodo === 'GET'), 'só leitura: nenhum pedido que escreve na loja');
	ok(!pedidosALoja.some((p) => /stock|mark-paid|deliveries|fulfill/.test(p.caminho)), 'nunca lê o estoque nem mexe nos pedidos');
	igual(SEGREDOS.filter((s) => saidaDoConsole.join('\n').includes(s)), [], 'console: nenhum dado sensível');
	const dadosFinais = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	igual(SEGREDOS.filter((s) => dadosFinais.includes(s)), [], 'dados salvos (fim): nenhum dado sensível');
	ok(!imagensPedidas.some((u) => /secreta|SECRETO/.test(u)), 'imagens: nenhum endereço sensível');

	console.log(falhas ? `\n${falhas} falha(s) ❌` : `\n${checagens} conferências certas ✅`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('ERRO', e);
	process.exit(1);
});

/** Um canal de texto novo no servidor. */
function canal_(g: any, nome: string) {
	return canal(g, novoId(), nome, ChannelType.GuildText);
}
