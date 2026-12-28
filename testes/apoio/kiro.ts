/*
 * O servidor em que o Kiro é conferido: pessoas dos cinco níveis, os módulos de verdade ligados, e a loja, os pedidos do
 * site, os clientes do site e a IA de mentira. Nada aqui decide o que ele pode: só monta o cenário.
 */
import { ChannelType, OverwriteType, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, canal, cargo, client, clicar, criarServidor, igual, membro, mensagem, ok, usuario } from './discord';
import { DIA, HORA, LOJA, MINUTO, iso, kiro as avaliacoes, rotas } from './site';

process.env.EREEMBY_THEME_TOKEN = 'token-de-teste';
const mod = (nome: string) => require(`${SRC}/${nome}`);

type Reg = Record<string, any>;
const json = (o: unknown, status = 200, cabecalhos: Record<string, string> = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...cabecalhos } });
const copia = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Nada disto pode aparecer para a IA, nos registros nem no disco. */
export const SEGREDOS = { entregue: 'login: CONTEUDO-ENTREGUE-9911', email: 'ana.cliente@exemplo.com', pix: '529.982.247-25', codigoPix: '00020126PIXCOPIAECOLA', compradorDeRobux: 'Comprador De Robux' };

// ---------- A loja ----------

const DESDE = '2026-01-01T00:00:00Z';
const produto = (id: string, nome: string, preco: number, mais: Reg = {}): Reg => ({ id, name: nome, url: `${LOJA}/products/${id}`, description: '', category_id: null, unit_amount: preco, compare_at_amount: null, currency: 'BRL', active: true, has_variants: false, available_quantity: 10, inventory_tracked: true, delivery: null, images: [], created_at: DESDE, updated_at: DESDE, ...mais });
const variante = (id: string, dono: string, nome: string, preco: number, qtd: number, position: number): Reg => ({ id, product_id: dono, name: nome, unit_amount: preco, compare_at_amount: null, currency: 'BRL', active: true, available_quantity: qtd, inventory_tracked: true, delivery: null, image: null, position, created_at: DESDE, updated_at: DESDE });
export const vitrine = {
	fora: false,
	/** A loja ignora o filtro e devolve os pedidos de todo mundo. */
	semFiltro: false,
	produtos: [
		produto('prod_valorant', 'Conta Valorant Radiante', 5990, { category_id: 'cat_contas', available_quantity: 2, description: '<p>Conta exclusiva.</p><p>Garantia de 30 dias</p>' }),
		produto('prod_spotify', 'Spotify Premium', 990, { category_id: 'cat_assinaturas', has_variants: true, available_quantity: null, inventory_tracked: false }),
		produto('prod_steam', 'Gift Card Steam 50', 5000, { category_id: 'cat_gift', available_quantity: 0 }),
		produto('prod_minecraft', 'Minecraft Java', 3490, { category_id: 'cat_contas', available_quantity: 7 }),
	],
	variantes: [variante('var_1mes', 'prod_spotify', '1 mês', 990, 5, 0), variante('var_3meses', 'prod_spotify', '3 meses', 2490, 0, 1)],
	categorias: [{ id: 'cat_contas', name: 'Contas' }, { id: 'cat_assinaturas', name: 'Assinaturas' }, { id: 'cat_gift', name: 'Gift Cards' }] as Reg[],
	cupons: [{ code: 'BEMVINDO10', percent_off: 10, amount_off: null, use_count: 3, max_uses: 100, active: true }, { code: 'ACABOU', percent_off: 50, amount_off: null, use_count: 5, max_uses: 5, active: true }] as Reg[],
	pedidos: new Map<string, Reg>(),
};
export function venda(id: string, o: { discord?: string | null; email?: string; produto?: string; produtoId?: string; valor?: number; ha?: number; entregue?: boolean; pagamento?: string }) {
	const { discord = null, email = 'outra.pessoa@exemplo.com', produto: nome = 'Conta Valorant Radiante', produtoId = 'prod_valorant', valor = 5990, ha = 3 * DIA, entregue = true, pagamento = 'paid' } = o;
	const em = iso(Date.now() - ha);
	vitrine.pedidos.set(id, {
		id, payment_status: pagamento, fulfillment_status: entregue ? 'fulfilled' : 'unfulfilled', created_at: em, paid_at: em, updated_at: em, amount_total: valor, currency: 'BRL', payment_method: 'pix', pix_code: SEGREDOS.codigoPix,
		customer: { name: 'Nome Do Comprador', email, discord_id: discord, phone: '+55 11 98888-7777', ip: '10.1.2.3' },
		line_items: [{ id: `li_${id}`, product_id: produtoId, variant_id: null, name: nome, quantity: 1, unit_amount: valor, deliveries: entregue ? [{ id: `dlv_${id}`, content: SEGREDOS.entregue, created_at: em }] : [] }],
	});
}

