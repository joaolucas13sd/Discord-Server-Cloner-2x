import fs from 'node:fs';
import path from 'node:path';
import { setImmediate as respirar } from 'node:timers/promises';
import type { NomeIcone } from '../emojis';
import { formatarPreco } from '../loja/ereemby';
import { Fonte, type Contorno } from '../util/fonte';
import { lerPngReduzido } from '../util/png';
import { Tela, elipse, encaixarTexto, misturar, retanguloRedondo, type Cor, type Pixels, type Tinta } from '../util/tela';
import { METAS, progressoDe } from './metas';

/**
 * A imagem do perfil do afiliado, desenhada do zero a cada vez com os números dele: o cabeçalho com o avatar e o cargo, os
 * seis indicadores, as oito placas e a linha de progresso.
 */

export interface DadosDaImagem {
	nome: string;
	avatar: Pixels | null;
	/** O nome do cargo; null = ainda não chegou ao primeiro. */
	cargo: string | null;
	/** A posição do cargo na lista (0 = o primeiro). Muda a cor e os enfeites em volta do avatar. */
	altura: number;
	moeda: string;
	/** Os valores em centavos. null = o site não informou: aparece um traço, e nunca um número inventado. */
	total: number;
	vendas: number;
	maior: number | null;
	rank: number | null;
	rankMes: number | null;
	totalMes: number;
}

const [W, H] = [1600, 1000];
const DOURADO: Cor = [251, 204, 72];
const CLARO: Cor = [255, 236, 170];
const ESCURO: Cor = [150, 98, 18];
const BRANCO: Cor = [255, 255, 255];
const CINZA: Cor = [158, 152, 138];
const PRETO: Cor = [0, 0, 0];
const FUNDO_DO_CARTAO: Cor = [18, 16, 11];

const raiz = (...p: string[]) => path.join(__dirname, '..', '..', ...p);
const fonte = (nome: string) => Fonte.ler(raiz('assets', 'fontes', `${nome}.woff`));

// ---------- Formas ----------

type P = readonly [number, number];
const ladoDeDentro = (c: Contorno): Contorno => {
	const r: Contorno = [];
	for (let k = c.length - 2; k >= 0; k -= 2) r.push(c[k], c[k + 1]);
	return r;
};
const anel = (x: number, y: number, r: number, espessura: number): Contorno[] => [elipse(x, y, r), ladoDeDentro(elipse(x, y, r - espessura))];
const moldura = (x: number, y: number, w: number, h: number, r: number, e: number): Contorno[] => [retanguloRedondo(x, y, w, h, r), ladoDeDentro(retanguloRedondo(x + e, y + e, w - e * 2, h - e * 2, r - e))];
/** Um pedaço de anel, de um ângulo a outro. */
function arco(x: number, y: number, r: number, espessura: number, de: number, ate: number): Contorno {
	const n = Math.max(6, Math.ceil((Math.abs(ate - de) * r) / 6));
	const ponto = (k: number, raio: number): [number, number] => {
		const a = de + ((ate - de) * k) / n;
		return [x + Math.cos(a) * raio, y + Math.sin(a) * raio];
	};
	const c: Contorno = [];
	for (let k = 0; k <= n; k++) c.push(...ponto(k, r));
	for (let k = n; k >= 0; k--) c.push(...ponto(k, r - espessura));
	return c;
}
const poligono = (x: number, y: number, pontos: readonly P[], escala = 1): Contorno => pontos.flatMap(([px, py]) => [x + px * escala, y + py * escala]);
const roda = (lados: number, r: number, giro = -Math.PI / 2): P[] => Array.from({ length: lados }, (_, k) => [Math.cos(giro + (k * 2 * Math.PI) / lados) * r, Math.sin(giro + (k * 2 * Math.PI) / lados) * r] as const);
const pontas = (n: number, r: number, dentro: number, giro = -Math.PI / 2): P[] =>
	Array.from({ length: n * 2 }, (_, k) => {
		const raio = k % 2 ? dentro : r;
		return [Math.cos(giro + (k * Math.PI) / n) * raio, Math.sin(giro + (k * Math.PI) / n) * raio] as const;
	});
