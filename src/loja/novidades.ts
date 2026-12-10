import type { Catalogo, Produto } from './ereemby';

/**
 * As atualizações da página Novidades do site: a lista RN_NOVIDADES do tema (um arquivo
 * JavaScript, com a mais nova primeiro). O arquivo é lido como texto, sem executar nada: só os
 * valores literais (textos, listas, objetos) entram; o resto (funções, contas) é pulado.
 */

/** Uma atualização do site. */
export interface Novidade {
	id: string;
	/** "2026-12-10" */
	data: string | null;
	/** "Novo", "Melhoria", "Promoção"... */
	tag: string | null;
	titulo: string;
	resumo: string | null;
	itens: string[];
	/** Para onde a atualização leva no site: "PROD:Nome do produto", "CATP:Nome do produto", "JOGOS", "/caminho" ou um link. */
	link: string | null;
	/** Imagem da própria atualização, se ela tiver uma (imagem, banner ou img). */
	imagem: string | null;
}

const MAX_TAMANHO = 2_000_000;
const MAX_PROFUNDIDADE = 24;
const CHAVES_PROIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);

/** Lê valores literais de JavaScript a partir de uma posição. O que não for literal vira undefined. */
class Leitor {
	private i: number;

	constructor(
		private readonly t: string,
		inicio: number,
	) {
		this.i = inicio;
	}

	private espacos() {
		for (;;) {
			const c = this.t[this.i];
			if (c !== undefined && /\s/.test(c)) this.i++;
			else if (this.t.startsWith('//', this.i)) {
				const fim = this.t.indexOf('\n', this.i);
				this.i = fim < 0 ? this.t.length : fim + 1;
			} else if (this.t.startsWith('/*', this.i)) {
				const fim = this.t.indexOf('*/', this.i + 2);
				this.i = fim < 0 ? this.t.length : fim + 2;
			} else return;
		}
	}

	/** Vírgula, fim de lista ou de objeto (ou o fim do arquivo): o valor acabou. */
	private noFimDoValor() {
		this.espacos();
		const c = this.t[this.i];
		return c === undefined || c === ',' || c === ']' || c === '}';
	}

	ler(profundidade = 0): unknown {
		this.espacos();
		const c = this.t[this.i];
		if (profundidade > MAX_PROFUNDIDADE) {
			this.pular();
			return undefined;
		}
		if (c === '[') return this.lista(profundidade + 1);
		if (c === '{') return this.objeto(profundidade + 1);
		if (c === "'" || c === '"' || c === '`') {
			// Textos juntados com + ('abc' + 'def') também valem
			let s = this.texto();
			for (;;) {
				if (this.noFimDoValor()) return s;
				if (this.t[this.i] !== '+') break;
				this.i++;
				this.espacos();
				const q = this.t[this.i];
				if (q !== "'" && q !== '"' && q !== '`') break;
				const mais = this.texto();
				s = s === undefined || mais === undefined ? undefined : s + mais;
			}
			this.pular();
			return undefined;
		}
		const m = /^(?:-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|true|false|null|undefined)(?![\w$])/.exec(this.t.slice(this.i, this.i + 64));
		if (m) {
			this.i += m[0].length;
			if (this.noFimDoValor()) return m[0] === 'true' ? true : m[0] === 'false' ? false : m[0] === 'null' ? null : m[0] === 'undefined' ? undefined : Number(m[0]);
		}
		this.pular();
		return undefined;
	}

	private lista(profundidade: number): unknown[] {
		this.i++;
		const itens: unknown[] = [];
		for (;;) {
			this.espacos();
			const c = this.t[this.i];
			if (c === undefined) throw new Error('a lista não fecha');
			if (c === ']') {
				this.i++;
				return itens;
			}
			if (c === ',' || c === '}' || c === ')') {
				this.i++;
				continue;
			}
			const antes = this.i;
			itens.push(this.ler(profundidade));
			if (this.i === antes) this.i++;
		}
	}

	private objeto(profundidade: number): Record<string, unknown> {
		this.i++;
		const obj: Record<string, unknown> = {};
		for (;;) {
			this.espacos();
			const c = this.t[this.i];
			if (c === undefined) throw new Error('um objeto não fecha');
			if (c === '}') {
				this.i++;
				return obj;
			}
			if (c === ',' || c === ']' || c === ')') {
				this.i++;
				continue;
			}
			const antes = this.i;
			let chave: string | undefined;
			if (c === "'" || c === '"') chave = this.texto();
			else {
				const m = /^(?:[A-Za-z_$][\w$]*|\d+)/.exec(this.t.slice(this.i, this.i + 200));
				if (m) {
					chave = m[0];
					this.i += m[0].length;
				}
			}
			this.espacos();
			// Métodos, "...outro", chaves calculadas e afins: pula
			if (chave === undefined || this.t[this.i] !== ':') {
				this.pular();
				if (this.i === antes) this.i++;
				continue;
			}
			this.i++;
			const valor = this.ler(profundidade);
			if (!CHAVES_PROIBIDAS.has(chave)) obj[chave] = valor;
		}
	}

