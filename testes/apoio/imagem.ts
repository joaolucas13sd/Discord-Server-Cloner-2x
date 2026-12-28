/* Imagens de mentira para os testes. */
import zlib from 'node:zlib';

const pedaco = (tipo: string, dados: Buffer) => {
	const corpo = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
	const [tamanho, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
	tamanho.writeUInt32BE(dados.length);
	crc.writeUInt32BE(zlib.crc32(corpo));
	return Buffer.concat([tamanho, corpo, crc]);
};
/** O que está nesse endereço da CDN: um personagem de uma cor só, num fundo transparente. Cada endereço tem a sua cor. */
export function png(url: string): Buffer {
	const n = [...url].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
	const [L, A] = [120, 160];
	const linhas = Buffer.alloc((L * 4 + 1) * A);
	for (let y = 15; y < 150; y++) for (let x = 35; x < 85; x++) linhas.set([n & 255, (n >> 8) & 255, (n >> 16) & 255, 255], y * (L * 4 + 1) + 1 + x * 4);
	const inicio = Buffer.alloc(13);
	inicio.writeUInt32BE(L, 0);
	inicio.writeUInt32BE(A, 4);
	inicio.set([8, 6], 8);
	return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pedaco('IHDR', inicio), pedaco('IDAT', zlib.deflateSync(linhas)), pedaco('IEND', Buffer.alloc(0))]);
}
