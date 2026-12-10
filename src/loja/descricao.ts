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

export interface AbaDaConta {
	chave: string;
	nome: string;
	total: number;
	itens: { nome: string; imagem: string | null }[];
}

const atributo = (attrs: string, nome: string): string | null => {
	const m = attrs.match(new RegExp(`\\b${nome}="([^"]*)"`));
	return m ? decodificarEntidades(m[1]).replace(/\s+/g, ' ').trim() || null : null;
};

const maiuscula = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/**
 * O vestiário que vem na descrição da conta: as abas (Trajes, Picaretas...) com o total e os
 * itens de cada uma, com a imagem quando tem.
 */
export function vestiarioDaConta(html: string | null | undefined): AbaDaConta[] {
	if (!html || !/\bdata-rv\b/.test(html)) return [];
	const tipo = (html.match(/\bdata-rv-tipo="([^"]+)"/)?.[1] ?? '').toLowerCase();
	const abas = new Map<string, AbaDaConta>();
	for (const m of html.matchAll(/<span\b([^>]*)>([\s\S]*?)<\/span>/g)) {
		const chave = atributo(m[1], 'data-aba');
		if (!chave || abas.has(chave)) continue;
		const corpo = m[2].replace(/<svg[\s\S]*?<\/svg>/gi, '');
		const total = Number(corpo.match(/<b>\s*([\d.]+)\s*<\/b>/i)?.[1]?.replace(/\./g, '') ?? NaN);
		const nome = decodificarEntidades(corpo.replace(/<b>[\s\S]*?<\/b>/i, '').replace(/<[^>]+>/g, ''))
			.replace(/\s+/g, ' ')
			.trim();
		abas.set(chave, { chave, nome: nome || maiuscula(chave), total: Number.isFinite(total) ? total : 0, itens: [] });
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
		if (!abas.has(chave)) abas.set(chave, { chave, nome: maiuscula(chave), total: 0, itens: [] });
		abas.get(chave)!.itens.push({ nome, imagem });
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
