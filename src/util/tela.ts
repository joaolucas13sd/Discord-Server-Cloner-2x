import { codificarPng } from './escrever-png';
import type { Contorno, Fonte } from './fonte';
import { codificarJpeg } from './jpeg';

/**
 * Uma tela de pixels para o bot desenhar imagens (como o banner do vestiário das contas) só com
 * JavaScript: formas com bordas suaves, degradês, imagens redimensionadas e texto. Sem bibliotecas
 * nativas, a memória usada volta para o sistema assim que a imagem fica pronta.
 */

export type Cor = readonly [number, number, number];
/** Posição (0 a 1), cor e opacidade (0 a 1, padrão 1). */
export type Parada = readonly [number, Cor, number?];
export type Tinta =
	| Cor
	| { linear: readonly [number, number, number, number]; paradas: readonly Parada[] }
	/** Centro (x, y) e raios (horizontal e vertical). */
	| { radial: readonly [number, number, number, number]; paradas: readonly Parada[] }
	/** Os pixels de outra tela, com o canto dela em (x, y). */
	| { camada: Tela; x: number; y: number };

export interface Pixels {
	width: number;
	height: number;
	/** RGBA, 4 bytes por pixel. */
	data: Uint8Array;
}

const ehCor = (t: Tinta): t is Cor => Array.isArray(t);

