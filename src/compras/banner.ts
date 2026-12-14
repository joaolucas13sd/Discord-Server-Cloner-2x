import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { CORES_DO_TEMA, type CorDoTema } from '../emojis';
import { lerFontes } from '../loja/vestiario-banner';
import { formatarPreco, type MetodoDePagamento } from '../loja/ereemby';
import type { Contorno, Fonte } from '../util/fonte';
import { Tela, elipse, encaixarTexto, lerCor, misturar, retanguloRedondo, type Cor, type Pixels, type Tinta } from '../util/tela';

/**
 * O comprovante de cada compra no canal de compras: um ingresso com o picote no meio. À esquerda,
 * a loja, os itens e quem comprou; à direita, o canhoto na cor do tema da loja com o total, a forma
 * de pagamento e um código de barras feito a partir do pedido.
 */

const LARGURA = 1200;
const ALTURA = 560;
const PASTA_DOS_ICONES = path.join(__dirname, '..', '..', 'emojis');

// O ingresso
const X0 = 40;
const Y0 = 40;
const W = LARGURA - 2 * X0;
const H = ALTURA - 2 * Y0;
const RAIO = 30;
/** Onde fica o picote (o canhoto vai daqui até a direita). */
const XP = 820;
const RAIO_DO_RECORTE = 22;
/** As linhas de texto da parte da esquerda vão de X_TEXTO até X_FIM. */
const X_TEXTO = 88;
const X_FIM = XP - 44;
const CENTRO_DO_CANHOTO = (XP + X0 + W) / 2;

const BRANCO: Cor = [255, 255, 255];
const ESCURO: Cor = [16, 18, 23];
const APAGADO: Cor = [150, 156, 170];
const CORPO_EM_CIMA: Cor = [28, 30, 38];
const CORPO_EMBAIXO: Cor = [21, 23, 30];
const QUADRO: Cor = [38, 41, 51];

/** Itens que aparecem um por linha (com mais, o último lugar vira "e mais N itens"). */
export const MAX_LINHAS = 3;
const ALTURA_DA_LINHA = 66;
const MINIATURA = 50;

export interface ItemDoComprovante {
	nome: string;
	/** A segunda linha (ex.: o produto da variação e "2 × R$ 5,00"). */
	detalhe: string | null;
	/** Preço de todas as unidades, em centavos. */
	total: number;
	imagem: Pixels | null;
}

export interface DadosDoComprovante {
	cor: CorDoTema;
	loja: { nome: string; dominio: string | null; icone: Pixels | null };
	itens: ItemDoComprovante[];
	total: number;
	moeda: string;
	metodo: MetodoDePagamento | null;
	/** null: "Cliente da loja". */
	cliente: { nome: string; usuario: string | null; avatar: Pixels | null } | null;
	pagoEm: number;
	/** O id do pedido: dá o código de barras e os 4 últimos caracteres do código. */
	pedido: string;
	fuso: string;
}

const rgb = (cor: CorDoTema): Cor => lerCor(CORES_DO_TEMA[cor].hex) ?? BRANCO;
/** Nas cores claras o texto do canhoto é escuro; nas outras, branco. */
const CANHOTO_CLARO: ReadonlySet<CorDoTema> = new Set(['branco', 'cinza', 'amarelo', 'verde', 'turquesa', 'ciano']);
const NEUTRAS: ReadonlySet<CorDoTema> = new Set(['branco', 'cinza']);

/** Retângulo com o raio de cada canto (em cima à esquerda, em cima à direita, embaixo à direita, embaixo à esquerda). */
function retanguloComCantos(x: number, y: number, w: number, h: number, [ce, cd, bd, be]: readonly [number, number, number, number]): Contorno {
	const c: Contorno = [];
	const canto = (cx: number, cy: number, r: number, a0: number) => {
		if (r <= 0) {
			c.push(cx, cy);
			return;
		}
		const passos = Math.max(4, Math.ceil(r / 1.5));
		for (let k = 0; k <= passos; k++) {
			const a = a0 + (k / passos) * (Math.PI / 2);
			c.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
		}
	};
	canto(cd ? x + w - cd : x + w, cd ? y + cd : y, cd, -Math.PI / 2);
	canto(bd ? x + w - bd : x + w, bd ? y + h - bd : y + h, bd, 0);
	canto(be ? x + be : x, be ? y + h - be : y + h, be, Math.PI / 2);
	canto(ce ? x + ce : x, ce ? y + ce : y, ce, Math.PI);
	return c;
}

