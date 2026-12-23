import { lookup } from 'node:dns/promises';
import fs from 'node:fs';
import { BlockList, isIP } from 'node:net';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { SUFIXO_PARCIAL } from '../armazenamento';
import { ErroDeUsuario } from './validacao';

/**
 * Baixar da internet sem surpresas: nunca passa do limite na memória (o tamanho que o servidor diz pode faltar ou estar
 * errado) e, nos links que a equipe escreve, só vale endereço da internet (nunca a rede interna da hospedagem).
 */

// ---------- Endereços ----------

/** O próprio computador, as redes internas e os endereços de serviço da hospedagem. */
const INTERNOS = new BlockList();
for (const rede of ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.168.0.0/16', '198.18.0.0/15', '224.0.0.0/3']) {
	const [endereco, prefixo] = rede.split('/');
	INTERNOS.addSubnet(endereco, Number(prefixo), 'ipv4');
}
for (const rede of ['::/127', 'fc00::/7', 'fe80::/10', 'ff00::/8']) {
	const [endereco, prefixo] = rede.split('/');
	INTERNOS.addSubnet(endereco, Number(prefixo), 'ipv6');
}

const MAX_REDIRECIONAMENTOS = 5;

type Procurar = (nome: string) => Promise<{ address: string; family: number }[]>;
let procurar: Procurar = (nome) => lookup(nome, { all: true });
let liberarInternos = false;
/** Só para os testes: o que o DNS responde, e se um servidor neste computador vale. */
export const _paraTestar = (op: { procurar?: Procurar; internos?: boolean }) => {
	procurar = op.procurar ?? procurar;
	liberarInternos = op.internos ?? liberarInternos;
};

/** O endereço (ou o que o nome dele aponta) é da rede interna? */
export async function ehInterno(url: URL): Promise<boolean> {
	if (liberarInternos) return false;
	const nome = url.hostname.replace(/^\[|\]$/g, '');
	const familia = isIP(nome);
	// Um nome que não existe não é interno: quem falha é o pedido
	const enderecos = familia ? [{ address: nome, family: familia }] : await procurar(nome).catch(() => []);
	return enderecos.some((e) => INTERNOS.check(e.address, e.family === 6 ? 'ipv6' : 'ipv4'));
}

/** Abre um link que alguém escreveu, conferindo o endereço de novo a cada redirecionamento. */
export async function abrirLink(link: string | URL, init: RequestInit = {}): Promise<Response> {
	let url = new URL(link);
	for (let n = 0; n <= MAX_REDIRECIONAMENTOS; n++) {
		if (!/^https?:$/.test(url.protocol) || (await ehInterno(url))) throw new ErroDeUsuario('esse endereço não é da internet; use um link público');
		const r = await fetch(url.href, { ...init, redirect: 'manual' });
		const destino = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
		if (!destino) return r;
		await r.body?.cancel().catch(() => {});
		url = new URL(destino, url);
	}
	throw new ErroDeUsuario('esse link redireciona sem parar; use o endereço final');
}

// ---------- Tamanho ----------

const tamanhoDeclarado = (r: Response) => Number(r.headers.get('content-length') ?? 0) || 0;

/** O corpo da resposta, até `max` bytes. Passou disso: null, ou só o começo com `cortar`. */
export async function lerAte(r: Response, max: number, { cortar = false } = {}): Promise<Buffer | null> {
	if (!cortar && tamanhoDeclarado(r) > max) {
		await r.body?.cancel().catch(() => {});
		return null;
	}
	const partes: Uint8Array[] = [];
	let total = 0;
	const leitor = r.body?.getReader();
	while (leitor) {
		const { done, value } = await leitor.read();
		if (done) break;
		total += value.length;
		partes.push(value);
		if (total <= max) continue;
		await leitor.cancel().catch(() => {});
		if (!cortar) return null;
		break;
	}
	return Buffer.concat(partes, Math.min(total, max));
}

/** O JSON da resposta, até `max` bytes; undefined se passou disso ou se não é um JSON inteiro. */
export async function lerJsonAte(r: Response, max: number): Promise<unknown> {
	const corpo = await lerAte(r, max);
	try {
		return corpo ? (JSON.parse(corpo.toString('utf8')) as unknown) : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Grava o corpo da resposta direto no disco, aos poucos, e devolve o tamanho. Passou de `max`: para no meio com o erro
 * de `grandeDemais`. O arquivo só aparece com o nome certo quando está inteiro.
 */
export async function gravarAte(r: Response, destino: string, max: number, grandeDemais: (tamanho: number) => Error): Promise<number> {
	const declarado = tamanhoDeclarado(r);
	if (declarado > max) {
		await r.body?.cancel().catch(() => {});
		throw grandeDemais(declarado);
	}
	fs.mkdirSync(path.dirname(destino), { recursive: true });
	const parcial = `${destino}${SUFIXO_PARCIAL}`;
	let tamanho = 0;
	const contar = new Transform({
		transform(pedaco: Buffer, _codificacao, pronto) {
			tamanho += pedaco.length;
			if (tamanho > max) pronto(grandeDemais(tamanho));
			else pronto(null, pedaco);
		},
	});
	try {
		await pipeline(r.body ? Readable.fromWeb(r.body as ReadableStream<Uint8Array>) : Readable.from([]), contar, fs.createWriteStream(parcial));
		fs.renameSync(parcial, destino);
	} catch (e) {
		fs.rmSync(parcial, { force: true });
		throw e;
	}
	return tamanho;
}
