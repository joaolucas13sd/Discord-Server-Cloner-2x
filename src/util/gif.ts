/**
 * GIF animado (GIF89a) só com JavaScript, sem bibliotecas: uma paleta de até 256 cores para a
 * animação inteira e, em cada quadro, só o retângulo que mudou desde o anterior (o resto fica
 * como estava). Os quadros são escritos um de cada vez: a memória é a de um quadro, não a do
 * vídeo inteiro.
 */

export type Rgba = Uint8Array | Uint8ClampedArray;

/** Um retângulo da imagem (em pixels). */
export interface Area {
	x: number;
	y: number;
	w: number;
	h: number;
}

// ---------- A paleta ----------

/** Uma cor de 5 bits por canal (15 bits: r, g, b). */
const cor15 = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
const canal = (c: number, k: number) => (c >> (10 - 5 * k)) & 31;

/** Uma caixa de cores para o corte pela mediana. */
interface Caixa {
	cores: number[];
	pixels: number;
	lado: number;
	eixo: number;
}

function caixaDe(cores: number[], contagem: Uint32Array): Caixa {
	const min = [31, 31, 31];
	const max = [0, 0, 0];
	let pixels = 0;
	for (const c of cores) {
		pixels += contagem[c];
		for (let k = 0; k < 3; k++) {
			const v = canal(c, k);
			if (v < min[k]) min[k] = v;
			if (v > max[k]) max[k] = v;
		}
	}
	const lados = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
	const lado = Math.max(...lados);
	return { cores, pixels, lado, eixo: lados.indexOf(lado) };
}

/** A paleta do GIF: as cores (r, g, b, até 256) e, para cada cor de 5 bits por canal, a da paleta que a representa. */
export interface Paleta {
	cores: Uint8Array;
	tabela: Uint8Array;
}

/**
 * As cores das imagens de exemplo, contadas uma imagem por vez (`contar`), e a paleta delas
 * (`paleta`). Assim dá para contar várias versões da mesma tela sem guardar todas.
 */
export class ContagemDeCores {
	private readonly contagem = new Uint32Array(32768);
	/** A soma das cores de verdade em cada uma (para a paleta sair com as cores exatas, não as de 5 bits). */
	private readonly somas = new Float64Array(32768 * 3);

	contar(q: Rgba) {
		const { contagem, somas } = this;
		for (let i = 0; i < q.length; i += 4) {
			const c = cor15(q[i], q[i + 1], q[i + 2]);
			contagem[c]++;
			somas[c * 3] += q[i];
			somas[c * 3 + 1] += q[i + 1];
			somas[c * 3 + 2] += q[i + 2];
		}
	}

	/**
	 * A paleta: as cores (5 bits por canal) divididas pela mediana (sempre a caixa com mais pixels
	 * vezes o lado mais comprido) até `maximo` cores.
	 */
	paleta(maximo = 256): Paleta {
		const { contagem, somas } = this;
		const usadas: number[] = [];
		for (let c = 0; c < 32768; c++) if (contagem[c]) usadas.push(c);
		const caixas: Caixa[] = [caixaDe(usadas, contagem)];
		while (caixas.length < maximo) {
			let melhor = -1;
			let nota = 0;
			caixas.forEach((b, k) => {
				const n = b.cores.length > 1 ? b.lado * Math.sqrt(b.pixels) : 0;
				if (n > nota) {
					nota = n;
					melhor = k;
				}
			});
			if (melhor < 0) break;
			const b = caixas[melhor];
			b.cores.sort((x, y) => canal(x, b.eixo) - canal(y, b.eixo));
			// Corta onde ficam metade dos pixels (cada lado com pelo menos uma cor)
			let soma = 0;
			let corte = 1;
			for (; corte < b.cores.length - 1; corte++) {
				soma += contagem[b.cores[corte - 1]];
				if (soma >= b.pixels / 2) break;
			}
			caixas.splice(melhor, 1, caixaDe(b.cores.slice(0, corte), contagem), caixaDe(b.cores.slice(corte), contagem));
		}
		// A cor de cada caixa: a média das cores de verdade dos pixels dela
		const paleta = new Uint8Array(caixas.length * 3);
		caixas.forEach((b, k) => {
			const s = [0, 0, 0];
			for (const c of b.cores) for (let j = 0; j < 3; j++) s[j] += somas[c * 3 + j];
			for (let j = 0; j < 3; j++) paleta[k * 3 + j] = b.pixels ? Math.round(s[j] / b.pixels) : 0;
		});
		return { cores: paleta, tabela: tabelaDaPaleta(paleta, contagem, somas) };
	}
}

/** A paleta das imagens de exemplo (veja ContagemDeCores). */
export function paletaDe(imagens: readonly Rgba[], maximo = 256): Paleta {
	const contagem = new ContagemDeCores();
	for (const q of imagens) contagem.contar(q);
	return contagem.paleta(maximo);
}