const noEspelho = (pontos: readonly P[]): P[] => pontos.map(([x, y]) => [-x, y] as const).reverse();
/** Uma linha com pontas redondas. */
function traco(t: Tela, [x0, y0]: P, [x1, y1]: P, g: number, tinta: Tinta, alfa = 1) {
	const n = Math.hypot(x1 - x0, y1 - y0) || 1;
	const [nx, ny] = [(-(y1 - y0) / n) * (g / 2), ((x1 - x0) / n) * (g / 2)];
	t.preencher([[x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny]], tinta, alfa);
}
/** Uma luz que se apaga nas beiradas. */
const luz = (t: Tela, x: number, y: number, rx: number, ry: number, cor: Cor, alfa: number) => t.preencher([elipse(x, y, rx, ry)], { radial: [x, y, rx, ry], paradas: [[0, cor, alfa], [0.35, cor, alfa * 0.45], [1, cor, 0]] });
const deCimaABaixo = (y0: number, y1: number, a: Cor, b: Cor): Tinta => ({ linear: [0, y0, 0, y1], paradas: [[0, a], [1, b]] });

/** Um ícone do bot, na cor pedida. */
async function icone(t: Tela, nome: NomeIcone, x: number, y: number, lado: number, cor: Cor, alfa = 1) {
	const p = await lerPngReduzido(fs.readFileSync(raiz('emojis', `${nome}.png`)), Math.round(lado), Math.round(lado));
	if (!p) return;
	for (let i = 0; i < p.data.length; i += 4) p.data.set(cor, i);
	t.imagem(p, x, y, lado, lado, { alfa });
}

// ---------- As oito placas ----------

interface Placa {
	/** A cor de cima, a do meio e a de baixo. */
	cores: readonly [Cor, Cor, Cor];
	/** O contorno, num quadrado de -50 a 50: é só ele que aparece enquanto a placa está bloqueada. */
	forma: readonly (readonly P[])[];
	/** O desenho de dentro. */
	desenho: readonly (readonly P[])[];
}
const estrela = (r: number, y = 0): P[] => pontas(5, r, r * 0.44).map(([px, py]) => [px, py + y] as const);
const ESCUDO: P[] = [[0, -52], [16, -44], [42, -40], [42, 2], [36, 22], [22, 40], [0, 54], [-22, 40], [-36, 22], [-42, 2], [-42, -40], [-16, -44]];
const RAIO: P[] = [[8, -34], [-20, 6], [-2, 6], [-9, 34], [20, -8], [2, -8]];
const COROA: P[] = [[-46, -26], [-24, -2], [0, -44], [24, -2], [46, -26], [36, 30], [-36, 30]];
const DIAMANTE: P[] = [[-28, -36], [28, -36], [50, -8], [0, 48], [-50, -8]];
const TACA: P[] = [[-28, -48], [28, -48], [27, -20], [20, 0], [7, 12], [7, 28], [20, 34], [24, 46], [-24, 46], [-20, 34], [-7, 28], [-7, 12], [-20, 0], [-27, -20]];
const ALCA: P[] = [[27, -42], [48, -42], [47, -22], [38, -6], [20, 0], [24, -10], [33, -16], [38, -32], [27, -32]];
const ASA: P[] = [[26, 26], [30, -4], [46, -18], [74, -26], [68, -12], [70, -4], [61, 4], [62, 12], [52, 18], [51, 25], [40, 29], [36, 36]];
const PLACAS: readonly Placa[] = [
	{ cores: [[255, 196, 140], [205, 118, 58], [112, 52, 18]], forma: [roda(40, 48)], desenho: [estrela(29)] },
	{ cores: [[255, 255, 255], [178, 188, 204], [86, 96, 116]], forma: [roda(6, 52)], desenho: [[[0, -28], [26, -4], [26, 10], [0, -14], [-26, 10], [-26, -4]], [[0, 0], [26, 24], [26, 38], [0, 14], [-26, 38], [-26, 24]].map(([x, y]) => [x, y - 4] as const)] },
	{ cores: [[255, 242, 170], [250, 190, 40], [146, 88, 8]], forma: [ESCUDO], desenho: [RAIO] },
	{ cores: [[255, 214, 160], [255, 122, 44], [150, 38, 14]], forma: [pontas(8, 54, 40)], desenho: [estrela(27)] },
	{ cores: [[224, 252, 255], [76, 204, 244], [14, 86, 150]], forma: [DIAMANTE], desenho: [[[-22, -28], [-6, -28], [-16, -8], [-38, -8]], [[6, -28], [22, -28], [38, -8], [16, -8]], [[-14, -2], [14, -2], [0, 34]]] },
	{ cores: [[255, 250, 200], [255, 204, 40], [170, 96, 6]], forma: [COROA, roda(16, 8).map(([x, y]) => [x - 46, y - 30] as const), roda(16, 9).map(([x, y]) => [x, y - 48] as const), roda(16, 8).map(([x, y]) => [x + 46, y - 30] as const), [[-36, 34], [36, 34], [36, 46], [-36, 46]]], desenho: [[[0, 0], [11, 13], [0, 26], [-11, 13]], [[-24, 8], [-17, 15], [-24, 22], [-31, 15]], [[24, 8], [31, 15], [24, 22], [17, 15]]] },
	{ cores: [[240, 214, 255], [172, 96, 246], [74, 24, 140]], forma: [TACA, ALCA, noEspelho(ALCA)], desenho: [estrela(17, -25)] },
	{ cores: [[255, 246, 190], [255, 176, 32], [176, 36, 18]], forma: [ASA, noEspelho(ASA), roda(36, 36).map(([x, y]) => [x, y + 16] as const), COROA.map(([x, y]) => [x * 0.52, y * 0.5 - 32] as const)], desenho: [estrela(24, 17)] },
];

