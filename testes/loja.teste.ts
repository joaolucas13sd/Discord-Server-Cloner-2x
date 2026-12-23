/* Loja: só as compras da própria pessoa, falhas passageiras sem alarme, menus que respeitam o que a pessoa via e imagens que voltam. */
import { ChannelType } from 'discord.js';
import { DONO, OUTRO, SRC, canal, cargo, client, clicar, comoJson, conferir, criarServidor, foraDoAr, igual, membro, menusDe, novoId, ok } from './apoio/discord';

process.env.EREEMBY_API_KEY = 'chave-de-teste';
const { buscarCatalogo, pedidosDoDiscord } = require(`${SRC}/loja/ereemby`);
const { iniciarProdutos, lerProdutos, pararProdutos, salvarProdutos, verificarProdutos } = require(`${SRC}/loja/produtos`);
const { lerDivulgacao, mudarDivulgacao, postarDivulgacao } = require(`${SRC}/loja/divulgacao`);
const { lerVendas, mudarVendas } = require(`${SRC}/vendas/dados`);
const { depoisDaCompra } = require(`${SRC}/vendas/vendas`);
const { lerDiario, salvarDiario } = require(`${SRC}/sorteios/diario`);
const { atualizarPontosDoCliente } = require(`${SRC}/pontos/sincronizar`);
const { transacao, carteiraDe } = require(`${SRC}/pontos/banco`);
const { imagemDe } = require(`${SRC}/compras/canal`);
const { definirCanalPadrao } = require(`${SRC}/logs/dados`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);

const HORA = 60 * 60_000;
const iso = (ms = Date.now()) => new Date(ms).toISOString();
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const produto = (n: string, extra: object = {}) => ({
	id: `prod_${n}`,
	name: `Produto ${n}`,
	active: true,
	has_variants: false,
	unit_amount: 1000,
	compare_at_amount: null,
	currency: 'BRL',
	category_id: null,
	images: [],
	inventory_tracked: false,
	available_quantity: null,
	delivery: null,
	created_at: '2026-01-01T00:00:00Z',
	url: `https://loja.example/${n}`,
	...extra,
});
const variante = (n: string) => ({
	id: `var_${n}`,
	product_id: 'prod_campos',
	name: `Campo ${n}`,
	unit_amount: 500,
	compare_at_amount: null,
	currency: 'BRL',
	active: true,
	inventory_tracked: false,
	available_quantity: null,
	delivery: null,
	image: null,
	position: Number(n),
	created_at: '2026-01-01T00:00:00Z',
	updated_at: '2026-01-01T00:00:00Z',
});
const pedido = (id: string, dono: string | null, total: number) => ({ id, payment_status: 'paid', paid_at: iso(), updated_at: iso(), amount_total: total, currency: 'BRL', customer_banned: false, customer: { discord_id: dono }, line_items: [] });
const dois = (n: number) => String(n).padStart(2, '0');

