import type { Contorno } from '../util/fonte';
import { lerPngReduzido } from '../util/png';
import { Tela, encaixarTexto, misturar, retanguloRedondo, type Cor, type Pixels, type Tinta } from '../util/tela';
import type { ResumoDoPerfil, VisaoDoBrawl } from './brawl';
import { baixarImagem, lerPixels } from './cor-da-capa';
import type { DadosDoBrawler, ItemDoVestiario } from './descricao';
import {
	BRANCO,
	cor,
	hexagono,
	inverter,
	moldura,
	quebrarLinhas,
	textoComContorno,
	type Estilo,
	type Fontes,
	type Grade,
	type Layout,
	type PaginaDoBanner,
	type PedidoDeBanner,
	type Tema,
} from './vestiario-comum';

/**
 * As imagens dos botões Brawlers e Classes das contas de Brawl Stars: o perfil do jogador (da API
 * do jogo, veja brawl.ts) com todos os brawlers numa imagem só, 11 por linha. No topo, o ícone, o
 * nome, a tag e o clube do jogador, as barras de troféus e de brawlers e os números da conta.
 *
 * - Brawlers: o fundo verde; cada cartão na cor do nível do brawler, com o nível no canto e, à
 *   direita, as estelares (em cima) e os acessórios (embaixo). Os que o nível ainda não libera
 *   (acessórios no 7, estelares no 9) aparecem com o cadeado.
 * - Classes: o fundo azul; cada cartão na cor da faixa de troféus (madeira, bronze, prata, ouro e,
 *   a cada 1000 troféus, o prestígio, com o número no selo).
 *
 * Os brawlers que a conta ainda não tem saem em cinza, com o cadeado, depois dos outros.
 */

const COLUNAS = 11;
const CARTAO = 164;
const ALTURA = 72;
/** Com o espaço, cada linha de cartões começa num múltiplo de 8 (o JPG é feito de faixa em faixa). */
const ESPACO = 8;
const MARGEM = 18;
const TOPO = 200;
/** 11 colunas na largura de uma tela cheia (1920). */
const LARGURA = MARGEM * 2 + COLUNAS * CARTAO + (COLUNAS - 1) * ESPACO;
/** Largura do retrato no cartão (o resto é do selo). */
const RETRATO = 100;
const ICONE = 128;
const PRETO: Cor = [0, 0, 0];
/** O fundo das casas de estelares e acessórios que a conta não tem. */
const CASA_VAZIA = cor('#1f2741');
const CINZA_DO_CADEADO = cor('#bbbec5');

interface Paleta {
	/** O fundo: em cima, no meio e embaixo. */
	fundo: readonly [Cor, Cor, Cor];
	/** O brilho no meio da imagem. */
	brilho: Cor;
	/** O contorno dos textos e das formas, e o fundo das caixas do topo. */
	contorno: Cor;
	/** A borda dos cartões. */
	borda: Cor;
	/** O fundo dos cartões dos brawlers que a conta não tem. */
	bloqueado: Cor;
	/** O ícone do jogador quando não dá para baixar o dele. */
	destaque: Cor;
}

const VERDE: Paleta = {
	fundo: [cor('#14cf75'), cor('#05a65a'), cor('#016f39')],
	brilho: cor('#74facf'),
	contorno: cor('#03180d'),
	borda: cor('#014f29'),
	bloqueado: cor('#8ff2c7'),
	destaque: cor('#0d8f4f'),
};

const AZUL: Paleta = {
	fundo: [cor('#bdd3ea'), cor('#a8c1df'), cor('#91abcf')],
	brilho: cor('#eef6fb'),
	contorno: cor('#0c1322'),
	borda: cor('#4e5a6b'),
	bloqueado: cor('#e8f1f7'),
	destaque: cor('#3c5a8a'),
};

// ---------- As cores dos cartões ----------

/** A cor do cartão pelo nível do brawler (como a tela de brawlers do jogo). */
export function corDoNivel(nivel: number): Cor {
	if (nivel >= 11) return cor('#ca1645');
	if (nivel === 10) return cor('#fff500');
	if (nivel === 9) return cor('#60f05f');
	if (nivel >= 7) return cor('#3bdcfc');
	if (nivel >= 5) return cor('#6072cc');
	return cor('#cbdffb');
}

export type Classe = 'prestigio' | 'ouro' | 'prata' | 'bronze' | 'madeira';

/** A faixa de troféus do brawler: o prestígio (a cada 1000 troféus) e, antes dele, ouro (750), prata (500), bronze (250) e madeira. */
export function classeDoBrawler(b: Pick<DadosDoBrawler, 'trofeus' | 'prestigio'>): Classe {
	if (b.prestigio > 0) return 'prestigio';
	if (b.trofeus >= 750) return 'ouro';
	if (b.trofeus >= 500) return 'prata';
	if (b.trofeus >= 250) return 'bronze';
	return 'madeira';
}

/** O cartão e a gema de cada faixa (as cores da tela do jogo). */
const CLASSES: Record<Exclude<Classe, 'prestigio'>, { cartao: Cor; gema: Cor }> = {
	ouro: { cartao: cor('#ffcd4c'), gema: cor('#fbc410') },
	prata: { cartao: cor('#cbdffb'), gema: cor('#b9b6e3') },
	bronze: { cartao: cor('#f5964e'), gema: cor('#f98a19') },
	madeira: { cartao: cor('#ba7566'), gema: cor('#9a4330') },
};

/** O prestígio 1 é roxo, o 2 rosa e, do 3 em diante, vermelho. */
const PRESTIGIOS: { cartao: Cor; selo: Cor; aro: Cor }[] = [
	{ cartao: cor('#9472eb'), selo: cor('#2a0b50'), aro: cor('#8d4ae6') },
	{ cartao: cor('#ff3286'), selo: cor('#4a0b24'), aro: cor('#d23a74') },
	{ cartao: cor('#ff5a36'), selo: cor('#4d1206'), aro: cor('#e2512b') },
];
const prestigioDe = (n: number) => PRESTIGIOS[Math.min(PRESTIGIOS.length, Math.max(1, n)) - 1];