const li = (...t: string[]) => `<ul>${t.map((x) => `<li>${x}</li>`).join('')}</ul>`;
const secao = (n: number, titulo: string, corpo: string) => `<section class="sec" id="s${n}"><h2 class="h"><span class="n">${n}</span>${titulo}</h2><div>${corpo}</div></section>`;
const TERMOS = `<h1>Termos</h1><p>Última atualização: 01/11/2026</p>
${secao(6, 'Arrependimento e reembolso', '<p>O Cliente pode desistir da compra em até 7 dias corridos da compra ou da entrega nos produtos que podem voltar à venda no mesmo estado, como as contas exclusivas.</p>')}
${secao(7, 'Garantia', li('Todos os produtos da Loja têm garantia de no mínimo 7 (sete) dias corridos, contados da entrega.', 'Seguem o prazo anunciado: 20 (vinte) dias em todas as assinaturas.'))}
${secao(11, 'Atendimento', `<p>${'O atendimento é pelo Discord oficial da loja, de segunda a sexta. '.repeat(14)}</p>`)}`;

function naLoja(url: URL): Response {
	const q = url.searchParams;
	const rota = url.pathname.replace('/api/v2', '');
	const lista = (items: Reg[]) => json({ items: copia(items), next_cursor: null });
	const um = /^\/orders\/([^/]+)$/.exec(rota)?.[1];
	if (um) return vitrine.pedidos.has(um) ? json(vitrine.pedidos.get(um)) : json({ error: { code: 'not_found' } }, 404);
	switch (rota) {
		case '/store':
			return json({ id: 'loja_1', name: 'Rei Dos Nitros', url: LOJA, icon: null, banner_url: null, currency: 'BRL' });
		case '/products':
			return lista(vitrine.produtos);
		case '/variants':
			return lista(vitrine.variantes.filter((v) => !q.get('product') || v.product_id === q.get('product')));
		case '/categories':
			return lista(vitrine.categorias);
		case '/coupons':
			return lista(vitrine.cupons.filter((c) => !q.get('code') || c.code === q.get('code')!.toUpperCase()));
		case '/orders': {
			const situacoes = q.get('payment_status')?.split(',');
			const todos = [...vitrine.pedidos.values()].sort((a, b) => Date.parse(b.paid_at) - Date.parse(a.paid_at));
			if (vitrine.semFiltro) return lista(todos);
			return lista(todos.filter((p) => (!q.get('discord_id') || p.customer.discord_id === q.get('discord_id')) && (!situacoes || situacoes.includes(p.payment_status)) && (!q.get('search') || p.customer.email === q.get('search'))));
		}
	}
	return lista([]);
}

// ---------- Os clientes do site ----------

export const contas: Record<string, { cliente: Reg; pedidos: Reg[] }> = {};
export const CONTAS = { url: 'https://site.exemplo.com', chave: 'credencial-de-mentira-0001', fora: false };
export function conta(id: string, nome: string, email: string, nomesDosProdutos: string[], entregue = true) {
	contas[id] = {
		cliente: { discord_id: id, name: nome, email, connected_at: iso(Date.now() - 30 * DIA) },
		pedidos: nomesDosProdutos.map((n, k) => ({ id: `ped-${id.slice(-3)}-${k}`, number: String(1001 + k), created_at: iso(Date.now() - (k + 2) * DIA), payment_status: 'paid', delivery_status: entregue ? 'delivered' : 'pending', delivered_at: entregue ? iso(Date.now() - (k + 1) * DIA) : null, total_cents: 5990, items: [{ id: `it-${k}`, product_id: 'prod_valorant', name: n, quantity: 1, unit_price_cents: 5990, total_cents: 5990, delivery_status: entregue ? 'delivered' : 'pending', delivered_at: entregue ? iso(Date.now() - (k + 1) * DIA) : null }] })),
	};
}
function noCadastro(url: URL, init: any): Response {
	if (CONTAS.fora) throw new TypeError('fetch failed');
	if (init.headers.Authorization !== `Bearer ${CONTAS.chave}`) return json({ error: 'unauthorized' }, 401);
	const m = /^\/api\/integrations\/discord\/customers\/(\d+)(\/orders)?$/.exec(url.pathname);
	const c = m && contas[m[1]];
	if (!c) return json({ error: 'not_found' }, 404);
	return json(m[2] ? { orders: c.pedidos, next_cursor: null } : { customer: c.cliente });
}

// ---------- Os pedidos do site ----------

