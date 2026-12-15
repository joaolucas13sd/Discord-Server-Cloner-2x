import fs from 'node:fs';
import { inflateSync } from 'node:zlib';

/**
 * Lê fontes TrueType (TTF ou WOFF 1.0) para o bot escrever nas imagens que ele gera, sem
 * depender de bibliotecas nativas (que pesam na memória da hospedagem). Lê só o que precisa:
 * os caracteres (cmap), as larguras (hmtx), os desenhos das letras (glyf, com os acentos
 * montados de várias peças) e o espaço entre pares de letras (kerning da tabela GPOS).
 */

/** Um contorno pronto para preencher: x0, y0, x1, y1... (fechado: o último ponto liga no primeiro). */
export type Contorno = number[];

interface Ponto {
	x: number;
	y: number;
	/** Ponto da curva (true) ou de controle (false). */
	on: boolean;
}

/** As tabelas da fonte, pelo nome. Aceita TTF e WOFF 1.0 (tabelas comprimidas com zlib). */
function lerTabelas(bytes: Buffer): Map<string, Buffer> {
	const tabelas = new Map<string, Buffer>();
	const assinatura = bytes.toString('latin1', 0, 4);
	if (assinatura === 'wOFF') {
		const quantas = bytes.readUInt16BE(12);
		for (let k = 0; k < quantas; k++) {
			const e = 44 + k * 20;
			const nome = bytes.toString('latin1', e, e + 4);
			const inicio = bytes.readUInt32BE(e + 4);
			const comprimido = bytes.readUInt32BE(e + 8);
			const tamanho = bytes.readUInt32BE(e + 12);
			const dados = bytes.subarray(inicio, inicio + comprimido);
			tabelas.set(nome, comprimido < tamanho ? inflateSync(dados) : dados);
		}
		return tabelas;
	}
	if (bytes.readUInt32BE(0) !== 0x00010000 && assinatura !== 'true') throw new Error('fonte em formato que o bot não lê (use TTF ou WOFF)');
	const quantas = bytes.readUInt16BE(4);
	for (let k = 0; k < quantas; k++) {
		const e = 12 + k * 16;
		const inicio = bytes.readUInt32BE(e + 8);
		tabelas.set(bytes.toString('latin1', e, e + 4), bytes.subarray(inicio, inicio + bytes.readUInt32BE(e + 12)));
	}
	return tabelas;
}

/** Caractere → glifo (formatos 4 e 12 da tabela cmap, os da Unicode). */
function lerCmap(t: Buffer): Map<number, number> {
	const mapa = new Map<number, number>();
	const quantas = t.readUInt16BE(2);
	let melhor = -1;
	let formatoMelhor = 0;
	for (let k = 0; k < quantas; k++) {
		const plataforma = t.readUInt16BE(4 + k * 8);
		const codificacao = t.readUInt16BE(6 + k * 8);
		const inicio = t.readUInt32BE(8 + k * 8);
		const formato = t.readUInt16BE(inicio);
		const unicode = plataforma === 0 || (plataforma === 3 && (codificacao === 1 || codificacao === 10));
		if (unicode && (formato === 12 || (formato === 4 && formatoMelhor !== 12))) {
			melhor = inicio;
			formatoMelhor = formato;
		}
	}
	if (melhor < 0) return mapa;
	if (formatoMelhor === 4) {
		const segmentos = t.readUInt16BE(melhor + 6) / 2;
		const fins = melhor + 14;
		const inicios = fins + segmentos * 2 + 2;
		const deltas = inicios + segmentos * 2;
		const desvios = deltas + segmentos * 2;
		for (let s = 0; s < segmentos; s++) {
			const fim = t.readUInt16BE(fins + s * 2);
			const comeco = t.readUInt16BE(inicios + s * 2);
			const delta = t.readInt16BE(deltas + s * 2);
			const desvio = t.readUInt16BE(desvios + s * 2);
			for (let c = comeco; c <= fim && c !== 0xffff; c++) {
				let g: number;
				if (!desvio) g = (c + delta) & 0xffff;
				else {
					const onde = desvios + s * 2 + desvio + (c - comeco) * 2;
					g = onde + 2 <= t.length ? t.readUInt16BE(onde) : 0;
					if (g) g = (g + delta) & 0xffff;
				}
				if (g) mapa.set(c, g);
			}
		}
	} else {
		const grupos = t.readUInt32BE(melhor + 12);
		for (let k = 0; k < grupos; k++) {
			const e = melhor + 16 + k * 12;
			const comeco = t.readUInt32BE(e);
			const fim = Math.min(t.readUInt32BE(e + 4), comeco + 0xffff);
			const primeiro = t.readUInt32BE(e + 8);
			for (let c = comeco; c <= fim; c++) mapa.set(c, primeiro + (c - comeco));
		}
	}
	return mapa;
}