conferir('loja', async () => {
	_mudarEsperas([1, 1, 1]);
	const g = criarServidor('790000000000000001', 'Loja de teste', DONO);
	const dono = membro(g, DONO, []);
	const cliente = membro(g, OUTRO, []);
	const vip = cargo(g, novoId(), 'VIP', 3, 0n);
	const posts = canal(g, novoId(), 'posts', ChannelType.GuildText);
	const registros = canal(g, novoId(), 'registros', ChannelType.GuildText);
	await definirCanalPadrao(g, registros.id);

	// ---------- A loja de mentira ----------
	let fora = false;
	let status = 200;
	let produtos = Array.from({ length: 27 }, (_, k) => produto(dois(k + 1)));
	let variantes: any[] = [];
	let pedidos: any[] = [];
	let imagens = 0;
	let imagemFora = true;
	globalThis.fetch = (async (u: unknown) => {
		const url = new URL(String(u));
		if (url.host === 'img.example') {
			imagens++;
			if (imagemFora) throw foraDoAr();
			return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
		}
		if (fora) throw foraDoAr();
		if (status !== 200) return json({ error: 'x' }, status);
		const rota = url.pathname.replace('/api/v2', '');
		if (rota === '/store') return json({ id: 'loja1', name: 'Loja', url: 'https://loja.example', icon: null, currency: 'BRL' });
		if (rota === '/orders') return json({ items: pedidos, next_cursor: null });
		const lista: Record<string, any[]> = { '/products': produtos, '/variants': variantes, '/categories': [] };
		return lista[rota] ? json({ items: lista[rota], next_cursor: null }) : json({}, 404);
	}) as typeof fetch;

	// ---------- As compras de cada pessoa ----------
	// A loja ignora o filtro e devolve as compras de todo mundo
	pedidos = [pedido('ord_minha', OUTRO, 3000), pedido('ord_alheia', '600000000000000010', 90000), pedido('ord_semdono', null, 90000)];
	igual((await pedidosDoDiscord(OUTRO, 50)).map((p: any) => p.id), ['ord_minha'], 'só as compras da própria pessoa');
	mudarVendas(g.id, (c: any) => (c.vip = { cargoId: vip.id, minimo: 10000 }));
	const compra = { id: 'ord_minha', pagoEm: Date.now(), total: 3000, moeda: 'BRL', metodo: 'pix', itens: [], cliente: { discordId: OUTRO, nome: null } };
	ok(await depoisDaCompra(g, compra), 'a compra é tratada');
	ok(!cliente.roles.cache.has(vip.id), 'as compras dos outros não dão o cargo VIP');
	pedidos.push(pedido('ord_minha2', OUTRO, 7000));
	await depoisDaCompra(g, compra);
	ok(cliente.roles.cache.has(vip.id), 'as da própria pessoa somam e dão o cargo VIP');

	transacao((t: any) => Object.assign(t.e.config, { ativo: true, inicio: Date.now() - HORA }));
	const r = await atualizarPontosDoCliente(OUTRO);
	igual(r.achados, 2, 'pontos: conta só as compras da pessoa');
	ok(carteiraDe(OUTRO).saldo > 0 && carteiraDe('600000000000000010').saldo === 0, 'pontos: só a carteira dela muda');

	// ---------- A loja fora do ar por um instante ----------
	const c0 = lerProdutos(g.id);
	Object.assign(c0.jogos, { ativo: true, canalId: posts.id, produtos: ['prod_01'], escolheuProdutos: true });
	salvarProdutos(g.id, c0);
	iniciarProdutos(client);
	const olhar = () => verificarProdutos(client);
	const avisos = async (trecho: string) => {
		await _filasVazias();
		return registros.mensagens.filter((m: any) => comoJson(m.p).includes(trecho)).length;
	};
	await olhar();
	fora = true;
	await olhar();
	await olhar();
	igual([lerProdutos(g.id).jogos.ultimoErro, await avisos('Post que não saiu')], [null, 0], 'duas olhadas sem resposta: nenhum alarme');
	await olhar();
	igual([!!lerProdutos(g.id).jogos.ultimoErro, await avisos('Post que não saiu')], [true, 1], 'na terceira, o painel e os registros mostram');
	await olhar();
	igual(await avisos('Post que não saiu'), 1, 'e uma vez só');
	fora = false;
	await olhar();
	igual(lerProdutos(g.id).jogos.ultimoErro, null, 'a loja voltou: o problema some');
	fora = true;
	await olhar();
	igual(lerProdutos(g.id).jogos.ultimoErro, null, 'e a conta recomeça');
	fora = false;
	await olhar();
	status = 401;
	await olhar();
	ok(!!lerProdutos(g.id).jogos.ultimoErro, 'a chave recusada não é passageira: mostro na hora');
	status = 200;
	await olhar();
	pararProdutos();

	mudarDivulgacao(g.id, (c: any) => Object.assign(c, { ativo: true, canalId: posts.id, proxima: Date.now() }));
	const divulgar = (agendada: boolean) => postarDivulgacao(g, { agendada });
	const semCatalogo = async (fazer: () => Promise<any>) => {
		// O catálogo guardado vale 90 segundos: sem ele, a divulgação precisa da loja
		const agora = Date.now;
		Date.now = () => agora() + 2 * 60_000;
		try {
			return await fazer();
		} finally {
			Date.now = agora;
		}
	};
	fora = true;
	await semCatalogo(() => divulgar(true));
	await semCatalogo(() => divulgar(true));
	igual([await avisos('Divulgação que não saiu'), lerDivulgacao(g.id).ultimoErro.vezes], [0, 2], 'divulgação: duas falhas passageiras não viram registro');
	await semCatalogo(() => divulgar(true));
	await semCatalogo(() => divulgar(true));
	igual(await avisos('Divulgação que não saiu'), 1, 'divulgação: a terceira vira, uma vez só');
	fora = false;
	ok('ok' in (await divulgar(true)) && !lerDivulgacao(g.id).ultimoErro, 'divulgação: a loja voltou e a mensagem sai');
	posts.falharEnvio = () => foraDoAr();
	posts.falharEdicao = () => foraDoAr();
	await divulgar(true);
	igual(await avisos('Divulgação que não saiu'), 1, 'divulgação: o Discord fora do ar também é passageiro');
	posts.falharEnvio = posts.falharEdicao = undefined;
	mudarDivulgacao(g.id, (c: any) => (c.ultimoErro = null));
	fora = true;
	await semCatalogo(() => divulgar(false));
	igual(await avisos('Divulgação que não saiu'), 2, 'divulgação: quem clicou em enviar vê no registro na hora');
	fora = false;

	// ---------- Um produto novo entra na loja com o menu aberto ----------
	/** O produto novo entra no topo e empurra o último da página 1 para a 2. */
	const chegarNovo = async () => {
		produtos = [produto('00'), ...produtos];
		await buscarCatalogo({ atualizar: true });
	};
	const semNovo = async () => {
		produtos = produtos.filter((p) => p.id !== 'prod_00');
		await buscarCatalogo({ atualizar: true });
	};
	const valoresDo = (p: any, id: string) => menusDe(p).find((m) => m.custom_id === id)?.options.map((o: any) => o.value) ?? [];

	/** Abre a página 1, um produto novo chega e a pessoa tira só o Produto 01. */
	const menuAntigo = async (nome: string, abrir: () => Promise<any>, idDoMenu: string, enviar: (valores: string[]) => Promise<any>, conferirDepois: () => void) => {
		await semNovo();
		const vistos = valoresDo((await abrir()).ultimo, idDoMenu);
		igual([vistos.length, vistos[0], vistos[24]], [25, 'prod_01', 'prod_25'], `${nome}: a página 1 tem 25 produtos`);
		await chegarNovo();
		await enviar(vistos.filter((v: string) => v !== 'prod_01'));
		conferirDepois();
	};

	await menuAntigo(
		'vendas',
		() => clicar(g, 'botao', 'vnd:produtos:0', dono),
		'vnd:escolher:0',
		(values) => clicar(g, 'lista', 'vnd:escolher:0', dono, { values }),
		() => igual(lerVendas(g.id).tirados, ['prod_01'], 'vendas: sai só o que a pessoa desmarcou (o novo continua à venda)'),
	);
	await menuAntigo(
		'divulgação',
		() => clicar(g, 'botao', 'div:produtos:0', dono),
		'div:escolher:0',
		(values) => clicar(g, 'lista', 'div:escolher:0', dono, { values }),
		() => igual(lerDivulgacao(g.id).tirados, ['prod_01'], 'divulgação: sai só o que a pessoa desmarcou'),
	);
	const todosOs = () => produtos.filter((p) => p.id !== 'prod_00').map((p) => p.id);
	await semNovo();
	const c1 = lerProdutos(g.id);
	c1.jogos.produtos = todosOs();
	salvarProdutos(g.id, c1);
	await menuAntigo(
		'jogos',
		() => clicar(g, 'botao', 'prod:produtos:jogos:0', dono),
		'prod:escolher:jogos:0',
		(values) => clicar(g, 'lista', 'prod:escolher:jogos:0', dono, { values }),
		() => igual(lerProdutos(g.id).jogos.produtos, todosOs().slice(1), 'jogos: os outros continuam acompanhados'),
	);

	const comProdutos = (ids: string[]) => {
		const d = lerDiario(g.id);
		Object.assign(d, { escolheuProdutos: true, produtos: ids.map((id) => ({ id, nome: id, link: null, todos: true, campos: [{ id, nome: id, preco: 1000, moeda: 'BRL' }] })) });
		salvarDiario(g.id, d);
	};
	const escolhidos = () => lerDiario(g.id).produtos.map((p: any) => p.id);
	const meus = ['prod_01', 'prod_25', 'prod_26'];
	comProdutos(meus);
	/** Só os escolhidos de antes voltam marcados, menos o Produto 01. */
	const semOPrimeiro = (vistos: string[]) => vistos.filter((v) => v === 'prod_25');
	await menuAntigo(
		'sorteio diário',
		() => clicar(g, 'botao', 'srtd:produtos:0', dono),
		'srtd:psel:0',
		(vistos) => clicar(g, 'lista', 'srtd:psel:0', dono, { values: semOPrimeiro(vistos) }),
		() => igual(escolhidos(), ['prod_25', 'prod_26'], 'sorteio diário: o que passou para a outra página continua escolhido'),
	);
	comProdutos(meus);
	await menuAntigo(
		'sorteio diário na DM',
		() => clicar(g, 'botao', `srtdm:produtos:${g.id}:0`, dono, { dm: true }),
		`srtdm:psel:${g.id}:0`,
		(vistos) => clicar(g, 'lista', `srtdm:psel:${g.id}:0`, dono, { values: semOPrimeiro(vistos), dm: true }),
		() => igual(escolhidos(), ['prod_25', 'prod_26'], 'na DM também'),
	);

	// Os campos de um produto
	variantes = Array.from({ length: 27 }, (_, k) => variante(dois(k + 1)));
	produtos.push(produto('campos', { has_variants: true }));
	await buscarCatalogo({ atualizar: true });
	const campo = (id: string) => ({ id, nome: id, preco: 500, moeda: 'BRL' });
	const d = lerDiario(g.id);
	d.produtos = [{ id: 'prod_campos', nome: 'Campos', link: null, todos: false, campos: ['var_01', 'var_25', 'var_26'].map(campo) }];
	salvarDiario(g.id, d);
	const aberto = valoresDo((await clicar(g, 'botao', 'srtd:cpag:prod_campos:0', dono)).ultimo, 'srtd:csel:prod_campos:0');
	igual([aberto.length, aberto[0], aberto[24]], [25, 'var_01', 'var_25'], 'campos: a página 1 tem 25');
	variantes = [{ ...variante('00'), updated_at: iso() }, ...variantes];
	await buscarCatalogo({ atualizar: true, conferir: ['prod_campos'] });
	await clicar(g, 'lista', 'srtd:csel:prod_campos:0', dono, { values: ['var_25'] });
	igual(lerDiario(g.id).produtos[0].campos.map((f: any) => f.id), ['var_25', 'var_26'], 'campos: o que passou para a outra página continua escolhido');

	// ---------- Uma imagem que falhou ----------
	const agora = Date.now;
	const url = 'https://img.example/capa.png';
	igual([await imagemDe(url), await imagemDe(url), imagens], [null, null, 1], 'imagem fora do ar: não insisto a cada compra');
	imagemFora = false;
	Date.now = () => agora() + 11 * 60_000;
	const px = await imagemDe(url);
	igual([!!px, imagens], [true, 2], 'depois de 10 minutos tento de novo, e ela vem');
	Date.now = () => agora() + 3 * HORA;
	ok(!!(await imagemDe(url)) && imagens === 2, 'a que veio fica guardada por horas');
	Date.now = agora;
});

/** Um PNG de 8 × 8, vermelho. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC', 'base64');