/**
 * Para cada cor de 5 bits por canal, a cor mais perto na paleta: a da média de verdade dos pixels
 * dela nas imagens de exemplo (assim o preto puro fica preto) ou, sem pixels, a do meio dela.
 */
function tabelaDaPaleta(paleta: Uint8Array, contagem: Uint32Array, somas: Float64Array): Uint8Array {
	const n = paleta.length / 3;
	const tabela = new Uint8Array(32768);
	for (let c = 0; c < 32768; c++) {
		const q = contagem[c];
		const r = q ? somas[c * 3] / q : canal(c, 0) * 8 + 4;
		const g = q ? somas[c * 3 + 1] / q : canal(c, 1) * 8 + 4;
		const b = q ? somas[c * 3 + 2] / q : canal(c, 2) * 8 + 4;
		let melhor = 0;
		let dist = Infinity;
		for (let k = 0; k < n; k++) {
			const dr = paleta[k * 3] - r;
			const dg = paleta[k * 3 + 1] - g;
			const db = paleta[k * 3 + 2] - b;
			// O verde pesa mais (o olho nota mais)
			const d = dr * dr * 3 + dg * dg * 4 + db * db * 2;
			if (d < dist) {
				dist = d;
				melhor = k;
			}
		}
		tabela[c] = melhor;
	}
	return tabela;
}

// ---------- Bytes ----------

/** Bytes que crescem conforme são escritos. */
class Bytes {
	private dados = new Uint8Array(1 << 16);
	tamanho = 0;

	private caber(n: number) {
		if (this.tamanho + n <= this.dados.length) return;
		let novo = this.dados.length * 2;
		while (novo < this.tamanho + n) novo *= 2;
		const maior = new Uint8Array(novo);
		maior.set(this.dados.subarray(0, this.tamanho));
		this.dados = maior;
	}

	byte(b: number) {
		this.caber(1);
		this.dados[this.tamanho++] = b;
	}

	escrever(bs: ArrayLike<number>) {
		this.caber(bs.length);
		this.dados.set(bs, this.tamanho);
		this.tamanho += bs.length;
	}

	/** Os bytes escritos, numa cópia do tamanho certo (o espaço de sobra fica para trás). */
	pronto(): Buffer {
		return Buffer.from(this.dados.subarray(0, this.tamanho));
	}
}

// ---------- LZW (o do compress, como o GIF pede) ----------

const BITS = 12;
const TAMANHO_DA_TABELA = 5003;
const MASCARAS = Array.from({ length: 17 }, (_, k) => (1 << k) - 1);
const htab = new Int32Array(TAMANHO_DA_TABELA);
const codetab = new Int32Array(TAMANHO_DA_TABELA);

/** Comprime os índices de cor de um quadro e escreve os blocos (de até 255 bytes) na saída. */
function comprimir(indices: Uint8Array, saida: Bytes) {
	const bitsIniciais = 8;
	const limpar = 1 << bitsIniciais;
	const fim = limpar + 1;
	htab.fill(-1);
	let hshift = 0;
	for (let f = TAMANHO_DA_TABELA; f < 65536; f *= 2) hshift++;
	hshift = 8 - hshift;
	let nBits = bitsIniciais + 1;
	let maxcode = MASCARAS[nBits];
	let livre = limpar + 2;
	let limparDepois = false;
	let acumulado = 0;
	let bitsNoAcumulado = 0;
	const bloco = new Uint8Array(255);
	let noBloco = 0;
	const byte = (b: number) => {
		bloco[noBloco++] = b;
		if (noBloco === 255) {
			saida.byte(255);
			saida.escrever(bloco);
			noBloco = 0;
		}
	};
	const escrever = (codigo: number) => {
		acumulado &= MASCARAS[bitsNoAcumulado];
		acumulado = bitsNoAcumulado > 0 ? acumulado | (codigo << bitsNoAcumulado) : codigo;
		bitsNoAcumulado += nBits;
		while (bitsNoAcumulado >= 8) {
			byte(acumulado & 0xff);
			acumulado >>= 8;
			bitsNoAcumulado -= 8;
		}
		if (livre > maxcode || limparDepois) {
			if (limparDepois) {
				nBits = bitsIniciais + 1;
				maxcode = MASCARAS[nBits];
				limparDepois = false;
			} else {
				nBits++;
				maxcode = nBits === BITS ? 1 << BITS : MASCARAS[nBits];
			}
		}
		if (codigo === fim) {
			while (bitsNoAcumulado > 0) {
				byte(acumulado & 0xff);
				acumulado >>= 8;
				bitsNoAcumulado -= 8;
			}
			if (noBloco) {
				saida.byte(noBloco);
				saida.escrever(bloco.subarray(0, noBloco));
				noBloco = 0;
			}
		}
	};
	saida.byte(bitsIniciais);
	escrever(limpar);
	let ent = indices[0];
	fora: for (let p = 1; p < indices.length; p++) {
		const c = indices[p];
		const fcode = (c << BITS) + ent;
		let i = (c << hshift) ^ ent;
		if (htab[i] === fcode) {
			ent = codetab[i];
			continue;
		}
		if (htab[i] >= 0) {
			const desvio = i === 0 ? 1 : TAMANHO_DA_TABELA - i;
			do {
				i -= desvio;
				if (i < 0) i += TAMANHO_DA_TABELA;
				if (htab[i] === fcode) {
					ent = codetab[i];
					continue fora;
				}
			} while (htab[i] >= 0);
		}
		escrever(ent);
		ent = c;
		if (livre < 1 << BITS) {
			codetab[i] = livre++;
			htab[i] = fcode;
		} else {
			htab.fill(-1);
			livre = limpar + 2;
			limparDepois = true;
			escrever(limpar);
		}
	}
	escrever(ent);
	escrever(fim);
	saida.byte(0);
}