export const pedidosDoSite = new Map<string, Reg>();
export const doSite = { semFiltro: false };
export function pedidoDoSite(numero: string, categoria: 'robux' | 'gamepass' | 'roleta' | 'raspadinha', discord: string | null, status = 'aguardando_entrega', mais: Reg = {}) {
	const texto = status[0].toUpperCase() + status.slice(1).replace(/_/g, ' ');
	pedidosDoSite.set(numero, {
		id: `rdn_${numero}`, versao: 1, tipo: 'ROBUX_PAYMENT_APPROVED', categoria, criado_em: iso(), teste: false,
		pedido: { numero, id_loja: `ord_site_${numero.toLowerCase().replace(/\W/g, '')}`, sequencia: 1, status, status_texto: texto, pagamento: 'pago', criado_em: iso(Date.now() - 2 * HORA), pago_em: iso(Date.now() - HORA), entregue_em: null },
		cliente: { nome: 'Cliente do Site', email_mascarado: 'cl***@exemplo.com', discord_id: discord },
		roblox: { usuario: 'UsuarioRoblox', id: '12345', verificado: true },
		produto: { nome: categoria === 'robux' ? '1.000 Robux' : categoria === 'gamepass' ? 'Gamepass Roblox' : categoria === 'roleta' ? 'Roleta Robux' : 'Raspadinha Pix', quantidade: 1, metodo_entrega: 'plus' },
		valor: { centavos: 3990, texto: 'R$ 39,90', moeda: 'BRL' },
		gamepass: categoria === 'gamepass' ? { jogo: 'Blox Fruits', nome: '2x Dinheiro', link: 'https://www.roblox.com/game-pass/123/x', observacoes: null } : null,
		roleta: categoria === 'roleta' ? { premio: '500 Robux' } : null, raspadinha: categoria === 'raspadinha' ? { premio_centavos: 5000, premio_texto: 'R$ 50,00' } : null, pix: categoria === 'raspadinha' ? { mascarada: '***.982.247-**', tipo: 'cpf' } : null,
		atendimento: { ticket_id: null, atendente_id: null, atendente_nome: null, comprovante: null }, ...mais,
	});
}
/** Uma compra de Robux já guardada, como se os avisos do site (um por conta) tivessem chegado. Devolve o ID dela na loja. */
/** Uma entrega que a equipe já confirmou, no registro da Central. */
export const entregaFeita = (pedido: string, discord: string | null, mais: Reg = {}) =>
	mod('entregues/registro').registrarEntrega({ guild: G, categoria: 'robux', pedido, origem: 'site', produto: '1.000 Robux', valor: 4000, moeda: 'BRL', dados: { roblox: { usuario: 'ana_principal', id: '9000001' }, robux: 1000 }, pessoa: discord, usuario: null, quem: { id: '688888888888888888', nome: 'edu' }, em: Date.now(), prova: null, ...mais }).entrega;
export function compraDeRobux(numero: string, discord: string | null, contas: [usuario: string, userId: string, robux: number][], mais: Reg = {}): string {
	const id = `ord_rbx_${numero.toLowerCase().replace(/\W/g, '')}`;
	const compra = { id, cliente: SEGREDOS.compradorDeRobux, pessoa: discord, total: null, moeda: 'BRL', metodo: 'pix', via: 'Via Plus', aprovado: Date.now() - HORA, quantas: contas.length, ...mais };
	for (const [k, [usuario, userId, robux]] of contas.entries()) {
		const conta = { usuario, userId, exibicao: null, avatar: null, rosto: null, robux, valor: robux * 4, produto: null };
		mod('robux/compras').guardarDaLoja(G, { numero: contas.length > 1 ? `${numero}-${k + 1}` : numero, sequencia: 1, compra, conta, n: k + 1, pagamento: 'aprovado', entrega: null, entregue: Date.now() }, 'sem_aviso');
	}
	return id;
}
const recusar = (status: number, erro: string, texto: string) => Object.assign(new Error(texto), { status, erro });
/** O que o bot mandou mudar nos pedidos do site. */
export const mudancasNoSite: Reg[] = [];
Object.assign(rotas, {
	saude: () => ({ ok: true }),
	pedidos: (q: Reg) => ({ pedidos: [...pedidosDoSite.values()].filter((p) => doSite.semFiltro || ((!q.discord_id || p.cliente.discord_id === q.discord_id) && (!q.categoria || p.categoria === q.categoria) && (!q.abertos || !/entregue$|cancelado|reembolsado/.test(p.pedido.status)))) }),
	pedido: (q: Reg) => ({ pedidos: [...pedidosDoSite.values()].filter((p) => p.pedido.numero === q.numero || p.pedido.id_loja === q.numero) }),
	status(q: Reg) {
		const p = pedidosDoSite.get(q.numero);
		if (!p) throw recusar(404, 'nao_encontrado', 'Pedido não encontrado. Confira o número.');
		if (/entregue$/.test(q.status) && !q.comprovante) throw recusar(400, 'sem_comprovante', 'Informe o comprovante.');
		mudancasNoSite.push(q);
		Object.assign(p.pedido, { status: q.status, status_texto: q.status[0].toUpperCase() + q.status.slice(1).replace(/_/g, ' '), sequencia: p.pedido.sequencia + 1 });
		Object.assign(p.atendimento, { atendente_id: q.atendente.id, comprovante: q.comprovante ?? null });
		return { pedido: p };
	},
});