/** A cor do cartão de um brawler em cada imagem. */
export function corDoCartaoDoPerfil(visao: VisaoDoBrawl, b: DadosDoBrawler): Cor | null {
	if (b.bloqueado) return null;
	if (visao === 'brawlers') return corDoNivel(b.nivel);
	const classe = classeDoBrawler(b);
	return classe === 'prestigio' ? prestigioDe(b.prestigio).cartao : CLASSES[classe].cartao;
}

// ---------- Formas ----------

/** Um círculo (um polígono de muitos lados). */
function circulo(cx: number, cy: number, r: number, lados = 40): Contorno {
	const c: Contorno = [];
	for (let k = 0; k < lados; k++) {
		const a = (k / lados) * Math.PI * 2;
		c.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
	}
	return c;
}

/** Uma estrela de `pontas` pontas (raios de fora e de dentro), com uma ponta em cima. */
function estrela(cx: number, cy: number, fora: number, dentro: number, pontas: number): Contorno {
	const c: Contorno = [];
	for (let k = 0; k < pontas * 2; k++) {
		const a = -Math.PI / 2 + (k / (pontas * 2)) * Math.PI * 2;
		const r = k % 2 ? dentro : fora;
		c.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
	}
	return c;
}

/** Uma gota de ponta para cima (o selo do nível): o círculo e a ponta. */
function gota(cx: number, cy: number, r: number, ponta: number): Contorno {
	const c: Contorno = [cx, cy - ponta];
	const abertura = 0.62;
	for (let k = 0; k <= 30; k++) {
		const a = -Math.PI / 2 + abertura + (k / 30) * (Math.PI * 2 - abertura * 2);
		c.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
	}
	return c;
}

/** Desloca um contorno. */
const mover = (c: Contorno, dx: number, dy: number): Contorno => c.map((v, i) => v + (i % 2 ? dy : dx));

/** Uma elipse (`giro`: a inclinação, em radianos). */
function elipse(cx: number, cy: number, rx: number, ry: number, giro = 0, lados = 20): Contorno {
	const c: Contorno = [];
	const cos = Math.cos(giro);
	const sen = Math.sin(giro);
	for (let k = 0; k < lados; k++) {
		const a = (k / lados) * Math.PI * 2;
		const x = Math.cos(a) * rx;
		const y = Math.sin(a) * ry;
		c.push(cx + x * cos - y * sen, cy + x * sen + y * cos);
	}
	return c;
}

/** A lua de cima de um círculo: o que sobra dele quando o mesmo círculo desce `d` (a sombra dentro dos buracos). */
function luaDeCima(cx: number, cy: number, r: number, d: number, lados = 24): Contorno {
	const phi = Math.asin(Math.min(1, d / (2 * r)));
	const c: Contorno = [];
	for (let k = 0; k <= lados; k++) {
		const a = phi - (k / lados) * (Math.PI + 2 * phi);
		c.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
	}
	for (let k = 0; k <= lados; k++) {
		const a = -Math.PI + phi + (k / lados) * (Math.PI - 2 * phi);
		c.push(cx + Math.cos(a) * r, cy + d + Math.sin(a) * r);
	}
	return c;
}

/** Um contorno guardado em medidas de 1 (x, y, x, y...) posto em (cx, cy) com o tamanho r. */
const posto = (pontos: readonly number[], cx: number, cy: number, r: number): Contorno => pontos.map((v, i) => (i % 2 ? cy : cx) + v * r);

// ---------- Os ícones dos cartões (as formas e as cores das imagens do jogo) ----------

/**
 * O selo do nível com a hipercarga: a chama de duas pontas. O contorno foi medido na imagem do
 * jogo, com o centro do círculo de dentro em (0, 0) e o corpo com raio 1.
 */
const CHAMA: readonly number[] = [
	0.204, -1.381, 0.36, -1.262, 0.564, -1.054, 0.717, -0.858, 0.812, -0.706, 0.896, -0.531, 0.973, -0.292, 0.997, -0.128, 0.997, 0.068, 0.965, 0.243, 0.913, 0.384, 0.845, 0.504, 0.714, 0.657,
	0.561, 0.777, 0.376, 0.875, 0.158, 0.94, -0.003, 0.959, -0.166, 0.94, -0.354, 0.886, -0.564, 0.777, -0.736, 0.635, -0.858, 0.482, -0.946, 0.308, -0.986, 0.155, -1.0, 0.057, -1.0, -0.095,
	-0.986, -0.193, -0.954, -0.313, -0.869, -0.51, -0.719, -0.749, -0.531, -0.978, -0.364, -1.139, -0.14, -0.877, 0.199, -1.381,
];

/** As cores das facetas da estelar, uma em volta de cada vão entre as pontas (da direita da ponta de cima, no sentido do relógio). */
const FACETAS_DA_ESTELAR = ['#ffd521', '#ee7427', '#ffbf21', '#c44620', '#ee7427', '#ffbf21', '#ffd521', '#fffdf4'].map(cor);

/** O buraco redondo no meio dos ícones do jogo: a borda clara embaixo, o fundo e a sombra em cima. */
function buracoDoIcone(tela: Tela, cx: number, cy: number, r: number, cores: readonly [fundo: Cor, sombra: Cor, borda: Cor], borda: number, sombra: number) {
	tela.preencher([circulo(cx, cy + borda, r, 32)], cores[2]);
	tela.preencher([circulo(cx, cy, r, 32)], cores[0]);
	tela.preencher([luaDeCima(cx, cy, r, sombra)], cores[1]);
}

/** O contorno do acessório (como no jogo): um círculo com quatro bolinhas, em cima, embaixo e dos lados. `r` vai até a ponta das bolinhas. */
function formaDoAcessorio(cx: number, cy: number, r: number, folga = 0): Contorno[] {
	const c = [circulo(cx, cy, r * 0.875 - folga, 36)];
	for (let k = 0; k < 4; k++) {
		const a = (k * Math.PI) / 2;
		c.push(circulo(cx + Math.cos(a) * r * 0.66, cy + Math.sin(a) * r * 0.66, r * 0.34 - folga, 20));
	}
	return c;
}

