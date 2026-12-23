/**
 * As descrições da loja (HTML) e o que o bot tira delas. Cada descrição chega a ter 40 KB
 * (o vestiário das contas): guardo só um resumo, para o catálogo caber em pouca memória.
 */

import { maiuscula } from '../util/ui';

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Troca as entidades do HTML (&amp;, &#233;...) pelos caracteres. */
export const decodificarEntidades = (t: string) =>
	t.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (m, e: string) => {
		if (e[0] === '#') {
			const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
			return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
		}
		return ENTIDADES[e.toLowerCase()] ?? m;
	});

/** A descrição da loja (HTML) como texto simples, uma ideia por linha. */
export function textoDaDescricao(html: string | null | undefined): string {
	if (!html) return '';
	return html
		.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|h\d|tr|section|article)>/gi, '\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (m) => decodificarEntidades(m))
		.split('\n')
		.map((l) => l.replace(/[ \t]+/g, ' ').trim())
		.filter(Boolean)
		.join('\n');
}

// ---------- Vestiário das contas ----------

/** A raridade de um item do vestiário, como o site mostra (o nome e as duas cores do cartão). */
export interface RaridadeDoItem {
	/** "Lendário", "Épico"...; null quando o site não diz. */
	nome: string | null;
	/** Cor do centro do cartão (#rrggbb); null quando o site não define. */
	c1: string | null;
	/** Cor das bordas do cartão. */
	c2: string | null;
}

export interface ItemDoVestiario {
	nome: string;
	imagem: string | null;
	raridade?: RaridadeDoItem | null;
	/** Nos botões Brawlers e Classes das contas de Brawl Stars: o brawler como o perfil do jogador mostra (veja brawl.ts). */
	brawl?: DadosDoBrawler;
}

/** Um brawler no perfil do jogador: o nível, os troféus, o prestígio e o que ele já tem. */
export interface DadosDoBrawler {
	/** A conta ainda não tem esse brawler (o cartão sai cinza, com o cadeado). */
	bloqueado?: boolean;
	nivel: number;
	trofeus: number;
	maxTrofeus: number;
	prestigio: number;
	estelares: number;
	acessorios: number;
	hipercarga: boolean;
	engrenagens: number;
}

export interface AbaDaConta {
	chave: string;
	nome: string;
	total: number;
	itens: ItemDoVestiario[];
	/** O jogo do vestiário, como o site marca (data-rv-tipo: "fortnite", "steam"...); nas contas, o jogo já achado (analisarConta). */
	jogo?: string | null;
}

const atributo = (attrs: string, nome: string): string | null => {
	const m = attrs.match(new RegExp(`\\b${nome}="([^"]*)"`));
	return m ? decodificarEntidades(m[1]).replace(/\s+/g, ' ').trim() || null : null;
};


/** O nome em português das raridades que o site marca só pelo código (data-r), sem o nome (data-rt). */
const NOMES_DAS_RARIDADES: Record<string, string> = {
	common: 'Comum',
	uncommon: 'Incomum',
	rare: 'Raro',
	epic: 'Épico',
	legendary: 'Lendário',
	mythic: 'Mítico',
	exotic: 'Exótico',
	marvel: 'Série Marvel',
	dc: 'Série DC',
	icon: 'Série Ícones',
	gaminglegends: 'Série Lendas dos Jogos',
	starwars: 'Série Star Wars',
	dark: 'Série Sombria',
	frozen: 'Série Congelada',
	lava: 'Série Lava',
	shadow: 'Série Sombra',
	slurp: 'Série Glup',
};

const COR = /^#[\da-f]{3}(?:[\da-f]{3})?$/i;