const reais = (centavos: number) => `R$ ${(centavos / 100).toLocaleString('pt-BR')}`;

async function desenharPlaca(t: Tela, k: number, x: number, y: number, aberta: boolean, proxima: boolean) {
	const { cores, forma, desenho } = PLACAS[k];
	const [clara, media, escura] = cores;
	// O pedestal: a base, a tampa e o vão no meio
	const py = y + 78;
	if (aberta) luz(t, x, y + 30, 92, 104, media, 0.34);
	t.preencher([elipse(x, py + 24, 72, 13)], PRETO, 0.6);
	t.preencher([retanguloRedondo(x - 66, py - 12, 132, 36, 17)], deCimaABaixo(py - 12, py + 24, [62, 56, 43], [22, 19, 13]));
	t.preencher([elipse(x, py - 8, 66, 20)], deCimaABaixo(py - 28, py + 12, aberta ? misturar([88, 78, 54], media, 0.25) : [70, 64, 50], [36, 32, 24]));
	t.preencher([elipse(x, py - 8, 48, 13)], aberta ? { radial: [x, py - 6, 48, 13], paradas: [[0, [255, 252, 236]], [0.45, clara], [1, media]] } : deCimaABaixo(py - 21, py + 5, [16, 14, 10], [40, 36, 27]));
	if (proxima) {
		luz(t, x, py - 6, 84, 34, DOURADO, 0.3);
		t.preencher([elipse(x, py - 8, 66, 20), ladoDeDentro(elipse(x, py - 8, 63.5, 18))], DOURADO, 0.9);
	}
	const naTela = (partes: readonly (readonly P[])[], escala: number, dx = 0, dy = 0) => partes.map((p) => poligono(x + dx, y + dy, p, escala));
	if (!aberta) {
		// Só a silhueta: o desenho de dentro e as cores são surpresa
		t.preencher(naTela(forma, 1), deCimaABaixo(y - 50, y + 50, [64, 58, 45], [31, 28, 20]));
		t.preencher([elipse(x, y, 21)], [12, 11, 8]);
		t.preencher(anel(x, y, 21, 1.6), proxima ? DOURADO : [92, 84, 66]);
		await icone(t, 'cadeado', x - 11, y - 12, 22, proxima ? DOURADO : [205, 198, 180]);
		return;
	}
	// Um raio de luz sobe do pedestal
	t.preencher([[x - 40, py - 10, x + 40, py - 10, x + 66, y - 78, x - 66, y - 78]], { linear: [0, py, 0, y - 78], paradas: [[0, clara, 0.34], [1, media, 0]] });
	luz(t, x, y, 84, 84, clara, 0.4);
	t.preencher(naTela(forma, 1.04, 0, 5), PRETO, 0.55);
	t.preencher(naTela(forma, 1.04), deCimaABaixo(y - 52, y + 52, clara, escura));
	t.preencher(naTela(forma, 0.88), deCimaABaixo(y - 44, y + 44, misturar(escura, media, 0.35), media));
	t.preencher(naTela(desenho, 1, 0, 3), escura, 0.8);
	t.preencher(naTela(desenho, 1), deCimaABaixo(y - 34, y + 34, BRANCO, clara));
	for (const [dx, dy, r] of [[-42, -46, 9], [48, -28, 6]] as const) t.preencher([poligono(x + dx, y + dy, pontas(4, r, r * 0.22))], BRANCO, 0.95);
}

