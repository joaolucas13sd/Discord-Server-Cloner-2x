import fs from 'node:fs';
import path from 'node:path';
import { setImmediate as respirar } from 'node:timers/promises';
import type { NomeIcone } from '../emojis';
import { formatarPreco } from '../loja/ereemby';
import { Fonte, type Contorno } from './fonte';
import { lerPngReduzido } from './png';
import type { Progresso } from './progresso';
import { Tela, elipse, encaixarTexto, misturar, retanguloRedondo, type Cor, type Pixels, type Tinta } from './tela';

/**
 * O desenho dos perfis em imagem, o do afiliado e o do cliente: a faixa do alto, o avatar com o nome e o cargo, os seis
 * indicadores e o cartão com a linha de progresso. O que cada um tem dentro do cartão (placas ou emblemas) fica no módulo dele.
 */

export const [W, H] = [1600, 1096];
export const BRANCO: Cor = [255, 255, 255];
export const CINZA: Cor = [161, 161, 170];
export const APAGADO: Cor = [113, 113, 122];
export const PRETO: Cor = [0, 0, 0];
export const DOURADO: Cor = [250, 204, 21];
const CARTAO: Cor = [10, 10, 11];
const BORDA: Cor = [30, 30, 33];
const ROSA: Cor = [232, 121, 249];
const CLARO: Cor = [255, 240, 170];

const raiz = (...p: string[]) => path.join(__dirname, '..', '..', ...p);
export const fonte = (nome: string) => Fonte.ler(raiz('assets', 'fontes', `${nome}.woff`));

// ---------- Formas ----------

const ladoDeDentro = (c: Contorno): Contorno => {
	const r: Contorno = [];
	for (let k = c.length - 2; k >= 0; k -= 2) r.push(c[k], c[k + 1]);
	return r;
};
const anel = (x: number, y: number, r: number, espessura: number): Contorno[] => [elipse(x, y, r), ladoDeDentro(elipse(x, y, r - espessura))];
/** Uma luz que se apaga nas beiradas. */
export const luz = (t: Tela, x: number, y: number, rx: number, ry: number, cor: Cor, alfa: number) => t.preencher([elipse(x, y, rx, ry)], { radial: [x, y, rx, ry], paradas: [[0, cor, alfa], [0.35, cor, alfa * 0.45], [1, cor, 0]] });
const deCimaABaixo = (y0: number, y1: number, a: Cor, b: Cor): Tinta => ({ linear: [0, y0, 0, y1], paradas: [[0, a], [1, b]] });
/** Uma estrela de quatro pontas finas. */
export const brilho4 = (x: number, y: number, r: number): Contorno => Array.from({ length: 8 }, (_, k) => [x + Math.cos((k * Math.PI) / 4) * (k % 2 ? r * 0.2 : r), y + Math.sin((k * Math.PI) / 4) * (k % 2 ? r * 0.2 : r)]).flat();
function cartao(t: Tela, x: number, y: number, w: number, h: number) {
	t.preencher([retanguloRedondo(x, y, w, h, 24)], BORDA);
	t.preencher([retanguloRedondo(x + 1.5, y + 1.5, w - 3, h - 3, 22.5)], CARTAO);
}

/** As peças em 3D já vêm prontas de assets/, sem nenhum dado dentro, e entram no tamanho em que foram feitas. */
export async function peca(t: Tela, nome: string, x: number, y: number, alfa = 1) {
	const p = await lerPngReduzido(fs.readFileSync(raiz('assets', `${nome}.png`)), W, H);
	if (!p) throw new Error(`não li a peça ${nome} da imagem`);
	t.imagem(p, x, y, p.width, p.height, { alfa });
}
/** As peças de pé num pedestal têm 184 × 284. */
export const LARGURA_DA_PECA = 184;
/** Um ícone do bot, na cor pedida. */
async function icone(t: Tela, nome: NomeIcone, x: number, y: number, lado: number, cor: Cor, alfa = 1) {
	const p = await lerPngReduzido(fs.readFileSync(raiz('emojis', `${nome}.png`)), Math.round(lado), Math.round(lado));
	if (!p) return;
	for (let i = 0; i < p.data.length; i += 4) p.data.set(cor, i);
	t.imagem(p, x, y, lado, lado, { alfa });
}
/** O cadeado do que ainda não abriu. */
export async function trancar(t: Tela, x: number, y: number, proxima: boolean) {
	t.preencher([elipse(x, y, 21)], [20, 20, 23], 0.96);
	t.preencher(anel(x, y, 21, 1.5), proxima ? DOURADO : [72, 72, 80]);
	await icone(t, 'cadeado', x - 11, y - 11.5, 22, proxima ? DOURADO : [228, 228, 231]);
}

/** O nome e o cargo podem ter letras que a fonte não desenha (um emoji viraria um buraco). */
export const desenhavel = (f: Fonte, texto: string) => [...texto.normalize('NFC')].filter((c) => c === ' ' || f.letrasQueTem(c)).join('').replace(/\s+/g, ' ').trim();
/** Sem a informação aparece um traço, e nunca um número inventado. */
export const dinheiro = (v: number | null, moeda: string) => (v === null ? '—' : formatarPreco(v, moeda).replace(/\u00a0/g, ' '));
export const posicao = (n: number | null) => (n === null ? '—' : `#${n.toLocaleString('pt-BR')}`);

