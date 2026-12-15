import type { NomeIcone } from '../emojis';
import type { AbaDaConta, CampoDaConta, Rastreador, ResumoDaDescricao } from './descricao';
import { jogoDaConta, type Jogo } from './jogo-da-conta';
import { tagDaConta } from './brawl';
import { disponivel, type Catalogo, type Produto, type Variante } from './ereemby';

export type { AbaDaConta } from './descricao';

/**
 * Os itens à venda na loja (cada variação, ou o próprio produto quando ele não tem variações) e o
 * que dá para tirar deles: a capa do jogo na Steam e os dados de cada conta (números, vestiário).
 */

export interface ItemDaLoja {
	/** Id da variação, ou do produto quando ele não tem variações. */
	id: string;
	produto: Produto;
	variante: Variante | null;
	/** Nome como a loja mostra (a variação, ou o produto). */
	nome: string;
	/** Unidades à venda, ou null quando a loja não controla o estoque. */
	qtd: number | null;
	/** Preço em centavos. */
	preco: number;
	precoAntigo: number | null;
	moeda: string;
	imagem: string | null;
	url: string;
	/** Entrega automática: os dados chegam assim que o pagamento é aprovado. */
	automatica: boolean;
	/** O que interessa da descrição (a da variação, ou a do produto). */
	resumo: ResumoDaDescricao | null;
	criadoEm: number;
	/** O produto inteiro, com variações de preços diferentes: o preço é o menor ("a partir de"). */
	aPartirDe?: boolean;
}

const instante = (iso: string | null | undefined) => {
	const t = Date.parse(iso ?? '');
	return Number.isFinite(t) ? t : 0;
};