/** Um ícone de emojis/ pintado na cor (null se o arquivo não existe). */
function iconePintado(nome: string, cor: Cor): Pixels | null {
	let png: PNG;
	try {
		png = PNG.sync.read(fs.readFileSync(path.join(PASTA_DOS_ICONES, `${nome}.png`)));
	} catch {
		return null;
	}
	const d = png.data;
	for (let i = 0; i < d.length; i += 4) {
		const luz = (d[i] + d[i + 1] + d[i + 2]) / 765;
		d[i] = cor[0] * luz;
		d[i + 1] = cor[1] * luz;
		d[i + 2] = cor[2] * luz;
	}
	return { width: png.width, height: png.height, data: d };
}

/** Desenha a imagem cobrindo a forma (cortando o que sobra), sobre a cor de fundo. */
function imagemNaForma(tela: Tela, img: Pixels, forma: Contorno, x: number, y: number, w: number, h: number, fundo: Cor) {
	const camada = new Tela(Math.ceil(w), Math.ceil(h), fundo);
	const escala = Math.max(w / img.width, h / img.height);
	const sw = w / escala;
	const sh = h / escala;
	camada.imagem(img, 0, 0, w, h, { recorte: [(img.width - sw) / 2, (img.height - sh) / 2, sw, sh] });
	tela.preencher([forma], { camada, x, y });
}

/** Letras de um nome (a primeira de cada uma das duas primeiras palavras). */
function iniciais(nome: string): string {
	const palavras = nome.replace(/^@/, '').trim().split(/\s+/).filter(Boolean);
	return palavras
		.slice(0, 2)
		.map((p) => [...p][0] ?? '')
		.join('')
		.toUpperCase();
}

/** Um círculo com a imagem, ou com as iniciais na cor. */
function circulo(tela: Tela, cx: number, cy: number, r: number, img: Pixels | null, nome: string, cor: Cor, fonte: Fonte) {
	if (img) {
		imagemNaForma(tela, img, elipse(cx, cy, r), cx - r, cy - r, 2 * r, 2 * r, QUADRO);
		return;
	}
	tela.preencher([elipse(cx, cy, r)], cor);
	const letras = iniciais(nome) || '?';
	const tinta = CANHOTO_CLARO_DA_COR(cor) ? ESCURO : BRANCO;
	const t = encaixarTexto(fonte, letras, r * 1.3, r * 0.95, r * 0.5);
	tela.texto(fonte, t.texto, cx, cy + t.tamanho * 0.36, t.tamanho, tinta, { alinhar: 'centro' });
}

/** Cor clara (texto escuro em cima) pelo brilho. */
const CANHOTO_CLARO_DA_COR = (c: Cor) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] > 165;

/** O fundo da imagem: escuro, com um brilho da cor do tema atrás do canhoto. */
function tintasDoFundo(cor: Cor, neutra: boolean): Tinta[] {
	return [
		{ linear: [0, 0, LARGURA, ALTURA], paradas: [[0, [11, 12, 16]], [1, [17, 19, 25]]] },
		{ radial: [1000, 280, 560, 440], paradas: [[0, cor, neutra ? 0.1 : 0.24], [1, cor, 0]] },
		{ radial: [140, 30, 460, 300], paradas: [[0, cor, neutra ? 0.04 : 0.09], [1, cor, 0]] },
	];
}

/** Barras do código de barras (posição e largura), sempre as mesmas para o mesmo pedido. */
export function barrasDoPedido(pedido: string, largura: number): [number, number][] {
	const semente = createHash('sha1').update(pedido).digest();
	const barras: [number, number][] = [];
	const unidade = 2.6;
	let x = 0;
	let k = 0;
	while (true) {
		const byte = semente[k % semente.length] ^ (k * 37);
		k++;
		const barra = (1 + (byte % 3)) * unidade;
		const espaco = (1 + ((byte >> 3) % 2)) * unidade;
		if (x + barra > largura) break;
		barras.push([x, barra]);
		x += barra + espaco;
	}
	return barras;
}