// ---------- O cabeçalho ----------

/** Os tons do anel, do primeiro cargo ao mais alto. */
const TONS: readonly (readonly [Cor, Cor])[] = [
	[[232, 160, 104], [120, 62, 26]],
	[[232, 238, 248], [112, 122, 142]],
	[[255, 226, 110], [170, 108, 10]],
	[[176, 246, 232], [36, 132, 126]],
	[[168, 226, 255], [34, 108, 196]],
	[[226, 180, 255], [112, 46, 196]],
	[[255, 214, 120], [204, 40, 30]],
];
const tomDe = (altura: number) => TONS[Math.min(Math.max(altura, 0), TONS.length - 1)];

/** Sempre os mesmos pontos: a imagem só muda quando os números mudam. */
function sorte(semente: number): () => number {
	let s = semente;
	return () => ((s = (s * 48271) % 2147483647) % 10000) / 10000;
}

function fundo(t: Tela) {
	t.retangulo(0, 0, W, 330, { linear: [0, 0, W, 330], paradas: [[0, [70, 50, 8]], [0.5, [112, 80, 12]], [1, [58, 40, 6]]] });
	t.retangulo(0, 330, W, H - 330, deCimaABaixo(330, H, [12, 10, 7], [5, 4, 3]));
	// A malha de hexágonos, mais forte perto do avatar
	const r = 34;
	for (let l = 0; l < 7; l++) {
		for (let c = 0; c < 29; c++) {
			const [x, y] = [c * r * Math.sqrt(3) + (l % 2 ? (r * Math.sqrt(3)) / 2 : 0), l * r * 1.5 + 8];
			const perto = Math.max(0, 1 - Math.abs(x - W / 2) / 900);
			t.preencher([poligono(x, y, roda(6, r - 2)), ladoDeDentro(poligono(x, y, roda(6, r - 3.4)))], CLARO, 0.05 + perto * 0.08);
			if ((c * 7 + l * 13) % 17 === 0) t.preencher([poligono(x, y, roda(6, r - 5))], DOURADO, 0.05);
		}
	}
	// Feixes de luz que descem dos lados
	for (const [x0, x1, larga] of [[180, 560, 90], [420, 700, 40], [1420, 1040, 90], [1180, 900, 40]] as const) t.preencher([[x0, 0, x0 + larga, 0, x1 + larga, 330, x1, 330]], { linear: [0, 0, 0, 330], paradas: [[0, CLARO, 0.2], [1, DOURADO, 0]] });
	luz(t, W / 2, 300, 620, 300, [255, 190, 50], 0.42);
	t.retangulo(0, 200, W, 130, { linear: [0, 200, 0, 330], paradas: [[0, [12, 10, 7], 0], [1, [12, 10, 7], 0.72]] });
	t.retangulo(0, 328, W, 3, { linear: [0, 0, W, 0], paradas: [[0, DOURADO, 0], [0.5, CLARO, 1], [1, DOURADO, 0]] });
	// Linhas de circuito, que saem do avatar para os lados
	for (const lado of [-1, 1]) {
		const em = (dx: number) => W / 2 + lado * dx;
		for (const [y, a, b, sobe] of [[262, 170, 420, -34], [292, 178, 560, 0], [230, 150, 300, -46]] as const) {
			traco(t, [em(a), y], [em(b), y], 2, DOURADO, 0.5);
			traco(t, [em(b), y], [em(b + Math.abs(sobe)), y + sobe], 2, DOURADO, 0.5);
			t.preencher([elipse(em(b + Math.abs(sobe)), y + sobe, 5)], CLARO, 0.9);
			luz(t, em(b + Math.abs(sobe)), y + sobe, 18, 18, DOURADO, 0.6);
		}
	}
	const n = sorte(20270);
	for (let k = 0; k < 70; k++) {
		const [x, y, g] = [n() * W, n() * 560, 1 + n() * 2.4];
		if (k % 6 === 0) luz(t, x, y, g * 7, g * 7, DOURADO, 0.4);
		t.preencher([elipse(x, y, g)], CLARO, 0.25 + n() * 0.6);
	}
}