/** A estelar que a conta tem: a estrela de 8 pontas com as facetas (a luz vem de cima) e o buraco cor de vinho. */
function desenharEstelar(tela: Tela, cx: number, cy: number, r: number) {
	const borda = Math.max(1.2, r * 0.07);
	tela.preencher([estrela(cx, cy, r, r * 0.83, 8)], PRETO);
	const fora = estrela(cx, cy, r - borda, (r - borda) * 0.83, 8);
	const dentro = estrela(cx, cy, r * 0.76, r * 0.76 * 0.83, 8);
	tela.preencher([fora], cor('#f9a123'));
	const p = (s: Contorno, k: number) => [s[(2 * k) % s.length], s[(2 * k + 1) % s.length]];
	for (let j = 0; j < 8; j++) {
		tela.preencher([[...p(fora, 2 * j), ...p(fora, 2 * j + 1), ...p(fora, 2 * j + 2), ...p(dentro, 2 * j + 2), ...p(dentro, 2 * j + 1), ...p(dentro, 2 * j)]], FACETAS_DA_ESTELAR[j]);
	}
	tela.preencher([dentro], cor('#f9a123'));
	buracoDoIcone(tela, cx, cy - r * 0.07, r * 0.52, [cor('#6f0132'), cor('#310013'), cor('#fad61e')], Math.max(0.8, r * 0.05), Math.max(0.8, r * 0.06));
}

/** O acessório que a conta tem: o verde de quatro bolinhas, com o brilho, a parte de baixo mais escura e o buraco. */
function desenharAcessorio(tela: Tela, cx: number, cy: number, r: number) {
	const borda = Math.max(1.2, r * 0.07);
	tela.preencher(formaDoAcessorio(cx + r * 0.05, cy + r * 0.07, r), PRETO, 0.3);
	tela.preencher(formaDoAcessorio(cx, cy, r), PRETO);
	const claro = cor('#0dff0d');
	tela.preencher(formaDoAcessorio(cx, cy, r, borda), { radial: [cx, cy - r * 0.45, r * 1.06, r * 1.06], paradas: [[0, claro], [0.97, claro], [1, cor('#019501')]] });
	tela.preencher([elipse(cx - r * 0.09, cy - r * 0.84, r * 0.11, r * 0.08, -0.5), elipse(cx - r * 0.82, cy - r * 0.15, r * 0.11, r * 0.08, -0.5)], BRANCO, 0.9);
	buracoDoIcone(tela, cx, cy - r * 0.02, r * 0.55, [cor('#004401'), cor('#2a0113'), cor('#0bff0a')], Math.max(0.8, r * 0.06), Math.max(0.8, r * 0.06));
}

/** O selo do nível com a hipercarga: a chama rosa de duas pontas, com o número no círculo roxo. */
function desenharChama(tela: Tela, f: Fontes, nivel: number, cx: number, cy: number, r: number) {
	tela.preencher([posto(CHAMA, cx, cy, r)], PRETO);
	const rosa = cor('#f700ff');
	tela.preencher([posto(CHAMA, cx, cy, r * 0.915)], { radial: [cx, cy - r * 0.45, r * 1.124, r * 1.124], paradas: [[0, rosa], [0.97, rosa], [1, cor('#c605d0')]] });
	// O brilho branco e a bolinha roxa, como na imagem
	tela.preencher([elipse(cx - r * 0.46, cy - r * 0.77, r * 0.13, r * 0.09, -0.6)], BRANCO);
	tela.preencher([circulo(cx + r * 0.33, cy - r * 0.92, r * 0.14, 16)], cor('#be1dff'));
	buracoDoIcone(tela, cx, cy, r * 0.66, [cor('#541195'), cor('#230044'), cor('#f8a2fd')], Math.max(0.9, r * 0.07), Math.max(0.9, r * 0.075));
	const t = encaixarTexto(f.titulo, String(nivel), r * 1.12, r * 1.27, 10);
	tela.texto(f.titulo, t.texto, cx, cy + t.tamanho * 0.36, t.tamanho, BRANCO, { alinhar: 'centro' });
}

/** O cadeado (a alça e o corpo), com o centro do corpo em (cx, cy) e `s` de largura. */
function desenharCadeado(tela: Tela, cx: number, cy: number, s: number, corpo: Cor, contorno: Cor | null, espessura = 0) {
	const alca = (folga: number) => [
		retanguloRedondo(cx - s * 0.34 - folga, cy - s * 0.92 - folga, s * 0.68 + folga * 2, s * 0.9 + folga * 2, s * 0.34 + folga),
		inverter(retanguloRedondo(cx - s * 0.19 + folga, cy - s * 0.76 + folga, s * 0.38 - folga * 2, s * 0.8, Math.max(0.5, s * 0.19 - folga))),
	];
	const caixa = (folga: number) => retanguloRedondo(cx - s * 0.5 - folga, cy - s * 0.28 - folga, s + folga * 2, s * 0.82 + folga * 2, s * 0.2 + folga);
	if (contorno && espessura) {
		tela.preencher(alca(espessura), contorno);
		tela.preencher([caixa(espessura)], contorno);
	}
	tela.preencher(alca(0), corpo);
	tela.preencher([caixa(0)], { linear: [0, cy - s * 0.28, 0, cy + s * 0.54], paradas: [[0, misturar(corpo, BRANCO, 0.25)], [1, misturar(corpo, PRETO, 0.18)]] });
	// O buraco da chave
	const buraco = contorno ?? misturar(corpo, PRETO, 0.6);
	tela.preencher([circulo(cx, cy + s * 0.06, s * 0.11, 16), [cx - s * 0.05, cy + s * 0.08, cx + s * 0.05, cy + s * 0.08, cx + s * 0.07, cy + s * 0.34, cx - s * 0.07, cy + s * 0.34]], buraco);
}

// ---------- Os ícones do topo (um disco colorido com o desenho em branco) ----------

type Desenho = (tela: Tela, f: Fontes, cx: number, cy: number, r: number) => void;