// ---------- O alto da imagem ----------

const ALTURA_DA_FAIXA = 314;

/** Sempre os mesmos pontos: a imagem só muda quando os números mudam. */
function sorte(semente: number): () => number {
	let s = semente;
	return () => ((s = (s * 48271) % 2147483647) % 10000) / 10000;
}

function fundo(t: Tela, tom: Cor) {
	t.retangulo(0, 0, W, ALTURA_DA_FAIXA, { linear: [200, 0, 1400, 700], paradas: [[0, misturar(PRETO, tom, 0.3)], [1, misturar(PRETO, tom, 0.2)]] });
	const n = sorte(20270);
	for (let k = 0; k < 34; k++) {
		const [x, y, g] = [n() * W, n() * (k < 24 ? 300 : H), 1 + n() * 1.6];
		luz(t, x, y, g * 7, g * 7, tom, 0.3);
		t.preencher([elipse(x, y, g)], misturar(tom, BRANCO, 0.4), 0.35 + n() * 0.45);
	}
}

type Forma = 'redondo' | 'quadrado';
/** O avatar limpo, só com um aro fino na cor do cargo: num círculo ou num quadrado de cantos redondos. */
function desenharAvatar(t: Tela, avatar: Pixels | null, nome: string, forma: Forma, tom: Cor, letra: Fonte) {
	const [x, y, r] = [W / 2, 318, 108];
	const contorno = (lado: number, canto: number) => (forma === 'redondo' ? elipse(x, y, lado) : retanguloRedondo(x - lado, y - lado, lado * 2, lado * 2, canto));
	luz(t, x, y, 176, 176, tom, 0.4);
	t.preencher([contorno(r + 10, 50)], PRETO);
	t.preencher([contorno(r + 5, 45), ladoDeDentro(contorno(r + 1, 41))], tom);
	if (avatar) {
		const camada = new Tela(r * 2, r * 2, [24, 24, 30]);
		camada.imagem(avatar, 0, 0, r * 2, r * 2);
		t.preencher([contorno(r - 2, 38)], { camada, x: x - r, y: y - r });
	} else {
		t.preencher([contorno(r - 2, 38)], [28, 28, 34]);
		t.texto(letra, [...nome][0]?.toUpperCase() ?? '?', x, y + 38, 104, BRANCO, { alinhar: 'centro' });
	}
}

type Indicador = readonly [icone: NomeIcone, nome: string, valor: string];
async function indicadores(t: Tela, x: number, itens: readonly Indicador[], corDoIcone: Cor, cor: Cor, forte: Fonte, leve: Fonte) {
	const [y, w, h] = [423, 653, 122];
	cartao(t, x, y, w, h);
	const coluna = w / itens.length;
	for (const [k, [nome, rotulo, valor]] of itens.entries()) {
		const meio = x + coluna * (k + 0.5);
		if (k) t.retangulo(Math.round(x + coluna * k), y + 34, 1, h - 68, { linear: [0, y + 34, 0, y + h - 34], paradas: [[0, CINZA, 0], [0.5, CINZA, 0.55], [1, CINZA, 0]] });
		const r = encaixarTexto(leve, rotulo, coluna - 54, 19.5, 14);
		const largura = leve.medir(r.texto, r.tamanho) + 30;
		await icone(t, nome, meio - largura / 2, y + 24, 22, corDoIcone);
		t.texto(leve, r.texto, meio - largura / 2 + 30, y + 42, r.tamanho, CINZA);
		const v = encaixarTexto(forte, valor, coluna - 26, 38, 18);
		t.texto(forte, v.texto, meio, y + 93, v.tamanho, cor, { alinhar: 'centro' });
	}
}

export interface Cabecalho {
	nome: string;
	/** Como a pessoa aparece quando o nome não tem nenhuma letra que a fonte desenhe, e quando ainda não tem cargo. */
	semNome: string;
	avatar: Pixels | null;
	forma: Forma;
	cargo: string | null;
	/** A peça ao lado do cargo, e onde ela começa em relação ao texto. */
	enfeite: { peca: string; dx: number; y: number } | null;
	/** A cor do cargo. */
	tom: Cor;
	/** A cor da faixa do alto; sem isto, a do cargo. */
	faixa?: Cor;
	esquerda: readonly Indicador[];
	direita: readonly Indicador[];
}