function avatarComAnel(t: Tela, d: DadosDaImagem, letra: Fonte) {
	const [x, y, r] = [W / 2, 268, 112];
	const [claro, fundo] = tomDe(d.altura);
	luz(t, x, y, 230, 230, claro, 0.5);
	// As asas crescem com o cargo: uma pena a mais de cada lado a cada degrau
	const penas = d.cargo === null ? 0 : Math.min(d.altura + 1, 5);
	for (let k = 0; k < penas; k++) {
		const a = 0.32 - k * 0.2;
		const [de, ate] = [r + 26, r + 92 - k * 6];
		for (const lado of [-1, 1]) {
			const em = (raio: number, giro: number): P => [x + lado * Math.cos(giro) * raio, y + Math.sin(giro) * raio];
			const pena = [em(de, a + 0.09), em(ate, a - 0.1), em(ate - 16, a - 0.17), em(de, a - 0.07)];
			t.preencher([(lado > 0 ? pena : [...pena].reverse()).flatMap(([px, py]) => [px, py])], { radial: [x, y, ate, ate], paradas: [[0.55, fundo], [1, claro]] });
		}
	}
	// Os anéis: o de tecnologia, em pedaços, e o de metal
	for (let k = 0; k < 24; k++) t.preencher([arco(x, y, r + 24, k % 3 ? 3 : 7, (k * Math.PI) / 12 + 0.03, (k * Math.PI) / 12 + 0.2)], k % 3 ? DOURADO : CLARO, k % 3 ? 0.55 : 0.95);
	t.preencher([elipse(x, y, r + 14)], [14, 12, 8]);
	t.preencher([elipse(x, y, r + 11)], { linear: [x - r, y - r, x + r, y + r], paradas: [[0, claro], [0.45, fundo], [0.6, claro], [1, fundo]] });
	t.preencher([elipse(x, y, r + 3)], [14, 12, 8]);
	if (d.avatar) {
		const camada = new Tela(r * 2, r * 2, [30, 26, 18]);
		camada.imagem(d.avatar, 0, 0, r * 2, r * 2);
		t.preencher([elipse(x, y, r)], { camada, x: x - r, y: y - r });
	} else {
		t.preencher([elipse(x, y, r)], deCimaABaixo(y - r, y + r, [74, 60, 30], [28, 22, 10]));
		t.texto(letra, [...d.nome][0]?.toUpperCase() ?? '?', x, y + 42, 120, DOURADO, { alinhar: 'centro' });
	}
	// O reflexo de vidro
	t.preencher([arco(x, y, r - 5, 5, -2.5, -1.35)], BRANCO, 0.35);
	// A coroa, a partir do terceiro cargo; antes, uma joia
	const topo = y - r - 16;
	luz(t, x, topo, 54, 40, claro, 0.8);
	if (penas >= 3) {
		t.preencher([poligono(x, topo - 6, COROA, 0.66)], fundo);
		t.preencher([poligono(x, topo - 8, COROA, 0.58)], deCimaABaixo(topo - 34, topo + 12, CLARO, claro));
		for (const [dx, dy] of [[-27, -24], [0, -35], [27, -24]] as const) t.preencher([elipse(x + dx, topo + dy, 5)], BRANCO);
	} else {
		t.preencher([poligono(x, topo + 4, roda(4, 19))], fundo);
		t.preencher([poligono(x, topo + 4, roda(4, 14))], deCimaABaixo(topo - 12, topo + 18, BRANCO, claro));
	}
}

/** O nome e o cargo podem ter letras que a fonte não desenha (um emoji viraria um buraco). */
const desenhavel = (f: Fonte, texto: string) => [...texto.normalize('NFC')].filter((c) => c === ' ' || f.letrasQueTem(c)).join('').replace(/\s+/g, ' ').trim();

// ---------- Os indicadores ----------