	/** Um texto entre aspas (ou crases, sem ${...}). undefined quando tem ${...}. */
	private texto(): string | undefined {
		const aspas = this.t[this.i++];
		let s = '';
		let calculado = false;
		for (;;) {
			const c = this.t[this.i++];
			if (c === undefined) throw new Error('um texto não fecha');
			if (c === aspas) return calculado ? undefined : s;
			if (aspas === '`' && c === '$' && this.t[this.i] === '{') {
				calculado = true;
				this.i++;
				this.pularAte('}');
				continue;
			}
			if (c === '\\') {
				s += this.escape();
				continue;
			}
			if ((c === '\n' || c === '\r') && aspas !== '`') throw new Error('um texto quebra de linha sem fechar');
			s += c;
		}
	}

	private escape(): string {
		const e = this.t[this.i++];
		const hex = (n: number) => {
			const h = this.t.slice(this.i, this.i + n);
			if (!new RegExp(`^[0-9a-fA-F]{${n}}$`).test(h)) return null;
			this.i += n;
			return parseInt(h, 16);
		};
		switch (e) {
			case undefined:
				throw new Error('um texto não fecha');
			case 'n':
				return '\n';
			case 't':
				return '\t';
			case 'r':
				return '\r';
			case 'b':
				return '\b';
			case 'f':
				return '\f';
			case 'v':
				return '\v';
			case '0':
				return '\0';
			case 'x': {
				const n = hex(2);
				return n === null ? 'x' : String.fromCharCode(n);
			}
			case 'u': {
				if (this.t[this.i] === '{') {
					const fim = this.t.indexOf('}', this.i);
					const h = fim > 0 ? this.t.slice(this.i + 1, fim) : '';
					const n = /^[0-9a-fA-F]{1,6}$/.test(h) ? parseInt(h, 16) : NaN;
					if (!(n <= 0x10ffff)) return 'u';
					this.i = fim + 1;
					return String.fromCodePoint(n);
				}
				const n = hex(4);
				return n === null ? 'u' : String.fromCharCode(n);
			}
			// Barra no fim da linha: o texto continua na linha de baixo
			case '\r':
				if (this.t[this.i] === '\n') this.i++;
				return '';
			case '\n':
			case ' ':
			case ' ':
				return '';
			default:
				return e;
		}
	}

	/** Já dentro de um par (depois do "{"): pula até o fecho dele, contando os pares de dentro e os textos. */
	private pularAte(fecho: '}') {
		let nivel = 0;
		while (this.i < this.t.length) {
			const c = this.t[this.i];
			if (c === "'" || c === '"' || c === '`') {
				this.pularTexto();
				continue;
			}
			this.i++;
			if (c === '{') nivel++;
			else if (c === fecho) {
				if (nivel === 0) return;
				nivel--;
			}
		}
	}

	private pularTexto() {
		try {
			this.texto();
		} catch {
			this.i = this.t.length;
		}
	}

	/** Pula um valor que não é literal (uma função, uma conta...) até a vírgula ou o fecho de fora. */
	private pular() {
		let nivel = 0;
		while (this.i < this.t.length) {
			const c = this.t[this.i];
			if (c === "'" || c === '"' || c === '`') {
				this.pularTexto();
				continue;
			}
			if (this.t.startsWith('//', this.i) || this.t.startsWith('/*', this.i)) {
				this.espacos();
				continue;
			}
			if (c === '(' || c === '[' || c === '{') nivel++;
			else if (c === ')' || c === ']' || c === '}') {
				if (nivel === 0 && c !== ')') return;
				if (nivel > 0) nivel--;
			} else if (c === ',' && nivel === 0) return;
			this.i++;
		}
	}
}

const textoDe = (v: unknown, max: number): string | null => {
	if (typeof v !== 'string') return null;
	const limpo = v.replace(/\s+/g, ' ').trim();
	return limpo ? limpo.slice(0, max) : null;
};