/** As cores que o site dá a cada classe dos cartões (.rc0{--c1:#...;--c2:#...}). */
function coresDasClasses(html: string): Map<string, [string, string]> {
	const cores = new Map<string, [string, string]>();
	for (const estilo of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
		for (const m of estilo[1].matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)) {
			const c1 = m[2].match(/--c1\s*:\s*(#[\da-f]{3,6})\b/i)?.[1];
			const c2 = m[2].match(/--c2\s*:\s*(#[\da-f]{3,6})\b/i)?.[1];
			if (c1 && c2 && COR.test(c1) && COR.test(c2) && !cores.has(m[1])) cores.set(m[1], [c1.toLowerCase(), c2.toLowerCase()]);
		}
	}
	return cores;
}

/** A raridade de um item, pelos atributos do botão dele no site. */
function raridadeDoBotao(attrs: string, cores: Map<string, [string, string]>, guardadas: Map<string, RaridadeDoItem>): RaridadeDoItem | null {
	const codigo = atributo(attrs, 'data-r')?.toLowerCase() ?? null;
	const nome = atributo(attrs, 'data-rt') ?? (codigo ? (NOMES_DAS_RARIDADES[codigo.replace(/[^a-z]/g, '')] ?? maiuscula(codigo)) : null);
	let par: [string, string] | null = null;
	const estilo = atributo(attrs, 'style') ?? '';
	const c1 = estilo.match(/--c1\s*:\s*(#[\da-f]{3,6})\b/i)?.[1];
	const c2 = estilo.match(/--c2\s*:\s*(#[\da-f]{3,6})\b/i)?.[1];
	if (c1 && c2 && COR.test(c1) && COR.test(c2)) par = [c1.toLowerCase(), c2.toLowerCase()];
	for (const classe of (atributo(attrs, 'class') ?? '').split(' ')) {
		if (par) break;
		par = cores.get(classe) ?? null;
	}
	if (!nome && !par) return null;
	// Os itens da mesma raridade dividem o mesmo objeto (o catálogo fica na memória)
	const chave = `${nome}|${par?.[0]}|${par?.[1]}`;
	let r = guardadas.get(chave);
	if (!r) {
		r = { nome, c1: par?.[0] ?? null, c2: par?.[1] ?? null };
		guardadas.set(chave, r);
	}
	return r;
}

/**
 * O vestiário que vem na descrição da conta: as abas (Trajes, Picaretas...) com o total e os
 * itens de cada uma, com a imagem e a raridade quando o site mostra.
 */
export function vestiarioDaConta(html: string | null | undefined): AbaDaConta[] {
	if (!html || !/\bdata-rv\b/.test(html)) return [];
	const tipo = (html.match(/\bdata-rv-tipo="([^"]+)"/)?.[1] ?? '').toLowerCase();
	const cores = coresDasClasses(html);
	const raridades = new Map<string, RaridadeDoItem>();
	const abas = new Map<string, AbaDaConta>();
	for (const m of html.matchAll(/<span\b([^>]*)>([\s\S]*?)<\/span>/g)) {
		const chave = atributo(m[1], 'data-aba');
		if (!chave || abas.has(chave)) continue;
		const corpo = m[2].replace(/<svg[\s\S]*?<\/svg>/gi, '');
		const total = Number(corpo.match(/<b>\s*([\d.]+)\s*<\/b>/i)?.[1]?.replace(/\./g, '') ?? NaN);
		const nome = decodificarEntidades(corpo.replace(/<b>[\s\S]*?<\/b>/i, '').replace(/<[^>]+>/g, ''))
			.replace(/\s+/g, ' ')
			.trim();
		abas.set(chave, { chave, nome: nome || maiuscula(chave), total: Number.isFinite(total) ? total : 0, itens: [], jogo: tipo || null });
	}
	const primeira = abas.keys().next().value ?? 'itens';
	for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
		if (!/\bclass="rv-t\b/.test(m[1])) continue;
		const chave = atributo(m[1], 'data-k') ?? primeira;
		const nome = atributo(m[1], 'data-n') ?? decodificarEntidades(m[2].match(/<b>([\s\S]*?)<\/b>/i)?.[1]?.replace(/<[^>]+>/g, '') ?? '').trim();
		if (!nome) continue;
		const src = m[2].match(/<img\b[^>]*\bsrc="(https:\/\/[^"\s]+)"/i)?.[1];
		let imagem = src ? decodificarEntidades(src) : null;
		const ci = atributo(m[1], 'data-ci');
		if (!imagem && ci && tipo === 'fortnite' && /^\w+$/.test(ci)) imagem = `https://fortnite-api.com/images/cosmetics/br/${ci.toLowerCase()}/icon.png`;
		if (!abas.has(chave)) abas.set(chave, { chave, nome: maiuscula(chave), total: 0, itens: [], jogo: tipo || null });
		const raridade = raridadeDoBotao(m[1], cores, raridades);
		abas.get(chave)!.itens.push(raridade ? { nome, imagem, raridade } : { nome, imagem });
	}
	return [...abas.values()].map((a) => ({ ...a, total: a.total || a.itens.length })).filter((a) => a.total > 0);
}

// ---------- Rastreador ----------

export type Rastreador = { rotulo: string; url: string };

const RASTREADORES: [RegExp, string][] = [
	[/(^|\.)tracker\.gg$/, 'Tracker.gg'],
	[/(^|\.)fortnitetracker\.com$/, 'Tracker.gg'],
	[/(^|\.)op\.gg$/, 'OP.GG'],
	[/(^|\.)u\.gg$/, 'U.GG'],
	[/(^|\.)leagueofgraphs\.com$/, 'League of Graphs'],
	[/(^|\.)fortnite\.gg$/, 'Fortnite.GG'],
	[/^(www\.)?brawlify\.com$/, 'Brawlify'],
	[/(^|\.)brawlace\.com$/, 'Brawl Ace'],
	[/(^|\.)brawlstats\.com$/, 'BrawlStats'],
	[/(^|\.)brawltime\.ninja$/, 'Brawl Time'],
];

/** Link de um rastreador da conta (Tracker.gg, OP.GG...) que esteja na descrição. */
export function rastreadorDaConta(html: string | null | undefined): Rastreador | null {
	for (const m of (html ?? '').matchAll(/\bhref="(https:\/\/[^"\s]+)"/gi)) {
		const url = decodificarEntidades(m[1]);
		let host: string;
		try {
			host = new URL(url).hostname.toLowerCase();
		} catch {
			continue;
		}
		const achado = RASTREADORES.find(([re]) => re.test(host));
		if (achado) return { rotulo: achado[1], url };
	}
	return null;
}

// ---------- Informações da conta ----------

/** Uma informação da conta, como a loja escreveu ("País": "FI", "Rank Hypixel": "VIP+"). */
export interface CampoDaConta {
	rotulo: string;
	valor: string;
}

const MAX_CAMPOS = 20;

/** Texto de um pedaço de HTML, numa linha só. */
const textoSimples = (html: string) => decodificarEntidades(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** O que separa as linhas de uma descrição: <br> e as tags de bloco. */
const QUEBRA_DE_LINHA = /\r?\n|<br\s*\/?>|<\/?(?:p|div|li|ul|ol|dl|dt|dd|tr|td|th|table|thead|tbody|h[1-6]|section|article|header|footer|blockquote|figure|details|summary)\b[^>]*>/i;
/** Um preço sozinho ("R$ 55,99") e os rótulos do preço da página. */
const PRECO = /^(?:R\$|US\$|€|£)\s*\d[\d.,]*$/;
const ROTULO_DE_PRECO = /^(?:aqui|por|de|apenas|por apenas|pre[cç]o|valor|price|na steam|no site(?: oficial)?)$/i;

/** Tags sem fechamento. */
const VAZIAS = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);

/**
 * Tira as ilustrações (`role="img"`, `aria-hidden="true"`): as telas de mentira que o tema desenha
 * (um pedido com "E-mail" e "Senha", um celular com o relógio "9:41"...) não são informações da conta.
 */
function semIlustracoes(html: string): string {
	const abre = /<([a-z][a-z0-9]*)\b[^>]*?\s(?:role\s*=\s*["']?(?:img|presentation)\b|aria-hidden\s*=\s*["']?true\b)[^>]*>/gi;
	let saida = '';
	let desde = 0;
	for (let m = abre.exec(html); m; abre.lastIndex = desde, m = abre.exec(html)) {
		saida += html.slice(desde, m.index);
		const tag = m[1].toLowerCase();
		desde = m.index + m[0].length;
		if (m[0].endsWith('/>') || VAZIAS.has(tag)) continue;
		// Acha o fechamento dessa tag, contando as de mesmo nome abertas dentro dela
		const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
		re.lastIndex = desde;
		let nivel = 1;
		for (let t = re.exec(html); t; t = re.exec(html)) {
			if (t[1]) nivel--;
			else if (!t[0].endsWith('/>')) nivel++;
			if (!nivel) {
				desde = re.lastIndex;
				break;
			}
		}
		// Sem fechamento (HTML quebrado): só a tag de abertura sai
	}
	return saida + html.slice(desde);
}

/**
 * As informações da conta que a loja escreveu na descrição: a ficha do tema (`<small>Rótulo</small>
 * <b>Valor</b>`, ou `<dt>`/`<dd>`) e as linhas "Rótulo: valor". A parte de perguntas frequentes que o
 * tema põe no fim da descrição e as ilustrações ficam de fora.
 */
export function camposDaDescricao(html: string | null | undefined): CampoDaConta[] {
	if (!html) return [];
	const fim = html.search(/<!--\s*RN-CONV\s*-->|class="rn-(?:dx|faq)\b/i);
	// Sem as legendas das imagens ("Cities: Skylines · Colossal Order · 2015" não é uma informação)
	const corpo = semIlustracoes((fim >= 0 ? html.slice(0, fim) : html).replace(/<(style|script|svg|figcaption)\b[\s\S]*?<\/\1>/gi, ''));
	const campos: CampoDaConta[] = [];
	const vistos = new Set<string>();
	const guardar = (rotulo: string, valor: string) => {
		// Sem os marcadores de lista e de negrito em texto ("- **País:** FI")
		const r = rotulo.replace(/\s+/g, ' ').replace(/\s*[:：]\s*$/, '').replace(/^[\s*_•·>#–—-]+|[\s*_]+$/g, '');
		const v = valor.replace(/\s+/g, ' ').replace(/^[\s*_]+|[\s*_]+$/g, '');
		// Rótulo curto (uma etiqueta, não uma frase) e valor curto
		if (!r || !v || r.length > 32 || v.length > 60 || r.split(' ').length > 5 || /[?!]$/.test(r) || /^https?$/i.test(r)) return;
		// Nem só números (o "9:41" de um relógio), nem preço no rótulo, nem valor escondido ("og••••@outlook.com")
		if (/^[\d\s.,:;·–—-]+$/.test(r) || /(?:R\$|US\$|€|£)\s*\d/.test(r) || /[•●*]{3,}/.test(v)) return;
		// Nem o preço da página ("Aqui: R$ 55,99"): ele já está no botão do post
		if (PRECO.test(v) && ROTULO_DE_PRECO.test(r)) return;
		// Nem um aviso ("A conta é compartilhada: mantenha o e-mail e a senha como vieram.")
		if (/[.!?]$/.test(v) && v.split(' ').length >= 4) return;
		const chave = r.toLowerCase();
		if (vistos.has(chave) || campos.length >= MAX_CAMPOS) return;
		vistos.add(chave);
		campos.push({ rotulo: r, valor: v });
	};
	// A ficha. O rótulo não atravessa outras partes dela (senão "No site oficial R$ 102,90 Aqui" viraria um rótulo).
	// Cada pedaço da ficha sai do texto, para não ser lido de novo como uma linha.
	const ficha = /<(small|dt|th|td)\b[^>]*>((?:(?!<\/?(?:small|dt|th|dd|td|tr|li|p|div|h[1-6])\b)[\s\S])*?)<\/\1>\s*<(b|strong|dd|td|span)\b[^>]*>([\s\S]*?)<\/\3>/gi;
	const resto = corpo.replace(ficha, (_t, _a, rotulo: string, _b, valor: string) => {
		guardar(textoSimples(rotulo), textoSimples(valor));
		return '\n';
	});
	// As linhas "Rótulo: valor" (uma por parágrafo, item, <br> ou quebra de linha). "Rótulo:" sozinho pega a linha de baixo.
	let semValor: string | null = null;
	for (const linha of resto.split(QUEBRA_DE_LINHA)) {
		const pedacos = linha.split(/<[^>]*>/).map((p) => decodificarEntidades(p));
		if (!pedacos.join('').trim()) continue;
		const k = pedacos.findIndex((p) => /[:：]/.test(p));
		const rotuloDeCima = semValor;
		semValor = null;
		if (k < 0) {
			if (rotuloDeCima) guardar(rotuloDeCima, pedacos.join(''));
			continue;
		}
		const dois = pedacos[k].search(/[:：]/);
		const antes = [...pedacos.slice(0, k).filter((p) => p.trim()), ...(pedacos[k].slice(0, dois).trim() ? [pedacos[k].slice(0, dois)] : [])];
		// O rótulo é um texto só: pedaços de elementos vizinhos juntos ("Ação", "Aventura", "Steam: 93%") não são um rótulo
		if (antes.length !== 1) continue;
		const valor = pedacos[k].slice(dois + 1) + pedacos.slice(k + 1).join('');
		if (valor.trim()) guardar(antes[0], valor);
		else semValor = antes[0];
	}
	return campos;
}

// ---------- Resumo ----------

/** O que o bot usa da descrição: o começo do texto, o vestiário, o rastreador e as informações da conta. */
export interface ResumoDaDescricao {
	/** As primeiras linhas, em texto simples (para achar números como "20 skins"). */
	texto: string;
	abas: AbaDaConta[];
	rastreador: Rastreador | null;
	campos: CampoDaConta[];
	/** As linhas do anúncio sobre garantia, reembolso, troca e prazos ('' = nenhuma). */
	regras: string;
}

/** Linhas do anúncio que valem para a garantia e o reembolso. */
const LINHA_DE_REGRA = /garanti|reembols|devolu|estorn|\btroca|arrepend|suporte por|prazo|\d+\s*(?:\([^)]*\)\s*)?(?:dias?|m[eê]s(?:es)?)\b/i;
export const regrasDoAnuncio = (texto: string): string =>
	texto
		.split('\n')
		.filter((l) => LINHA_DE_REGRA.test(l))
		.join('\n')
		.slice(0, 1500);

/** Tamanho do começo do texto guardado. */
export const TAMANHO_DO_TEXTO = 800;

/** O resumo de uma descrição; null quando ela está vazia. */
export function resumirDescricao(html: string | null | undefined): ResumoDaDescricao | null {
	if (!html?.trim()) return null;
	const inteiro = textoDaDescricao(html);
	return { regras: regrasDoAnuncio(inteiro), texto: inteiro.slice(0, TAMANHO_DO_TEXTO), abas: vestiarioDaConta(html), rastreador: rastreadorDaConta(html), campos: camposDaDescricao(html) };
}