/** "#ea8d23" ou "#e82" → [234, 141, 35]; null se não for uma cor. */
export function lerCor(texto: string | null | undefined): Cor | null {
	const m = /^#?([\da-f]{3}|[\da-f]{6})(?:[\da-f]{2})?$/i.exec((texto ?? '').trim());
	if (!m) return null;
	const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
	return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Mistura duas cores (t = 0: a primeira; 1: a segunda). */
export const misturar = (a: Cor, b: Cor, t: number): Cor => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Brilho percebido (0 a 255). */
export const brilho = (c: Cor) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

/** Retângulo de cantos redondos como contorno. */
export function retanguloRedondo(x: number, y: number, w: number, h: number, r: number): Contorno {
	const raio = Math.max(0, Math.min(r, w / 2, h / 2));
	if (!raio) return [x, y, x + w, y, x + w, y + h, x, y + h];
	const c: Contorno = [];
	const passos = Math.max(4, Math.ceil(raio / 1.5));
	const canto = (cx: number, cy: number, a0: number) => {
		for (let k = 0; k <= passos; k++) {
			const a = a0 + (k / passos) * (Math.PI / 2);
			c.push(cx + Math.cos(a) * raio, cy + Math.sin(a) * raio);
		}
	};
	canto(x + w - raio, y + raio, -Math.PI / 2);
	canto(x + w - raio, y + h - raio, 0);
	canto(x + raio, y + h - raio, Math.PI / 2);
	canto(x + raio, y + raio, Math.PI);
	return c;
}

/** Elipse (ou círculo) como contorno. */
export function elipse(cx: number, cy: number, rx: number, ry = rx): Contorno {
	const c: Contorno = [];
	const passos = Math.max(16, Math.ceil(Math.max(rx, ry) * 1.2));
	for (let k = 0; k < passos; k++) {
		const a = (k / passos) * Math.PI * 2;
		c.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
	}
	return c;
}

/**
 * Soma a área de uma aresta (já dentro de 0 ≤ x ≤ largura) no acumulador: no fim, a soma de cada
 * linha da esquerda para a direita dá quanto de cada pixel fica dentro da forma.
 */
function somarAresta(acc: Float32Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number) {
	if (y0 === y1) return;
	let dir = 1;
	if (y0 > y1) {
		dir = -1;
		let t = x0;
		x0 = x1;
		x1 = t;
		t = y0;
		y0 = y1;
		y1 = t;
	}
	if (y1 <= 0 || y0 >= h) return;
	const dxdy = (x1 - x0) / (y1 - y0);
	let x = x0;
	if (y0 < 0) {
		x -= y0 * dxdy;
		y0 = 0;
	}
	const fim = Math.min(h, Math.ceil(y1));
	const passo = w + 2;
	for (let y = Math.floor(y0); y < fim; y++) {
		const dy = Math.min(y + 1, y1) - Math.max(y, y0);
		if (dy <= 0) continue;
		const xprox = x + dxdy * dy;
		const d = dy * dir;
		const linha = y * passo;
		const xa = Math.min(w, Math.max(0, Math.min(x, xprox)));
		const xb = Math.min(w, Math.max(0, Math.max(x, xprox)));
		const i0 = Math.floor(xa);
		const i1 = Math.ceil(xb);
		if (i1 <= i0 + 1) {
			const meio = 0.5 * (xa + xb) - i0;
			acc[linha + i0] += d - d * meio;
			acc[linha + i0 + 1] += d * meio;
		} else {
			const s = 1 / (xb - xa);
			const f0 = xa - i0;
			const a0 = 0.5 * s * (1 - f0) * (1 - f0);
			const f1 = xb - i1 + 1;
			const am = 0.5 * s * f1 * f1;
			acc[linha + i0] += d * a0;
			if (i1 === i0 + 2) acc[linha + i0 + 1] += d * (1 - a0 - am);
			else {
				const a1 = s * (1.5 - f0);
				acc[linha + i0 + 1] += d * (a1 - a0);
				for (let k = i0 + 2; k < i1 - 1; k++) acc[linha + k] += d * s;
				const a2 = a1 + (i1 - i0 - 3) * s;
				acc[linha + i1 - 1] += d * (1 - a2 - am);
			}
			acc[linha + i1] += d * am;
		}
		x = xprox;
	}
}

/** Um pedaço de aresta que não cruza as bordas: à esquerda vira uma aresta em pé no x = 0; à direita não muda nada que apareça. */
function pedaco(acc: Float32Array, w: number, h: number, xa: number, ya: number, xb: number, yb: number) {
	const meio = (xa + xb) / 2;
	if (meio >= w) return;
	if (meio <= 0) somarAresta(acc, w, h, 0, ya, 0, yb);
	else somarAresta(acc, w, h, xa, ya, xb, yb);
}

/**
 * Uma aresta qualquer: corta onde ela cruza as bordas da esquerda (x = 0) e da direita (x = w).
 * A parte à esquerda cobre tudo à direita dela, como uma aresta em pé no x = 0.
 */
function aresta(acc: Float32Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number) {
	if (y0 === y1 || (y0 <= 0 && y1 <= 0) || (y0 >= h && y1 >= h)) return;
	if (x0 >= 0 && x0 <= w && x1 >= 0 && x1 <= w) {
		somarAresta(acc, w, h, x0, y0, x1, y1);
		return;
	}
	if (x0 === x1) {
		pedaco(acc, w, h, x0, y0, x1, y1);
		return;
	}
	let ta = -x0 / (x1 - x0);
	let tb = (w - x0) / (x1 - x0);
	if (ta > tb) {
		const t = ta;
		ta = tb;
		tb = t;
	}
	let t = 0;
	let xa = x0;
	let ya = y0;
	if (ta > 0 && ta < 1) {
		const xb = x0 + (x1 - x0) * ta;
		const yb = y0 + (y1 - y0) * ta;
		pedaco(acc, w, h, xa, ya, xb, yb);
		t = ta;
		xa = xb;
		ya = yb;
	}
	if (tb > t && tb < 1) {
		const xb = x0 + (x1 - x0) * tb;
		const yb = y0 + (y1 - y0) * tb;
		pedaco(acc, w, h, xa, ya, xb, yb);
		xa = xb;
		ya = yb;
	}
	pedaco(acc, w, h, xa, ya, x1, y1);
}

/** A cor (com opacidade) de um degradê na posição t. */
function corNaParada(paradas: readonly Parada[], t: number, saida: Float64Array) {
	let k = 0;
	while (k < paradas.length - 1 && paradas[k + 1][0] < t) k++;
	const a = paradas[k];
	const b = paradas[Math.min(k + 1, paradas.length - 1)];
	const f = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
	saida[0] = a[1][0] + (b[1][0] - a[1][0]) * f;
	saida[1] = a[1][1] + (b[1][1] - a[1][1]) * f;
	saida[2] = a[1][2] + (b[1][2] - a[1][2]) * f;
	const oa = a[2] ?? 1;
	saida[3] = oa + ((b[2] ?? 1) - oa) * f;
}

interface Pesos {
	/** Primeiro pixel da origem usado por cada pixel do destino. */
	primeiro: Int32Array;
	quantos: Uint8Array;
	/** `passo` pesos por pixel do destino. */
	pesos: Float32Array;
	passo: number;
}

/** Os pesos de cada pixel da origem para cada pixel do destino (média da área ao diminuir, linear ao aumentar). */
function pesos(origem0: number, origemTam: number, destinoTam: number, limite: number): Pesos {
	const escala = origemTam / destinoTam;
	const passo = escala >= 1 ? Math.ceil(escala) + 1 : 2;
	const primeiro = new Int32Array(destinoTam);
	const quantos = new Uint8Array(destinoTam);
	const p = new Float32Array(destinoTam * passo);
	for (let k = 0; k < destinoTam; k++) {
		const o = k * passo;
		if (escala >= 1) {
			const s0 = origem0 + k * escala;
			const s1 = s0 + escala;
			const ini = Math.max(0, Math.floor(s0));
			const fim = Math.min(limite - 1, Math.ceil(s1) - 1, ini + passo - 1);
			let soma = 0;
			for (let i = ini; i <= fim; i++) {
				const w = Math.max(0, Math.min(i + 1, s1) - Math.max(i, s0));
				p[o + i - ini] = w;
				soma += w;
			}
			primeiro[k] = ini;
			quantos[k] = Math.max(1, fim - ini + 1);
			if (soma > 0) for (let j = 0; j < quantos[k]; j++) p[o + j] /= soma;
			else p[o] = 1;
		} else {
			const c = origem0 + (k + 0.5) * escala - 0.5;
			const i = Math.floor(c);
			const f = c - i;
			const a = Math.min(limite - 1, Math.max(0, i));
			const b = Math.min(limite - 1, Math.max(0, i + 1));
			primeiro[k] = a;
			if (a === b) {
				quantos[k] = 1;
				p[o] = 1;
			} else {
				quantos[k] = 2;
				p[o] = 1 - f;
				p[o + 1] = f;
			}
		}
	}
	return { primeiro, quantos, pesos: p, passo };
}

/** Linhas de cada faixa ao preencher uma forma (o acumulador tem a largura da tela vezes isso). */
const LINHAS_POR_FAIXA = 64;

export class Tela {
	readonly dados: Uint8ClampedArray;
	private acc: Float32Array | null = null;
	private readonly cor = new Float64Array(4);
	/**
	 * A linha da imagem inteira onde esta tela começa: para desenhar uma imagem grande de faixa em
	 * faixa, sempre com as medidas da imagem inteira (veja `posicionar`).
	 */
	origemY = 0;

	constructor(
		readonly largura: number,
		readonly altura: number,
		/** A cor do fundo, ou uma imagem do mesmo tamanho (a tela desenha nos pixels dela, sem copiar). */
		fundo: Cor | Pixels = [0, 0, 0],
	) {
		if ('data' in fundo) {
			if (fundo.width !== largura || fundo.height !== altura) throw new Error('a imagem do fundo não é do tamanho da tela');
			this.dados = new Uint8ClampedArray(fundo.data.buffer, fundo.data.byteOffset, fundo.data.length);
			return;
		}
		this.dados = new Uint8ClampedArray(largura * altura * 4);
		for (let i = 0; i < this.dados.length; i += 4) {
			this.dados[i] = fundo[0];
			this.dados[i + 1] = fundo[1];
			this.dados[i + 2] = fundo[2];
			this.dados[i + 3] = 255;
		}
	}

	/** Passa a desenhar a faixa que começa na linha `y` da imagem inteira (o que estava na tela fica por baixo). */
	posicionar(y: number) {
		this.origemY = y;
	}

	/** A função que dá a cor (e a opacidade) da tinta em cada ponto. */
	private pincel(tinta: Tinta): (x: number, y: number, saida: Float64Array) => void {
		if (ehCor(tinta)) {
			const [r, g, b] = tinta;
			return (_x, _y, s) => {
				s[0] = r;
				s[1] = g;
				s[2] = b;
				s[3] = 1;
			};
		}
		if ('linear' in tinta) {
			const [x0, y0, x1, y1] = tinta.linear;
			const dx = x1 - x0;
			const dy = y1 - y0;
			const l2 = dx * dx + dy * dy || 1;
			return (x, y, s) => corNaParada(tinta.paradas, Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2)), s);
		}
		if ('radial' in tinta) {
			const [cx, cy, rx, ry] = tinta.radial;
			return (x, y, s) => corNaParada(tinta.paradas, Math.min(1, Math.hypot((x - cx) / rx, (y - cy) / ry)), s);
		}
		const { camada, x: ox, y: oy } = tinta;
		return (x, y, s) => {
			const px = Math.min(camada.largura - 1, Math.max(0, Math.floor(x - ox)));
			const py = Math.min(camada.altura - 1, Math.max(0, Math.floor(y - oy)));
			const i = (py * camada.largura + px) * 4;
			s[0] = camada.dados[i];
			s[1] = camada.dados[i + 1];
			s[2] = camada.dados[i + 2];
			s[3] = 1;
		};
	}

	/** Preenche os contornos com a tinta (bordas suaves; contornos de sentidos opostos fazem furos). */
	preencher(contornos: Contorno[], tinta: Tinta, alfa = 1) {
		if (alfa <= 0) return;
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		for (const c of contornos) {
			for (let k = 0; k + 1 < c.length; k += 2) {
				if (c[k] < minX) minX = c[k];
				if (c[k] > maxX) maxX = c[k];
				if (c[k + 1] < minY) minY = c[k + 1];
				if (c[k + 1] > maxY) maxY = c[k + 1];
			}
		}
		minY -= this.origemY;
		maxY -= this.origemY;
		const bx0 = Math.max(0, Math.floor(minX));
		const by0 = Math.max(0, Math.floor(minY));
		const bx1 = Math.min(this.largura, Math.ceil(maxX));
		const by1 = Math.min(this.altura, Math.ceil(maxY));
		if (bx1 <= bx0 || by1 <= by0) return;
		const w = bx1 - bx0;
		const passo = w + 2;
		// Uma faixa de linhas por vez, sempre no mesmo acumulador: pouca memória, mesmo em formas grandes
		this.acc ??= new Float32Array((this.largura + 2) * LINHAS_POR_FAIXA);
		const acc = this.acc;
		const pintar = this.pincel(tinta);
		const cor = this.cor;
		const d = this.dados;
		const oy = this.origemY;
		for (let f0 = by0; f0 < by1; f0 += LINHAS_POR_FAIXA) {
			const h = Math.min(LINHAS_POR_FAIXA, by1 - f0);
			acc.fill(0, 0, passo * h);
			for (const c of contornos) {
				const n = c.length >> 1;
				for (let k = 0; k < n; k++) {
					const j = k + 1 === n ? 0 : k + 1;
					aresta(acc, w, h, c[2 * k] - bx0, c[2 * k + 1] - oy - f0, c[2 * j] - bx0, c[2 * j + 1] - oy - f0);
				}
			}
			for (let y = 0; y < h; y++) {
				let soma = 0;
				const linha = y * passo;
				const base = (f0 + y) * this.largura + bx0;
				for (let x = 0; x < w; x++) {
					soma += acc[linha + x];
					let a = soma < 0 ? -soma : soma;
					if (a < 0.003) continue;
					if (a > 1) a = 1;
					pintar(bx0 + x + 0.5, f0 + y + 0.5 + oy, cor);
					a *= cor[3] * alfa;
					if (a <= 0) continue;
					const i = (base + x) * 4;
					d[i] += (cor[0] - d[i]) * a;
					d[i + 1] += (cor[1] - d[i + 1]) * a;
					d[i + 2] += (cor[2] - d[i + 2]) * a;
				}
			}
		}
	}

	/** Retângulo; com cantos em pixels inteiros, pinta direto (sem calcular bordas). */
	retangulo(x: number, y: number, w: number, h: number, tinta: Tinta, alfa = 1) {
		if (!(Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(w) && Number.isInteger(h))) {
			this.preencher([[x, y, x + w, y, x + w, y + h, x, y + h]], tinta, alfa);
			return;
		}
		const x0 = Math.max(0, x);
		const y0 = Math.max(0, y - this.origemY);
		const x1 = Math.min(this.largura, x + w);
		const y1 = Math.min(this.altura, y + h - this.origemY);
		if (x1 <= x0 || y1 <= y0 || alfa <= 0) return;
		const pintar = this.pincel(tinta);
		const cor = this.cor;
		const d = this.dados;
		for (let py = y0; py < y1; py++) {
			for (let px = x0; px < x1; px++) {
				pintar(px + 0.5, py + this.origemY + 0.5, cor);
				const a = cor[3] * alfa;
				if (a <= 0) continue;
				const i = (py * this.largura + px) * 4;
				d[i] += (cor[0] - d[i]) * a;
				d[i + 1] += (cor[1] - d[i + 1]) * a;
				d[i + 2] += (cor[2] - d[i + 2]) * a;
			}
		}
	}

	/**
	 * Desenha uma imagem (RGBA) no retângulo de destino, redimensionada. `recorte`: a parte da
	 * imagem que vai (padrão: ela inteira). A transparência da imagem é respeitada.
	 */
	imagem(img: Pixels, dx: number, dy: number, dw: number, dh: number, opcoes: { recorte?: readonly [number, number, number, number]; alfa?: number } = {}) {
		const [sx, sy, sw, sh] = opcoes.recorte ?? [0, 0, img.width, img.height];
		const alfa = opcoes.alfa ?? 1;
		const x0 = Math.round(dx);
		const y0g = Math.round(dy);
		const largura = Math.round(dx + dw) - x0;
		const altura = Math.round(dy + dh) - y0g;
		const y0 = y0g - this.origemY;
		if (largura <= 0 || altura <= 0 || sw <= 0 || sh <= 0) return;
		const colunas = pesos(sx, sw, largura, img.width);
		const linhas = pesos(sy, sh, altura, img.height);
		const src = img.data;
		const d = this.dados;
		for (let y = 0; y < altura; y++) {
			const py = y0 + y;
			if (py < 0 || py >= this.altura) continue;
			const ly0 = linhas.primeiro[y];
			const nly = linhas.quantos[y];
			const oy = y * linhas.passo;
			for (let x = 0; x < largura; x++) {
				const px = x0 + x;
				if (px < 0 || px >= this.largura) continue;
				const cx0 = colunas.primeiro[x];
				const ncx = colunas.quantos[x];
				const ox = x * colunas.passo;
				let r = 0;
				let g = 0;
				let b = 0;
				let a = 0;
				for (let j = 0; j < nly; j++) {
					const wy = linhas.pesos[oy + j];
					const base = (ly0 + j) * img.width + cx0;
					for (let k = 0; k < ncx; k++) {
						const i = (base + k) * 4;
						const wa = wy * colunas.pesos[ox + k] * src[i + 3];
						r += src[i] * wa;
						g += src[i + 1] * wa;
						b += src[i + 2] * wa;
						a += wa;
					}
				}
				if (a <= 0) continue;
				const opacidade = (a / 255) * alfa;
				const i = (py * this.largura + px) * 4;
				d[i] += (r / a - d[i]) * opacidade;
				d[i + 1] += (g / a - d[i + 1]) * opacidade;
				d[i + 2] += (b / a - d[i + 2]) * opacidade;
			}
		}
	}

	/** Escreve um texto com a linha de base em y. Devolve a largura dele. */
	texto(
		fonte: Fonte,
		texto: string,
		x: number,
		y: number,
		tamanho: number,
		tinta: Tinta,
		opcoes: { alinhar?: 'esquerda' | 'centro' | 'direita'; alfa?: number; espaco?: number } = {},
	): number {
		const largura = fonte.medir(texto, tamanho, opcoes.espaco ?? 0);
		const inicio = opcoes.alinhar === 'centro' ? x - largura / 2 : opcoes.alinhar === 'direita' ? x - largura : x;
		this.preencher(fonte.contornosDoTexto(texto, inicio, y, tamanho, opcoes.espaco ?? 0), tinta, opcoes.alfa ?? 1);
		return largura;
	}

	/** A imagem em JPG. */
	jpeg(qualidade = 88): Buffer {
		return codificarJpeg(this.dados, this.largura, this.altura, qualidade);
	}

	/** A imagem em PNG: maior que o JPG, e sem borrar nada. A tela não serve mais depois. */
	png(): Buffer {
		return codificarPng(this.dados, this.largura, this.altura);
	}
}

/**
 * O maior tamanho (até `tamanho`, no mínimo `minimo`) em que o texto cabe na largura; se nem no
 * mínimo cabe, corta o fim com reticências.
 */
export function encaixarTexto(fonte: Fonte, texto: string, largura: number, tamanho: number, minimo: number, espaco = 0): { texto: string; tamanho: number } {
	let t = tamanho;
	while (t > minimo && fonte.medir(texto, t, espaco) > largura) t -= 0.5;
	if (fonte.medir(texto, t, espaco) <= largura) return { texto, tamanho: t };
	const letras = [...texto];
	while (letras.length > 1 && fonte.medir(`${letras.join('').trimEnd()}…`, t, espaco) > largura) letras.pop();
	return { texto: `${letras.join('').trimEnd()}…`, tamanho: t };
}