type Indicador = readonly [icone: NomeIcone, nome: string, valor: string];
async function cartaoDeIndicadores(t: Tela, x: number, itens: readonly Indicador[], cor: Tinta, corDoIcone: Cor, forte: Fonte, leve: Fonte) {
	const [y, w, h] = [432, 640, 128];
	t.preencher([retanguloRedondo(x - 3, y - 3, w + 6, h + 6, 25)], DOURADO, 0.1);
	t.preencher([retanguloRedondo(x, y, w, h, 22)], deCimaABaixo(y, y + h, [30, 26, 17], FUNDO_DO_CARTAO));
	t.preencher(moldura(x, y, w, h, 22, 1.6), { linear: [x, y, x + w, y + h], paradas: [[0, DOURADO, 0.9], [0.4, ESCURO, 0.5], [1, DOURADO, 0.7]] });
	const coluna = w / itens.length;
	for (const [k, [nome, rotulo, valor]] of itens.entries()) {
		const meio = x + coluna * (k + 0.5);
		if (k) t.retangulo(Math.round(x + coluna * k), y + 30, 1, h - 60, DOURADO, 0.35);
		const r = encaixarTexto(leve, rotulo, coluna - 62, 23, 15);
		const largura = leve.medir(r.texto, r.tamanho) + 32;
		await icone(t, nome, meio - largura / 2, y + 27, 24, corDoIcone);
		t.texto(leve, r.texto, meio - largura / 2 + 32, y + 47, r.tamanho, CINZA);
		const v = encaixarTexto(forte, valor, coluna - 28, 46, 20);
		t.texto(forte, v.texto, meio, y + 100, v.tamanho, cor, { alinhar: 'centro' });
	}
}

// ---------- Tudo junto ----------

