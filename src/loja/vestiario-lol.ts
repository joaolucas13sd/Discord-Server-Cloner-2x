import { Tela, encaixarTexto, retanguloRedondo, type Cor, type Pixels } from '../util/tela';
import type { ItemDoVestiario } from './descricao';
import { BRANCO, cabecalhoPadrao, cantos, cor, coresDoItem, iniciais, legivel, melhoresColunas, moldura, type Estilo, type Fontes, type Grade, type Tema } from './vestiario-comum';

/**
 * O banner do League of Legends: o fundo vermelho-escuro e as skins como splash arts, 6 por linha,
 * em cartões escuros com a moldura vermelha dupla, a sombra para baixo e o nome da skin na faixa de
 * baixo (a raridade, quando o site diz, vai num selo em cima da arte).
 */

const CARTAO = 216;
const ALTURA = 264;
/** Com o espaço, cada linha de cartões começa num múltiplo de 8 (o JPG é feito de faixa em faixa). */
const ESPACO = 24;
/** Onde a arte começa, dentro da moldura. */
const RECUO = 9;
/** A faixa do nome, embaixo da arte. */
const FAIXA = 36;
const ARTE_L = CARTAO - RECUO * 2;
const ARTE_A = ALTURA - RECUO - FAIXA - 6;
const VERMELHO = cor('#bc1e2b');
const ARO_ESCURO = cor('#470000');
const ARO_CLARO = cor('#936669');
const CORPO = cor('#1d1415');
const SOMBRA = cor('#1a0507');
const PRETO: Cor = [0, 0, 0];

function desenharFundo(tela: Tela, tema: Tema, w: number, h: number) {
	tela.retangulo(0, 0, w, h, {
		linear: [0, 0, w * 0.6, h],
		paradas: [
			[0, tema.fundo[0]],
			[0.5, tema.fundo[1]],
			[1, tema.fundo[2]],
		],
	});
	// Um brilho vermelho no canto de cima e um reflexo claro em diagonal
	tela.retangulo(0, 0, w, h, { radial: [0, 0, w * 0.55, h * 0.5], paradas: [[0, tema.brilhos[0], 0.16], [1, tema.brilhos[0], 0]] });
	tela.preencher([[0, h * 0.25, w * 0.4, h * 0.1, w * 0.4, h * 0.16, 0, h * 0.33]], BRANCO, 0.022);
	tela.preencher([[0, h * 0.215, w * 0.3, h * 0.16, w * 0.3, h * 0.1625, 0, h * 0.218]], BRANCO, 0.08);
}

/** O detalhe (o contraste entre pixels vizinhos) de cada coluna da imagem, ou de cada linha, numa amostra de umas 240 linhas ou colunas. */
function detalhe(img: Pixels, porColuna: boolean): Float64Array {
	const { width: w, height: h, data } = img;
	const soma = new Float64Array(porColuna ? w : h);
	const luz = (i: number) => data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
	const passo = Math.max(1, Math.floor((porColuna ? h : w) / 240));
	for (let y = 0; y < h - 1; y += porColuna ? passo : 1) {
		for (let x = 0; x < w - 1; x += porColuna ? 1 : passo) {
			const i = (y * w + x) * 4;
			const l = luz(i);
			soma[porColuna ? x : y] += Math.abs(luz(i + 4) - l) + Math.abs(luz(i + w * 4) - l);
		}
	}
	return soma;
}

/**
 * Onde começa a janela de `tamanho` (em colunas ou linhas) com mais detalhe. Cada coluna pesa mais
 * perto de `centro` (0 a 1): o campeão quase nunca fica na beirada, e numa imagem lisa a janela
 * fica bem nesse ponto.
 */
function janelaComMaisDetalhe(perfil: Float64Array, tamanho: number, centro: number): number {
	const n = perfil.length;
	let media = 0;
	for (const v of perfil) media += v / n;
	const sigma = n * 0.3;
	const peso = Float64Array.from(perfil, (v, i) => (v + media * 0.1 + 1e-9) * Math.exp(-((i + 0.5 - n * centro) ** 2) / (2 * sigma * sigma)));
	const t = Math.min(n, Math.max(1, Math.round(tamanho)));
	let soma = 0;
	for (let i = 0; i < t; i++) soma += peso[i];
	let melhor = soma;
	let inicio = 0;
	for (let i = t; i < n; i++) {
		soma += peso[i] - peso[i - t];
		if (soma > melhor) {
			melhor = soma;
			inicio = i - t + 1;
		}
	}
	return Math.max(0, Math.min(inicio, n - tamanho));
}

/**
 * Onde cortar a arte (`sw` × `sh`, já na proporção do cartão) para cobrir o cartão. As quase
 * quadradas (o tile do Data Dragon já vem centrado no campeão) cortam no meio. Nas largas (a splash
 * art) e nas altas (a arte de carregamento), a janela vai para a parte com mais detalhe, que é onde
 * costuma estar o campeão: na largura, puxada para o meio; na altura, um pouco para cima (o rosto).
 */
export function corteDaArte(img: Pixels, sw: number, sh: number): [number, number] {
	const sobraX = img.width - sw;
	const sobraY = img.height - sh;
	const sx = sobraX > img.width * 0.12 ? janelaComMaisDetalhe(detalhe(img, true), sw, 0.5) : sobraX / 2;
	const sy = sobraY > img.height * 0.12 ? janelaComMaisDetalhe(detalhe(img, false), sh, 0.35) : sobraY / 2;
	return [sx, sy];
}