const CODIGO_DO_METODO: Record<MetodoDePagamento, string> = { pix: 'PIX', card: 'CARTÃO', ltc: 'LITECOIN', other: 'OUTRO' };

/** "07/12/2026 · 23:33" no fuso do bot. */
function dataEHora(ms: number, fuso: string): string {
	try {
		const p = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(
			new Date(ms),
		);
		const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
		return `${v('day')}/${v('month')}/${v('year')} · ${v('hour')}:${v('minute')}`;
	} catch {
		return new Date(ms).toISOString().slice(0, 16).replace('T', ' · ');
	}
}

/** Os 4 últimos caracteres do pedido, com o resto escondido. */
export const codigoDoPedido = (pedido: string) => `•••• ${pedido.replace(/[^\da-z]/gi, '').slice(-4).toUpperCase()}`;

export function desenharComprovante(d: DadosDoComprovante): Buffer {
	const f = lerFontes();
	const cor = rgb(d.cor);
	const neutra = NEUTRAS.has(d.cor);
	const tinta = CANHOTO_CLARO.has(d.cor) ? ESCURO : BRANCO;
	const tela = new Tela(LARGURA, ALTURA, [11, 12, 16]);
	const fundo = tintasDoFundo(cor, neutra);
	for (const t of fundo) tela.retangulo(0, 0, LARGURA, ALTURA, t);

	// O ingresso: o corpo escuro e o canhoto na cor do tema
	tela.preencher([retanguloRedondo(X0, Y0, W, H, RAIO)], { linear: [0, Y0, 0, Y0 + H], paradas: [[0, CORPO_EM_CIMA], [1, CORPO_EMBAIXO]] });
	tela.preencher([retanguloComCantos(XP, Y0, X0 + W - XP, H, [0, RAIO, RAIO, 0])], {
		linear: [0, Y0, 0, Y0 + H],
		paradas: [
			[0, misturar(cor, BRANCO, 0.1)],
			[1, misturar(cor, [0, 0, 0], 0.1)],
		],
	});
	// O recorte em cima e embaixo do picote, e os furinhos: o fundo aparecendo
	const buracos = [elipse(XP, Y0, RAIO_DO_RECORTE), elipse(XP, Y0 + H, RAIO_DO_RECORTE)];
	for (let y = Y0 + RAIO_DO_RECORTE + 16; y <= Y0 + H - RAIO_DO_RECORTE - 12; y += 17) buracos.push(elipse(XP, y, 3.4));
	for (const t of fundo) tela.preencher(buracos, t);

	desenharLoja(tela, d, f, cor);
	tela.retangulo(X_TEXTO, 168, X_FIM - X_TEXTO, 2, BRANCO, 0.07);
	desenharItens(tela, d, f, cor);
	tela.retangulo(X_TEXTO, 404, X_FIM - X_TEXTO, 2, BRANCO, 0.07);
	desenharCliente(tela, d, f, cor);
	desenharCanhoto(tela, d, f, tinta);
	return tela.jpeg(90);
}

function desenharLoja(tela: Tela, d: DadosDoComprovante, f: ReturnType<typeof lerFontes>, cor: Cor) {
	circulo(tela, X_TEXTO + 28, 108, 28, d.loja.icone, d.loja.nome, cor, f.titulo);
	const x = X_TEXTO + 72;
	const nome = encaixarTexto(f.titulo, d.loja.nome, X_FIM - x, 34, 22);
	tela.texto(f.titulo, nome.texto, x, 106, nome.tamanho, BRANCO);
	const sub = encaixarTexto(f.rotulo, d.loja.dominio ?? 'Comprovante de compra', X_FIM - x, 19, 15);
	tela.texto(f.rotulo, sub.texto, x, 136, sub.tamanho, APAGADO);
}

