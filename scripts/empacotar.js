#!/usr/bin/env node
/**
 * Gera um .zip pronto para enviar à Discloud ou à Square Cloud (veja HOSPEDAGEM.md).
 *
 *   npm run pacote                  → bot-hospedagem.zip (sem o token)
 *   npm run pacote -- --com-token   → bot-hospedagem-PRIVADO.zip (com o .env: NÃO compartilhe)
 *
 * Rode depois do build (o "npm run pacote" já faz o build antes).
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const raiz = path.join(__dirname, '..');
const comToken = process.argv.includes('--com-token');
const saida = path.join(raiz, comToken ? 'bot-hospedagem-PRIVADO.zip' : 'bot-hospedagem.zip');

if (!fs.existsSync(path.join(raiz, 'lib', 'index.js'))) {
	console.error('Não achei lib/index.js. Rode "npm run build" antes.');
	process.exit(1);
}
if (comToken && !fs.existsSync(path.join(raiz, '.env'))) {
	console.error('Não achei o arquivo .env com o token.');
	process.exit(1);
}

// A Discloud e a Square Cloud instalam as dependências sozinhas a partir do package.json
const itens = ['package.json', 'package-lock.json', 'discloud.config', 'squarecloud.app', 'lib', 'emojis', 'assets', comToken ? '.env' : '.env.example'];

function listarArquivos(relativo) {
	const absoluto = path.join(raiz, relativo);
	if (!fs.existsSync(absoluto)) return [];
	if (fs.statSync(absoluto).isFile()) return [relativo];
	return fs
		.readdirSync(absoluto)
		.sort()
		.flatMap((nome) => listarArquivos(path.join(relativo, nome)));
}

// ---------- Formato ZIP (sem bibliotecas externas) ----------

const TABELA_CRC = new Uint32Array(256).map((_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(dados) {
	let c = 0xffffffff;
	for (const byte of dados) c = TABELA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function dataDos(data) {
	return {
		hora: (data.getHours() << 11) | (data.getMinutes() << 5) | Math.floor(data.getSeconds() / 2),
		dia: ((data.getFullYear() - 1980) << 9) | ((data.getMonth() + 1) << 5) | data.getDate(),
	};
}

const partes = [];
const central = [];
let posicao = 0;
const arquivos = itens.flatMap(listarArquivos);

for (const relativo of arquivos) {
	const nome = Buffer.from(relativo.split(path.sep).join('/'), 'utf8');
	const conteudo = fs.readFileSync(path.join(raiz, relativo));
	const comprimido = zlib.deflateRawSync(conteudo, { level: 9 });
	const crc = crc32(conteudo);
	const { hora, dia } = dataDos(fs.statSync(path.join(raiz, relativo)).mtime);

	const local = Buffer.alloc(30);
	local.writeUInt32LE(0x04034b50, 0); // assinatura
	local.writeUInt16LE(20, 4); // versão necessária
	local.writeUInt16LE(0x0800, 6); // nomes em UTF-8
	local.writeUInt16LE(8, 8); // compressão deflate
	local.writeUInt16LE(hora, 10);
	local.writeUInt16LE(dia, 12);
	local.writeUInt32LE(crc, 14);
	local.writeUInt32LE(comprimido.length, 18);
	local.writeUInt32LE(conteudo.length, 22);
	local.writeUInt16LE(nome.length, 26);
	local.writeUInt16LE(0, 28);
	partes.push(local, nome, comprimido);

	const entrada = Buffer.alloc(46);
	entrada.writeUInt32LE(0x02014b50, 0); // assinatura
	entrada.writeUInt16LE(0x0314, 4); // criado em Unix (permite guardar permissões)
	entrada.writeUInt16LE(20, 6);
	entrada.writeUInt16LE(0x0800, 8);
	entrada.writeUInt16LE(8, 10);
	entrada.writeUInt16LE(hora, 12);
	entrada.writeUInt16LE(dia, 14);
	entrada.writeUInt32LE(crc, 16);
	entrada.writeUInt32LE(comprimido.length, 20);
	entrada.writeUInt32LE(conteudo.length, 24);
	entrada.writeUInt16LE(nome.length, 28);
	entrada.writeUInt32LE(((0o100644 << 16) >>> 0), 38); // arquivo comum, rw-r--r--
	entrada.writeUInt32LE(posicao, 42);
	central.push(entrada, nome);

	posicao += local.length + nome.length + comprimido.length;
}

const tamanhoCentral = central.reduce((n, b) => n + b.length, 0);
const fim = Buffer.alloc(22);
fim.writeUInt32LE(0x06054b50, 0);
fim.writeUInt16LE(arquivos.length, 8);
fim.writeUInt16LE(arquivos.length, 10);
fim.writeUInt32LE(tamanhoCentral, 12);
fim.writeUInt32LE(posicao, 16);

fs.writeFileSync(saida, Buffer.concat([...partes, ...central, fim]));
console.log(`✅ ${path.basename(saida)} criado com ${arquivos.length} arquivos.`);
if (comToken) console.log('⚠️  Este zip contém o seu .env (o token e, se estiverem lá, a chave da loja, o token do tema, as chaves da IA, a chave do Brawl Stars e o token do segundo bot). Não compartilhe com ninguém.');
else console.log('ℹ️  Sem o token: coloque DISCORD_TOKEN na hospedagem (veja HOSPEDAGEM.md).');