/** A moldura vermelha dupla: o aro vermelho, um fio escuro e um fio claro por dentro. */
function desenharMoldura(tela: Tela, x: number, y: number, w: number, h: number) {
	tela.preencher(moldura(x, y, w, h, 14, 3), VERMELHO);
	tela.preencher(moldura(x + 3, y + 3, w - 6, h - 6, 11, 1), ARO_ESCURO);
	tela.preencher(moldura(x + 4, y + 4, w - 8, h - 8, 10, 1), ARO_CLARO, 0.75);
}

/** Um cartão: a sombra dura, o corpo escuro com a arte (cantos redondos), o nome embaixo e a moldura. */
function desenharCartao(tela: Tela, camada: Tela, f: Fontes, tema: Tema, item: ItemDoVestiario, img: Pixels | null, x: number, y: number) {
	const w = camada.largura;
	const h = camada.altura;
	tela.preencher([retanguloRedondo(x + 6, y + 6, w, h, 14)], SOMBRA, 0.55);
	camada.retangulo(0, 0, w, h, CORPO);
	if (img) {
		// A arte cobre a área do cartão; o que sobra sai de onde tem menos detalhe (veja corteDaArte)
		const escala = Math.max(ARTE_L / img.width, ARTE_A / img.height);
		const sw = ARTE_L / escala;
		const sh = ARTE_A / escala;
		const [sx, sy] = corteDaArte(img, sw, sh);
		camada.imagem(img, RECUO, RECUO, ARTE_L, ARTE_A, { recorte: [sx, sy, sw, sh] });
	} else {
		camada.retangulo(RECUO, RECUO, ARTE_L, ARTE_A, { radial: [w / 2, RECUO + ARTE_A * 0.4, ARTE_L * 0.8, ARTE_A * 0.8], paradas: [[0, cor('#5a1a20')], [1, cor('#24151a')]] });
		camada.texto(f.titulo, iniciais(item.nome), w / 2, RECUO + ARTE_A / 2 + 26, 76, BRANCO, { alinhar: 'centro', alfa: 0.35 });
	}
	// A raridade num selo em cima da arte, como no site
	const raridade = item.raridade?.nome;
	if (raridade) {
		const r = encaixarTexto(f.rotulo, raridade.toUpperCase(), ARTE_L - 28, 11.5, 9, 0.8);
		const largura = f.rotulo.medir(r.texto, r.tamanho, 0.8) + 14;
		camada.preencher([retanguloRedondo(RECUO + 7, RECUO + 7, largura, 19, 6)], PRETO, 0.55);
		camada.texto(f.rotulo, r.texto, RECUO + 14, RECUO + 21, r.tamanho, legivel(coresDoItem(item, tema)[0]), { espaco: 0.8 });
	}
	camada.preencher(cantos(RECUO, RECUO, ARTE_L, ARTE_A, 9), CORPO);
	const nome = encaixarTexto(f.nome, item.nome.toUpperCase(), ARTE_L - 8, 17, 12);
	camada.texto(f.nome, nome.texto, w / 2, RECUO + ARTE_A + 26, nome.tamanho, BRANCO, { alinhar: 'centro', alfa: 0.92 });
	tela.preencher([retanguloRedondo(x, y, w, h, 14)], { camada, x, y });
	desenharMoldura(tela, x, y, w, h);
}

function desenharMais(tela: Tela, f: Fontes, resto: number, x: number, y: number, g: Grade) {
	tela.preencher([retanguloRedondo(x + 6, y + 6, g.cartao, g.altura, 14)], SOMBRA, 0.55);
	tela.preencher([retanguloRedondo(x, y, g.cartao, g.altura, 14)], CORPO);
	desenharMoldura(tela, x, y, g.cartao, g.altura);
	const texto = encaixarTexto(f.titulo, `+${resto}`, g.cartao - 30, 64, 30);
	tela.texto(f.titulo, texto.texto, x + g.cartao / 2, y + g.altura / 2 + 8, texto.tamanho, BRANCO, { alinhar: 'centro' });
	tela.texto(f.rotulo, 'NO SITE', x + g.cartao / 2, y + g.altura / 2 + 40, 18, BRANCO, { alinhar: 'centro', alfa: 0.65, espaco: 2 });
}

export const ESTILO_LOL: Estilo = {
	// 6 × 4, como a coleção de skins
	porPagina: 24,
	grade() {
		const g: Grade = {
			cartao: CARTAO,
			altura: ALTURA,
			espaco: ESPACO,
			margem: 40,
			topo: 136,
			larguraMinima: 720,
			colunas: 6,
			colunasPara: (n) => melhoresColunas(n, g, 1.45, 6),
		};
		return g;
	},
	imagem: () => ({ largura: ARTE_L, altura: ARTE_A, cobrir: true }),
	fundo: desenharFundo,
	// O cabeçalho de sempre, nas cores do tema (o título branco com a faixa e o selo vermelhos)
	cabecalho: cabecalhoPadrao,
	cartao: desenharCartao,
	mais: desenharMais,
};