/** Os glifos que uma tabela Coverage do GPOS cobre, com a posição de cada um. */
function lerCobertura(t: Buffer, inicio: number): Map<number, number> {
	const mapa = new Map<number, number>();
	const formato = t.readUInt16BE(inicio);
	const quantos = t.readUInt16BE(inicio + 2);
	if (formato === 1) for (let k = 0; k < quantos; k++) mapa.set(t.readUInt16BE(inicio + 4 + k * 2), k);
	else if (formato === 2) {
		for (let k = 0; k < quantos; k++) {
			const e = inicio + 4 + k * 6;
			const de = t.readUInt16BE(e);
			const ate = t.readUInt16BE(e + 2);
			const primeiro = t.readUInt16BE(e + 4);
			for (let g = de; g <= ate; g++) mapa.set(g, primeiro + g - de);
		}
	}
	return mapa;
}

/** Glifo → classe (ClassDef do GPOS). */
function lerClasses(t: Buffer, inicio: number): Map<number, number> {
	const mapa = new Map<number, number>();
	const formato = t.readUInt16BE(inicio);
	if (formato === 1) {
		const primeiro = t.readUInt16BE(inicio + 2);
		const quantos = t.readUInt16BE(inicio + 4);
		for (let k = 0; k < quantos; k++) mapa.set(primeiro + k, t.readUInt16BE(inicio + 6 + k * 2));
	} else if (formato === 2) {
		const quantos = t.readUInt16BE(inicio + 2);
		for (let k = 0; k < quantos; k++) {
			const e = inicio + 4 + k * 6;
			const classe = t.readUInt16BE(e + 4);
			for (let g = t.readUInt16BE(e); g <= t.readUInt16BE(e + 2); g++) mapa.set(g, classe);
		}
	}
	return mapa;
}

/** Tamanho, em bytes, de um ValueRecord do GPOS com esse formato. */
const tamanhoDoValor = (formato: number) => {
	let n = 0;
	for (let f = formato; f; f >>= 1) n += f & 1;
	return n * 2;
};

/** O ajuste horizontal (XAdvance) dentro de um ValueRecord. */
function avancoDoValor(t: Buffer, onde: number, formato: number): number {
	if (!(formato & 0x4)) return 0;
	let pulo = 0;
	if (formato & 0x1) pulo += 2;
	if (formato & 0x2) pulo += 2;
	return t.readInt16BE(onde + pulo);
}

type Kerning = (a: number, b: number) => number;