const primeiraImagem = (p: Produto) => [...(p.images ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ?? null;

/** Os itens à venda de um produto (nenhum se ele está desativado). */
export function itensDoProduto(cat: Catalogo, p: Produto): ItemDaLoja[] {
	if (!p.active) return [];
	const imagem = primeiraImagem(p);
	if (p.has_variants) {
		return (cat.porProduto.get(p.id) ?? [])
			.filter((v) => v.active)
			.map((v) => ({
				id: v.id,
				produto: p,
				variante: v,
				nome: v.name.trim() || p.name.trim(),
				qtd: disponivel(v),
				preco: v.unit_amount,
				precoAntigo: v.compare_at_amount || null,
				moeda: v.currency || p.currency,
				imagem: v.image || imagem,
				url: p.url,
				automatica: (v.delivery ?? p.delivery)?.automatic ?? false,
				resumo: v.resumo ?? p.resumo,
				criadoEm: instante(v.created_at),
			}));
	}
	return [
		{
			id: p.id,
			produto: p,
			variante: null,
			nome: p.name.trim(),
			qtd: disponivel(p),
			preco: p.unit_amount,
			precoAntigo: p.compare_at_amount || null,
			moeda: p.currency,
			imagem,
			url: p.url,
			automatica: p.delivery?.automatic ?? false,
			resumo: p.resumo,
			criadoEm: instante(p.created_at),
		},
	];
}

/** Os itens à venda dos produtos escolhidos (sem lista: de todos), na ordem da loja. */
export function itensDaLoja(cat: Catalogo, produtos?: Iterable<string>): ItemDaLoja[] {
	const ids = produtos ? new Set(produtos) : null;
	return cat.produtos.filter((p) => !ids || ids.has(p.id)).flatMap((p) => itensDoProduto(cat, p));
}

/**
 * O produto inteiro como um item só, para o post de produto novo: o menor preço entre as
 * variações com estoque ("a partir de", quando os preços são diferentes), o estoque somado (null
 * se alguma variação não controla o estoque) e a imagem do produto. Null sem nada à venda.
 */
export function itemDoProduto(cat: Catalogo, p: Produto): ItemDaLoja | null {
	const itens = itensDoProduto(cat, p);
	if (!itens.length) return null;
	const comEstoque = itens.filter(temEstoque);
	const base = comEstoque.length ? comEstoque : itens;
	const maisBarato = base.reduce((a, b) => (b.preco < a.preco ? b : a));
	const variosPrecos = new Set(base.map((x) => x.preco)).size > 1;
	return {
		id: p.id,
		produto: p,
		variante: null,
		nome: p.name.trim() || maisBarato.nome,
		qtd: itens.some((x) => x.qtd === null) ? null : itens.reduce((n, x) => n + (x.qtd ?? 0), 0),
		preco: maisBarato.preco,
		precoAntigo: variosPrecos ? null : maisBarato.precoAntigo,
		moeda: maisBarato.moeda,
		imagem: primeiraImagem(p) ?? itens.find((x) => x.imagem)?.imagem ?? null,
		url: p.url,
		automatica: base.every((x) => x.automatica),
		resumo: p.resumo,
		criadoEm: instante(p.created_at),
		aPartirDe: variosPrecos,
	};
}

/** Um item à venda pelo id (de variação ou de produto). */
export function acharItem(cat: Catalogo, id: string): ItemDaLoja | null {
	const v = cat.variantes.find((x) => x.id === id);
	const p = cat.produtos.find((x) => x.id === (v ? v.product_id : id));
	return p ? (itensDoProduto(cat, p).find((i) => i.id === id) ?? null) : null;
}

export const temEstoque = (i: Pick<ItemDaLoja, 'qtd'>) => i.qtd === null || i.qtd > 0;

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase();

const GENERICAS = new Set(['conta', 'contas', 'jogo', 'jogos', 'full', 'acesso', 'produto', 'produtos', 'premium', 'plano', 'com', 'sua', 'somente']);

/** O nome da conta: a variação sozinha quando ela já diz o produto ("Conta Steam Com 1k Gastos"); senão, os dois. */
export function nomeDaConta(i: Pick<ItemDaLoja, 'produto' | 'variante'>): string {
	const produto = i.produto.name.trim();
	const variacao = i.variante?.name.trim();
	if (!variacao) return produto;
	const nv = normalizar(variacao);
	const palavras = normalizar(produto)
		.split(/[^a-z0-9]+/)
		.filter((w) => w.length >= 3 && !GENERICAS.has(w));
	if (!palavras.length || palavras.some((w) => new RegExp(`\\b${w}`).test(nv))) return variacao;
	return `${produto} - ${variacao.replace(/^contas?\s+/i, '')}`;
}

// ---------- Capa dos jogos (Steam) ----------

/** O id do jogo na Steam, pela imagem da loja (as imagens dos jogos vêm da própria Steam). */
export function appDaSteam(url: string | null | undefined): number | null {
	if (!url || !/^https:\/\/[^/]*steam[^/]*\//i.test(url)) return null;
	const m = url.match(/\/steam\/apps\/(\d{1,10})\//);
	return m ? Number(m[1]) : null;
}

interface RespostaSteam {
	response?: { store_items?: { assets?: { asset_url_format?: string; library_capsule?: string; library_capsule_2x?: string } }[] };
}

const CAPAS = new Map<number, { url: string | null; em: number }>();
const VALIDADE_CAPA = 24 * 60 * 60_000;
const VALIDADE_SEM_CAPA = 30 * 60_000;

/** A capa vertical do jogo (a da biblioteca da Steam), ou null se a Steam não tiver ou não responder. */
export async function capaDaSteam(app: number): Promise<string | null> {
	const guardada = CAPAS.get(app);
	if (guardada && Date.now() - guardada.em < (guardada.url ? VALIDADE_CAPA : VALIDADE_SEM_CAPA)) return guardada.url;
	let url: string | null = null;
	try {
		const pedido = { ids: [{ appid: app }], context: { language: 'brazilian', country_code: 'BR' }, data_request: { include_assets: true } };
		const r = await fetch(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json=${encodeURIComponent(JSON.stringify(pedido))}`, {
			signal: AbortSignal.timeout(8_000),
		});
		if (r.ok) {
			const a = ((await r.json()) as RespostaSteam).response?.store_items?.[0]?.assets;
			const arquivo = a?.library_capsule_2x || a?.library_capsule;
			if (a?.asset_url_format && arquivo && /^[\w./-]+$/.test(arquivo)) {
				url = `https://shared.akamai.steamstatic.com/store_item_assets/${a.asset_url_format.replace('${FILENAME}', () => arquivo)}`;
			}
		}
	} catch {
		// Sem a Steam agora: o post usa a imagem da loja
	}
	if (CAPAS.size > 2000) CAPAS.clear();
	CAPAS.set(app, { url, em: Date.now() });
	return url;
}

/** A imagem do post de um jogo: a capa da Steam, ou a imagem da loja. */
export async function imagemDoJogo(i: Pick<ItemDaLoja, 'variante' | 'imagem'>): Promise<string | null> {
	const app = appDaSteam(i.variante?.image) ?? appDaSteam(i.imagem);
	return (app !== null ? await capaDaSteam(app) : null) ?? i.imagem;
}

// ---------- Contas ----------

export interface DadoDaConta {
	rotulo: string;
	valor: string;
	icone: NomeIcone;
}

export interface Conta {
	nome: string;
	/** O jogo da conta (o estilo do post: as de Minecraft têm a ficha e o cartão da skin). */
	jogo: Jogo;
	dados: DadoDaConta[];
	/** As informações que a loja escreveu na descrição ("País: FI", "Nickname: aapsu"...). */
	campos: CampoDaConta[];
	/** O banner da conta, o mesmo do site: a imagem da variação ou a primeira do produto. */
	banner: string | null;
	/** Sem banner, a grade do post: os primeiros itens do vestiário, ou as fotos do produto. */
	imagens: string[];
	abas: AbaDaConta[];
	/** Link de um rastreador da conta (Tracker.gg, OP.GG...), se a descrição tiver. */
	rastreador: Rastreador | null;
	/** Nas contas de Brawl Stars, a tag do jogador ("#8LQ9URJ2Y"): com ela, o post ganha os botões Brawlers e Classes. */
	tag?: string | null;
}

/** A conta sem nenhuma imagem: para quando o Discord recusa o post com elas. */
export const semImagens = (c: Conta): Conta => ({ ...c, banner: null, imagens: [] });
export const temImagens = (c: Conta) => !!c.banner || c.imagens.length > 0;

/** O ícone de cada aba do vestiário (ou de cada número da conta), pelo nome. */
export function iconeDoDado(nome: string): NomeIcone {
	const n = normalizar(nome);
	if (/traje|skin|visua/.test(n)) return /arma/.test(n) ? 'espadas' : 'traje';
	if (/picareta|ferramenta/.test(n)) return 'picareta';
	if (/gesto|emote|danca/.test(n)) return 'musica';
	if (/asa|planador|glider/.test(n)) return 'planador';
	if (/arma|faca|espada/.test(n)) return 'espadas';
	if (/agente|campe|heroi|personagem|brawler/.test(n)) return 'usuarios';
	if (/mochila|acessorio/.test(n)) return 'pacote';
	if (/bucks|points|\bvp\b|robux|moeda|essencia|rp\b/.test(n)) return 'moedas';
	if (/jogo/.test(n)) return 'jogo';
	if (/gasto|valor|invent/.test(n)) return 'dinheiro';
	if (/nivel|level/.test(n)) return 'trofeu';
	if (/rank|elo|patente|classe/.test(n)) return 'medalha';
	if (/regiao|servidor|pais/.test(n)) return 'globo';
	return 'estrela';
}

/** Números que costumam vir no nome ou na descrição da conta, quando ela não tem o vestiário. */
const PADROES: { rotulo: string; re: RegExp }[] = [
	{ rotulo: 'Skins', re: /(\d[\d.]*)\s*(?:skins?|trajes?)\b/i },
	{ rotulo: 'Picaretas', re: /(\d[\d.]*)\s*picaretas?\b/i },
	{ rotulo: 'Gestos', re: /(\d[\d.]*)\s*(?:gestos?|emotes?|danças?)\b/i },
	{ rotulo: 'Asas-delta', re: /(\d[\d.]*)\s*(?:asas?-delta|planadores?|gliders?)\b/i },
	{ rotulo: 'V-Bucks', re: /(\d[\d.]*)\s*v-?bucks\b/i },
	{ rotulo: 'Valorant Points', re: /(\d[\d.]*)\s*(?:vp|valorant points)\b/i },
	{ rotulo: 'Agentes', re: /(\d[\d.]*)\s*agentes?\b/i },
	{ rotulo: 'Campeões', re: /(\d[\d.]*)\s*campe(?:õ|o)es\b/i },
	{ rotulo: 'Jogos', re: /(\d+\s*(?:a|-)\s*\d+|\+?\d[\d.]*)\s*jogos?\b/i },
	{ rotulo: 'Robux', re: /(\d[\d.]*)\s*robux\b/i },
	{ rotulo: 'Gastos', re: /(\d[\d.,]*k?)\s*(?:em\s+)?gastos?\b/i },
	{ rotulo: 'Nível', re: /n[íi]vel\s*:?\s*(\d+)/i },
];

function tipoDeAcesso(texto: string): string | null {
	if (/full\s*-?\s*acesso|\(fa\)|acesso\s+total/i.test(texto)) return 'Full Acesso';
	if (/compartilhad/i.test(texto)) return 'Compartilhada';
	return null;
}

/** Tudo o que o post da conta mostra: nome, números, imagens, abas do vestiário e rastreador. */
export function analisarConta(i: ItemDaLoja, categoria?: string | null): Conta {
	const abas = i.resumo?.abas ?? [];
	const texto = i.resumo?.texto ?? '';
	const nomes = `${i.produto.name}\n${i.variante?.name ?? ''}`;
	const dados: DadoDaConta[] = abas.slice(0, 8).map((a) => ({ rotulo: a.nome, valor: String(a.total), icone: iconeDoDado(`${a.chave} ${a.nome}`) }));
	if (!dados.length) {
		const onde = `${nomes}\n${texto}`;
		for (const p of PADROES) {
			const m = onde.match(p.re);
			if (m) dados.push({ rotulo: p.rotulo, valor: m[1].replace(/\s+/g, ' '), icone: iconeDoDado(p.rotulo) });
			if (dados.length >= 6) break;
		}
	}
	const acesso = tipoDeAcesso(`${nomes} ${categoria ?? ''}`) ?? tipoDeAcesso(texto);
	if (acesso) dados.push({ rotulo: 'Acesso', valor: acesso, icone: 'chave' });

	const comImagem = abas.find((a) => a.itens.some((x) => x.imagem));
	const fotos = [i.variante?.image, ...[...(i.produto.images ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((x) => x.url)];
	const validas = [...new Set(fotos.filter((u): u is string => !!u && /^https:\/\//.test(u)))];
	const imagens = comImagem ? comImagem.itens.flatMap((x) => (x.imagem ? [x.imagem] : [])).slice(0, 10) : validas.slice(0, 4);
	const jogo = jogoDaConta(abas.find((a) => a.jogo)?.jogo, i.produto.name, i.variante?.name, categoria);
	// Cada aba leva o jogo da conta: as páginas e o desenho do banner dependem dele (o Brawl Stars cabe numa imagem só)
	const comJogo = jogo === 'outro' ? abas : abas.map((a) => (a.jogo === jogo ? a : { ...a, jogo }));
	const campos = i.resumo?.campos ?? [];
	const rastreador = i.resumo?.rastreador ?? null;
	const tag = jogo === 'brawl' ? tagDaConta(campos, [rastreador?.url], [texto, nomes]) : null;
	return { nome: nomeDaConta(i), jogo, dados, campos, banner: validas[0] ?? null, imagens, abas: comJogo, rastreador, tag };
}

// ---------- Código de identificação ----------

/** "Rei Dos Nitros" → "RDN". */
export function siglaDaLoja(nome: string | null | undefined): string {
	const sigla = normalizar(nome ?? '')
		.split(/[^a-z0-9]+/)
		.filter((w) => w.length >= 2 || /\d/.test(w))
		.map((w) => w[0].toUpperCase())
		.join('')
		.slice(0, 4);
	return sigla.length >= 2 ? sigla : 'ID';
}

/** O código de um item, sempre o mesmo para o mesmo item ("RDN-050639"). */
export function codigoDoItem(sigla: string, id: string): string {
	const digitos = id.match(/^prod_(\d+)$/)?.[1];
	let n: number;
	if (digitos) n = Number(digitos.slice(-6));
	else {
		let h = 0x811c9dc5;
		for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
		n = h % 1_000_000;
	}
	return `${sigla}-${String(n).padStart(6, '0')}`;
}