const daBase = globalThis.fetch;
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (init?.headers?.['x-theme-token']) return /\/files$/.test(url.pathname) ? json({ files: [{ id: 'f1', directory: 'pages/regras.liquid' }] }) : json({ content: TERMOS });
	if (url.hostname === 'api.ereemby.app') {
		if (vitrine.fora) throw new TypeError('fetch failed');
		return naLoja(url);
	}
	if (url.origin === CONTAS.url) return noCadastro(url, init);
	return daBase(u, init);
}) as typeof fetch;

// ---------- A IA ----------

export interface PedidoAIa {
	sistema: string;
	falas: { role: string; content: any }[];
	corpo: any;
}
type Resposta = Reg | string | Response | ((p: PedidoAIa) => Reg | string | Response | Promise<Reg | string | Response>);
export const ia = { pedidos: [] as PedidoAIa[], fila: [] as Resposta[], padrao: ((p) => ({ acao: 'responder', mensagem: `Certo (${p.falas.length})` })) as Resposta };
/** As próximas decisões da IA, na ordem. */
export const iaDiz = (...r: Resposta[]) => void ia.fila.push(...r);
/** A IA escolhe uma ferramenta. */
export const usa = (ferramenta: string, parametros: Record<string, string> = {}, mais: Reg = {}): Reg => ({ acao: 'usar_ferramenta', ferramenta, parametros: Object.entries(parametros).map(([nome, valor]) => ({ nome, valor })), ...mais });
export const iaFora = (status = 503, codigo = '') => json({ error: { message: 'fora do ar', type: 'server_error', code: codigo } }, status, { 'x-should-retry': 'false' });
export const ultimoPedido = () => ia.pedidos.at(-1)!;
/** Tudo o que foi mandado para a IA, num texto só. */
export const tudoParaAIa = () => JSON.stringify(ia.pedidos.map((p) => p.corpo.messages));
async function groq(url: any, init: any = {}): Promise<Response> {
	const u = String(url);
	// O que responde e o que vê imagens
	if (/\/models$/.test(u)) return json({ data: [{ id: 'openai/gpt-oss-120b', active: true }, { id: 'qwen/qwen3.8-27b', active: true }] });
	if (!u.startsWith('https://api.groq.com/')) return new Response(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'), { headers: { 'content-type': 'image/png' } });
	const corpo = JSON.parse(String(init.body));
	const pedido: PedidoAIa = { sistema: String(corpo.messages[0]?.content ?? ''), falas: corpo.messages.slice(1), corpo };
	ia.pedidos.push(pedido);
	const proxima = ia.fila.length ? ia.fila.shift()! : ia.padrao;
	const r = typeof proxima === 'function' ? await proxima(pedido) : proxima;
	if (r instanceof Response) return r;
	const conteudo = typeof r === 'string' ? r : JSON.stringify({ mensagem: '', ferramenta: '', parametros: [], analisar: false, lembrar: '', ...r });
	return json({ id: 'c', object: 'chat.completion', model: corpo.model, choices: [{ index: 0, message: { role: 'assistant', content: conteudo }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }, 200, { 'x-ratelimit-limit-requests': '1000', 'x-ratelimit-remaining-requests': '990', 'x-ratelimit-limit-tokens': '8000', 'x-ratelimit-remaining-tokens': '7900' });
}

// ---------- O servidor ----------

const G = '820000000000000001';
const id = (n: number) => `8100000000000${String(n).padStart(5, '0')}`;
export const g = criarServidor(G, 'Rei Dos Nitros', id(1), { permissoesReais: true });
const gente: [string, string][] = [['1', 'Dona Do Servidor'], ['2', 'Ceo'], ['3', 'Administradora'], ['4', 'Gerente'], ['5', 'Suporte'], ['6', 'Atendente'], ['7', 'Pedidos'], ['10', 'Ana Cliente'], ['11', 'Beto Email'], ['12', 'Caio Site'], ['13', 'Duda Loja'], ['20', 'Membro Comum'], ['21', 'Outro Membro'], ['22', 'Moderador']];
for (const [n, nome] of gente) usuario(id(Number(n)), nome);

export const cargos = {
	ceo: cargo(g, id(100), 'CEO', 40, 0n),
	adm: cargo(g, id(101), 'ADM', 30, P.Administrator),
	gerente: cargo(g, id(102), 'Gerente', 25, 0n),
	suporte: cargo(g, id(103), 'Suporte', 20, 0n),
	atendente: cargo(g, id(104), 'Atendente de Compras', 18, 0n),
	pedidos: cargo(g, id(105), 'Entregador', 17, 0n),
	moderador: cargo(g, id(106), 'Moderador', 16, P.ManageMessages),
	cliente: cargo(g, id(107), 'Cliente', 10, 0n),
	vip: cargo(g, id(108), 'VIP', 5, 0n),
	deBot: cargo(g, id(109), 'Outro Bot', 45, P.Administrator, true, { tags: { botId: '999999999999999999' } }),
};
membro(g, id(1), []);
export const pessoas = {
	/** Nível 1 */
	dona: g.members.cache.get(id(1)),
	donoDoBot: membro(g, DONO, []),
	ceo: membro(g, id(2), [cargos.ceo]),
	/** Nível 2 */
	adm: membro(g, id(3), [cargos.adm]),
	gerente: membro(g, id(4), [cargos.gerente]),
	/** Nível 3 */
	suporte: membro(g, id(5), [cargos.suporte]),
	atendente: membro(g, id(6), [cargos.atendente]),
	pedidos: membro(g, id(7), [cargos.pedidos]),
	/** Nível 4: pelo cargo, pelo e-mail confirmado, pela lista de clientes do site e só pela loja */
	ana: membro(g, id(10), [cargos.cliente]),
	beto: membro(g, id(11), []),
	caio: membro(g, id(12), []),
	duda: membro(g, id(13), []),
	/** Nível 5 */
	comum: membro(g, id(20), [cargos.vip]),
	outro: membro(g, id(21), []),
	moderador: membro(g, id(22), [cargos.moderador]),
};
export type Pessoa = keyof typeof pessoas;
/** Uma pessoa de cada nível, para as conferências por nível. */
export const POR_NIVEL: Record<number, Pessoa> = { 1: 'dona', 2: 'adm', 3: 'suporte', 4: 'ana', 5: 'comum' };

const pode = (bits: bigint) => new PermissionsBitField(bits);
/** Só estes cargos e pessoas veem o canal. */
export function fechar(c: any, ...veem: any[]) {
	c.permissionOverwrites.cache.set(g.id, { id: g.id, type: OverwriteType.Role, allow: pode(0n), deny: pode(P.ViewChannel) });
	for (const x of veem) c.permissionOverwrites.cache.set(x.id, { id: x.id, type: x.user ? OverwriteType.Member : OverwriteType.Role, allow: pode(P.ViewChannel | P.SendMessages), deny: pode(0n) });
	return c;
}
export const canais = {
	geral: canal(g, id(200), 'geral', ChannelType.GuildText),
	regras: canal(g, id(201), 'regras', ChannelType.GuildText),
	duvidas: canal(g, id(202), 'duvidas', ChannelType.GuildText),
	avisos: canal(g, id(203), 'avisos', ChannelType.GuildText),
	abrir: canal(g, id(204), 'abrir-ticket', ChannelType.GuildText),
	clientes: fechar(canal(g, id(205), 'clientes', ChannelType.GuildText), cargos.cliente, cargos.suporte),
	equipe: fechar(canal(g, id(206), 'equipe', ChannelType.GuildText), cargos.suporte, cargos.atendente, cargos.pedidos, cargos.gerente),
	admins: fechar(canal(g, id(207), 'administracao', ChannelType.GuildText), cargos.gerente),
	registros: fechar(canal(g, id(208), 'registros', ChannelType.GuildText)),
};

// ---------- Os módulos ----------

export const conv = mod('kiro/conversa');
export const exec = mod('kiro/executar');
export const niveis = mod('kiro/niveis');
export const confirmacoes = mod('kiro/confirmar');
export const memoria = mod('kiro/memoria');
export const dadosDoKiro = mod('kiro/dados');
export const registroDasFerramentas = mod('kiro/registro');
export const cerebro = mod('kiro/cerebro');
export const tickets = mod('tickets/dados');
const { lerHistorico } = mod('historico/arquivo');
const { _filasVazias } = mod('logs/registrar');

/** Liga os módulos com o mínimo para cada ferramenta ter o que mostrar. */
export async function montar() {
	Object.assign(client, { isReady: () => true, listenerCount: () => 1, ws: { ping: 42, shards: { size: 1, every: (f: any) => f({ status: 0 }) } } });
	mod('util/discord')._mudarEsperas([1, 1, 1]);
	mod('tickets/eventos')._mudarEsperas(1, 1);
	Object.assign(mod('clientes/api').ritmo, { entreTentativas: 1, maiorEspera: 2, depoisDeCair: 0, repetida: 0 });
	mod('pedidos/painel').esperaDoTeste.ms = 2;
	cerebro.esperas.entreTentativas = [1, 1];
	mod('registro/registro').carregarRegistro();
	// Os ícones do bot, como em produção
	let idEmoji = 300000000000000000n;
	await mod('emojis').sincronizarIcones({ get: async () => ({ items: [] }), post: async (_: string, { body }: any) => ({ id: String(idEmoji++), name: body.name, animated: false }), delete: async () => {} }, BOT_ID);

	// Cargos
	const permissoes = mod('permissoes');
	permissoes.salvarCargosDoTipo(G, 'admin', [cargos.gerente.id]);
	permissoes.salvarCargosDoTipo(G, 'suporte', [cargos.suporte.id]);
	permissoes.salvarCargosDaFuncao(G, 'pedidos', [cargos.pedidos.id]);
	dadosDoKiro.mudarKiro(G, (c: any) => void (c.cargosDoDono = [cargos.ceo.id]));
	await mod('logs/dados').definirCanalPadrao(g, canais.registros.id);

	// Regras do servidor
	g.rulesChannelId = canais.regras.id;
	const regra = mensagem(canais.regras, pessoas.dona, '1. Respeite todo mundo.\n2. Nada de propaganda.');
	canais.regras.mensagens.push(regra);

	// Loja e vendas
	const { ana, beto, duda, comum, outro } = pessoas;
	venda('ord_ana1', { discord: ana.id, email: SEGREDOS.email });
	venda('ord_ana2', { discord: ana.id, email: SEGREDOS.email, produto: 'Minecraft Java', produtoId: 'prod_minecraft', valor: 3490, ha: 2 * HORA, entregue: false });
	venda('ord_beto1', { email: 'beto@exemplo.com', produto: 'Spotify Premium (1 mês)', produtoId: 'prod_spotify', valor: 990, ha: 5 * DIA });
	venda('ord_duda1', { discord: duda.id, email: 'duda@exemplo.com', produto: 'Minecraft Java', produtoId: 'prod_minecraft', valor: 3490 });
	venda('ord_alheio', { discord: '699999999999999999', produto: 'Produto Do Terceiro', valor: 77_700, ha: HORA });
	mod('vendas/dados').mudarVendas(G, (c: any) => Object.assign(c, { cargoId: cargos.cliente.id, canalId: canais.avisos.id }));
	mod('identificacao/dados').cadastrarEmail(G, beto.id, 'beto@exemplo.com');
	mod('clientes/cargo-dados').mudarPessoa(G, pessoas.caio.id, { situacao: 'com_cargo' });

	// Clientes do site
	mod('clientes/dados').salvarConexao({ url: CONTAS.url, chave: CONTAS.chave, pagina: null }, G);
	mod('clientes/dados').mudarIntegracao((d: any) => void (d.ativo = true));
	conta(ana.id, 'Ana', SEGREDOS.email, ['Conta Valorant Radiante', 'Minecraft Java']);

	// Pedidos do site, entregas, avaliações e restock
	mod('pedidos/dados').receberNesteServidor(G);
	pedidoDoSite('ROBLOX-0001', 'robux', ana.id);
	pedidoDoSite('GAMEPASS-0001', 'gamepass', outro.id, 'em_atendimento');
	pedidoDoSite('ROBLOX-0002', 'robux', '699999999999999999', 'entregue');
	mod('posvenda/dados').mudarEntregas(G, (c: any) => void (c.ativo = true));
	mod('posvenda/dados').mudarFeedback(G, (c: any) => Object.assign(c, { ativo: true, desde: Date.now() - DIA }));
	for (const [k, comentario] of ['Chegou na hora, recomendo!', 'Tudo certo com a conta'].entries()) avaliacoes.fila.push({ seq: k + 1, id: `av_${k}`, nota: 5, criada_em: iso(Date.now() - k * DIA), aprovada: true, pedido_id: `ord_x${k}`, produto_id: 'prod_valorant', variante_id: null, comentario });

	// Estoque pedido, encomendas e streamings
	const { guardarPedido } = mod('estoque/dados');
	for (const [k, nome] of ['Nitro Gaming', 'nitro gaming', 'Conta Fortnite'].entries()) guardarPedido(G, { id: `pe${k}`, userId: comum.id, usuario: 'membro', produto: nome, descricao: 'x', link: null, criadoEm: Date.now() - k * HORA, logCanalId: canais.registros.id, logMensagemId: null, avisadoEm: null, avisadoPor: null });
	const enc = mod('encomendas/dados');
	enc.mudarEncomendas(G, (d: any) => Object.assign(d, { ativo: true, canalId: canais.registros.id }));
	for (const k of [1, 2]) enc.guardarEncomenda(G, { id: `enc-${k}`, em: Date.now() - k * HORA, avisado: false }, { jogo: 'Roblox', descricao: 'Quero um item raro', orcamento: 'R$ 50', nome: 'Fulano Do Site', whatsapp: '11988887777' });
	const st = mod('streamings/dados');
	st.mudarConfig(G, (c: any) => Object.assign(c, { ativo: true, canalId: canais.registros.id }));
	const { adicionar } = mod('streamings/assinaturas');
	adicionar(G, DONO, { produtoId: 'p_netflix', produto: 'Netflix', opcao: 'Perfil privado', pessoa: ana.id, dias: 30, em: Date.now() - 27 * DIA, pedido: 'ord_s1', email: SEGREDOS.email });
	adicionar(G, DONO, { produtoId: 'p_disney', produto: 'Disney+', opcao: null, pessoa: '699999999999999999', dias: 30, em: Date.now() - DIA, pedido: 'ord_s2', email: 'outra.pessoa@exemplo.com' });

	// Prêmios
	const premios = mod('premios/banco');
	premios.transacao((e: any, agora: number) => {
		e.guildId = G;
		e.config = { ativo: true, desde: agora - DIA, produtos: { pix: [{ id: 'prod_rasp', nome: 'Raspadinha' }], robux: [{ id: 'prod_roleta', nome: 'Roleta' }] } };
		for (const [k, tipo] of ['pix', 'robux'].entries()) {
			const numero = k + 1;
			e.premios.push({ numero, tipo, chave: null, resumo: null, codigo: null, final: 'A1B2', valor: tipo === 'pix' ? 5000 : 500, origem: 'compra', ids: [`pr${k}`], pedidoId: `ord_p${k}`, pago: 500, compradoEm: agora - HORA, resgatadoEm: agora - MINUTO, dados: premios.guardarGanhador(numero, { nome: 'Ganhador Secreto', contato: SEGREDOS.pix, outro: null }), status: 'aguardando', motivo: null, reembolsado: false, historico: [], aviso: 'ok', avisarEm: 0, canalId: null, mensagemId: null });
		}
	});

	// Auth: a verificação ligada, ainda sem o login do Discord configurado
	mod('auth/banco').abrirBanco();
	mod('auth/dados').mudarConfig(G, (c: any) => void (c.ativo = true));
	for (const f of mod('filas/todas').FILAS) mod('filas/banco').bancoDa(f).abrir();

	// Compras de Robux: uma da Ana para duas contas, e a de outra pessoa
	mod('robux/banco').abrir();
	mod('entregues/banco').abrir();
	mod('robux/dados').mudarConfig(G, (c: any) => Object.assign(c, { ativo: true, desde: Date.now() - 2 * DIA, canalId: canais.registros.id }));
	compraDeRobux('ROBLOX-0101', ana.id, [['ana_principal', '9000001', 1000], ['ana_reserva', '9000002', 400]]);
	compraDeRobux('ROBLOX-0102', '699999999999999999', [['jogador_alheio', '9000003', 80]], { aprovado: Date.now() - DIA });

	// Agendamentos, sorteios e leilões (os dos canais fechados não são de todo mundo)
	const texto = (titulo: string) => ({ formato: 'container', titulo, descricao: 'x', imagem: null, cor: null, rodape: '', mostrarData: false, botoes: [], canalId: canais.avisos.id, mencao: 'nenhuma', cargoId: null, publicar: false });
	for (const [k, ativo] of [true, false].entries()) banco.criarAgendamento({ id: `ag${k}`, guildId: G, mensagem: texto(`Aviso ${k}`), repetir: 'diario', horario: 600, data: null, dias: [], fuso: 'America/Sao_Paulo', ativo, apagarAnterior: false, proximoEnvio: ativo ? Date.now() + HORA : null, ultimoEnvio: null, ultimoErro: null, autorId: DONO, criadoEm: Date.now(), atualizadoEm: Date.now() });
	const sorteio = (qual: string, titulo: string, canalId: string) => banco.criarSorteio({ id: qual, guildId: G, titulo, descricao: 'x', vencedores: 1, duracao: { valor: 1, unidade: 'dias' }, canalId, cargosPermitidos: [], cargosDuplos: [], premio: { tipo: 'texto', texto: 'PREMIO-SECRETO' }, status: 'ativo', participantes: { [comum.id]: 1 }, mensagemId: '1', terminaEm: Date.now() + DIA, ganhadores: [], entregas: {}, autorId: DONO, criadoEm: Date.now(), enviadoEm: Date.now(), encerradoEm: null });
	sorteio('s1', 'Sorteio de Natal', canais.geral.id);
	sorteio('s2', 'Sorteio da equipe', canais.equipe.id);
	const leilao = mod('leilao/dados');
	leilao.salvarLeiloes(G, { ...leilao.padraoLeiloes(), leiloes: { l1: { id: 'l1', autorId: DONO, vendedorId: DONO, titulo: 'Leilão de Skin', descricao: 'x', imagem: null, inicial: 10, incremento: 1, duracao: 60, canalId: canais.geral.id, cargos: [], status: 'ativo', criadoEm: Date.now(), iniciadoEm: Date.now(), terminaEm: Date.now() + HORA, encerradoEm: null, mensagemId: '2', topicoId: null, lances: [], totalDeLances: 0, dole: null, prorrogacoes: 0, vencedor: null } } });

	// Tickets: um assunto do suporte e um de quem cuida das compras
	const d = tickets.lerTickets(G);
	const opcao = (qual: string, nome: string, cargosDela: string[]) => ({ ...tickets.opcaoPadrao(nome), id: qual, perguntas: [], ia: false, cargos: cargosDela });
	d.paineis = [{ ...tickets.painelPadrao('p1'), canalId: canais.abrir.id, opcoes: [opcao('sup', 'Suporte', []), opcao('com', 'Compra', [cargos.atendente.id])] }];
	Object.assign(d.config, { espera: 0, limitePorPessoa: 5, horario: { ligado: false, inicio: 540, fim: 1080, dias: [1, 2, 3, 4, 5] } });
	tickets.salvarTickets(G, d);

	// Termos e reembolsos
	const sol = mod('solicitacoes/dados');
	const { motivo } = await sol.atualizarTermos(G);
	igual(motivo, null, 'os termos de mentira foram lidos');

	// Olho de Deus
	const olho = mod('olho/dados');
	olho.mudarConfig(G, (c: any) => void (c.ativo = true));
	olho.anotarProblema(G, { chave: 'teste:1', origem: 'bot', area: 'Loja', problema: 'A Ereemby respondeu com o erro 500', gravidade: 'alto', evidencias: ['erro 500 às 10:00'], causas: ['a loja caiu'], solucoes: ['esperar'], tipo: 'estado' }, { vezes: 3 });

	// A IA
	mod('ia/groq')._reiniciarGroq(groq);
	await mod('ia/provedor').conectar('groq', 'gsk_chave_de_teste_NAO_REAL_0123456789');
	const cfg = mod('ia/dados').lerIa(G);
	Object.assign(cfg, { ligada: true, duvidas: { ...cfg.duvidas, canais: [canais.duvidas.id], citarId: canais.abrir.id, espera: 0, todas: true } });
	mod('ia/dados').salvarIa(G, cfg);
	ok(dadosDoKiro.kiroLigado(G), 'o Kiro está ligado no servidor de teste');
}

/** Abre um ticket pelo botão do canal, como a pessoa faria, e devolve o canal dele. */
export async function abrirTicket(quem: any, opcao: 'sup' | 'com' = 'sup') {
	const tinha = new Set(Object.keys(tickets.lerTickets(G).abertos));
	await clicar(g, 'botao', `tkt:abrir:p1:${opcao}`, quem, { channelId: canais.abrir.id });
	const novo = Object.keys(tickets.lerTickets(G).abertos).find((x) => !tinha.has(x));
	ok(novo, `abriu o ticket de ${quem.displayName}`);
	return g.channels.cache.get(novo!);
}

// ---------- Usar o Kiro ----------

/** A conversa particular do /kiro. */
export const aSos = { tipo: 'comando', canalId: canais.geral.id, audiencia: 0 };
export const chamada = (quem: any, lugar: any = aSos, mais: Reg = {}) => ({ client, guild: g, pessoaId: quem.id, lugar, ...mais });
/** Pede a ferramenta como a IA pediria, sem o limite de pedidos por minuto. */
export async function usar(quem: any, ferramenta: string, parametros: Record<string, unknown> = {}, lugar: any = aSos): Promise<any> {
	exec._esquecerUsos();
	return exec.usarFerramenta(chamada(quem, lugar), ferramenta, parametros);
}
/** Confirma o que voltou de `usar`. */
export const confirmar = (quem: any, saida: any, palavra?: string, lugar: any = aSos): Promise<any> => exec.confirmarPedido(chamada(quem, lugar), saida.pedido, palavra);
/** Pede e confirma, com a palavra certa quando precisa dela. */
export async function fazer(quem: any, ferramenta: string, parametros: Record<string, unknown> = {}, lugar: any = aSos): Promise<any> {
	const s = await usar(quem, ferramenta, parametros, lugar);
	igual(s.tipo, 'confirmar', `${ferramenta}: pede a confirmação antes (${s.motivo ?? ''})`);
	return s.tipo === 'confirmar' ? confirmar(quem, s, s.pedido.mudanca.palavra, lugar) : s;
}
/** Uma mensagem no /kiro. */
export const kiro = (quem: any, pergunta: string | null, mais: Reg = {}) => clicar(g, 'comando', '', quem, { commandName: 'kiro', channelId: canais.geral.id, opcoes: { ...(pergunta === null ? {} : { pergunta }), ...mais } });

/** Os registros do Kiro guardados, do mais novo para o mais antigo. */
export async function atividade(evento = 'kiro.', limite = 200): Promise<{ evento: string; texto: string }[]> {
	await _filasVazias();
	return lerHistorico([G], { evento, limite });
}