/** O kerning da fonte (pares de letras do GPOS, lookups do tipo 2, inclusive dentro de extensões). */
function lerKerning(t: Buffer | undefined): Kerning {
	if (!t || t.length < 10) return () => 0;
	const pares = new Map<number, number>();
	const porClasse: { cobertura: Map<number, number>; classe1: Map<number, number>; classe2: Map<number, number>; tabela: number; c2: number; f1: number; f2: number }[] = [];
	try {
		const listaDeLookups = t.readUInt16BE(8);
		const quantos = t.readUInt16BE(listaDeLookups);
		for (let l = 0; l < quantos; l++) {
			const lookup = listaDeLookups + t.readUInt16BE(listaDeLookups + 2 + l * 2);
			const tipo = t.readUInt16BE(lookup);
			const subtabelas = t.readUInt16BE(lookup + 4);
			for (let s = 0; s < subtabelas; s++) {
				let sub = lookup + t.readUInt16BE(lookup + 6 + s * 2);
				let tipoReal = tipo;
				if (tipo === 9) {
					tipoReal = t.readUInt16BE(sub + 2);
					sub += t.readUInt32BE(sub + 4);
				}
				if (tipoReal !== 2) continue;
				const formato = t.readUInt16BE(sub);
				const cobertura = lerCobertura(t, sub + t.readUInt16BE(sub + 2));
				const f1 = t.readUInt16BE(sub + 4);
				const f2 = t.readUInt16BE(sub + 6);
				if (formato === 1) {
					const conjuntos = t.readUInt16BE(sub + 8);
					for (const [primeiro, k] of cobertura) {
						if (k >= conjuntos) continue;
						const conjunto = sub + t.readUInt16BE(sub + 10 + k * 2);
						const n = t.readUInt16BE(conjunto);
						const passo = 2 + tamanhoDoValor(f1) + tamanhoDoValor(f2);
						for (let p = 0; p < n; p++) {
							const e = conjunto + 2 + p * passo;
							const chave = primeiro * 65536 + t.readUInt16BE(e);
							if (!pares.has(chave)) pares.set(chave, avancoDoValor(t, e + 2, f1));
						}
					}
				} else if (formato === 2) {
					porClasse.push({
						cobertura,
						classe1: lerClasses(t, sub + t.readUInt16BE(sub + 8)),
						classe2: lerClasses(t, sub + t.readUInt16BE(sub + 10)),
						tabela: sub + 16,
						c2: t.readUInt16BE(sub + 14),
						f1,
						f2,
					});
				}
			}
		}
	} catch {
		// GPOS estranho: segue sem kerning
	}
	return (a, b) => {
		const par = pares.get(a * 65536 + b);
		if (par !== undefined) return par;
		for (const k of porClasse) {
			if (!k.cobertura.has(a)) continue;
			const c1 = k.classe1.get(a) ?? 0;
			const c2 = k.classe2.get(b) ?? 0;
			const passo = tamanhoDoValor(k.f1) + tamanhoDoValor(k.f2);
			const e = k.tabela + (c1 * k.c2 + c2) * passo;
			return e + passo <= t.length ? avancoDoValor(t, e, k.f1) : 0;
		}
		return 0;
	};
}

export class Fonte {
	/** Unidades por em (o "tamanho" da fonte nas medidas dela). */
	readonly unidades: number;
	/** Altura das maiúsculas acima da linha de base, em unidades da fonte. */
	readonly maiusculas: number;
	private readonly cmap: Map<number, number>;
	private readonly avancos: number[];
	private readonly loca: number[];
	private readonly glyf: Buffer;
	private readonly kerning: Kerning;
	private readonly guardados = new Map<number, Ponto[][]>();

	constructor(bytes: Buffer) {
		const t = lerTabelas(bytes);
		const pegar = (nome: string) => {
			const tabela = t.get(nome);
			if (!tabela) throw new Error(`fonte sem a tabela ${nome}`);
			return tabela;
		};
		const head = pegar('head');
		this.unidades = head.readUInt16BE(18);
		const locaLonga = head.readInt16BE(50) === 1;
		const glifos = pegar('maxp').readUInt16BE(4);
		const hhea = pegar('hhea');
		const metricas = hhea.readUInt16BE(34);
		const hmtx = pegar('hmtx');
		this.avancos = [];
		for (let g = 0; g < glifos; g++) this.avancos.push(hmtx.readUInt16BE(Math.min(g, metricas - 1) * 4));
		const loca = pegar('loca');
		this.loca = [];
		for (let g = 0; g <= glifos; g++) this.loca.push(locaLonga ? loca.readUInt32BE(g * 4) : loca.readUInt16BE(g * 2) * 2);
		this.glyf = pegar('glyf');
		this.cmap = lerCmap(pegar('cmap'));
		this.kerning = lerKerning(t.get('GPOS'));
		const os2 = t.get('OS/2');
		const capHeight = os2 && os2.length >= 90 && os2.readUInt16BE(0) >= 2 ? os2.readInt16BE(88) : 0;
		this.maiusculas = capHeight || Math.round(this.unidades * 0.7);
	}

	static ler(caminho: string): Fonte {
		return new Fonte(fs.readFileSync(caminho));
	}