/** A faixa, o avatar, o nome, o cargo e os seis indicadores. O resto da imagem entra por cima. */
export async function comecarPerfil(c: Cabecalho): Promise<Tela> {
	const [forte, leve, media] = [fonte('oswald-600'), fonte('figtree-500'), fonte('figtree-600')];
	const t = new Tela(W, H, PRETO);
	fundo(t, c.faixa ?? c.tom);
	// Entre uma parte e outra, o bot atende o resto
	await respirar();
	desenharAvatar(t, c.avatar, c.nome, c.forma, c.tom, forte);
	await respirar();
	await indicadores(t, 26, c.esquerda, CINZA, BRANCO, forte, leve);
	await indicadores(t, 921, c.direita, ROSA, ROSA, forte, leve);

	const nome = encaixarTexto(forte, desenhavel(forte, c.nome) || c.semNome, 226, 50, 22);
	t.texto(forte, nome.texto, W / 2, 492, nome.tamanho, deCimaABaixo(492 - nome.tamanho * 0.85, 494, misturar(c.tom, BRANCO, 0.45), c.tom), { alinhar: 'centro' });
	const cargo = encaixarTexto(media, (c.cargo && desenhavel(media, c.cargo)) || c.semNome, 184, 20, 13);
	const largura = media.medir(cargo.texto, cargo.tamanho);
	const inicio = W / 2 - (largura + (c.enfeite ? 40 : 0)) / 2;
	if (c.enfeite) await peca(t, c.enfeite.peca, inicio + c.enfeite.dx, c.enfeite.y);
	t.texto(media, cargo.texto, inicio + (c.enfeite ? 40 : 0), 535, cargo.tamanho, c.tom);
	return t;
}

// ---------- O cartão da progressão ----------

/** O cartão grande de baixo. */
const [CX, CY, CW, CH] = [26, 576, W - 52, 494];
/** Onde o cartão começa: as peças ficam 114 abaixo disto, e o que está escrito em cima de cada uma, 98. */
export const ALTO_DO_CARTAO = CY;
/** O meio da coluna `k`, de `quantas`. */
export const centroDa = (k: number, quantas: number) => CX + 14 + ((CW - 28) / quantas) * (k + 0.5);

export async function cartaoDaProgressao(t: Tela, o: { icone: NomeIcone; titulo: string; feitas: number; de: number; palavra: string }) {
	const [forte, leve] = [fonte('oswald-600'), fonte('figtree-500')];
	cartao(t, CX, CY, CW, CH);
	await icone(t, o.icone, CX + 32, CY + 27, 28, BRANCO);
	t.texto(forte, o.titulo, CX + 70, CY + 50, 25, BRANCO, { espaco: 0.3 });
	const resto = `/${o.de} ${o.palavra}`;
	t.texto(leve, resto, CX + CW - 32, CY + 50, 19.5, CINZA, { alinhar: 'direita' });
	t.texto(forte, String(o.feitas), CX + CW - 33 - leve.medir(resto, 19.5), CY + 50, 24, ROSA, { alinhar: 'direita' });
}

/** A linha que liga as peças: começa vazia na borda, e cada peça é um ponto dela. `desde` = quantas ficaram para trás, fora da imagem. */
export async function linhaDaProgressao(t: Tela, p: Progresso, o: { quantas: number; desde?: number; frase: string; direita: string | null }) {
	const [leve, media] = [fonte('figtree-500'), fonte('figtree-600')];
	const { quantas, desde = 0 } = o;
	const feitas = p.feitas - desde;
	const passo = (CW - 28) / quantas;
	const centro = (k: number) => centroDa(k, quantas);
	const yl = CY + 422;
	const [inicio, fim] = [CX + 34, CX + CW - 34];
	const onde = (n: number) => (n <= 0 ? inicio : n >= quantas ? fim : n < 1 ? inicio + (centro(0) - inicio) * n : centro(Math.floor(n) - 1) + passo * (n % 1));
	t.preencher([retanguloRedondo(inicio, yl - 4, fim - inicio, 8, 4)], [36, 36, 41]);
	const ate = onde(p.linha - desde);
	if (ate - inicio > 1) {
		luz(t, (inicio + ate) / 2, yl, (ate - inicio) / 2 + 26, 22, DOURADO, 0.4);
		t.preencher([retanguloRedondo(inicio, yl - 4, Math.max(8, ate - inicio), 8, 4)], { linear: [inicio, 0, ate, 0], paradas: [[0, [180, 120, 10]], [0.6, DOURADO], [1, CLARO]] });
	}
	for (let k = 0; k < quantas; k++) {
		const aberta = k < feitas;
		if (aberta) luz(t, centro(k), yl, 26, 26, DOURADO, 0.7);
		t.preencher([elipse(centro(k), yl, 11)], aberta ? DOURADO : CARTAO);
		t.preencher(anel(centro(k), yl, 11, 2.5), aberta ? CLARO : k === feitas ? DOURADO : [63, 63, 70]);
		if (aberta) await icone(t, 'check', centro(k) - 7, yl - 7, 14, [40, 26, 0]);
	}
	if (p.proxima !== null && ate - inicio > 1) {
		luz(t, ate, yl, 26, 26, CLARO, 0.9);
		t.preencher([elipse(ate, yl, 5.5)], BRANCO);
	}
	t.texto(media, o.frase, inicio, CY + 467, 20, DOURADO);
	if (o.direita) t.texto(leve, o.direita, fim, CY + 467, 19, CINZA, { alinhar: 'direita' });
}
