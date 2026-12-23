/* A loja, o site e o banco da Lista de espera para os testes: o Worker é o de verdade, sobre um D1 de mentira. */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SRC, client, erroDoDiscord, foraDoAr, usuarios } from './discord';

export const SITE = 'https://pedidos.teste.workers.dev';
export const LOJA = 'https://blast.erbystores.com';
export const SEGREDO = 'segredo-do-bot-com-mais-de-32-caracteres';
export const SEGREDO_SITE = 'segredo-do-site-com-mais-de-32-caracteres';

export const loja = { fora: false, produtos: [] as any[], variantes: [] as any[], categorias: [] as any[], pedidos: 0 };
/** `rota`: só as rotas com esse trecho falham. `perder`: o Worker faz, mas a resposta não chega. */
export const site = { fora: false, status: 0, rota: '', perder: '', chamadas: [] as string[] };
export let W: any;
export let env: any;
let restock: any, espera: any;
const pendentes: Promise<any>[] = [];
const ctx = { waitUntil: (p: Promise<any>) => void pendentes.push(p) };

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const noAr = (url: string) => !site.rota || url.includes(site.rota);

export const produto = (n: string, extra: any = {}) => ({ id: `prod_${n}`, name: `Produto ${n}`, active: true, has_variants: false, unit_amount: 1000, compare_at_amount: null, currency: 'BRL', category_id: null, images: [{ url: `https://img.exemplo.com/${n}.png`, position: 0 }], inventory_tracked: true, available_quantity: 0, delivery: null, created_at: '2026-01-01T00:00:00Z', url: `${LOJA}/products/${n}`, ...extra });
export const variante = (n: string, dono: string, nome: string, qtd: number) => ({ id: `var_${n}`, product_id: `prod_${dono}`, name: nome, unit_amount: 500, compare_at_amount: null, currency: 'BRL', active: true, inventory_tracked: true, available_quantity: qtd, delivery: null, image: null, position: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });

/** O servidor da Minha Conta: a sessão "sessao-de-<id>" é da pessoa <id>. */
export const conta = { fora: false };
const minhaConta = {
	fetch: async (r: Request) => {
		if (conta.fora) throw new TypeError('fetch failed');
		const id = /^Bearer sessao-de-(\d+)$/.exec(r.headers.get('Authorization') ?? '')?.[1];
		return id ? json({ conta: { discord_id: id, nome: 'x', email: 'cliente@exemplo.com' } }) : json({ erro: 'sessao' }, 401);
	},
};

export async function montarSite(mais: any = {}) {
	const de = (arq: string) => import(pathToFileURL(path.join(SRC, `../tools/worker-pedidos/${arq}`)).href);
	W = await de('worker.js');
	restock = await de('restock.js');
	espera = await de('espera.js');
	const { D1Falso } = await import(pathToFileURL(path.join(__dirname, 'd1.mjs')).href);
	env = { DB: new D1Falso(), SEGREDO_BOT: SEGREDO, SEGREDO_SITE, CONTA: minhaConta, ORIGENS: LOJA, ...mais };
	// Quem não existe no Discord responde como o Discord
	client.users.fetch = async (id: string) => {
		if (!usuarios.has(id)) throw erroDoDiscord(10013, 404);
		return usuarios.get(id);
	};
}
export const esquecer = () => (espera._esquecerContas(), restock._esquecerClientes());
export const linhas = (sql: string, ...v: any[]): any[] => env.DB.tudo(sql, ...v);
export const noSite = (rota: string, init: any = {}): Promise<Response> => W.default.fetch(new Request(SITE + rota, init), env, ctx);
export const doBot = (rota: string, corpo?: any, segredo = SEGREDO) => noSite(`/v1/bot/restock/${rota}`, { method: corpo === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${segredo}` }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });

let ip = 0;
/** O que o botão "Avise-me" faz no navegador do cliente. */
export const cliente = async (id: string | null, acao: 'inscrever' | 'cancelar' | 'meus', item?: string, op: any = {}) => {
	const r = await noSite(`/restock/${acao}`, {
		method: acao === 'meus' ? 'GET' : 'POST',
		headers: { Origin: op.origem ?? LOJA, 'CF-Connecting-IP': `10.1.0.${++ip % 250}`, ...(id ? { Authorization: `Bearer sessao-de-${id}` } : {}), 'Content-Type': 'application/json' },
		...(acao === 'meus' ? {} : { body: op.bruto ?? JSON.stringify({ item, ...op.mais }) }),
	});
	return { status: r.status, cors: r.headers.get('Access-Control-Allow-Origin'), ...((await r.json()) as any) };
};

globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = String(u);
	if (url.startsWith(SITE)) {
		site.chamadas.push(url.slice(SITE.length));
		if (site.fora && noAr(url)) throw foraDoAr();
		if (site.status && noAr(url)) return new Response('{}', { status: site.status });
		const { signal, redirect, ...resto } = init;
		const r = await W.default.fetch(new Request(url, resto), env, ctx);
		if (site.perder && url.includes(site.perder)) throw foraDoAr();
		return r;
	}
	const x = new URL(url);
	if (x.hostname !== 'api.ereemby.app') throw new Error(`fetch inesperado: ${x.origin}`);
	if (loja.fora) throw foraDoAr();
	loja.pedidos++;
	const rota = x.pathname.replace('/api/v2', '');
	if (rota === '/store') return json({ id: 'loja1', name: 'Rei dos Nitros', url: LOJA, icon: `${LOJA}/icone.png`, banner_url: null, currency: 'BRL' });
	const produtoPedido = x.searchParams.get('product');
	// A lista geral de variantes é a cópia atrasada; por produto vem o estoque exato
	const variantes = produtoPedido ? loja.variantes.filter((v) => v.product_id === produtoPedido) : loja.variantes.map((v) => ({ ...v, available_quantity: v.atrasado ?? v.available_quantity }));
	const lista: Record<string, any[]> = { '/products': loja.produtos, '/variants': variantes, '/categories': loja.categorias };
	return lista[rota] ? json({ items: lista[rota], next_cursor: null }) : json({}, 404);
}) as any;

// ---------- O relógio ----------

const agora = Date.now;
let desloca = 0;
export const andar = (ms: number) => {
	desloca += ms;
	Date.now = () => agora() + desloca;
};
export const MIN = 60_000;
export const HORA = 60 * MIN;
