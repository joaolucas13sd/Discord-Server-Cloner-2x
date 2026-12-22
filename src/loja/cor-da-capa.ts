import fs from 'node:fs';
import { decode as lerWebp } from '@cwasm/webp';
import { decode as lerJpeg } from 'jpeg-js';
import { PNG } from 'pngjs';

/**
 * A cor que mais aparece na capa de um jogo, para a faixa colorida do post (cada jogo com a sua
 * cor). Lê JPG, PNG e WebP, pelo conteúdo (o nome do arquivo pode enganar); outros formatos ficam sem cor (null) e o post
 * usa a cor escolhida no painel.
 */

/** Imagens maiores que isso não são lidas (as capas têm uns 200 KB). */
const MAX_BYTES = 8 * 1024 * 1024;
/** Pixels no máximo (8 megapixels): ler imagens enormes trava o bot por segundos. */
const MAX_PIXELS = 8_000_000;
const TEMPO_MAXIMO = 8_000;
const VALIDADE = 24 * 60 * 60_000;
const VALIDADE_SEM_COR = 30 * 60_000;
const guardadas = new Map<string, { cor: number | null; em: number }>();

export interface Imagem {
	width: number;
	height: number;
	/** RGBA, 4 bytes por pixel. */
	data: Uint8Array;
}

