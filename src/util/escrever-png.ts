import zlib from 'node:zlib';

/** Escreve um PNG (RGB, sem transparência) dos pixels RGBA de uma tela. Não perde nada: bordas e texto finos ficam limpos. */

const ASSINATURA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pedaco(tipo: string, dados: Buffer): Buffer {
	const p = Buffer.alloc(dados.length + 12);
	p.writeUInt32BE(dados.length, 0);
	p.write(tipo, 4, 'latin1');
	dados.copy(p, 8);
	p.writeUInt32BE(zlib.crc32(p.subarray(4, 8 + dados.length)), 8 + dados.length);
	return p;
}

/** Quanto um byte filtrado pesa: perto de zero (para os dois lados) comprime melhor. */
const peso = (b: number) => (b < 128 ? b : 256 - b);

/**
 * As linhas prontas são escritas por cima dos próprios pixels (3 bytes por pixel cabem no lugar de 4, sem alcançar a
 * linha que ainda vou ler): são 5 MB a menos na memória numa imagem grande. `rgba` não serve mais depois.
 */
export function codificarPng(rgba: Uint8ClampedArray, largura: number, altura: number): Buffer {
	const n = largura * 3;
	const cru = Buffer.from(rgba.buffer, rgba.byteOffset, (n + 1) * altura);
	let cima = new Uint8Array(n);
	let linha = new Uint8Array(n);
	const doLado = new Uint8Array(n);
	const deCima = new Uint8Array(n);
	for (let y = 0; y < altura; y++) {
		for (let x = 0, i = y * largura * 4, j = 0; x < largura; x++, i += 4, j += 3) {
			linha[j] = rgba[i];
			linha[j + 1] = rgba[i + 1];
			linha[j + 2] = rgba[i + 2];
		}
		// O filtro que deixa a linha mais lisa: a diferença do pixel ao lado, ou do de cima
		let somaLado = 0;
		let somaCima = 0;
		for (let j = 0; j < n; j++) {
			doLado[j] = linha[j] - (j >= 3 ? linha[j - 3] : 0);
			deCima[j] = linha[j] - cima[j];
			somaLado += peso(doLado[j]);
			somaCima += peso(deCima[j]);
		}
		const inicio = y * (n + 1);
		const usaCima = somaCima <= somaLado;
		cru[inicio] = usaCima ? 2 : 1;
		cru.set(usaCima ? deCima : doLado, inicio + 1);
		[cima, linha] = [linha, cima];
	}
	const cabecalho = Buffer.alloc(13);
	cabecalho.writeUInt32BE(largura, 0);
	cabecalho.writeUInt32BE(altura, 4);
	cabecalho.set([8, 2, 0, 0, 0], 8);
	return Buffer.concat([ASSINATURA, pedaco('IHDR', cabecalho), pedaco('IDAT', zlib.deflateSync(cru, { level: 7 })), pedaco('IEND', Buffer.alloc(0))]);
}