// ---------- O arquivo ----------

const le16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];

/** Escreve um GIF animado quadro a quadro: `quadro()` para cada imagem e `terminar()` no fim. */
export class GravadorGif {
	private readonly saida = new Bytes();
	private readonly tabela: Uint8Array;
	/** Os índices de cor do último quadro (a imagem inteira). */
	private readonly atual: Uint8Array;
	private primeiro = true;
	/** O quadro esperando para ser escrito (o tempo dele cresce enquanto os próximos forem iguais). */
	private pendente: (Area & { indices: Uint8Array; atraso: number }) | null = null;
	quadros = 0;

	constructor(
		readonly largura: number,
		readonly altura: number,
		paleta: Paleta,
		repetir = 0,
	) {
		this.tabela = paleta.tabela;
		this.atual = new Uint8Array(largura * altura);
		const cores = new Uint8Array(768);
		cores.set(paleta.cores.subarray(0, 768));
		this.saida.escrever(Buffer.from('GIF89a', 'ascii'));
		// Tela lógica, com a tabela de cores global de 256 cores
		this.saida.escrever([...le16(largura), ...le16(altura), 0xf7, 0, 0]);
		this.saida.escrever(cores);
		// Repetir para sempre (0) ou n vezes
		this.saida.escrever([0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0', 'ascii'), 0x03, 0x01, ...le16(repetir), 0x00]);
	}

	/**
	 * Um quadro (RGBA do tamanho do GIF) que fica na tela por `atrasoMs`. `mudou`: as partes que
	 * podem ter mudado desde o quadro anterior (o resto é dado como igual e nem é olhado).
	 */
	quadro(rgba: Rgba, atrasoMs: number, mudou?: readonly Area[]) {
		const { largura: w, altura: h, tabela, atual } = this;
		const atraso = Math.max(2, Math.round(atrasoMs / 10));
		const areas = this.primeiro || !mudou ? [{ x: 0, y: 0, w, h }] : mudou;
		let x0 = w;
		let y0 = h;
		let x1 = -1;
		let y1 = -1;
		for (const a of areas) {
			const ax0 = Math.max(0, Math.floor(a.x));
			const ay0 = Math.max(0, Math.floor(a.y));
			const ax1 = Math.min(w, Math.ceil(a.x + a.w));
			const ay1 = Math.min(h, Math.ceil(a.y + a.h));
			for (let y = ay0; y < ay1; y++) {
				for (let x = ax0, i = y * w + ax0, p = i * 4; x < ax1; x++, i++, p += 4) {
					const k = tabela[cor15(rgba[p], rgba[p + 1], rgba[p + 2])];
					if (k === atual[i] && !this.primeiro) continue;
					atual[i] = k;
					if (x < x0) x0 = x;
					if (x > x1) x1 = x;
					if (y < y0) y0 = y;
					if (y > y1) y1 = y;
				}
			}
		}
		this.primeiro = false;
		if (x1 < 0) {
			// Igual ao anterior: o anterior fica mais tempo
			if (this.pendente) this.pendente.atraso += atraso;
			return;
		}
		this.escreverPendente();
		const rw = x1 - x0 + 1;
		const rh = y1 - y0 + 1;
		const indices = new Uint8Array(rw * rh);
		for (let y = 0; y < rh; y++) indices.set(atual.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + rw), y * rw);
		this.pendente = { x: x0, y: y0, w: rw, h: rh, indices, atraso };
	}

	private escreverPendente() {
		const q = this.pendente;
		if (!q) return;
		this.pendente = null;
		// Controle: o quadro fica no lugar (disposal 1) pelo tempo em centésimos; depois a imagem
		this.saida.escrever([0x21, 0xf9, 0x04, 0x04, ...le16(Math.min(65535, q.atraso)), 0x00, 0x00]);
		this.saida.escrever([0x2c, ...le16(q.x), ...le16(q.y), ...le16(q.w), ...le16(q.h), 0x00]);
		comprimir(q.indices, this.saida);
		this.quadros++;
	}

	/** O GIF pronto. */
	terminar(): Buffer {
		this.escreverPendente();
		this.saida.byte(0x3b);
		return this.saida.pronto();
	}
}
