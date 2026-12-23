import zlib from 'node:zlib';
import type { Pixels } from './tela';

/**
 * Lê um PNG já diminuindo para o tamanho em que ele vai aparecer, uma linha por vez (o zlib
 * entrega os dados em pedaços pequenos): a imagem inteira nunca fica na memória. Para os cartões
 * do vestiário, que chegam a ter 512×512 e aparecem com uns 190 pixels.
 */

const ASSINATURA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Pixels no máximo (8 megapixels): mais que isso trava o bot por muito tempo. */
const MAX_PIXELS = 8_000_000;
const BYTES_POR_PIXEL: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

interface Png {
	largura: number;
	altura: number;
	tipo: number;
	paleta: Buffer | null;
	transparencia: Buffer | null;
	dados: Buffer[];
}

/** Os pedaços do PNG; null se não for um PNG que dá para ler aos poucos (só 8 bits, sem entrelaçar). */
function lerPedacos(bytes: Buffer): Png | null {
	if (bytes.length < 33 || !bytes.subarray(0, 8).equals(ASSINATURA)) return null;
	let p = 8;
	let png: Png | null = null;
	while (p + 12 <= bytes.length) {
		const tamanho = bytes.readUInt32BE(p);
		const tipo = bytes.toString('latin1', p + 4, p + 8);
		const dados = bytes.subarray(p + 8, p + 8 + tamanho);
		if (dados.length < tamanho) break;
		if (tipo === 'IHDR') {
			if (tamanho < 13) return null;
			const [profundidade, cor, , , entrelacado] = [dados[8], dados[9], dados[10], dados[11], dados[12]];
			if (profundidade !== 8 || entrelacado !== 0 || !(cor in BYTES_POR_PIXEL)) return null;
			png = { largura: dados.readUInt32BE(0), altura: dados.readUInt32BE(4), tipo: cor, paleta: null, transparencia: null, dados: [] };
		} else if (!png) return null;
		else if (tipo === 'PLTE') png.paleta = dados;
		else if (tipo === 'tRNS') png.transparencia = dados;
		else if (tipo === 'IDAT') png.dados.push(dados);
		else if (tipo === 'IEND') break;
		p += 12 + tamanho;
	}
	if (!png || !png.largura || !png.altura || png.largura * png.altura > MAX_PIXELS || !png.dados.length) return null;
	if (png.tipo === 3 && !png.paleta) return null;
	return png;
}