function disco(tela: Tela, paleta: Paleta, cx: number, cy: number, r: number, c: Cor) {
	tela.preencher([circulo(cx, cy + 3, r + 3)], PRETO, 0.25);
	tela.preencher([circulo(cx, cy, r + 3)], paleta.contorno);
	tela.preencher([circulo(cx, cy, r)], { linear: [0, cy - r, 0, cy + r], paradas: [[0, misturar(c, BRANCO, 0.3)], [1, misturar(c, PRETO, 0.12)]] });
	// O brilho em cima
	tela.preencher([circulo(cx, cy - r * 0.42, r * 0.62, 28).map((v, i) => (i % 2 ? cy - r * 0.42 + (v - (cy - r * 0.42)) * 0.5 : v))], BRANCO, 0.18);
}

const pessoa = (tela: Tela, cx: number, cy: number, r: number, tinta: Tinta) => {
	const ombros: Contorno = [];
	for (let k = 0; k <= 20; k++) {
		const a = Math.PI + (k / 20) * Math.PI;
		ombros.push(cx + Math.cos(a) * r * 0.5, cy + r * 0.62 + Math.sin(a) * r * 0.48);
	}
	tela.preencher([circulo(cx, cy - r * 0.2, r * 0.27, 24), ombros], tinta);
};

const textoNoDisco = (texto: string): Desenho => (tela, f, cx, cy, r) => {
	const t = encaixarTexto(f.titulo, texto, r * 1.5, r * 0.95, r * 0.5);
	tela.texto(f.titulo, t.texto, cx, cy + t.tamanho * 0.36, t.tamanho, BRANCO, { alinhar: 'centro' });
};

const ICONES: Record<string, { cor: Cor; desenho: Desenho }> = {
	trofeus: {
		cor: cor('#ff9d00'),
		desenho: (tela, _f, cx, cy, r) => {
			const s = r * 0.95;
			const p = (x: number, y: number) => [cx + x * s, cy + y * s];
			tela.preencher(
				[
					[...p(-0.5, -0.55), ...p(0.5, -0.55), ...p(0.42, -0.08), ...p(0.12, 0.18), ...p(0.1, 0.36), ...p(0.3, 0.46), ...p(0.3, 0.6), ...p(-0.3, 0.6), ...p(-0.3, 0.46), ...p(-0.1, 0.36), ...p(-0.12, 0.18), ...p(-0.42, -0.08)],
					circulo(cx - s * 0.5, cy - s * 0.28, s * 0.22, 20),
					inverter(circulo(cx - s * 0.5, cy - s * 0.28, s * 0.11, 20)),
					circulo(cx + s * 0.5, cy - s * 0.28, s * 0.22, 20),
					inverter(circulo(cx + s * 0.5, cy - s * 0.28, s * 0.11, 20)),
				],
				BRANCO,
			);
		},
	},
	brawlers: { cor: cor('#a35ff0'), desenho: (tela, _f, cx, cy, r) => pessoa(tela, cx, cy, r, BRANCO) },
	v3: { cor: cor('#e8384f'), desenho: textoNoDisco('3v3') },
	solo: { cor: cor('#2fb34a'), desenho: (tela, _f, cx, cy, r) => pessoa(tela, cx, cy, r, BRANCO) },
	dupla: {
		cor: cor('#1d9fd6'),
		desenho: (tela, _f, cx, cy, r) => {
			pessoa(tela, cx - r * 0.3, cy + r * 0.04, r * 0.8, misturar(BRANCO, cor('#1d9fd6'), 0.25));
			pessoa(tela, cx + r * 0.24, cy + r * 0.06, r * 0.84, BRANCO);
		},
	},
	prestigio: { cor: cor('#ff3286'), desenho: (tela, _f, cx, cy, r) => tela.preencher([hexagono(cx, cy, r * 0.46, r * 0.56), inverter(hexagono(cx, cy, r * 0.24, r * 0.3))], BRANCO) },
	comPrestigio: { cor: cor('#8d5ef0'), desenho: (tela, _f, cx, cy, r) => tela.preencher([hexagono(cx, cy, r * 0.46, r * 0.56)], BRANCO) },
	nivel: { cor: cor('#3f7cf2'), desenho: (tela, _f, cx, cy, r) => tela.preencher([estrela(cx, cy + r * 0.04, r * 0.62, r * 0.27, 5)], BRANCO) },
	nivel11: { cor: cor('#ca1645'), desenho: textoNoDisco('11') },
	hipercargas: {
		cor: cor('#c03cff'),
		desenho: (tela, _f, cx, cy, r) => {
			const p = (x: number, y: number) => [cx + x * r, cy + y * r];
			tela.preencher([[...p(0.14, -0.62), ...p(-0.36, 0.08), ...p(-0.04, 0.08), ...p(-0.16, 0.62), ...p(0.36, -0.12), ...p(0.04, -0.12)]], BRANCO);
		},
	},
	estelares: { cor: cor('#ffad00'), desenho: (tela, _f, cx, cy, r) => tela.preencher([estrela(cx, cy, r * 0.64, r * 0.64 * 0.83, 8), inverter(circulo(cx, cy, r * 0.27, 20))], BRANCO) },
	acessorios: { cor: cor('#22b13a'), desenho: (tela, _f, cx, cy, r) => tela.preencher([...formaDoAcessorio(cx, cy, r * 0.66), inverter(circulo(cx, cy, r * 0.19, 20))], BRANCO) },
	engrenagens: {
		cor: cor('#2f86f0'),
		desenho: (tela, _f, cx, cy, r) => {
			const dentes: Contorno = [];
			for (let k = 0; k < 8; k++) {
				const a = (k / 8) * Math.PI * 2;
				for (const [da, raio] of [
					[-0.36, 0.44],
					[-0.2, 0.62],
					[0.2, 0.62],
					[0.36, 0.44],
				]) {
					dentes.push(cx + Math.cos(a + da) * r * raio, cy + Math.sin(a + da) * r * raio);
				}
			}
			tela.preencher([dentes, inverter(circulo(cx, cy, r * 0.2, 20))], BRANCO);
		},
	},
	codigo: { cor: cor('#5b6b86'), desenho: textoNoDisco('#') },
	data: {
		cor: cor('#ff7a1f'),
		desenho: (tela, _f, cx, cy, r) => {
			tela.preencher([retanguloRedondo(cx - r * 0.5, cy - r * 0.4, r, r * 0.92, r * 0.14)], BRANCO);
			tela.preencher([[cx - r * 0.5, cy - r * 0.12, cx + r * 0.5, cy - r * 0.12, cx + r * 0.5, cy - r * 0.04, cx - r * 0.5, cy - r * 0.04]], cor('#ff7a1f'));
			for (const dx of [-0.24, 0.24]) tela.preencher([retanguloRedondo(cx + dx * r - r * 0.07, cy - r * 0.58, r * 0.14, r * 0.3, r * 0.07)], BRANCO);
		},
	},
};

