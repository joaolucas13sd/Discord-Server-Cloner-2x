/**
 * As descrições da loja (HTML) e o que o bot tira delas. Cada descrição chega a ter 40 KB
 * (o vestiário das contas): guardo só um resumo, para o catálogo caber em pouca memória.
 */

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
}

export interface AbaDaConta {
	chave: string;
	nome: string;
	total: number;
	itens: ItemDoVestiario[];
	/** O jogo do vestiário, como o site marca (data-rv-tipo: "fortnite", "steam"...). */
	jogo?: string | null;
}

const atributo = (attrs: string, nome: string): string | null => {
	const m = attrs.match(new RegExp(`\\b${nome}="([^"]*)"`));
	return m ? decodificarEntidades(m[1]).replace(/\s+/g, ' ').trim() || null : null;
};

const maiuscula = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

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

// ---------- Resumo ----------

/** O que o bot usa da descrição: o começo do texto, o vestiário e o rastreador. */
export interface ResumoDaDescricao {
	/** As primeiras linhas, em texto simples (para achar números como "20 skins"). */
	texto: string;
	abas: AbaDaConta[];
	rastreador: Rastreador | null;
}

/** Tamanho do começo do texto guardado. */
export const TAMANHO_DO_TEXTO = 800;

/** O resumo de uma descrição; null quando ela está vazia. */
export function resumirDescricao(html: string | null | undefined): ResumoDaDescricao | null {
	if (!html?.trim()) return null;
	return { texto: textoDaDescricao(html).slice(0, TAMANHO_DO_TEXTO), abas: vestiarioDaConta(html), rastreador: rastreadorDaConta(html) };
}
