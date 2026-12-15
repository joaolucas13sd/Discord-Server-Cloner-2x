import type { Contorno } from '../util/fonte';
import { Tela, encaixarTexto, lerCor, misturar, retanguloRedondo, type Cor, type Pixels, type Tinta } from '../util/tela';
import type { CampoDaConta, ItemDoVestiario } from './descricao';
import {
	BRANCO,
	cor,
	hexagono,
	moldura,
	normalizar,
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
 * O banner do Brawl Stars: o fundo amarelo do jogo e a coleção inteira numa imagem só (até 120
 * brawlers, 12 por linha), em cartões baixos com o retrato à esquerda e um selo hexagonal à direita,
 * na cor da raridade de cada brawler. No topo, além do nome da aba, os números curtos que a loja
 * escreveu na descrição da conta (troféus, vitórias, nível...).
 */

const CARTAO = 152;
const ALTURA = 80;
/** Com o espaço, cada linha de cartões começa num múltiplo de 8 (o JPG é feito de faixa em faixa). */
const ESPACO = 8;
const MARGEM = 20;
/** Onde começam os cartões: mais embaixo quando o topo tem os números da conta. */
const TOPO = 120;
const TOPO_COM_NUMEROS = 176;
const COLUNAS = 12;
/** Largura do retrato no cartão (o resto é do selo). */
const RETRATO = 100;
const PRETO: Cor = [0, 0, 0];
const BORDA = cor('#5c4708');
const CONTORNO = cor('#2e2000');
const MARROM = cor('#4a3300');
const AMARELO = cor('#ffe27a');
/** As cores das gemas dos números do topo, em rodízio. */
const GEMAS = ['#ff5d8f', '#a35ff0', '#3f9cf2', '#56cf45', '#ffa51f', '#f7892b'].map(cor);

/** As cores das raridades do jogo (o fundo do cartão), para quando o site diz só o nome. A ordem importa. */
const RARIDADES: [RegExp, string][] = [
	[/ultra ?lend|ultra ?legend/, '#c9ec2f'],
	[/lend|legend/, '#ffa51f'],
	[/mitic|mythic/, '#f0457b'],
	[/epic/, '#a35ff0'],
	[/super ?rar/, '#3f9cf2'],
	[/cromatic|chromatic/, '#f7892b'],
	[/rar[oa]|rare/, '#56cf45'],
	[/inicial|starting|comum|common/, '#9fd3ee'],
];

/** A cor do cartão: a do site, a da raridade pelo nome, ou o roxo de sempre. */
export function corDoCartao(item: ItemDoVestiario, tema: Pick<Tema, 'cartao'>): Cor {
	const doSite = lerCor(item.raridade?.c1);
	if (doSite) return doSite;
	const nome = normalizar(item.raridade?.nome ?? '');
	const achada = nome ? RARIDADES.find(([re]) => re.test(nome)) : undefined;
	return achada ? cor(achada[1]) : tema.cartao[0];
}

const NIVEL = String.raw`(?:n[ií]vel|nv\.?|lv\.?|lvl\.?|level|power|poder|prest[ií]gio|p(?=\d))`;
const NIVEL_NA_RARIDADE = new RegExp(String.raw`^${NIVEL}\s*(\d{1,4})$`, 'i');
const NIVEL_NO_NOME = new RegExp(String.raw`^(.+?)\s*(?:[(\[]\s*(?:${NIVEL}\s*)?(\d{1,4})\s*[)\]]|(?:[-–·|]\s*)?${NIVEL}\s*(\d{1,4}))$`, 'i');

/**
 * O número do selo, quando a loja escreve o nível ou o prestígio do brawler ("Shelly (11)",
 * "Colt [P2]", "Bull - Nível 9", ou "Nível 9" no lugar da raridade), e o nome sem ele. Sem número,
 * o selo é uma gema.
 */
export function numeroDoItem(item: ItemDoVestiario): { nome: string; numero: string | null } {
	const daRaridade = NIVEL_NA_RARIDADE.exec(item.raridade?.nome?.trim() ?? '');
	if (daRaridade) return { nome: item.nome, numero: String(Number(daRaridade[1])) };
	const doNome = NIVEL_NO_NOME.exec(item.nome.trim());
	if (doNome) return { nome: doNome[1], numero: String(Number(doNome[2] ?? doNome[3])) };
	return { nome: item.nome, numero: null };
}

/** Os números curtos da conta para o topo (os campos da descrição, como "Troféus: 45.000"), na ordem da loja. */
export function numerosDoTopo(campos: CampoDaConta[] | null | undefined): CampoDaConta[] {
	return (campos ?? []).filter((c) => c.rotulo.length <= 22 && c.valor.length <= 20 && !/@|https?:/i.test(c.valor)).slice(0, 8);
}

// ---------- Desenho ----------

/** Uma gema hexagonal: o contorno escuro, o corpo em degradê, a mesa clara no meio e o brilho em cima. */
function desenharGema(tela: Tela, c: Cor, cx: number, cy: number, rx: number, ry: number, sombra = 0) {
	if (sombra) tela.preencher([hexagono(cx, cy + sombra, rx + 2, ry + 2)], PRETO, 0.28);
	tela.preencher([hexagono(cx, cy, rx + 2, ry + 2)], misturar(c, [30, 14, 0], 0.62));
	tela.preencher([hexagono(cx, cy, rx, ry)], { linear: [0, cy - ry, 0, cy + ry], paradas: [[0, misturar(c, BRANCO, 0.5)], [1, misturar(c, PRETO, 0.22)]] });
	tela.preencher([hexagono(cx, cy + ry * 0.04, rx * 0.56, ry * 0.56)], { linear: [0, cy - ry * 0.56, 0, cy + ry * 0.56], paradas: [[0, misturar(c, BRANCO, 0.3)], [1, c]] });
	// O brilho na faceta de cima, à esquerda
	tela.preencher([[cx - rx, cy - ry / 2, cx, cy - ry, cx, cy - ry * 0.52, cx - rx * 0.56, cy - ry * 0.26]], BRANCO, 0.4);
}

/** O selo à direita do cartão: o número (escuro, com o aro claro) ou, sem número, a gema da raridade. */
function desenharSelo(camada: Tela, f: Fontes, c: Cor, numero: string | null, cx: number, cy: number) {
	if (!numero) return desenharGema(camada, c, cx, cy, 21, 26, 3);
	camada.preencher([hexagono(cx, cy + 3, 23, 28)], PRETO, 0.28);
	camada.preencher([hexagono(cx, cy, 23, 28)], misturar(c, BRANCO, 0.4));
	const escuro = misturar(c, [24, 8, 32], 0.6);
	camada.preencher([hexagono(cx, cy, 20, 25)], { linear: [0, cy - 25, 0, cy + 25], paradas: [[0, misturar(escuro, BRANCO, 0.14)], [1, escuro]] });
	const n = encaixarTexto(f.titulo, numero, 34, 30, 16);
	textoComContorno(camada, f.titulo, n.texto, cx, cy + n.tamanho * 0.36, n.tamanho, BRANCO, [16, 6, 20], 2, { alinhar: 'centro' });
}

function desenharFundo(tela: Tela, tema: Tema, w: number, h: number) {
	tela.retangulo(0, 0, w, h, {
		linear: [0, 0, 0, h],
		paradas: [
			[0, tema.fundo[0]],
			[0.5, tema.fundo[1]],
			[1, tema.fundo[2]],
		],
	});
	tela.retangulo(0, 0, w, h, { radial: [w * 0.5, h * 0.42, w * 0.6, h * 0.7], paradas: [[0, tema.brilhos[0], 0.55], [1, tema.brilhos[0], 0]] });
	// Listras diagonais claras, como o fundo das telas do jogo
	const listras: Contorno[] = [];
	for (let x = -h; x < w; x += 64) listras.push([x, h, x + 22, h, x + 22 + h, 0, x + h, 0]);
	tela.preencher(listras, BRANCO, 0.08);
}

function desenharCabecalho(tela: Tela, f: Fontes, tema: Tema, p: PedidoDeBanner, _l: Layout, pg: PaginaDoBanner) {
	const w = tela.largura;
	const direita = w - MARGEM - 4;
	// À direita: o código da conta e, embaixo, o jogo e a loja
	const codigo = encaixarTexto(f.nome, p.codigo.toUpperCase(), 300, 34, 20);
	const larguraCodigo = textoComContorno(tela, f.nome, codigo.texto, direita - 3, 62, codigo.tamanho, BRANCO, CONTORNO, 3, { alinhar: 'direita', sombra: 3 });
	const sub = [tema.rotulo, p.loja.trim().toUpperCase()].filter(Boolean).join(' · ');
	const subEncaixado = encaixarTexto(f.rotulo, sub, 340, 17, 12, 1.2);
	const larguraSub = tela.texto(f.rotulo, subEncaixado.texto, direita, 94, subEncaixado.tamanho, MARROM, { alinhar: 'direita', espaco: 1.2 });
	const ocupadoDireita = Math.max(larguraCodigo + 6, larguraSub) + 36;

	// À esquerda: a etiqueta (com a página), o nome da aba com o contorno grosso e o selo com o total
	const etiqueta = pg.paginas > 1 ? `${tema.etiqueta} · PÁGINA ${pg.pagina} DE ${pg.paginas}` : tema.etiqueta;
	tela.texto(f.rotulo, etiqueta, MARGEM + 6, 32, 16, MARROM, { alfa: 0.9, espaco: 2.4 });
	const total = String(p.aba.total);
	const larguraSelo = f.titulo.medir(total, 34) + 92;
	const titulo = encaixarTexto(f.titulo, p.aba.nome.toUpperCase(), w - MARGEM * 2 - ocupadoDireita - larguraSelo - 40, 66, 34);
	const larguraTitulo = textoComContorno(tela, f.titulo, titulo.texto, MARGEM + 8, 98, titulo.tamanho, BRANCO, CONTORNO, 4, { sombra: 5 });
	const xs = MARGEM + 8 + larguraTitulo + 24;
	tela.preencher([retanguloRedondo(xs, 56, larguraSelo, 46, 14)], CONTORNO, 0.72);
	tela.texto(f.rotulo, 'TOTAL', xs + 16, 85, 15, AMARELO, { espaco: 1.6 });
	tela.texto(f.titulo, total, xs + larguraSelo - 16, 92, 34, BRANCO, { alinhar: 'direita' });

	// Embaixo: os números da conta (troféus, vitórias...), quantos couberem na largura
	let x = MARGEM;
	const y = 120;
	for (const [k, c] of numerosDoTopo(p.campos).entries()) {
		const rotulo = encaixarTexto(f.rotulo, c.rotulo.toUpperCase(), 170, 13, 10, 1);
		const valor = encaixarTexto(f.titulo, c.valor, 200, 24, 16);
		const largura = Math.max(f.rotulo.medir(rotulo.texto, rotulo.tamanho, 1), f.titulo.medir(valor.texto, valor.tamanho)) + 52;
		if (x + largura > w - MARGEM) break;
		tela.preencher([retanguloRedondo(x, y, largura, 44, 12)], CONTORNO, 0.62);
		desenharGema(tela, GEMAS[k % GEMAS.length], x + 19, y + 22, 12, 15);
		tela.texto(f.rotulo, rotulo.texto, x + 38, y + 17, rotulo.tamanho, AMARELO, { espaco: 1 });
		tela.texto(f.titulo, valor.texto, x + 38, y + 38, valor.tamanho, BRANCO);
		x += largura + 10;
	}
}

/** Um cartão: o retrato à esquerda (some na cor do cartão) e o selo à direita, colados com os cantos redondos. */
function desenharCartao(tela: Tela, camada: Tela, f: Fontes, tema: Tema, item: ItemDoVestiario, img: Pixels | null, x: number, y: number) {
	const c = corDoCartao(item, tema);
	const w = camada.largura;
	const h = camada.altura;
	// A mesma camada serve para todos os cartões: o degradê cobre o que o anterior deixou
	const fundo: Tinta = { linear: [0, 0, 0, h], paradas: [[0, misturar(c, BRANCO, 0.16)], [1, misturar(c, PRETO, 0.1)]] };
	camada.retangulo(0, 0, w, h, fundo);
	camada.preencher([[w * 0.55, 0, w * 0.55 + 18, 0, w * 0.55 - 22, h, w * 0.55 - 40, h]], BRANCO, 0.07);
	const { nome, numero } = numeroDoItem(item);
	if (img) {
		// O retrato na altura toda do cartão (corta as sobras, mais embaixo que em cima)
		const escala = Math.max(RETRATO / img.width, h / img.height);
		const sw = RETRATO / escala;
		const sh = h / escala;
		camada.imagem(img, 0, 0, RETRATO, h, { recorte: [(img.width - sw) / 2, (img.height - sh) * 0.2, sw, sh] });
		// A borda direita do retrato some na cor do cartão
		for (let k = 0; k < 13; k++) camada.retangulo(RETRATO - 26 + k * 2, 0, 2, h, fundo, (k + 1) / 13);
	} else {
		// Sem a imagem: o nome no lugar do retrato
		const linhas = quebrarLinhas(f.nome, nome.toUpperCase(), RETRATO - 14, 18, 3);
		const topo = h / 2 - (linhas.length * 19) / 2 + 15;
		linhas.forEach((l, k) => textoComContorno(camada, f.nome, l, 9, topo + k * 19, 18, BRANCO, CONTORNO, 2));
	}
	desenharSelo(camada, f, c, numero, w - 29, h / 2);
	camada.retangulo(0, 0, w, 1, BRANCO, 0.25);
	tela.preencher([retanguloRedondo(x, y, w, h, 10)], { camada, x, y });
	tela.preencher(moldura(x, y, w, h, 10, 3), BORDA);
}

function desenharMais(tela: Tela, f: Fontes, resto: number, x: number, y: number, g: Grade) {
	tela.preencher([retanguloRedondo(x, y, g.cartao, g.altura, 10)], CONTORNO, 0.42);
	tela.preencher(moldura(x, y, g.cartao, g.altura, 10, 3), BORDA);
	const texto = encaixarTexto(f.titulo, `+${resto}`, g.cartao - 30, 36, 20);
	textoComContorno(tela, f.titulo, texto.texto, x + g.cartao / 2, y + 46, texto.tamanho, BRANCO, CONTORNO, 3, { alinhar: 'centro' });
	tela.texto(f.rotulo, 'NO SITE', x + g.cartao / 2, y + 67, 13, AMARELO, { alinhar: 'centro', espaco: 1.6 });
}

export const ESTILO_BRAWL: Estilo = {
	// 12 × 10: a coleção inteira de brawlers cabe numa imagem
	porPagina: COLUNAS * 10,
	grade(p) {
		const g: Grade = {
			cartao: CARTAO,
			altura: ALTURA,
			espaco: ESPACO,
			margem: MARGEM,
			topo: numerosDoTopo(p.campos).length ? TOPO_COM_NUMEROS : TOPO,
			larguraMinima: 1000,
			colunas: COLUNAS,
			// Até 12 por linha, como a coleção no jogo: o menor número de linhas, com elas o mais iguais possível
			colunasPara: (n) => Math.ceil(n / Math.ceil(n / COLUNAS)),
		};
		return g;
	},
	imagem: () => ({ largura: RETRATO, altura: ALTURA, cobrir: true }),
	fundo: desenharFundo,
	cabecalho: desenharCabecalho,
	cartao: desenharCartao,
	mais: desenharMais,
	extra: (p) => numerosDoTopo(p.campos).map((c) => [c.rotulo, c.valor]),
};