	/** O glifo de um caractere; letras que a fonte não tem viram a mesma letra sem acento, ou nada. */
	private glifoDe(c: string): number | null {
		const cp = c.codePointAt(0)!;
		const g = this.cmap.get(cp);
		if (g) return g;
		const base = c.normalize('NFD').replace(/[̀-ͯ]/g, '');
		if (base && base !== c) {
			const gb = this.cmap.get(base.codePointAt(0)!);
			if (gb) return gb;
		}
		if (/\s/.test(c)) return this.cmap.get(32) ?? null;
		return null;
	}

	/** Quantas letras do texto (sem contar os espaços) a fonte tem: as outras somem do desenho. */
	letrasQueTem(texto: string): number {
		let n = 0;
		for (const c of texto) if (!/\s/.test(c) && this.glifoDe(c) !== null) n++;
		return n;
	}

	/** Os glifos do texto, com a posição de cada um (em unidades da fonte). */
	private posicoes(texto: string, espaco = 0): { g: number; x: number }[] {
		const lista: { g: number; x: number }[] = [];
		let x = 0;
		let anterior: number | null = null;
		for (const c of texto) {
			const g = this.glifoDe(c);
			if (g === null) continue;
			if (anterior !== null) x += this.kerning(anterior, g) + espaco;
			lista.push({ g, x });
			x += this.avancos[g] ?? 0;
			anterior = g;
		}
		lista.push({ g: -1, x });
		return lista;
	}

	/** Largura do texto em pixels nesse tamanho. `espaco`: espaço extra entre as letras, em pixels. */
	medir(texto: string, tamanho: number, espaco = 0): number {
		const escala = tamanho / this.unidades;
		return this.posicoes(texto, espaco / escala).at(-1)!.x * escala;
	}

	/** Os contornos de um glifo (com as peças dos glifos compostos já no lugar). */
	private contornos(g: number, profundidade = 0): Ponto[][] {
		const guardado = this.guardados.get(g);
		if (guardado) return guardado;
		const inicio = this.loca[g];
		const fim = this.loca[g + 1];
		let resultado: Ponto[][] = [];
		if (inicio !== undefined && fim !== undefined && fim > inicio && profundidade < 8) {
			const t = this.glyf;
			const n = t.readInt16BE(inicio);
			resultado = n >= 0 ? this.simples(t, inicio, n) : this.composto(t, inicio, profundidade);
		}
		this.guardados.set(g, resultado);
		return resultado;
	}

	private simples(t: Buffer, inicio: number, contornos: number): Ponto[][] {
		let p = inicio + 10;
		const fins: number[] = [];
		for (let k = 0; k < contornos; k++, p += 2) fins.push(t.readUInt16BE(p));
		const total = contornos ? fins[contornos - 1] + 1 : 0;
		p += 2 + t.readUInt16BE(p);
		const flags: number[] = [];
		while (flags.length < total) {
			const f = t[p++];
			flags.push(f);
			if (f & 8) for (let r = t[p++]; r > 0; r--) flags.push(f);
		}
		const xs: number[] = [];
		let x = 0;
		for (const f of flags) {
			if (f & 2) {
				const d = t[p++];
				x += f & 16 ? d : -d;
			} else if (!(f & 16)) {
				x += t.readInt16BE(p);
				p += 2;
			}
			xs.push(x);
		}
		const ys: number[] = [];
		let y = 0;
		for (const f of flags) {
			if (f & 4) {
				const d = t[p++];
				y += f & 32 ? d : -d;
			} else if (!(f & 32)) {
				y += t.readInt16BE(p);
				p += 2;
			}
			ys.push(y);
		}
		const lista: Ponto[][] = [];
		let comeco = 0;
		for (const fimDoContorno of fins) {
			const c: Ponto[] = [];
			for (let k = comeco; k <= fimDoContorno; k++) c.push({ x: xs[k], y: ys[k], on: !!(flags[k] & 1) });
			if (c.length) lista.push(c);
			comeco = fimDoContorno + 1;
		}
		return lista;
	}