function desenharItens(tela: Tela, d: DadosDoComprovante, f: ReturnType<typeof lerFontes>, cor: Cor) {
	const mostrados = d.itens.length > MAX_LINHAS ? d.itens.slice(0, MAX_LINHAS - 1) : d.itens;
	const resto = d.itens.slice(mostrados.length);
	const linhas = mostrados.length + (resto.length ? 1 : 0);
	// Um item só aparece maior (o espaço é o mesmo)
	const grande = linhas === 1;
	const m = grande ? 76 : MINIATURA;
	const tNome = grande ? 30 : 24;
	const tDetalhe = grande ? 20 : 18;
	const raio = grande ? 16 : 12;
	// As linhas ficam no meio do espaço entre as duas divisórias
	const y0 = Math.round(287 - (m + (linhas - 1) * ALTURA_DA_LINHA) / 2);
	const iconeDoItem = iconePintado('pacote', misturar(cor, BRANCO, NEUTRAS.has(d.cor) ? 0 : 0.25));
	const xNome = X_TEXTO + m + (grande ? 22 : 18);
	const meio = (y: number, tamanho: number) => y + m / 2 + tamanho * 0.36;
	mostrados.forEach((item, k) => {
		const y = y0 + k * ALTURA_DA_LINHA;
		const forma = retanguloRedondo(X_TEXTO, y, m, m, raio);
		if (item.imagem) imagemNaForma(tela, item.imagem, forma, X_TEXTO, y, m, m, QUADRO);
		else {
			tela.preencher([forma], QUADRO);
			const lado = Math.round(m * 0.56);
			if (iconeDoItem) tela.imagem(iconeDoItem, X_TEXTO + (m - lado) / 2, y + (m - lado) / 2, lado, lado);
		}
		const larguraDoPreco = tela.texto(f.nome, formatarPreco(item.total, d.moeda), X_FIM, meio(y, tNome), tNome, BRANCO, { alinhar: 'direita' });
		const espaco = X_FIM - xNome - larguraDoPreco - 24;
		const nome = encaixarTexto(f.nome, item.nome, espaco, tNome, 18);
		if (item.detalhe) {
			const detalhe = encaixarTexto(f.rotulo, item.detalhe, espaco, tDetalhe, 14);
			// O nome e o detalhe juntos, centralizados na altura da miniatura
			const alturaDoBloco = nome.tamanho * 0.72 + 10 + detalhe.tamanho * 0.72;
			const topo = y + (m - alturaDoBloco) / 2;
			tela.texto(f.nome, nome.texto, xNome, topo + nome.tamanho * 0.72, nome.tamanho, BRANCO);
			tela.texto(f.rotulo, detalhe.texto, xNome, topo + alturaDoBloco, detalhe.tamanho, APAGADO);
		} else tela.texto(f.nome, nome.texto, xNome, meio(y, nome.tamanho), nome.tamanho, BRANCO);
	});
	if (resto.length) {
		const y = y0 + mostrados.length * ALTURA_DA_LINHA;
		tela.preencher([retanguloRedondo(X_TEXTO, y, m, m, raio)], QUADRO);
		const t = encaixarTexto(f.titulo, `+${resto.length}`, m - 10, 22, 14);
		tela.texto(f.titulo, t.texto, X_TEXTO + m / 2, meio(y, t.tamanho), t.tamanho, misturar(cor, BRANCO, 0.3), { alinhar: 'centro' });
		const soma = resto.reduce((n, i) => n + i.total, 0);
		tela.texto(f.nome, formatarPreco(soma, d.moeda), X_FIM, meio(y, tNome), tNome, APAGADO, { alinhar: 'direita' });
		tela.texto(f.nome, `e mais ${resto.length} ${resto.length === 1 ? 'item' : 'itens'}`, xNome, meio(y, tNome), tNome, APAGADO);
	}
}