/** Desfaz o filtro de uma linha (os 5 filtros do PNG), usando a linha de cima. */
function desfiltrar(filtro: number, linha: Uint8Array, cima: Uint8Array, bpp: number) {
	const n = linha.length;
	switch (filtro) {
		case 1:
			for (let i = bpp; i < n; i++) linha[i] = (linha[i] + linha[i - bpp]) & 0xff;
			break;
		case 2:
			for (let i = 0; i < n; i++) linha[i] = (linha[i] + cima[i]) & 0xff;
			break;
		case 3:
			for (let i = 0; i < n; i++) linha[i] = (linha[i] + (((i >= bpp ? linha[i - bpp] : 0) + cima[i]) >> 1)) & 0xff;
			break;
		case 4:
			for (let i = 0; i < n; i++) {
				const a = i >= bpp ? linha[i - bpp] : 0;
				const b = cima[i];
				const c = i >= bpp ? cima[i - bpp] : 0;
				const pa = Math.abs(b - c);
				const pb = Math.abs(a - c);
				const pc = Math.abs(a + b - 2 * c);
				linha[i] = (linha[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
			}
			break;
	}
}

/**
 * Para cada pixel da origem (uma linha ou coluna), o pixel do destino onde ele cai e quanto dele
 * fica nesse (o resto vai para o seguinte). Na medida do destino: cada pixel de lá soma 1.
 */
function divisao(origem: number, destino: number): { indice: Int32Array; peso: Float32Array; escala: number } {
	const escala = destino / origem;
	const indice = new Int32Array(origem);
	const peso = new Float32Array(origem);
	for (let s = 0; s < origem; s++) {
		const ini = s * escala;
		const d = Math.min(destino - 1, Math.floor(ini));
		indice[s] = d;
		peso[s] = Math.min(escala, d + 1 - ini);
	}
	return { indice, peso, escala };
}

/** Soma um pixel da origem (já com o peso vezes a opacidade) num pixel do destino. */
function somar(soma: Float32Array, indice: number, p: number, r: number, g: number, b: number) {
	soma[indice] += r * p;
	soma[indice + 1] += g * p;
	soma[indice + 2] += b * p;
	soma[indice + 3] += p;
}

/**
 * Os pixels do PNG, diminuídos (média da área) para caber em `maxLargura` × `maxAltura` sem
 * deformar (`cobrir`: para cobrir a área toda, sobrando dos lados). Nunca aumenta: imagem menor
 * vem do tamanho dela. null se não for um PNG que dá para ler assim (o bot usa outro jeito).
 */
export async function lerPngReduzido(bytes: Buffer, maxLargura: number, maxAltura: number, cobrir = false): Promise<Pixels | null> {
	const png = lerPedacos(bytes);
	if (!png) return null;
	const { largura: W, altura: H, tipo } = png;
	const s = Math.min(1, cobrir ? Math.max(maxLargura / W, maxAltura / H) : Math.min(maxLargura / W, maxAltura / H));
	const w = Math.max(1, Math.round(W * s));
	const h = Math.max(1, Math.round(H * s));
	const bpp = BYTES_POR_PIXEL[tipo];
	const bytesDaLinha = W * bpp;
	const colunas = divisao(W, w);
	const linhas = divisao(H, h);
	const data = new Uint8Array(w * h * 4);
	// Do mesmo tamanho, os pixels vão direto para o destino (a soma usaria 4 vezes a memória da imagem)
	const direto = w === W && h === H;
	// Soma de cada pixel do destino: cor vezes opacidade, e a opacidade
	const soma = new Float32Array(direto ? 0 : w * h * 4);
	let cima = new Uint8Array(bytesDaLinha);
	let atual = new Uint8Array(bytesDaLinha);
	let filtro = -1;
	let preenchido = 0;
	let y = 0;
	const paleta = png.paleta;
	const trns = png.transparencia;
	const cinzaTransparente = tipo === 0 && trns && trns.length >= 2 ? trns.readUInt16BE(0) & 0xff : -1;
	const rgbTransparente = tipo === 2 && trns && trns.length >= 6 ? [trns.readUInt16BE(0) & 0xff, trns.readUInt16BE(2) & 0xff, trns.readUInt16BE(4) & 0xff] : null;

	const somarLinha = (linha: Uint8Array, sy: number) => {
		const dy = linhas.indice[sy];
		const wy0 = linhas.peso[sy];
		const wy1 = linhas.escala - wy0;
		for (let sx = 0; sx < W; sx++) {
			let r: number;
			let g: number;
			let b: number;
			let a: number;
			const i = sx * bpp;
			if (tipo === 6) {
				r = linha[i];
				g = linha[i + 1];
				b = linha[i + 2];
				a = linha[i + 3];
			} else if (tipo === 2) {
				r = linha[i];
				g = linha[i + 1];
				b = linha[i + 2];
				a = rgbTransparente && r === rgbTransparente[0] && g === rgbTransparente[1] && b === rgbTransparente[2] ? 0 : 255;
			} else if (tipo === 3) {
				const k = linha[i];
				r = paleta![k * 3] ?? 0;
				g = paleta![k * 3 + 1] ?? 0;
				b = paleta![k * 3 + 2] ?? 0;
				a = trns && k < trns.length ? trns[k] : 255;
			} else if (tipo === 4) {
				r = g = b = linha[i];
				a = linha[i + 1];
			} else {
				r = g = b = linha[i];
				a = linha[i] === cinzaTransparente ? 0 : 255;
			}
			if (!a) continue;
			if (direto) {
				const o = (sy * W + sx) * 4;
				data[o] = r;
				data[o + 1] = g;
				data[o + 2] = b;
				data[o + 3] = a;
				continue;
			}
			const dx = colunas.indice[sx];
			const wx0 = colunas.peso[sx];
			const wx1 = colunas.escala - wx0;
			const fa = a / 255;
			const base = (dy * w + dx) * 4;
			somar(soma, base, wx0 * wy0 * fa, r, g, b);
			if (wx1 > 1e-6 && dx + 1 < w) somar(soma, base + 4, wx1 * wy0 * fa, r, g, b);
			if (wy1 > 1e-6 && dy + 1 < h) {
				somar(soma, base + w * 4, wx0 * wy1 * fa, r, g, b);
				if (wx1 > 1e-6 && dx + 1 < w) somar(soma, base + w * 4 + 4, wx1 * wy1 * fa, r, g, b);
			}
		}
	};

	const receber = (pedaco: Buffer) => {
		let p = 0;
		while (p < pedaco.length && y < H) {
			if (filtro < 0) {
				filtro = pedaco[p++];
				preenchido = 0;
				continue;
			}
			const n = Math.min(bytesDaLinha - preenchido, pedaco.length - p);
			atual.set(pedaco.subarray(p, p + n), preenchido);
			preenchido += n;
			p += n;
			if (preenchido === bytesDaLinha) {
				desfiltrar(filtro, atual, cima, bpp);
				somarLinha(atual, y);
				const t = cima;
				cima = atual;
				atual = t;
				y++;
				filtro = -1;
			}
		}
	};

	try {
		await new Promise<void>((resolve, reject) => {
			const inflar = zlib.createInflate({ chunkSize: 16 * 1024 });
			inflar.on('data', receber);
			inflar.on('end', resolve);
			inflar.on('error', reject);
			for (const d of png.dados) inflar.write(d);
			inflar.end();
		});
	} catch {
		// Dados cortados ou estragados: fica com as linhas que deu para ler
		if (y === 0) return null;
	}

	for (let i = 0; i < soma.length; i += 4) {
		const a = soma[i + 3];
		if (a <= 0) continue;
		data[i] = Math.round(soma[i] / a);
		data[i + 1] = Math.round(soma[i + 1] / a);
		data[i + 2] = Math.round(soma[i + 2] / a);
		data[i + 3] = Math.round(Math.min(1, a) * 255);
	}
	return { width: w, height: h, data };
}