	private composto(t: Buffer, inicio: number, profundidade: number): Ponto[][] {
		const lista: Ponto[][] = [];
		let p = inicio + 10;
		for (;;) {
			const flags = t.readUInt16BE(p);
			const g = t.readUInt16BE(p + 2);
			p += 4;
			let dx: number;
			let dy: number;
			if (flags & 1) {
				dx = t.readInt16BE(p);
				dy = t.readInt16BE(p + 2);
				p += 4;
			} else {
				dx = t.readInt8(p);
				dy = t.readInt8(p + 1);
				p += 2;
			}
			// Peças posicionadas por pontos (raro): ficam sem deslocamento
			if (!(flags & 2)) dx = dy = 0;
			let a = 1;
			let b = 0;
			let c = 0;
			let d = 1;
			const f2 = (o: number) => t.readInt16BE(o) / 16384;
			if (flags & 8) {
				a = d = f2(p);
				p += 2;
			} else if (flags & 0x40) {
				a = f2(p);
				d = f2(p + 2);
				p += 4;
			} else if (flags & 0x80) {
				a = f2(p);
				b = f2(p + 2);
				c = f2(p + 4);
				d = f2(p + 6);
				p += 8;
			}
			for (const contorno of this.contornos(g, profundidade + 1)) {
				lista.push(contorno.map((q) => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on })));
			}
			if (!(flags & 0x20)) break;
		}
		return lista;
	}

	/**
	 * O texto como contornos em pixels, com a linha de base em (x, y), prontos para preencher.
	 * As curvas viram retas curtas (quanto maior a letra, mais retas).
	 */
	contornosDoTexto(texto: string, x: number, y: number, tamanho: number, espaco = 0): Contorno[] {
		const escala = tamanho / this.unidades;
		const lista: Contorno[] = [];
		for (const { g, x: gx } of this.posicoes(texto, espaco / escala)) {
			if (g < 0) continue;
			for (const contorno of this.contornos(g)) {
				const c = achatar(contorno, (px) => x + (gx + px) * escala, (py) => y - py * escala);
				if (c.length >= 6) lista.push(c);
			}
		}
		return lista;
	}
}

/** Um contorno do TrueType (curvas quadráticas) como polígono, já em pixels. */
function achatar(pontos: Ponto[], px: (x: number) => number, py: (y: number) => number): Contorno {
	const n = pontos.length;
	if (!n) return [];
	const saida: Contorno = [];
	// Começa num ponto da curva; se não houver, no meio dos dois primeiros pontos de controle
	let primeiro = pontos.findIndex((p) => p.on);
	let inicio: { x: number; y: number };
	if (primeiro < 0) {
		inicio = { x: (pontos[0].x + pontos[1 % n].x) / 2, y: (pontos[0].y + pontos[1 % n].y) / 2 };
		primeiro = 0;
	} else inicio = pontos[primeiro];
	let atual = { x: px(inicio.x), y: py(inicio.y) };
	saida.push(atual.x, atual.y);
	let controle: { x: number; y: number } | null = null;
	const curva = (cx: number, cy: number, fx: number, fy: number) => {
		const passos = Math.min(16, Math.max(2, Math.ceil(Math.sqrt(Math.hypot(cx - atual.x, cy - atual.y) + Math.hypot(fx - cx, fy - cy)) * 0.9)));
		for (let k = 1; k <= passos; k++) {
			const t = k / passos;
			const u = 1 - t;
			saida.push(u * u * atual.x + 2 * u * t * cx + t * t * fx, u * u * atual.y + 2 * u * t * cy + t * t * fy);
		}
		atual = { x: fx, y: fy };
	};
	for (let k = 1; k <= n; k++) {
		const p = pontos[(primeiro + k) % n];
		const q = { x: px(p.x), y: py(p.y) };
		const ultimo = k === n;
		if (p.on) {
			if (controle) curva(controle.x, controle.y, q.x, q.y);
			else if (!ultimo) {
				saida.push(q.x, q.y);
				atual = q;
			}
			controle = null;
		} else {
			if (controle) {
				const meio = { x: (controle.x + q.x) / 2, y: (controle.y + q.y) / 2 };
				curva(controle.x, controle.y, meio.x, meio.y);
			}
			controle = q;
		}
	}
	// Fecha a curva até o começo, se ficou um ponto de controle pendente
	if (controle) curva(controle.x, controle.y, px(inicio.x), py(inicio.y));
	return saida;
}