/** Onde começa a lista RN_NOVIDADES (o "["), sem contar exemplos em comentários. null se não tiver. */
function inicioDaLista(js: string): number | null {
	for (const m of js.matchAll(/RN_NOVIDADES\s*=\s*\[/g)) {
		const antes = js.slice(js.lastIndexOf('\n', m.index) + 1, m.index).trim();
		// Linha de comentário (começa com //, /* ou *, ou tem // antes): é só um exemplo
		if (/^(?:\/\/|\/\*|\*)/.test(antes) || /(?:^|\s)\/\//.test(antes)) continue;
		return m.index + m[0].length - 1;
	}
	return null;
}

/** O arquivo tem a lista RN_NOVIDADES. */
export const temListaDeNovidades = (js: string) => inicioDaLista(js) !== null;

/** As atualizações da lista RN_NOVIDADES do arquivo do tema, na ordem dele (a mais nova primeiro). */
export function lerNovidades(js: string): Novidade[] {
	if (js.length > MAX_TAMANHO) throw new Error('o arquivo é grande demais');
	const inicio = inicioDaLista(js);
	if (inicio === null) throw new Error('não achei a lista RN_NOVIDADES');
	const lista = new Leitor(js, inicio).ler();
	if (!Array.isArray(lista)) throw new Error('a lista RN_NOVIDADES não é uma lista');
	const ids = new Set<string>();
	const novidades: Novidade[] = [];
	for (const x of lista) {
		if (!x || typeof x !== 'object' || Array.isArray(x)) continue;
		const o = x as Record<string, unknown>;
		const id = textoDe(o.id, 100);
		const titulo = textoDe(o.titulo, 300);
		if (!id || !titulo || ids.has(id)) continue;
		ids.add(id);
		const data = textoDe(o.data, 10);
		novidades.push({
			id,
			titulo,
			data: data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null,
			tag: textoDe(o.tag, 40),
			resumo: textoDe(o.resumo, 1000),
			itens: Array.isArray(o.itens) ? o.itens.flatMap((i) => textoDe(i, 600) ?? []).slice(0, 25) : [],
			link: textoDe(Array.isArray(o.link) ? o.link[0] : o.link, 1000),
			imagem: [o.imagem, o.banner, o.img].map((v) => textoDe(v, 1000)).find((v) => !!v && /^https:\/\//i.test(v)) ?? null,
		});
	}
	return novidades;
}

// ---------- Para onde a atualização leva ----------

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();

/**
 * O produto da loja com esse nome (sem diferença de maiúsculas e acentos, como o site procura). Sem
 * um com o nome exato, o primeiro cujo nome começa com ele: "Conta Fortnite" acha "Conta Fortnite | 20 Skins".
 */
export function produtoPeloNome(cat: Catalogo | null, nome: string): Produto | null {
	const alvo = normalizar(nome);
	if (!cat || !alvo) return null;
	const exato = cat.produtos.find((p) => normalizar(p.name) === alvo);
	if (exato) return exato;
	const literal = alvo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const comeco = new RegExp(`^${literal}(?:\\s|[|:(,–—-])`);
	return cat.produtos.find((p) => comeco.test(normalizar(p.name))) ?? null;
}

/** O produto da página dos Jogos Steam, que o site usa no link "JOGOS". */
const NOME_DOS_JOGOS = 'Jogos Steam';

/** O produto a que a atualização se refere (PROD:, CATP: ou JOGOS), se tiver. */
function produtoDaNovidade(n: Novidade, cat: Catalogo | null): Produto | null {
	const destino = n.link?.trim() ?? '';
	if (destino.startsWith('JOGOS')) return produtoPeloNome(cat, NOME_DOS_JOGOS);
	if (destino.startsWith('PROD:') || destino.startsWith('CATP:')) return produtoPeloNome(cat, destino.slice(5));
	return null;
}

/**
 * O endereço do botão Conferir Atualização: para onde a atualização leva no site, do mesmo jeito
 * que a página Novidades monta o link (com os endereços que a loja dá para cada produto e
 * categoria). Sem link, ou sem achar o produto, a própria atualização na página Novidades.
 */
export function enderecoDaNovidade(n: Novidade, site: string, cat: Catalogo | null): string {
	const raiz = site.replace(/\/+$/, '');
	const naPagina = `${raiz}/novidades#${encodeURIComponent(n.id)}`;
	const destino = n.link?.trim();
	if (!destino) return naPagina;
	let endereco: string | null;
	if (destino.startsWith('JOGOS')) {
		const p = produtoPeloNome(cat, NOME_DOS_JOGOS);
		endereco = p?.url ? `${p.url}${destino.slice(5)}` : null;
	} else if (destino.startsWith('CATP:')) {
		const p = produtoPeloNome(cat, destino.slice(5));
		endereco = (p?.category_id && cat?.paginasDasCategorias.get(p.category_id)) || null;
	} else if (destino.startsWith('PROD:')) {
		endereco = produtoPeloNome(cat, destino.slice(5))?.url || null;
	} else endereco = destino;
	if (!endereco) return naPagina;
	try {
		const url = new URL(endereco, `${raiz}/`);
		// O Discord aceita links de até 512 caracteres nos botões
		return (url.protocol === 'https:' || url.protocol === 'http:') && url.href.length <= 512 ? url.href : naPagina;
	} catch {
		return naPagina;
	}
}

/** A imagem da atualização: a dela, ou a primeira foto do produto para onde ela leva. */
export function imagemDaNovidade(n: Novidade, cat: Catalogo | null): string | null {
	if (n.imagem) return n.imagem;
	const fotos = [...(produtoDaNovidade(n, cat)?.images ?? [])].sort((a, b) => a.position - b.position);
	return fotos.map((f) => f.url).find((u) => typeof u === 'string' && /^https:\/\//i.test(u)) ?? null;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "2026-12-10" → "10 de dezembro de 2026" (como a página Novidades mostra). */
export function dataPorExtenso(iso: string): string | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
	const mes = m ? MESES[Number(m[2]) - 1] : undefined;
	return m && mes && Number(m[3]) >= 1 && Number(m[3]) <= 31 ? `${Number(m[3])} de ${mes} de ${m[1]}` : null;
}