/** O tamanho de um WebP, lido do cabeçalho (sem abrir a imagem); null se não for um WebP parado. */
function tamanhoDoWebp(b: Buffer): [number, number] | null {
	if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
	const tipo = b.toString('latin1', 12, 16);
	if (tipo === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
	if (tipo === 'VP8L') {
		const n = b.readUInt32LE(21);
		return [(n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1];
	}
	// Estendido (com transparência, por exemplo): a marca 0x02 é de animação, que não dá para ler
	if (tipo === 'VP8X' && !(b[20] & 0x02)) return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
	return null;
}

/** Lê os pixels de um JPG, PNG ou WebP (null para outros formatos ou imagens grandes demais). */
export function lerPixels(bytes: Buffer): Imagem | null {
	if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return lerJpeg(bytes, { useTArray: true, formatAsRGBA: true, tolerantDecoding: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 128 });
	}
	if (bytes.length > 24 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
		// O tamanho fica no começo do arquivo (IHDR): confere antes de abrir
		const largura = bytes.readUInt32BE(16);
		const altura = bytes.readUInt32BE(20);
		if (!largura || !altura || largura * altura > MAX_PIXELS) return null;
		return PNG.sync.read(bytes);
	}
	const webp = tamanhoDoWebp(bytes);
	if (webp && webp[0] && webp[1] && webp[0] * webp[1] <= MAX_PIXELS) {
		const { width, height, data } = lerWebp(bytes);
		return { width, height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
	}
	return null;
}

/** HSL (0-1) para RGB (0-255). */
function deHsl(h: number, s: number, l: number): [number, number, number] {
	const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
	const p = 2 * l - q;
	const canal = (t: number) => {
		const x = (t + 1) % 1;
		if (x < 1 / 6) return p + (q - p) * 6 * x;
		if (x < 1 / 2) return q;
		if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
		return p;
	};
	return [canal(h + 1 / 3), canal(h), canal(h - 1 / 3)].map((c) => Math.round(c * 255)) as [number, number, number];
}

/** RGB (0-255) para HSL (0-1). */
function paraHsl(r: number, g: number, b: number): [number, number, number] {
	const [rr, gg, bb] = [r / 255, g / 255, b / 255];
	const max = Math.max(rr, gg, bb);
	const min = Math.min(rr, gg, bb);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, l];
	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	const h = max === rr ? ((gg - bb) / d + (gg < bb ? 6 : 0)) / 6 : max === gg ? ((bb - rr) / d + 2) / 6 : ((rr - gg) / d + 4) / 6;
	return [h, s, l];
}

const numero = ([r, g, b]: [number, number, number]) => (r << 16) | (g << 8) | b;

/** Faixas de matiz (de 10 em 10 graus). */
const FAIXAS = 36;

/**
 * A cor que mais aparece, entre as que têm cor de verdade (preto, branco e cinza não contam):
 * agrupa os pixels pela matiz, acha o grupo mais forte e tira a média dele. O resultado fica
 * com um brilho que aparece bem no tema escuro e no claro do Discord. Imagem sem cor (preto e
 * branco) dá um cinza.
 */
export function corPredominante(img: Imagem): number | null {
	const { width: largura, height: altura, data } = img;
	if (!largura || !altura || data.length < largura * altura * 4) return null;
	// Uns 40 mil pixels bastam (e deixam rápido mesmo em imagens grandes)
	const passo = Math.max(1, Math.floor(Math.sqrt((largura * altura) / 40_000)));
	const peso = new Float64Array(FAIXAS);
	const somaR = new Float64Array(FAIXAS);
	const somaG = new Float64Array(FAIXAS);
	const somaB = new Float64Array(FAIXAS);
	let contados = 0;
	let somaCinza = 0;
	let cinzas = 0;
	for (let y = 0; y < altura; y += passo) {
		for (let x = 0; x < largura; x += passo) {
			const i = (y * largura + x) * 4;
			if (data[i + 3] < 128) continue;
			const r = data[i];
			const g = data[i + 1];
			const b = data[i + 2];
			contados++;
			const max = Math.max(r, g, b);
			const min = Math.min(r, g, b);
			const v = max / 255;
			const s = max ? (max - min) / max : 0;
			if (s < 0.2 || v < 0.16) {
				somaCinza += (r + g + b) / 3;
				cinzas++;
				continue;
			}
			const d = max - min;
			const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
			const faixa = Math.min(FAIXAS - 1, Math.floor((h / 6) * FAIXAS));
			// Cores vivas pesam mais, mas o que manda é quanto cada cor aparece
			const w = s * v;
			peso[faixa] += w;
			somaR[faixa] += r * w;
			somaG[faixa] += g * w;
			somaB[faixa] += b * w;
		}
	}
	if (!contados) return null;

	// O grupo mais forte: três faixas vizinhas (uma cor não se divide entre duas faixas)
	let melhor = -1;
	let maior = 0;
	for (let k = 0; k < FAIXAS; k++) {
		const p = peso[(k + FAIXAS - 1) % FAIXAS] + peso[k] + peso[(k + 1) % FAIXAS];
		if (p > maior) {
			maior = p;
			melhor = k;
		}
	}
	// Quase nada colorido (capa preto e branco): um cinza com o brilho médio da imagem
	if (melhor < 0 || maior / contados < 0.02) {
		const media = cinzas ? somaCinza / cinzas : 128;
		const g = Math.round(Math.min(190, Math.max(110, media)));
		return numero([g, g, g]);
	}
	let r = 0;
	let g = 0;
	let b = 0;
	let w = 0;
	for (const k of [melhor - 1, melhor, melhor + 1]) {
		const j = (k + FAIXAS) % FAIXAS;
		r += somaR[j];
		g += somaG[j];
		b += somaB[j];
		w += peso[j];
	}
	const [h, s, l] = paraHsl(r / w, g / w, b / w);
	// Nem escura demais (some no tema escuro) nem clara demais (some no claro)
	return numero(deHsl(h, Math.max(s, 0.35), Math.min(0.66, Math.max(0.42, l))));
}

/** Baixa uma imagem só até o limite (sem confiar no tamanho que o servidor diz); null se não deu. */
export async function baixarImagem(url: string, tempo = TEMPO_MAXIMO): Promise<Buffer | null> {
	const r = await fetch(url, { signal: AbortSignal.timeout(tempo) });
	if (!r.ok || !r.body) return null;
	if (Number(r.headers.get('content-length')) > MAX_BYTES) {
		await r.body.cancel().catch(() => {});
		return null;
	}
	const partes: Uint8Array[] = [];
	let total = 0;
	const leitor = r.body.getReader();
	for (;;) {
		const { done, value } = await leitor.read();
		if (done) break;
		total += value.length;
		if (total > MAX_BYTES) {
			await leitor.cancel().catch(() => {});
			return null;
		}
		partes.push(value);
	}
	return Buffer.concat(partes);
}

/** Por que uma imagem ficou sem cor, para o registro do bot: o formato (pelos primeiros bytes) e o tamanho. */
function oQueEra(b: Buffer | null): string {
	if (!b) return 'não baixou (ou passa de 8 MB)';
	const inicio = b.toString('latin1', 0, 12).replace(/[^\x20-\x7e]/g, '.');
	return `${b.length} bytes, começa com "${inicio}"`;
}

/** A cor da capa (guardada por um dia); null se a imagem não abrir ou não for JPG, PNG ou WebP. */
export async function corDaCapa(url: string): Promise<number | null> {
	const guardada = guardadas.get(url);
	if (guardada && Date.now() - guardada.em < (guardada.cor === null ? VALIDADE_SEM_COR : VALIDADE)) return guardada.cor;
	let cor: number | null = null;
	let motivo = 'o endereço não é https';
	try {
		if (/^https:\/\//i.test(url)) {
			const bytes = await baixarImagem(url);
			const img = bytes && lerPixels(bytes);
			cor = img ? corPredominante(img) : null;
			motivo = oQueEra(bytes);
		}
	} catch (e) {
		// Imagem quebrada ou fora do ar: o post sai com a cor do painel
		motivo = e instanceof Error ? e.message : String(e);
	}
	if (cor === null) console.warn(`Não consegui tirar a cor de uma imagem da loja: ${motivo}`);
	if (guardadas.size > 1000) guardadas.clear();
	guardadas.set(url, { cor, em: Date.now() });
	return cor;
}

/** A cor de uma imagem já em mãos (o caminho do arquivo ou os bytes); null se não for JPG, PNG ou WebP ou não abrir. */
export async function corDoArquivo(conteudo: string | Buffer): Promise<number | null> {
	try {
		if (typeof conteudo === 'string' && (await fs.promises.stat(conteudo)).size > MAX_BYTES) return null;
		const bytes = typeof conteudo === 'string' ? await fs.promises.readFile(conteudo) : conteudo;
		if (bytes.length > MAX_BYTES) return null;
		const img = lerPixels(bytes);
		return img ? corPredominante(img) : null;
	} catch {
		return null;
	}
}
