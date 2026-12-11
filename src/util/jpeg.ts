/**
 * Codificador JPEG (baseline, sem subamostragem de cor, tabelas padrão), só com arrays tipados:
 * gera as imagens do bot sem encher a memória de lixo (a biblioteca jpeg-js cria tabelas de 65 mil
 * itens a cada imagem). Mesmas tabelas e a mesma DCT (AAN) do jpeg-js e da libjpeg.
 */

/** Posição, na ordem em zigue-zague, de cada coeficiente (na ordem natural, linha a linha). */
const ZIGUEZAGUE = [
	0, 1, 5, 6, 14, 15, 27, 28, 2, 4, 7, 13, 16, 26, 29, 42, 3, 8, 12, 17, 25, 30, 41, 43, 9, 11, 18, 24, 31, 40, 44, 53, 10, 19, 23, 32, 39, 45, 52, 54, 20, 22, 33, 38, 46, 51, 55, 60, 21, 34,
	37, 47, 50, 56, 59, 61, 35, 36, 48, 49, 57, 58, 62, 63,
];

const QUANT_Y = [
	16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104,
	113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
const QUANT_C = [
	17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
	99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
];

// Tabelas de Huffman padrão (anexo K da norma): quantos códigos de cada tamanho (1 a 16) e os símbolos
const DC_Y_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_C_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const DC_VALORES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_Y_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const AC_Y_VALORES = [
	0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1,
	0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47,
	0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86,
	0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba,
	0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3,
	0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
];
const AC_C_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const AC_C_VALORES = [
	0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52,
	0xf0, 0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46,
	0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84,
	0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8,
	0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3,
	0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
];

const AASF = [1.0, 1.387039845, 1.306562965, 1.175875602, 1.0, 0.785694958, 0.5411961, 0.275899379];

interface Huffman {
	codigos: Uint16Array;
	tamanhos: Uint8Array;
}

function tabelaHuffman(bits: number[], valores: number[]): Huffman {
	const codigos = new Uint16Array(256);
	const tamanhos = new Uint8Array(256);
	let codigo = 0;
	let k = 0;
	for (let tamanho = 1; tamanho <= 16; tamanho++) {
		for (let n = 0; n < bits[tamanho - 1]; n++) {
			codigos[valores[k]] = codigo;
			tamanhos[valores[k]] = tamanho;
			codigo++;
			k++;
		}
		codigo <<= 1;
	}
	return { codigos, tamanhos };
}

const HUFFMAN = {
	dcY: tabelaHuffman(DC_Y_BITS, DC_VALORES),
	acY: tabelaHuffman(AC_Y_BITS, AC_Y_VALORES),
	dcC: tabelaHuffman(DC_C_BITS, DC_VALORES),
	acC: tabelaHuffman(AC_C_BITS, AC_C_VALORES),
};

/** Os bytes da imagem, crescendo conforme precisa. */
class Saida {
	bytes = new Uint8Array(256 * 1024);
	tamanho = 0;
	private acumulado = 0;
	private bits = 0;

	byte(b: number) {
		if (this.tamanho === this.bytes.length) {
			const maior = new Uint8Array(this.bytes.length * 2);
			maior.set(this.bytes);
			this.bytes = maior;
		}
		this.bytes[this.tamanho++] = b;
	}

	palavra(v: number) {
		this.byte((v >> 8) & 0xff);
		this.byte(v & 0xff);
	}

	/** Os `n` bits mais baixos de `valor` (n até 16), com o 0x00 depois de cada 0xFF. */
	escrever(valor: number, n: number) {
		this.acumulado = (this.acumulado << n) | (valor & ((1 << n) - 1));
		this.bits += n;
		while (this.bits >= 8) {
			const b = (this.acumulado >> (this.bits - 8)) & 0xff;
			this.byte(b);
			if (b === 0xff) this.byte(0);
			this.bits -= 8;
		}
		this.acumulado &= (1 << this.bits) - 1;
	}

	/** Completa o último byte com bits 1. */
	fechar() {
		if (this.bits > 0) this.escrever((1 << (8 - this.bits)) - 1, 8 - this.bits);
	}
}

/** DCT (AAN) do bloco 8×8, quantizada e na ordem em zigue-zague. */
function dctQuantizada(dados: Float32Array, tabela: Float32Array, saida: Int32Array) {
	for (let o = 0; o < 64; o += 8) {
		const t0 = dados[o] + dados[o + 7];
		const t7 = dados[o] - dados[o + 7];
		const t1 = dados[o + 1] + dados[o + 6];
		const t6 = dados[o + 1] - dados[o + 6];
		const t2 = dados[o + 2] + dados[o + 5];
		const t5 = dados[o + 2] - dados[o + 5];
		const t3 = dados[o + 3] + dados[o + 4];
		const t4 = dados[o + 3] - dados[o + 4];
		let t10 = t0 + t3;
		const t13 = t0 - t3;
		let t11 = t1 + t2;
		let t12 = t1 - t2;
		dados[o] = t10 + t11;
		dados[o + 4] = t10 - t11;
		const z1 = (t12 + t13) * 0.707106781;
		dados[o + 2] = t13 + z1;
		dados[o + 6] = t13 - z1;
		t10 = t4 + t5;
		t11 = t5 + t6;
		t12 = t6 + t7;
		const z5 = (t10 - t12) * 0.382683433;
		const z2 = 0.5411961 * t10 + z5;
		const z4 = 1.306562965 * t12 + z5;
		const z3 = t11 * 0.707106781;
		const z11 = t7 + z3;
		const z13 = t7 - z3;
		dados[o + 5] = z13 + z2;
		dados[o + 3] = z13 - z2;
		dados[o + 1] = z11 + z4;
		dados[o + 7] = z11 - z4;
	}
	for (let o = 0; o < 8; o++) {
		const t0 = dados[o] + dados[o + 56];
		const t7 = dados[o] - dados[o + 56];
		const t1 = dados[o + 8] + dados[o + 48];
		const t6 = dados[o + 8] - dados[o + 48];
		const t2 = dados[o + 16] + dados[o + 40];
		const t5 = dados[o + 16] - dados[o + 40];
		const t3 = dados[o + 24] + dados[o + 32];
		const t4 = dados[o + 24] - dados[o + 32];
		let t10 = t0 + t3;
		const t13 = t0 - t3;
		let t11 = t1 + t2;
		let t12 = t1 - t2;
		dados[o] = t10 + t11;
		dados[o + 32] = t10 - t11;
		const z1 = (t12 + t13) * 0.707106781;
		dados[o + 16] = t13 + z1;
		dados[o + 48] = t13 - z1;
		t10 = t4 + t5;
		t11 = t5 + t6;
		t12 = t6 + t7;
		const z5 = (t10 - t12) * 0.382683433;
		const z2 = 0.5411961 * t10 + z5;
		const z4 = 1.306562965 * t12 + z5;
		const z3 = t11 * 0.707106781;
		const z11 = t7 + z3;
		const z13 = t7 - z3;
		dados[o + 40] = z13 + z2;
		dados[o + 24] = z13 - z2;
		dados[o + 8] = z11 + z4;
		dados[o + 56] = z11 - z4;
	}
	for (let k = 0; k < 64; k++) {
		const v = dados[k] * tabela[k];
		let q = v > 0 ? (v + 0.5) | 0 : (v - 0.5) | 0;
		// As tabelas padrão só têm até a categoria 10 para os coeficientes AC
		if (k > 0) q = q > 1023 ? 1023 : q < -1023 ? -1023 : q;
		saida[ZIGUEZAGUE[k]] = q;
	}
}

/** Categoria (quantos bits) de um coeficiente. */
const categoria = (v: number) => (v === 0 ? 0 : 32 - Math.clz32(v < 0 ? -v : v));

function codificarBloco(s: Saida, zz: Int32Array, anterior: number, dc: Huffman, ac: Huffman): number {
	const diferenca = zz[0] - anterior;
	const cd = categoria(diferenca);
	s.escrever(dc.codigos[cd], dc.tamanhos[cd]);
	if (cd) s.escrever(diferenca < 0 ? diferenca + (1 << cd) - 1 : diferenca, cd);
	let ultimo = 63;
	while (ultimo > 0 && zz[ultimo] === 0) ultimo--;
	let zeros = 0;
	for (let k = 1; k <= ultimo; k++) {
		const v = zz[k];
		if (v === 0) {
			zeros++;
			continue;
		}
		while (zeros >= 16) {
			s.escrever(ac.codigos[0xf0], ac.tamanhos[0xf0]);
			zeros -= 16;
		}
		const c = categoria(v);
		const simbolo = (zeros << 4) | c;
		s.escrever(ac.codigos[simbolo], ac.tamanhos[simbolo]);
		s.escrever(v < 0 ? v + (1 << c) - 1 : v, c);
		zeros = 0;
	}
	if (ultimo < 63) s.escrever(ac.codigos[0], ac.tamanhos[0]);
	return zz[0];
}

function tabelasDeQuantizacao(qualidade: number) {
	const q = Math.min(100, Math.max(1, Math.round(qualidade)));
	const escala = q < 50 ? Math.floor(5000 / q) : 200 - q * 2;
	const y = new Uint8Array(64);
	const c = new Uint8Array(64);
	for (let k = 0; k < 64; k++) {
		y[ZIGUEZAGUE[k]] = Math.min(255, Math.max(1, Math.floor((QUANT_Y[k] * escala + 50) / 100)));
		c[ZIGUEZAGUE[k]] = Math.min(255, Math.max(1, Math.floor((QUANT_C[k] * escala + 50) / 100)));
	}
	const fy = new Float32Array(64);
	const fc = new Float32Array(64);
	for (let linha = 0, k = 0; linha < 8; linha++) {
		for (let coluna = 0; coluna < 8; coluna++, k++) {
			fy[k] = 1 / (y[ZIGUEZAGUE[k]] * AASF[linha] * AASF[coluna] * 8);
			fc[k] = 1 / (c[ZIGUEZAGUE[k]] * AASF[linha] * AASF[coluna] * 8);
		}
	}
	return { y, c, fy, fc };
}

function escreverHuffman(s: Saida, classe: number, bits: number[], valores: number[]) {
	s.byte(classe);
	for (const b of bits) s.byte(b);
	for (const v of valores) s.byte(v);
}

/**
 * Gera o JPG aos poucos, de faixa em faixa (a imagem inteira não precisa existir de uma vez):
 * cada faixa tem altura múltipla de 8, menos a última.
 */
export class GravadorJpeg {
	private readonly s = new Saida();
	private readonly t: ReturnType<typeof tabelasDeQuantizacao>;
	private readonly by = new Float32Array(64);
	private readonly bcb = new Float32Array(64);
	private readonly bcr = new Float32Array(64);
	private readonly zz = new Int32Array(64);
	private dcY = 0;
	private dcCb = 0;
	private dcCr = 0;
	private feitas = 0;

	constructor(
		readonly largura: number,
		readonly altura: number,
		qualidade = 88,
	) {
		const s = this.s;
		const t = (this.t = tabelasDeQuantizacao(qualidade));
		// Início, JFIF
		s.palavra(0xffd8);
		s.palavra(0xffe0);
		s.palavra(16);
		for (const b of [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]) s.byte(b);
		// Tabelas de quantização
		s.palavra(0xffdb);
		s.palavra(132);
		s.byte(0);
		for (let k = 0; k < 64; k++) s.byte(t.y[k]);
		s.byte(1);
		for (let k = 0; k < 64; k++) s.byte(t.c[k]);
		// Tamanho e componentes (Y, Cb, Cr sem subamostragem)
		s.palavra(0xffc0);
		s.palavra(17);
		s.byte(8);
		s.palavra(altura);
		s.palavra(largura);
		s.byte(3);
		for (const [id, tabela] of [
			[1, 0],
			[2, 1],
			[3, 1],
		]) {
			s.byte(id);
			s.byte(0x11);
			s.byte(tabela);
		}
		// Tabelas de Huffman
		s.palavra(0xffc4);
		s.palavra(2 + 4 * 17 + DC_VALORES.length * 2 + AC_Y_VALORES.length + AC_C_VALORES.length);
		escreverHuffman(s, 0x00, DC_Y_BITS, DC_VALORES);
		escreverHuffman(s, 0x10, AC_Y_BITS, AC_Y_VALORES);
		escreverHuffman(s, 0x01, DC_C_BITS, DC_VALORES);
		escreverHuffman(s, 0x11, AC_C_BITS, AC_C_VALORES);
		// Começo dos dados
		s.palavra(0xffda);
		s.palavra(12);
		s.byte(3);
		for (const [id, tabelas] of [
			[1, 0x00],
			[2, 0x11],
			[3, 0x11],
		]) {
			s.byte(id);
			s.byte(tabelas);
		}
		s.byte(0);
		s.byte(63);
		s.byte(0);
	}

	/** As próximas `quantas` linhas da imagem (RGBA, na largura dela), do começo de `rgba`. */
	linhas(rgba: Uint8Array | Uint8ClampedArray, quantas: number) {
		const restam = this.altura - this.feitas;
		if (quantas > restam) quantas = restam;
		if (quantas <= 0) return;
		if (quantas % 8 && quantas < restam) throw new Error('faixa do JPG com altura que não é múltipla de 8');
		const { s, t, by, bcb, bcr, zz, largura } = this;
		for (let y0 = 0; y0 < quantas; y0 += 8) {
			for (let x0 = 0; x0 < largura; x0 += 8) {
				for (let k = 0; k < 64; k++) {
					// Blocos na borda repetem o último pixel
					const py = Math.min(quantas - 1, y0 + (k >> 3));
					const px = Math.min(largura - 1, x0 + (k & 7));
					const i = (py * largura + px) * 4;
					const r = rgba[i];
					const g = rgba[i + 1];
					const b = rgba[i + 2];
					by[k] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
					bcb[k] = -0.168736 * r - 0.331264 * g + 0.5 * b;
					bcr[k] = 0.5 * r - 0.418688 * g - 0.081312 * b;
				}
				dctQuantizada(by, t.fy, zz);
				this.dcY = codificarBloco(s, zz, this.dcY, HUFFMAN.dcY, HUFFMAN.acY);
				dctQuantizada(bcb, t.fc, zz);
				this.dcCb = codificarBloco(s, zz, this.dcCb, HUFFMAN.dcC, HUFFMAN.acC);
				dctQuantizada(bcr, t.fc, zz);
				this.dcCr = codificarBloco(s, zz, this.dcCr, HUFFMAN.dcC, HUFFMAN.acC);
			}
		}
		this.feitas += quantas;
	}

	/** O arquivo pronto (as linhas que faltarem saem pretas). */
	terminar(): Buffer {
		if (this.feitas < this.altura) {
			const restam = this.altura - this.feitas;
			this.linhas(new Uint8Array(this.largura * Math.min(restam, 8) * 4), Math.min(restam, 8));
			if (this.feitas < this.altura) return this.terminar();
		}
		this.s.fechar();
		this.s.palavra(0xffd9);
		return Buffer.from(this.s.bytes.buffer, this.s.bytes.byteOffset, this.s.tamanho);
	}
}

/** A imagem (RGBA, 4 bytes por pixel) em JPG. */
export function codificarJpeg(rgba: Uint8Array | Uint8ClampedArray, largura: number, altura: number, qualidade = 88): Buffer {
	const g = new GravadorJpeg(largura, altura, qualidade);
	g.linhas(rgba, altura);
	return g.terminar();
}