function desenharCliente(tela: Tela, d: DadosDoComprovante, f: ReturnType<typeof lerFontes>, cor: Cor) {
	const cy = 458;
	const r = 22;
	const data = dataEHora(d.pagoEm, d.fuso);
	const larguraDaData = tela.texto(f.rotulo, data, X_FIM, cy + 7, 19, APAGADO, { alinhar: 'direita' });
	const x = X_TEXTO + 2 * r + 14;
	const espaco = X_FIM - x - larguraDaData - 24;
	tela.texto(f.rotulo, 'Comprado por', x, cy - 6, 16, APAGADO);
	if (!d.cliente) {
		tela.preencher([elipse(X_TEXTO + r, cy, r)], QUADRO);
		const icone = iconePintado('usuario', [190, 195, 206]);
		if (icone) tela.imagem(icone, X_TEXTO + r - 13, cy - 13, 26, 26);
		const t = encaixarTexto(f.nome, 'Cliente da loja', espaco, 22, 16);
		tela.texto(f.nome, t.texto, x, cy + 20, t.tamanho, BRANCO);
		return;
	}
	circulo(tela, X_TEXTO + r, cy, r, d.cliente.avatar, d.cliente.nome, cor, f.titulo);
	const nome = encaixarTexto(f.nome, d.cliente.nome, espaco, 22, 16);
	const larguraDoNome = tela.texto(f.nome, nome.texto, x, cy + 20, nome.tamanho, BRANCO);
	const usuario = d.cliente.usuario ? `@${d.cliente.usuario}` : null;
	if (usuario && nome.texto === d.cliente.nome) {
		const sobra = espaco - larguraDoNome - 10;
		const u = encaixarTexto(f.rotulo, usuario, sobra, 18, 14);
		if (sobra > 60) tela.texto(f.rotulo, u.texto, x + larguraDoNome + 10, cy + 20, u.tamanho, APAGADO);
	}
}

function desenharCanhoto(tela: Tela, d: DadosDoComprovante, f: ReturnType<typeof lerFontes>, tinta: Cor) {
	const cx = CENTRO_DO_CANHOTO;
	const larguraUtil = X0 + W - XP - 56;
	// O selo de aprovado
	tela.preencher([elipse(cx, 106, 30)], tinta, 0.14);
	const check = iconePintado('check', tinta);
	if (check) tela.imagem(check, cx - 17, 106 - 17, 34, 34);
	tela.texto(f.rotulo, 'PAGAMENTO APROVADO', cx, 170, 15, tinta, { alinhar: 'centro', alfa: 0.85, espaco: 2.2 });

	tela.texto(f.rotulo, 'TOTAL', cx, 232, 16, tinta, { alinhar: 'centro', alfa: 0.7, espaco: 4 });
	const total = d.total > 0 ? formatarPreco(d.total, d.moeda) : 'Grátis';
	const t = encaixarTexto(f.titulo, total, larguraUtil, 62, 28);
	tela.texto(f.titulo, t.texto, cx, 298, t.tamanho, tinta, { alinhar: 'centro' });

	if (d.metodo) {
		const nome = CODIGO_DO_METODO[d.metodo];
		const largura = f.rotulo.medir(nome, 16, 2) + 36;
		tela.preencher([retanguloRedondo(cx - largura / 2, 334, largura, 34, 17)], tinta, 0.14);
		tela.texto(f.rotulo, nome, cx, 357, 16, tinta, { alinhar: 'centro', alfa: 0.9, espaco: 2 });
	}

	// O código de barras e o código do pedido
	const larguraDasBarras = 236;
	const xb = cx - larguraDasBarras / 2;
	const barras = barrasDoPedido(d.pedido, larguraDasBarras);
	const fim = barras.length ? barras[barras.length - 1][0] + barras[barras.length - 1][1] : 0;
	const ajuste = (larguraDasBarras - fim) / 2;
	tela.preencher(
		barras.map(([x, w]) => [xb + ajuste + x, 404, xb + ajuste + x + w, 404, xb + ajuste + x + w, 462, xb + ajuste + x, 462]),
		tinta,
		0.82,
	);
	tela.texto(f.rotulo, `PEDIDO ${codigoDoPedido(d.pedido)}`, cx, 492, 15, tinta, { alinhar: 'centro', alfa: 0.72, espaco: 2 });
}

export const NOME_DO_COMPROVANTE = 'compra.jpg';