// ---------- O topo ----------

const formatar = (n: number) => Math.round(n).toLocaleString('pt-BR');
const fracao = (par: [number, number | null]) => (par[1] ? `${formatar(par[0])}/${formatar(par[1])}` : formatar(par[0]));

/**
 * O texto, se a fonte tiver a maior parte das letras dele; senão, a reserva (um nome escrito com
 * letras enfeitadas, como "ᴍʀ ᴛᴏxɪᴄ", vira a tag do jogador: das letras dele, a fonte só tem o x).
 */
export function visivel(f: Pick<Fontes, 'titulo'>, texto: string | null, reserva: string): string {
	const t = (texto ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
	const letras = [...t].filter((c) => !/\s/.test(c)).length;
	return letras && f.titulo.letrasQueTem(t) >= Math.max(1, letras * 0.6) ? t : reserva;
}

/** Uma caixa do topo: o fundo escuro, o ícone saindo pela esquerda, o rótulo pequeno e o valor. */
function caixa(tela: Tela, f: Fontes, paleta: Paleta, x: number, y: number, w: number, rotulo: string, valor: string, icone: keyof typeof ICONES, barra?: { fracao: number; cores: readonly [Cor, Cor] }) {
	const h = 52;
	tela.preencher([retanguloRedondo(x, y, w, h, 16)], paleta.contorno, 0.55);
	if (barra && barra.fracao > 0) {
		const largura = Math.max(h - 6, (w - 6) * Math.min(1, barra.fracao));
		tela.preencher([retanguloRedondo(x + 3, y + 3, largura, h - 6, 13)], { linear: [0, y + 3, 0, y + h - 3], paradas: [[0, barra.cores[0]], [1, barra.cores[1]]] });
		tela.preencher([retanguloRedondo(x + 9, y + 6, Math.max(0, largura - 12), (h - 6) * 0.32, 8)], BRANCO, 0.25);
	}
	const ic = ICONES[icone];
	const r = 26;
	disco(tela, paleta, x + 4, y + h / 2, r, ic.cor);
	ic.desenho(tela, f, x + 4, y + h / 2, r);
	const texto = x + 40;
	const largura = w - 52;
	const rot = encaixarTexto(f.rotulo, rotulo.toUpperCase(), largura, 13, 10, 1.2);
	textoComContorno(tela, f.rotulo, rot.texto, texto, y + 20, rot.tamanho, BRANCO, paleta.contorno, 1.2, { espaco: 1.2 });
	const v = encaixarTexto(f.titulo, valor, largura, 30, 16);
	textoComContorno(tela, f.titulo, v.texto, texto, y + 46, v.tamanho, BRANCO, paleta.contorno, 2.5);
}

/** O ícone do jogador (já baixado) num quadrado de cantos redondos; sem ele, um boneco. */
function desenharIcone(tela: Tela, paleta: Paleta, img: Pixels | null, x: number, y: number) {
	tela.preencher([retanguloRedondo(x - 4, y + 2, ICONE + 8, ICONE + 8, 20)], PRETO, 0.25);
	tela.preencher([retanguloRedondo(x - 4, y - 4, ICONE + 8, ICONE + 8, 20)], paleta.contorno);
	if (img) {
		const camada = new Tela(ICONE, ICONE, paleta.destaque);
		const escala = Math.max(ICONE / img.width, ICONE / img.height);
		const sw = ICONE / escala;
		const sh = ICONE / escala;
		camada.imagem(img, 0, 0, ICONE, ICONE, { recorte: [(img.width - sw) / 2, (img.height - sh) / 2, sw, sh] });
		tela.preencher([retanguloRedondo(x, y, ICONE, ICONE, 16)], { camada, x, y });
	} else {
		tela.preencher([retanguloRedondo(x, y, ICONE, ICONE, 16)], { radial: [x + ICONE / 2, y + ICONE * 0.35, ICONE * 0.75, ICONE * 0.75], paradas: [[0, misturar(paleta.destaque, BRANCO, 0.25)], [1, misturar(paleta.destaque, PRETO, 0.2)]] });
		pessoa(tela, x + ICONE / 2, y + ICONE / 2 + 6, ICONE * 0.5, BRANCO);
	}
	tela.preencher([retanguloRedondo(x, y, ICONE, ICONE * 0.42, 16)], BRANCO, 0.08);
}

/** O escudo do clube (vermelho, com a estrela). */
function desenharEscudoDoClube(tela: Tela, paleta: Paleta, cx: number, cy: number) {
	const escudo = (rx: number, ry: number): Contorno => [cx - rx, cy - ry, cx + rx, cy - ry, cx + rx, cy + ry * 0.3, cx, cy + ry, cx - rx, cy + ry * 0.3];
	tela.preencher([mover(escudo(17, 20), 0, 3)], PRETO, 0.25);
	tela.preencher([escudo(17, 20)], paleta.contorno);
	tela.preencher([escudo(14, 17)], { linear: [0, cy - 17, 0, cy + 17], paradas: [[0, cor('#ff4a4a')], [1, cor('#b3101c')]] });
	tela.preencher([estrela(cx, cy - 1, 8, 3.6, 5)], BRANCO);
}

function cabecalhoDoPerfil(visao: VisaoDoBrawl, paleta: Paleta) {
	return (tela: Tela, f: Fontes, _tema: Tema, p: PedidoDeBanner, _l: Layout, pg: PaginaDoBanner, preparado?: unknown) => {
		const r: ResumoDoPerfil | null = p.perfil ?? null;
		const nome = visivel(f, r?.nome ?? null, r?.tag ?? p.conta);
		// À esquerda: o ícone, a tag embaixo dele, o nome e o clube
		desenharIcone(tela, paleta, (preparado as Pixels | null | undefined) ?? null, MARGEM + 4, 16);
		// (sem repetir a tag quando ela já ficou no lugar do nome)
		if (r && nome !== r.tag) {
			const tag = encaixarTexto(f.titulo, r.tag, ICONE + 12, 24, 14);
			textoComContorno(tela, f.titulo, tag.texto, MARGEM + 4 + ICONE / 2, 178, tag.tamanho, BRANCO, paleta.contorno, 2.5, { alinhar: 'centro' });
		}
		const xNome = MARGEM + ICONE + 26;
		const n = encaixarTexto(f.titulo, nome, 320, 56, 28);
		textoComContorno(tela, f.titulo, n.texto, xNome, 92, n.tamanho, BRANCO, paleta.contorno, 4, { sombra: 4 });
		tela.preencher([retanguloRedondo(xNome, 124, 320, 52, 16)], paleta.contorno, 0.55);
		desenharEscudoDoClube(tela, paleta, xNome + 28, 150);
		const clube = r?.clube ? visivel(f, r.clube, '') : '';
		const c = encaixarTexto(f.titulo, clube ? clube.toUpperCase() : 'SEM CLUBE', 250, 28, 16);
		textoComContorno(tela, f.titulo, c.texto, xNome + 56, 160, c.tamanho, BRANCO, paleta.contorno, 2.5);

		// Em cima, o que a imagem mostra
		const xMeio = 528;
		const titulo = textoComContorno(tela, f.titulo, (visao === 'brawlers' ? 'BRAWLERS' : 'CLASSES'), xMeio, 38, 32, BRANCO, paleta.contorno, 3, { sombra: 3 });
		const sub = [visao === 'brawlers' ? 'NÍVEL, ESTELARES E ACESSÓRIOS DE CADA BRAWLER' : 'A FAIXA DE TROFÉUS DE CADA BRAWLER', pg.paginas > 1 ? `PÁGINA ${pg.pagina} DE ${pg.paginas}` : ''].filter(Boolean).join(' · ');
		const s = encaixarTexto(f.rotulo, sub, 1040 - titulo, 15, 11, 1.4);
		tela.texto(f.rotulo, s.texto, xMeio + titulo + 16, 34, s.tamanho, paleta.contorno, { espaco: 1.4, alfa: 0.85 });

		// As barras: troféus (o atual e o recorde) e brawlers (os da conta e os do jogo)
		if (r) {
			caixa(tela, f, paleta, xMeio, 56, 356, 'Troféus (atual / recorde)', `${formatar(r.trofeus)} / ${formatar(r.maxTrofeus)}`, 'trofeus', {
				fracao: r.maxTrofeus ? r.trofeus / r.maxTrofeus : 0,
				cores: [cor('#ffc23a'), cor('#ff8a00')],
			});
			caixa(tela, f, paleta, xMeio, 128, 356, 'Brawlers', r.totalDeBrawlers ? `${formatar(r.brawlers)} / ${formatar(r.totalDeBrawlers)}` : formatar(r.brawlers), 'brawlers', {
				fracao: r.totalDeBrawlers ? r.brawlers / r.totalDeBrawlers : 1,
				cores: [cor('#c37bff'), cor('#8a3cf0')],
			});
			// Os números da conta, em duas linhas de três
			const numeros: [string, string, keyof typeof ICONES][] =
				visao === 'brawlers'
					? [
							['Hipercargas', fracao(r.hipercargas), 'hipercargas'],
							['Nível 11', `${formatar(r.nivel11)}/${formatar(r.brawlers)}`, 'nivel11'],
							['Nível da conta', formatar(r.nivel), 'nivel'],
							['Estelares', fracao(r.estelares), 'estelares'],
							['Acessórios', fracao(r.acessorios), 'acessorios'],
							['Engrenagens', fracao(r.engrenagens), 'engrenagens'],
						]
					: [
							['Vitórias 3v3', formatar(r.vitorias3v3), 'v3'],
							['Vitórias solo', formatar(r.vitoriasSolo), 'solo'],
							['Vitórias em dupla', formatar(r.vitoriasDupla), 'dupla'],
							['Prestígio total', formatar(r.prestigioTotal), 'prestigio'],
							['Com prestígio', formatar(r.comPrestigio), 'comPrestigio'],
							['Nível da conta', formatar(r.nivel), 'nivel'],
						];
			numeros.forEach(([rotulo, valor, icone], k) => caixa(tela, f, paleta, 916 + (k % 3) * 228, k < 3 ? 56 : 128, 192, rotulo, valor, icone));
		}

		// À direita: a loja, o código da conta e o dia dos dados
		const direita = LARGURA - MARGEM;
		const loja = encaixarTexto(f.titulo, visivel(f, p.loja.toUpperCase(), 'LOJA'), 300, 36, 18);
		textoComContorno(tela, f.titulo, loja.texto, direita, 40, loja.tamanho, BRANCO, paleta.contorno, 3, { alinhar: 'direita', sombra: 3 });
		caixa(tela, f, paleta, direita - 302, 56, 302, 'Código da conta', p.codigo.toUpperCase(), 'codigo');
		if (r) caixa(tela, f, paleta, direita - 302, 128, 302, 'Dados do jogo em', r.data, 'data');
	};
}

// ---------- Os cartões ----------

/** Deixa um pedaço da camada em tons de cinza (o retrato dos brawlers que a conta não tem). */
function emCinza(camada: Tela, x0: number, y0: number, w: number, h: number) {
	const d = camada.dados;
	for (let y = y0; y < y0 + h; y++) {
		for (let x = x0; x < x0 + w; x++) {
			const i = (y * camada.largura + x) * 4;
			const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
			const v = l * 0.88 + 255 * 0.12;
			d[i] = v;
			d[i + 1] = v;
			d[i + 2] = v;
		}
	}
}

/** O retrato à esquerda do cartão (some na cor do cartão); sem a imagem, o nome no lugar. */
function desenharRetrato(camada: Tela, f: Fontes, paleta: Paleta, fundo: Tinta, item: ItemDoVestiario, img: Pixels | null, cinza: boolean) {
	const h = camada.altura;
	if (img) {
		const escala = Math.max(RETRATO / img.width, h / img.height);
		const sw = RETRATO / escala;
		const sh = h / escala;
		camada.imagem(img, 0, 0, RETRATO, h, { recorte: [(img.width - sw) / 2, (img.height - sh) * 0.2, sw, sh] });
		if (cinza) emCinza(camada, 0, 0, RETRATO, h);
		for (let k = 0; k < 13; k++) camada.retangulo(RETRATO - 26 + k * 2, 0, 2, h, fundo, (k + 1) / 13);
		return;
	}
	const linhas = quebrarLinhas(f.nome, item.nome.toUpperCase(), RETRATO - 14, 18, 3);
	const topo = h / 2 - (linhas.length * 19) / 2 + 15;
	linhas.forEach((l, k) => textoComContorno(camada, f.nome, l, 9, topo + k * 19, 18, BRANCO, paleta.contorno, 2));
}

/** Uma casa de estelar ou de acessório: o ícone do jogo (se a conta tem), a casa vazia ou a com o cadeado (com o mesmo contorno). */
function desenharCasa(camada: Tela, tipo: 'estelar' | 'acessorio', cx: number, cy: number, estado: 'tem' | 'vazia' | 'trancada') {
	if (estado === 'tem') return tipo === 'estelar' ? desenharEstelar(camada, cx, cy, 14) : desenharAcessorio(camada, cx, cy, 14);
	const forma = (folga: number) => (tipo === 'estelar' ? [estrela(cx, cy, 13.5 - folga, (13.5 - folga) * 0.83, 8)] : formaDoAcessorio(cx, cy, 14, folga));
	camada.preencher(forma(0), misturar(CASA_VAZIA, BRANCO, 0.12));
	camada.preencher(forma(1.5), CASA_VAZIA);
	if (estado === 'trancada') desenharCadeado(camada, cx, cy + 2, 9, CINZA_DO_CADEADO, null);
}

/** O selo do nível no canto do cartão (na tela, para a ponta poder passar da borda): a gota cinza, ou a chama rosa com a hipercarga. */
function desenharNivel(tela: Tela, f: Fontes, paleta: Paleta, nivel: number, hipercarga: boolean, cx: number, cy: number) {
	if (hipercarga) return desenharChama(tela, f, nivel, cx, cy + 1, 15);
	tela.preencher([gota(cx, cy, 15, 23)], paleta.contorno);
	tela.preencher([gota(cx, cy, 13, 20.5)], { linear: [0, cy - 20, 0, cy + 13], paradas: [[0, cor('#f4f4f4')], [1, cor('#8e8e8e')]] });
	tela.preencher([circulo(cx, cy + 1, 10.5, 28)], cor('#141414'));
	const t = encaixarTexto(f.titulo, String(nivel), 17, 19, 12);
	tela.texto(f.titulo, t.texto, cx, cy + 1 + t.tamanho * 0.36, t.tamanho, BRANCO, { alinhar: 'centro' });
}

/** O selo da classe: o prestígio (escuro, com o número) ou a gema da faixa de troféus. */
function desenharSeloDaClasse(camada: Tela, f: Fontes, b: DadosDoBrawler, cx: number, cy: number) {
	const classe = classeDoBrawler(b);
	if (classe === 'prestigio') {
		const p = prestigioDe(b.prestigio);
		camada.preencher([hexagono(cx, cy + 5, 23, 27)], PRETO, 0.3);
		camada.preencher([hexagono(cx, cy, 23, 27)], misturar(p.aro, BRANCO, 0.15));
		camada.preencher([hexagono(cx, cy, 20.5, 24.5)], { linear: [0, cy - 24, 0, cy + 24], paradas: [[0, misturar(p.selo, p.aro, 0.35)], [1, p.selo]] });
		camada.preencher([hexagono(cx, cy, 17.5, 21), inverter(hexagono(cx, cy, 16, 19.3))], p.aro, 0.7);
		const t = encaixarTexto(f.titulo, String(b.prestigio), 26, 30, 16);
		textoComContorno(camada, f.titulo, t.texto, cx, cy + t.tamanho * 0.36, t.tamanho, BRANCO, p.aro, 2, { alinhar: 'centro' });
		return;
	}
	const gema = CLASSES[classe].gema;
	const rx = 21;
	const ry = 25;
	camada.preencher([hexagono(cx, cy + 6, rx + 2, ry + 2)], PRETO, 0.5);
	camada.preencher([hexagono(cx, cy, rx + 2.5, ry + 2.5)], cor('#161616'));
	camada.preencher([hexagono(cx, cy, rx, ry)], { radial: [cx, cy, rx * 1.1, ry * 1.1], paradas: [[0, misturar(gema, BRANCO, 0.45)], [1, misturar(gema, PRETO, 0.08)]] });
	// As facetas: clara em cima à esquerda, escura embaixo à direita
	camada.preencher([[cx - rx, cy - ry / 2, cx, cy - ry, cx, cy - ry + 4.5, cx - rx + 4, cy - ry / 2 + 2.5, cx - rx + 4, cy + ry / 2 - 2.5, cx - rx, cy + ry / 2]], BRANCO, 0.45);
	camada.preencher([[cx + rx, cy - ry / 2, cx + rx, cy + ry / 2, cx, cy + ry, cx, cy + ry - 4.5, cx + rx - 4, cy + ry / 2 - 2.5, cx + rx - 4, cy - ry / 2 + 2.5]], PRETO, 0.18);
}

function cartaoDoPerfil(visao: VisaoDoBrawl, paleta: Paleta) {
	return (tela: Tela, camada: Tela, f: Fontes, _tema: Tema, item: ItemDoVestiario, img: Pixels | null, x: number, y: number) => {
		const w = camada.largura;
		const h = camada.altura;
		const b = item.brawl;
		const c = b ? corDoCartaoDoPerfil(visao, b) : null;
		const base = c ?? paleta.bloqueado;
		// A mesma camada serve para todos os cartões: o degradê cobre o que o anterior deixou
		const fundo: Tinta = { linear: [0, 0, 0, h], paradas: [[0, misturar(base, BRANCO, 0.1)], [1, misturar(base, PRETO, c ? 0.07 : 0.04)]] };
		camada.retangulo(0, 0, w, h, fundo);
		desenharRetrato(camada, f, paleta, fundo, item, img, !c);
		if (!b || !c) {
			// Brawler que a conta não tem (ou sem os dados): o cadeado
			desenharCadeado(camada, w - 34, h / 2 + 7, 26, BRANCO, cor('#111111'), 2.5);
		} else if (visao === 'brawlers') {
			// As estelares em cima (liberam no nível 9) e os acessórios embaixo (no nível 7)
			for (let k = 0; k < 2; k++) {
				desenharCasa(camada, 'estelar', w - 48 + k * 29, 20, b.nivel < 9 ? 'trancada' : k < b.estelares ? 'tem' : 'vazia');
				desenharCasa(camada, 'acessorio', w - 48 + k * 29, 52, b.nivel < 7 ? 'trancada' : k < b.acessorios ? 'tem' : 'vazia');
			}
		} else {
			desenharSeloDaClasse(camada, f, b, w - 34, h / 2 - 2);
		}
		camada.retangulo(0, 0, w, 1, BRANCO, 0.25);
		tela.preencher([retanguloRedondo(x, y, w, h, 12)], { camada, x, y });
		tela.preencher(moldura(x, y, w, h, 12, 4), paleta.borda);
		if (b && c && visao === 'brawlers') desenharNivel(tela, f, paleta, b.nivel, b.hipercarga, x + 18, y + 19);
	};
}

function maisDoPerfil(paleta: Paleta) {
	return (tela: Tela, f: Fontes, resto: number, x: number, y: number, g: Grade) => {
		tela.preencher([retanguloRedondo(x, y, g.cartao, g.altura, 12)], paleta.contorno, 0.4);
		tela.preencher(moldura(x, y, g.cartao, g.altura, 12, 4), paleta.borda);
		const t = encaixarTexto(f.titulo, `+${resto}`, g.cartao - 30, 36, 20);
		textoComContorno(tela, f.titulo, t.texto, x + g.cartao / 2, y + g.altura / 2 + 13, t.tamanho, BRANCO, paleta.contorno, 3, { alinhar: 'centro' });
	};
}

/** Os lugares vazios da última linha: o cartão só com o contorno, claro e transparente. */
function vazioDoPerfil(paleta: Paleta) {
	return (tela: Tela, x: number, y: number, g: Grade) => {
		tela.preencher([retanguloRedondo(x, y, g.cartao, g.altura, 12)], BRANCO, 0.16);
		tela.preencher(moldura(x, y, g.cartao, g.altura, 12, 4), paleta.borda, 0.3);
	};
}

function fundoDoPerfil(paleta: Paleta) {
	return (tela: Tela, _tema: Tema, w: number, h: number) => {
		tela.retangulo(0, 0, w, h, { linear: [0, 0, 0, h], paradas: [[0, paleta.fundo[0]], [0.55, paleta.fundo[1]], [1, paleta.fundo[2]]] });
		tela.retangulo(0, 0, w, h, { radial: [w * 0.5, h * 0.46, w * 0.55, h * 0.62], paradas: [[0, paleta.brilho, 0.55], [1, paleta.brilho, 0]] });
		// Listras diagonais bem fracas
		const listras: Contorno[] = [];
		for (let x = -h; x < w; x += 96) listras.push([x, h, x + 34, h, x + 34 + h, 0, x + h, 0]);
		tela.preencher(listras, BRANCO, 0.05);
	};
}

/** Baixa o ícone do jogador antes do topo (sem ele, o topo sai com um boneco no lugar). */
async function baixarIcone(p: PedidoDeBanner): Promise<Pixels | null> {
	const url = p.perfil?.icone;
	if (!url || !/^https:\/\//i.test(url)) return null;
	const bytes = await baixarImagem(url, 8_000).catch(() => null);
	if (!bytes) return null;
	try {
		return (await lerPngReduzido(bytes, ICONE, ICONE, true)) ?? lerPixels(bytes);
	} catch {
		return null;
	}
}

function estiloDoPerfil(visao: VisaoDoBrawl, paleta: Paleta): Estilo {
	return {
		// 11 × 16: todos os brawlers do jogo numa imagem só
		porPagina: COLUNAS * 16,
		grade: () => ({
			cartao: CARTAO,
			altura: ALTURA,
			espaco: ESPACO,
			margem: MARGEM,
			topo: TOPO,
			larguraMinima: LARGURA,
			colunas: COLUNAS,
			// Sempre a grade inteira, como a tela do jogo (o que sobra na última linha fica vazio)
			colunasPara: () => COLUNAS,
		}),
		imagem: () => ({ largura: RETRATO, altura: ALTURA, cobrir: true }),
		fundo: fundoDoPerfil(paleta),
		preparar: baixarIcone,
		cabecalho: cabecalhoDoPerfil(visao, paleta),
		cartao: cartaoDoPerfil(visao, paleta),
		mais: maisDoPerfil(paleta),
		vazio: vazioDoPerfil(paleta),
		extra: (p) => p.perfil ?? null,
	};
}

export const ESTILO_BRAWL_BRAWLERS = estiloDoPerfil('brawlers', VERDE);
export const ESTILO_BRAWL_CLASSES = estiloDoPerfil('classes', AZUL);