export async function desenharPerfil(d: DadosDaImagem): Promise<Buffer> {
	const [forte, leve, media] = [fonte('nome'), fonte('jakarta-500'), fonte('jakarta-700')];
	const t = new Tela(W, H, [8, 7, 5]);
	fundo(t);
	// Entre uma parte e outra, o bot atende o resto
	await respirar();
	avatarComAnel(t, d, forte);
	await respirar();

	const [cartao, vao] = [640, 26];
	const dinheiro = (v: number | null) => (v === null ? '—' : formatarPreco(v, d.moeda).replace(/\u00a0/g, ' '));
	const posicao = (n: number | null) => (n === null ? '—' : `#${n.toLocaleString('pt-BR')}`);
	await cartaoDeIndicadores(t, vao, [['dinheiro', 'Total', dinheiro(d.total)], ['carrinho', 'Vendas', d.vendas.toLocaleString('pt-BR')], ['moedas', 'Maior Transação', dinheiro(d.maior)]], BRANCO, DOURADO, forte, leve);
	await cartaoDeIndicadores(t, W - vao - cartao, [['coroa', 'Rank', posicao(d.rank)], ['calendario', 'Rank Mensal', posicao(d.rankMes)], ['grafico', 'Total Mensal', dinheiro(d.totalMes)]], deCimaABaixo(495, 535, CLARO, DOURADO), DOURADO, forte, leve);

	const nome = encaixarTexto(forte, desenhavel(forte, d.nome) || 'Afiliado', 250, 64, 26);
	luz(t, W / 2, 470, 150, 50, DOURADO, 0.18);
	t.texto(forte, nome.texto, W / 2 + 1, 483, nome.tamanho, PRETO, { alinhar: 'centro', alfa: 0.7 });
	t.texto(forte, nome.texto, W / 2, 480, nome.tamanho, deCimaABaixo(480 - nome.tamanho * 0.7, 484, CLARO, DOURADO), { alinhar: 'centro' });
	const [claro, tomEscuro] = tomDe(d.altura);
	const cargo = encaixarTexto(media, (d.cargo && desenhavel(media, d.cargo)) || 'Afiliado', 200, 23, 14);
	const larguraDoCargo = media.medir(cargo.texto, cargo.tamanho) + 58;
	const xDoCargo = W / 2 - larguraDoCargo / 2;
	t.preencher([retanguloRedondo(xDoCargo, 508, larguraDoCargo, 42, 21)], misturar(tomEscuro, PRETO, 0.72));
	t.preencher(moldura(xDoCargo, 508, larguraDoCargo, 42, 21, 1.6), claro, 0.8);
	t.preencher([poligono(xDoCargo + 24, 529, roda(4, 9))], claro);
	t.texto(media, cargo.texto, xDoCargo + 41, 537, cargo.tamanho, claro);

	// As recompensas
	const [x, y, w, h] = [vao, 588, W - vao * 2, 386];
	const p = progressoDe(d.total);
	t.preencher([retanguloRedondo(x, y, w, h, 26)], deCimaABaixo(y, y + h, [27, 23, 15], [12, 10, 7]));
	luz(t, W / 2, y + 20, 700, 90, DOURADO, 0.07);
	t.preencher(moldura(x, y, w, h, 26, 1.6), { linear: [x, y, x + w, y + h], paradas: [[0, DOURADO, 0.9], [0.5, ESCURO, 0.45], [1, DOURADO, 0.8]] });
	await icone(t, 'trofeu', x + 32, y + 24, 34, DOURADO);
	t.texto(forte, 'RECOMPENSAS', x + 78, y + 53, 38, BRANCO, { espaco: 1 });
	const resto = `/${METAS.length} desbloqueadas`;
	const larguraDoResto = leve.medir(resto, 23);
	t.texto(leve, resto, x + w - 32, y + 51, 23, CINZA, { alinhar: 'direita' });
	t.texto(forte, String(p.feitas), x + w - 34 - larguraDoResto, y + 51, 32, DOURADO, { alinhar: 'direita' });

	const passo = (w - 40) / METAS.length;
	const centro = (k: number) => x + 20 + passo * (k + 0.5);
	for (const [k, meta] of METAS.entries()) {
		const aberta = k < p.feitas;
		const proxima = k === p.feitas;
		t.texto(media, reais(meta), centro(k), y + 100, 22, aberta ? BRANCO : proxima ? DOURADO : [112, 105, 90], { alinhar: 'centro' });
		await desenharPlaca(t, k, centro(k), y + 172, aberta, proxima);
	}
	await respirar();

	// A linha: começa vazia na borda, e cada placa é um ponto dela
	const yl = y + 304;
	const [inicio, fim] = [x + 34, centro(METAS.length - 1)];
	const onde = (n: number) => (n <= 0 ? inicio : n >= METAS.length ? fim : n < 1 ? inicio + (centro(0) - inicio) * n : centro(Math.floor(n) - 1) + passo * (n % 1));
	t.preencher([retanguloRedondo(inicio, yl - 6, fim - inicio, 12, 6)], [44, 39, 28]);
	const ate = onde(p.linha);
	if (ate - inicio > 1) {
		luz(t, (inicio + ate) / 2, yl, (ate - inicio) / 2 + 30, 26, DOURADO, 0.4);
		t.preencher([retanguloRedondo(inicio, yl - 6, Math.max(12, ate - inicio), 12, 6)], { linear: [inicio, 0, ate, 0], paradas: [[0, ESCURO], [0.7, DOURADO], [1, CLARO]] });
		t.preencher([retanguloRedondo(inicio + 3, yl - 4, Math.max(6, ate - inicio - 6), 3, 1.5)], BRANCO, 0.45);
	}
	for (let k = 0; k < METAS.length; k++) {
		const aberta = k < p.feitas;
		if (aberta) luz(t, centro(k), yl, 30, 30, DOURADO, 0.7);
		t.preencher([elipse(centro(k), yl, 14)], aberta ? CLARO : [20, 17, 12]);
		t.preencher(anel(centro(k), yl, 14, 3), aberta || k === p.feitas ? DOURADO : [84, 76, 58]);
		if (aberta) t.preencher([elipse(centro(k), yl, 7)], ESCURO);
	}
	if (p.proxima !== null && ate - inicio > 1) {
		luz(t, ate, yl, 34, 34, CLARO, 0.9);
		t.preencher([elipse(ate, yl, 7)], BRANCO);
	}
	const texto = p.proxima === null ? 'Todas as recompensas desbloqueadas!' : `${p.porcento}% para desbloquear a próxima recompensa!`;
	const valores = p.proxima === null ? '' : `${dinheiro(d.total)} de ${dinheiro(p.proxima)}`;
	t.texto(forte, texto, x + 34, y + 358, 30, deCimaABaixo(y + 335, y + 360, CLARO, DOURADO));
	if (valores) t.texto(leve, valores, x + w - 34, y + 357, 22, CINZA, { alinhar: 'direita' });
	return t.png();
}
