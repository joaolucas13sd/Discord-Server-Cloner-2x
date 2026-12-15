import path from 'node:path';
import { naFilaDeImagens } from '../util/fila-de-imagens';
import { Fonte, type Contorno } from '../util/fonte';
import { ContagemDeCores, GravadorGif, type Area } from '../util/gif';
import { Tela, elipse, misturar, retanguloRedondo, type Cor } from '../util/tela';
import type { Novidade } from './novidades';
import { inverter, quebrarLinhas } from './vestiario-comum';

/**
 * A demonstração animada de uma atualização, como a página Novidades do site mostra: a janela de
 * navegador com o endereço, o topo da loja, o painel da atualização e os itens numerados; o mouse
 * vai até cada item, clica, o item acende e a legenda embaixo conta o passo ("2/4 ..."). O bot não
 * abre navegador: tudo é desenhado aqui, com as cores, as medidas e os tempos da página, e gravado
 * como um GIF que se repete (o banner do post da atualização).
 */

// ---------- O que a demonstração mostra ----------

export interface PassoDaDemo {
	/** O item numerado do passo. */
	item: string;
	/** A legenda embaixo da janela. */
	legenda: string;
	/** O mouse vai até o item e clica (sem isso, o item só acende). */
	mouse: boolean;
	/** Quanto tempo o passo fica na tela depois de acender (ms). */
	tempo: number;
}

export interface CenaDaDemo {
	/** O endereço da barra (domínio e caminho, sem https://). */
	endereco: string;
	/** O nome da loja no topo. */
	loja: string;
	titulo: string;
	tag: string | null;
	passos: PassoDaDemo[];
}

/** Itens na demonstração automática da página (as outras atualizações têm no máximo os passos delas). */
const MAX_ITENS_AUTOMATICA = 4;
const MAX_PASSOS = 6;
/** Tempo de cada passo da demonstração automática (o da página). */
const TEMPO_AUTOMATICA = 1300;
/** Tempo de um passo da demonstração própria que não diz o dele (o da página). */
const TEMPO_PADRAO = 750;

/** A legenda de um item na demonstração automática (a página corta em 68 letras). */
const legendaDoItem = (x: string) => (x.length > 70 ? `${x.slice(0, 68)}…` : x);

/**
 * A demonstração da atualização: os passos da demonstração própria dela (a legenda de cada passo
 * vira um item numerado) ou, sem uma, a automática da página com os itens da atualização. null
 * quando não há o que mostrar (nem passos, nem itens).
 */
export function cenaDaNovidade(n: Novidade, dominio: string, loja: string): CenaDaDemo | null {
	// Uma cena que não existe no tema: a página não mostra demonstração nenhuma
	if (n.demo && !n.demo.existe) return null;
	const propria = n.demo?.passos.length ? n.demo : null;
	const passos: PassoDaDemo[] = propria
		? propria.passos.slice(0, MAX_PASSOS).map((p) => ({ item: p.legenda, legenda: p.legenda, mouse: p.mouse, tempo: p.tempo ?? TEMPO_PADRAO }))
		: n.itens.slice(0, MAX_ITENS_AUTOMATICA).map((x) => ({ item: x, legenda: legendaDoItem(x), mouse: true, tempo: TEMPO_AUTOMATICA }));
	if (!passos.length) return null;
	const caminho = propria?.url ?? `/novidades#${n.id}`;
	return { endereco: `${dominio}${caminho}`, loja, titulo: n.titulo, tag: n.tag, passos };
}

// ---------- Medidas e cores da página (em pixels do site; a imagem sai com o dobro) ----------

const ESCALA = 2;
/** A largura da janela em pixels do site (a do site num celular é parecida). */
const LARGURA_DA_JANELA = 400;
/** Espaço em volta da janela (o fundo do cartão da atualização). */
const MARGEM = 14;
/** A altura da página dentro da janela: a do site (o que passar dela fica cortado, como lá). */
const ALTURA_MAXIMA_DA_TELA = 330;
const ALTURA_MINIMA_DA_TELA = 200;

const hex = (h: string): Cor => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const PAGINA = hex('#0d0e11');
const JANELA_BORDA = hex('#2c2d33');
const PRETO = hex('#000000');
const BARRA = hex('#18191c');
const BARRA_BORDA = hex('#26272c');
const PONTO_A = hex('#ff2c01');
const PONTO_B = hex('#eb3701');
const URL_FUNDO = hex('#0b0c0e');
const URL_TEXTO = hex('#8d8e93');
const TEXTO = hex('#e8e9ec');
const BRANCO = hex('#ffffff');
const TOPO_BORDA = hex('#1d1e22');
const LUPA_FUNDO = hex('#18191c');
const DESTAQUE = hex('#ff422a');
const ESCURO = hex('#140404');
const PAINEL_BORDA = hex('#5a261f');
const CINZA = hex('#a1a2a8');
const ITEM_BORDA = hex('#23242a');
const ITEM_FUNDO = hex('#111216');
const REP_BORDA = hex('#2c2d33');
const REP_FUNDO = hex('#141519');
const REP_TEXTO = hex('#c4c5ca');
const MOUSE_BORDA = hex('#0b0c0e');

const E = (v: number) => v * ESCALA;

// Medidas do CSS da página (pixels do site)
/** A barra do navegador: 8 em cima, a pílula do endereço (19) e 8 embaixo. */
const BARRA_ALTURA = 8 + 19 + 8;
/** O topo da loja: 9 em cima, os botões de 26 e 9 embaixo, mais a borda. */
const TOPO_ALTURA = 9 + 26 + 9 + 1;
const ITEM_LINHA = 12 * 1.35;
const LEGENDA_LINHA = 14 * 1.35;

// ---------- Fontes (Inter, a da página) ----------

const PASTA_DAS_FONTES = path.join(__dirname, '..', '..', 'assets', 'fontes');
let fontes: { texto: Fonte; negrito: Fonte; pesado: Fonte } | undefined;
const lerFontes = () =>
	(fontes ??= {
		texto: Fonte.ler(path.join(PASTA_DAS_FONTES, 'inter-400.woff')),
		negrito: Fonte.ler(path.join(PASTA_DAS_FONTES, 'inter-700.woff')),
		pesado: Fonte.ler(path.join(PASTA_DAS_FONTES, 'inter-800.woff')),
	});

// ---------- Formas ----------

/** O contorno no sentido dos outros (área positiva), para as peças de um traço se somarem sem furos. */
function noSentido(c: Contorno): Contorno {
	let area = 0;
	for (let k = 0; k < c.length; k += 2) {
		const j = (k + 2) % c.length;
		area += c[k] * c[j + 1] - c[j] * c[k + 1];
	}
	return area < 0 ? inverter(c) : c;
}

/** Um traço grosso por uma linha de pontos, com pontas e juntas redondas. */
function traco(pontos: readonly number[], espessura: number, fechado = false): Contorno[] {
	const r = espessura / 2;
	const partes: Contorno[] = [];
	const n = pontos.length / 2;
	for (let k = 0; k < (fechado ? n : n - 1); k++) {
		const x0 = pontos[k * 2];
		const y0 = pontos[k * 2 + 1];
		const x1 = pontos[((k + 1) % n) * 2];
		const y1 = pontos[((k + 1) % n) * 2 + 1];
		const l = Math.hypot(x1 - x0, y1 - y0) || 1;
		const nx = (-(y1 - y0) / l) * r;
		const ny = ((x1 - x0) / l) * r;
		partes.push(noSentido([x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny]));
	}
	for (let k = 0; k < n; k++) partes.push(elipse(pontos[k * 2], pontos[k * 2 + 1], r));
	return partes;
}

/** Retângulo com cantos redondos de raio `cima` nos dois de cima e `baixo` nos dois de baixo. */
function cantosSo(x: number, y: number, w: number, h: number, cima: number, baixo: number): Contorno {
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
	canto(x + w - cima, y + cima, cima, -Math.PI / 2);
	canto(x + w - baixo, y + h - baixo, baixo, 0);
	canto(x + baixo, y + h - baixo, baixo, Math.PI / 2);
	canto(x + cima, y + cima, cima, Math.PI);
	return c;
}

/** Um arco (de a0 a a1, em radianos) como pontos. */
function arco(cx: number, cy: number, r: number, a0: number, a1: number, passos: number): number[] {
	const p: number[] = [];
	for (let k = 0; k <= passos; k++) {
		const a = a0 + ((a1 - a0) * k) / passos;
		p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
	}
	return p;
}

/** Um anel (círculo só com a borda). */
const anel = (cx: number, cy: number, r: number, espessura: number): Contorno[] => [elipse(cx, cy, r + espessura / 2), inverter(elipse(cx, cy, Math.max(0.01, r - espessura / 2)))];

/** A lupa do topo (o desenho de 24×24 da página, no tamanho pedido). */
function lupa(tela: Tela, x: number, y: number, tamanho: number, cor: Cor) {
	const e = tamanho / 24;
	const w = 2.4 * e;
	tela.preencher([...anel(x + 11 * e, y + 11 * e, 7 * e, w), ...traco([x + 20 * e, y + 20 * e, x + 16.5 * e, y + 16.5 * e], w)], cor);
}

/** O carrinho do topo (o desenho de 24×24 da página). */
function carrinho(tela: Tela, x: number, y: number, tamanho: number, cor: Cor) {
	const e = tamanho / 24;
	const w = 2.4 * e;
	const P = (px: number, py: number) => [x + px * e, y + py * e];
	// M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 2-1.6L22 7H6
	const caminho = [
		...P(2, 3),
		...P(5, 3),
		...P(7.7, 15.4),
		...arco(x + 9.7 * e, y + 15 * e, 2 * e, Math.PI - 0.2, Math.PI / 2, 4),
		...P(18.3, 17),
		...arco(x + 18.3 * e, y + 15 * e, 2 * e, Math.PI / 2, 0.2, 4),
		...P(22, 7),
		...P(6, 7),
	];
	tela.preencher([...traco(caminho, w), ...anel(x + 9 * e, y + 20 * e, 1.5 * e, w), ...anel(x + 18 * e, y + 20 * e, 1.5 * e, w)], cor);
}

/** Um texto que não cabe ganha reticências. */
function cortar(fonte: Fonte, texto: string, largura: number, tamanho: number): string {
	if (fonte.medir(texto, tamanho) <= largura) return texto;
	const letras = [...texto];
	while (letras.length > 1 && fonte.medir(`${letras.join('').trimEnd()}…`, tamanho) > largura) letras.pop();
	return `${letras.join('').trimEnd()}…`;
}

// ---------- O desenho ----------

/** Onde fica cada parte (em pixels da imagem). */
interface Layout {
	largura: number;
	altura: number;
	janela: Area;
	/** A página dentro da janela (abaixo da barra do navegador). */
	tela: Area;
	itens: (Area & { linhas: string[] })[];
	/** A faixa da legenda (embaixo da janela). */
	legenda: Area & { linhas: string[][] };
	/** O botão Ver de novo. */
	rep: Area;
	tituloLinhas: string[];
}

function medir(cena: CenaDaDemo): Layout {
	const f = lerFontes();
	const largura = E(LARGURA_DA_JANELA + MARGEM * 2);
	const jx = E(MARGEM);
	const jw = E(LARGURA_DA_JANELA);
	const jy = E(MARGEM);
	// Dentro da página: 12 de cada lado
	const conteudoX = jx + E(1 + 12);
	const conteudoW = jw - E(2 + 24);
	// O painel da atualização: borda 1, 12 por dentro, o título (14, até 2 linhas) e a tag
	const tituloLinhas = quebrarLinhas(f.negrito, cena.titulo, conteudoW - E(26), E(14), 2);
	const painelH = E(1 + 12) + tituloLinhas.length * E(14 * 1.35) + (cena.tag ? E(3 + 10 * 1.35) : 0) + E(12 + 1);
	// Os itens: borda 1, 7 em cima e embaixo, 8 dos lados, a bolinha de 22 e 8 de espaço
	let y = E(TOPO_ALTURA + 10) + painelH + E(8);
	const textoW = conteudoW - E(2 + 16 + 22 + 8);
	const itens = cena.passos.map((p) => {
		const linhas = quebrarLinhas(f.texto, p.item, textoW, E(12), 6);
		const h = E(2 + 14) + Math.max(E(20), linhas.length * E(ITEM_LINHA));
		const item = { x: conteudoX, y, w: conteudoW, h, linhas };
		y += h + E(6);
		return item;
	});
	const telaH = Math.min(E(ALTURA_MAXIMA_DA_TELA), Math.max(E(ALTURA_MINIMA_DA_TELA), y - E(6) + E(12)));
	const ty = jy + E(1 + BARRA_ALTURA + 1);
	for (const it of itens) it.y += ty;
	const jh = E(1 + BARRA_ALTURA + 1) + telaH + E(1);
	// A legenda: o número do passo, o texto (até 3 linhas) e o botão Ver de novo à direita
	const repW = Math.ceil(f.negrito.medir('Ver de novo', E(12.5))) + E(24 + 2);
	const total = cena.passos.length;
	const numeroW = Math.max(...cena.passos.map((_, k) => f.pesado.medir(`${k + 1}/${total}`, E(11)))) + E(14);
	const legTextoW = jw - repW - E(10) - numeroW - E(8);
	const legLinhas = cena.passos.map((p) => quebrarLinhas(f.negrito, p.legenda, legTextoW, E(14), 3));
	const legH = Math.max(E(38), Math.max(...legLinhas.map((l) => l.length)) * E(LEGENDA_LINHA));
	const legY = jy + jh + E(10);
	const repH = E(12.5 * 1.35 + 16 + 2);
	return {
		largura,
		altura: Math.ceil(legY + legH + E(MARGEM)),
		janela: { x: jx, y: jy, w: jw, h: jh },
		tela: { x: jx + E(1), y: ty, w: jw - E(2), h: telaH },
		itens,
		legenda: { x: jx, y: legY, w: jw, h: legH, linhas: legLinhas },
		rep: { x: jx + jw - repW, y: legY + (legH - repH) / 2, w: repW, h: repH },
		tituloLinhas,
	};
}

/** A faixa abaixo da página (da borda de baixo da janela para baixo): o que um item desenhar ali é tapado. */
function embaixoDaTela(l: Layout): Area {
	const y = Math.ceil(l.tela.y + l.tela.h);
	return { x: 0, y, w: l.largura, h: l.altura - y };
}

/** A parte de um retângulo que cai na faixa de baixo (ou null). */
function parteDeBaixo(l: Layout, r: Area): Area | null {
	const y0 = Math.max(r.y, embaixoDaTela(l).y);
	return r.y + r.h > y0 ? { x: r.x, y: y0, w: r.w, h: r.y + r.h - y0 } : null;
}

/** A cena parada: janela, topo, painel e itens apagados (sem legenda e sem mouse). */
function desenharFundo(cena: CenaDaDemo, l: Layout): Tela {
	const f = lerFontes();
	const tela = new Tela(l.largura, l.altura, PAGINA);
	const { x: jx, y: jy, w: jw, h: jh } = l.janela;
	// A janela: borda de 1 e cantos de 16; a barra do navegador em cima e a página (preta) embaixo
	const barraH = E(BARRA_ALTURA);
	tela.preencher([retanguloRedondo(jx, jy, jw, jh, E(16))], JANELA_BORDA);
	tela.preencher([cantosSo(jx + E(1), jy + E(1), jw - E(2), barraH, E(15), 0)], BARRA);
	tela.retangulo(Math.round(jx + E(1)), Math.round(jy + E(1) + barraH), Math.round(jw - E(2)), E(1), BARRA_BORDA);
	tela.preencher([cantosSo(l.tela.x, l.tela.y, l.tela.w, l.tela.h, 0, E(15))], PRETO);
	// Os três pontos e o endereço
	const meio = jy + E(1) + barraH / 2;
	for (let k = 0; k < 3; k++) {
		const px = jx + E(1 + 10 + 4.5 + k * 15);
		tela.preencher([elipse(px, meio, E(4.5))], {
			linear: [px - E(4.5), 0, px + E(4.5), 0],
			paradas: [
				[0, PONTO_A],
				[1, PONTO_B],
			],
		});
	}
	const ux = jx + E(1 + 10 + 9 * 3 + 6 * 2 + 6);
	const uw = jx + jw - E(1 + 10) - ux;
	tela.preencher([retanguloRedondo(ux, meio - E(9.5), uw, E(19), E(8))], URL_FUNDO);
	tela.texto(f.texto, cortar(f.texto, cena.endereco, uw - E(20), E(11)), ux + E(10), meio + E(4), E(11), URL_TEXTO);
	// O topo da loja: o nome, a lupa e o carrinho
	const { x: tx, y: topoY, w: tw } = l.tela;
	tela.retangulo(Math.round(tx), Math.round(topoY), Math.round(tw), E(TOPO_ALTURA - 1), URL_FUNDO);
	tela.retangulo(Math.round(tx), Math.round(topoY + E(TOPO_ALTURA - 1)), Math.round(tw), E(1), TOPO_BORDA);
	const iconeY = topoY + E(9);
	const carrX = tx + tw - E(12 + 26);
	const lupaX = carrX - E(8 + 26);
	tela.texto(f.negrito, cortar(f.negrito, cena.loja, lupaX - E(8) - (tx + E(12)), E(13)), tx + E(12), iconeY + E(13 + 4.5), E(13), TEXTO);
	tela.preencher([retanguloRedondo(lupaX, iconeY, E(26), E(26), E(8))], LUPA_FUNDO);
	lupa(tela, lupaX + E(6), iconeY + E(6), E(14), TEXTO);
	tela.preencher([retanguloRedondo(carrX, iconeY, E(26), E(26), E(8))], DESTAQUE);
	carrinho(tela, carrX + E(6), iconeY + E(6), E(14), ESCURO);
	// O painel da atualização (borda vermelha escura, fundo em degradê)
	const px = tx + E(12);
	const pw = tw - E(24);
	const py = topoY + E(TOPO_ALTURA + 10);
	const ph = l.itens[0].y - E(8) - py;
	tela.preencher([retanguloRedondo(px, py, pw, ph, E(12))], PAINEL_BORDA);
	tela.preencher([retanguloRedondo(px + E(1), py + E(1), pw - E(2), ph - E(2), E(11))], {
		linear: [px, py, px + pw * 0.5 + ph * 0.5, py + ph * 0.5 + pw * 0.5],
		paradas: [
			[0, misturar(PRETO, DESTAQUE, 0.12)],
			[1, PAGINA],
		],
	});
	let ly = py + E(1 + 12);
	for (const linha of l.tituloLinhas) {
		tela.texto(f.negrito, linha, px + E(13), ly + E(14 * 1.35 * 0.5 + 5), E(14), BRANCO);
		ly += E(14 * 1.35);
	}
	if (cena.tag) tela.texto(f.texto, cortar(f.texto, cena.tag, pw - E(26), E(10)), px + E(13), ly + E(3) + E(10 * 1.35 * 0.5 + 3.6), E(10), CINZA);
	// Os itens que passam da altura da página ficam cortados nela (como na página)
	const baixo = embaixoDaTela(l);
	const guardado = tela.dados.slice(baixo.y * l.largura * 4);
	l.itens.forEach((_, k) => desenharItem(tela, l, k, 0));
	tela.dados.set(guardado, baixo.y * l.largura * 4);
	return tela;
}

/** O retângulo que um item ocupa, com o brilho de 3 px em volta (o que muda quando ele acende). */
function areaDoItem(l: Layout, k: number): Area {
	const it = l.itens[k];
	return { x: Math.floor(it.x - E(3)), y: Math.floor(it.y - E(3)), w: Math.ceil(it.w + E(6)) + 1, h: Math.ceil(it.h + E(6)) + 1 };
}

/** Um item numerado; `aceso` de 0 (normal) a 1 (destacado, como o item clicado na página). */
function desenharItem(tela: Tela, l: Layout, k: number, aceso: number) {
	const f = lerFontes();
	const it = l.itens[k];
	if (aceso > 0) tela.preencher([retanguloRedondo(it.x - E(3), it.y - E(3), it.w + E(6), it.h + E(6), E(12)), inverter(retanguloRedondo(it.x, it.y, it.w, it.h, E(9)))], DESTAQUE, 0.2 * aceso);
	tela.preencher([retanguloRedondo(it.x, it.y, it.w, it.h, E(9))], misturar(ITEM_BORDA, DESTAQUE, aceso));
	tela.preencher([retanguloRedondo(it.x + E(1), it.y + E(1), it.w - E(2), it.h - E(2), E(8))], misturar(ITEM_FUNDO, misturar(PRETO, DESTAQUE, 0.08), aceso));
	// O número numa bolinha de 20
	const bx = it.x + E(1 + 8 + 10);
	const by = it.y + E(1 + 7 + 10);
	tela.preencher([elipse(bx, by, E(10))], DESTAQUE);
	tela.texto(f.pesado, String(k + 1), bx, by + E(3.8), E(10.5), ESCURO, { alinhar: 'centro' });
	let y = it.y + E(1 + 7);
	for (const linha of it.linhas) {
		tela.texto(f.texto, linha, it.x + E(1 + 8 + 22 + 8), y + E(ITEM_LINHA / 2 + 4.3), E(12), TEXTO);
		y += E(ITEM_LINHA);
	}
}

/** O botão Ver de novo e a legenda do passo `k` (null: nenhuma); `entrada` de 0 a 1 (ela aparecendo). */
function desenharLegenda(tela: Tela, l: Layout, k: number | null, entrada: number) {
	const f = lerFontes();
	const r = l.rep;
	tela.preencher([retanguloRedondo(r.x, r.y, r.w, r.h, E(10))], REP_BORDA);
	tela.preencher([retanguloRedondo(r.x + E(1), r.y + E(1), r.w - E(2), r.h - E(2), E(9))], REP_FUNDO);
	tela.texto(f.negrito, 'Ver de novo', r.x + r.w / 2, r.y + r.h / 2 + E(4.5), E(12.5), REP_TEXTO, { alinhar: 'centro' });
	if (k === null) return;
	const g = l.legenda;
	const alfa = Math.min(1, Math.max(0, entrada));
	// Sobe 4 px enquanto aparece (como na página)
	const meio = g.y + g.h / 2 + E(4) * (1 - alfa);
	const numero = `${k + 1}/${g.linhas.length}`;
	const nw = f.pesado.medir(numero, E(11)) + E(14);
	const nh = E(11 * 1.35 + 6);
	tela.preencher([retanguloRedondo(g.x, meio - nh / 2, nw, nh, E(7))], DESTAQUE, alfa);
	tela.texto(f.pesado, numero, g.x + nw / 2, meio + E(4), E(11), ESCURO, { alinhar: 'centro', alfa });
	const linhas = g.linhas[k];
	let y = meio - (linhas.length * E(LEGENDA_LINHA)) / 2;
	for (const linha of linhas) {
		tela.texto(f.negrito, linha, g.x + nw + E(8), y + E(LEGENDA_LINHA / 2 + 5), E(14), BRANCO, { alfa });
		y += E(LEGENDA_LINHA);
	}
}

const areaDaLegenda = (l: Layout): Area => ({ x: Math.floor(l.legenda.x), y: Math.floor(l.legenda.y - E(5)), w: Math.ceil(l.legenda.w), h: Math.ceil(l.legenda.h + E(10)) });

// ---------- O mouse ----------

/** O desenho do mouse já com a sombra, como imagem com transparência. */
interface Sprite {
	w: number;
	h: number;
	/** Onde fica a ponta do mouse dentro da imagem. */
	px: number;
	py: number;
	data: Uint8Array;
}

/** A seta da página (desenho de 24×24, mostrado em 22 px). */
const SETA = [5, 2.5, 5, 19.7, 9.6, 15.3, 12.6, 22.2, 15.7, 20.9, 12.7, 14.1, 19.1, 14.1];

/** O mouse em `escala` (o clique encolhe para 82%, pelo meio), branco com borda escura e sombra. */
function spriteDoMouse(escala: number): Sprite {
	const tamanho = E(22) * escala;
	const e = tamanho / 24;
	const folga = Math.ceil(E(7));
	const w = Math.ceil(tamanho) + folga * 2;
	const h = w;
	const ox = folga + (E(22) - tamanho) / 2;
	const oy = ox;
	const pts = SETA.map((v, k) => (k % 2 ? oy : ox) + v * e);
	const contorno = noSentido(pts);
	const espessura = 1.6 * e;
	// A silhueta (desenho + borda) e as cores (branco por dentro, borda escura)
	const mascara = new Tela(w, h, PRETO);
	mascara.preencher([contorno, ...traco(pts, espessura, true)], BRANCO);
	const cor = new Tela(w, h, MOUSE_BORDA);
	cor.preencher([contorno], BRANCO);
	cor.preencher(traco(pts, espessura, true), MOUSE_BORDA);
	// A sombra: a silhueta borrada, 2 px para baixo, com 60%
	const a = new Float32Array(w * h);
	for (let i = 0; i < w * h; i++) a[i] = mascara.dados[i * 4] / 255;
	const sombra = borrar(a, w, h, Math.max(1, Math.round(E(1.5))));
	const desce = Math.round(E(2));
	const data = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			const am = a[i];
			const as = y >= desce ? sombra[(y - desce) * w + x] * 0.6 : 0;
			const alfa = am + as * (1 - am);
			if (alfa <= 0) continue;
			const p = i * 4;
			data[p] = (cor.dados[p] * am) / alfa;
			data[p + 1] = (cor.dados[p + 1] * am) / alfa;
			data[p + 2] = (cor.dados[p + 2] * am) / alfa;
			data[p + 3] = Math.round(alfa * 255);
		}
	}
	return { w, h, px: ox + 5 * e, py: oy + 2.5 * e, data };
}

/** Desfoque de caixa (3 passadas: quase um gaussiano). */
function borrar(a: Float32Array, w: number, h: number, r: number): Float32Array {
	let src = a;
	for (let passada = 0; passada < 3; passada++) {
		const tmp = new Float32Array(w * h);
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				let s = 0;
				for (let k = -r; k <= r; k++) s += src[y * w + Math.min(w - 1, Math.max(0, x + k))];
				tmp[y * w + x] = s / (2 * r + 1);
			}
		}
		const out = new Float32Array(w * h);
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				let s = 0;
				for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x];
				out[y * w + x] = s / (2 * r + 1);
			}
		}
		src = out;
	}
	return src;
}

// ---------- A animação (os tempos da página) ----------

/** cubic-bezier(x1, y1, x2, y2) do CSS: o progresso da transição no tempo x (0 a 1). */
function bezier(x1: number, y1: number, x2: number, y2: number) {
	const ponto = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
	return (x: number) => {
		if (x <= 0) return 0;
		if (x >= 1) return 1;
		let lo = 0;
		let hi = 1;
		for (let k = 0; k < 30; k++) {
			const m = (lo + hi) / 2;
			if (ponto(x1, x2, m) < x) lo = m;
			else hi = m;
		}
		return ponto(y1, y2, (lo + hi) / 2);
	};
}
const MOVIMENTO = bezier(0.45, 0.05, 0.25, 1);
const SUAVE = bezier(0.25, 0.1, 0.25, 1);
const SAINDO = bezier(0, 0, 0.58, 1);

/** As transições (a legenda entrando, o item acendendo) em 3 degraus: quase igual de ver e o GIF fica bem menor. */
const degraus = (v: number) => Math.ceil(v * 3 - 1e-9) / 3;

/** O mouse anda 850 ms, clica aos 900, o passo acontece 180 depois; sem mouse, 300 depois. No fim, 2600 parado. */
const T_ANDAR = 850;
const T_CLIQUE = 900;
const T_DEPOIS_DO_CLIQUE = 180;
const T_SEM_MOUSE = 300;
const T_FIM = 2600;
const T_LEGENDA = 350;
const T_DESTAQUE = 300;
const T_ONDA = 500;
const T_APERTO = 250;
/** Um quadro a cada 40 ms (25 por segundo) enquanto algo se mexe. */
const QUADRO = 40;

interface Estado {
	/** Quanto cada item está aceso (0 a 1). */
	acesos: number[];
	legenda: number;
	entrada: number;
	mouse: { x: number; y: number; escala: number };
	/** A onda do clique: onde e quanto (0 a 1) já andou. */
	onda: { x: number; y: number; t: number } | null;
}

/** Onde o mouse para em cada item (55% da largura e da altura, como a página; num item cortado, na parte que aparece). */
function alvo(l: Layout, k: number) {
	const it = l.itens[k];
	return { x: it.x + Math.min(it.w * 0.55, it.w - E(6)), y: Math.min(it.y + it.h * 0.55, l.tela.y + l.tela.h - E(14)) };
}

/** Quando cada passo começa e quando o item dele acende (ms), e a duração da volta inteira. */
function linhaDoTempo(cena: CenaDaDemo) {
	const inicios: number[] = [];
	const acende: number[] = [];
	let t = 0;
	for (const p of cena.passos) {
		inicios.push(t);
		const quando = p.mouse ? T_CLIQUE + T_DEPOIS_DO_CLIQUE : T_SEM_MOUSE;
		acende.push(t + quando);
		t += quando + p.tempo;
	}
	return { inicios, acende, total: t + T_FIM };
}

/**
 * O estado da animação no instante t (ms). A volta não tem emenda: o mouse começa onde terminou
 * (no item do último passo com mouse) e, na página nova, vai até o primeiro.
 */
function estadoEm(cena: CenaDaDemo, l: Layout, tempo: ReturnType<typeof linhaDoTempo>, t: number): Estado {
	const n = cena.passos.length;
	let k = 0;
	while (k + 1 < n && t >= tempo.inicios[k + 1]) k++;
	const local = t - tempo.inicios[k];
	const acesos = tempo.acende.map((quando) => (t >= quando ? degraus(SUAVE(Math.min(1, (t - quando) / T_DESTAQUE))) : 0));
	// Onde o mouse estava antes deste passo: no alvo do último passo com mouse (dando a volta)
	const ultimoComMouse = (antesDe: number) => {
		for (let j = 1; j <= n; j++) {
			const i = (antesDe - j + n) % n;
			if (cena.passos[i].mouse) return i;
		}
		return null;
	};
	const anterior = ultimoComMouse(k);
	const inicio = anterior === null ? { x: l.tela.x + E(15), y: l.tela.y + E(19) } : alvo(l, anterior);
	let mouse = { ...inicio, escala: 1 };
	let onda: Estado['onda'] = null;
	if (cena.passos[k].mouse) {
		const para = alvo(l, k);
		const p = MOVIMENTO(Math.min(1, local / T_ANDAR));
		mouse = { x: inicio.x + (para.x - inicio.x) * p, y: inicio.y + (para.y - inicio.y) * p, escala: 1 };
		const dc = local - T_CLIQUE;
		if (dc >= 0 && dc < T_APERTO) mouse.escala = 1 - 0.18 * Math.sin((dc / T_APERTO) * Math.PI);
		if (dc >= 0 && dc < T_ONDA) onda = { x: para.x, y: para.y, t: SAINDO(dc / T_ONDA) };
	}
	return { acesos, legenda: k, entrada: degraus(SUAVE(Math.min(1, local / T_LEGENDA))), mouse, onda };
}

// ---------- O GIF ----------

/** Copia um retângulo de uma imagem para a outra (do mesmo tamanho). */
function copiar(de: Uint8ClampedArray, para: Uint8ClampedArray, largura: number, altura: number, r: Area) {
	const x0 = Math.max(0, r.x);
	const y0 = Math.max(0, r.y);
	const x1 = Math.min(largura, r.x + r.w);
	const y1 = Math.min(altura, r.y + r.h);
	if (x1 <= x0) return;
	for (let y = y0; y < y1; y++) para.set(de.subarray((y * largura + x0) * 4, (y * largura + x1) * 4), (y * largura + x0) * 4);
}

/** A parte do retângulo que fica dentro da imagem. */
function dentro(r: Area, largura: number, altura: number): Area {
	const x = Math.max(0, r.x);
	const y = Math.max(0, r.y);
	return { x, y, w: Math.max(0, Math.min(largura, r.x + r.w) - x), h: Math.max(0, Math.min(altura, r.y + r.h) - y) };
}

/** Os pixels de um retângulo (dentro da imagem), para colar de volta depois. */
function recortar(de: Uint8ClampedArray, largura: number, r: Area): Uint8ClampedArray {
	const pedaco = new Uint8ClampedArray(r.w * r.h * 4);
	for (let y = 0; y < r.h; y++) pedaco.set(de.subarray(((r.y + y) * largura + r.x) * 4, ((r.y + y) * largura + r.x + r.w) * 4), y * r.w * 4);
	return pedaco;
}

/** Cola de volta um pedaço recortado. */
function colar(pedaco: Uint8ClampedArray, para: Uint8ClampedArray, largura: number, r: Area) {
	for (let y = 0; y < r.h; y++) para.set(pedaco.subarray(y * r.w * 4, (y + 1) * r.w * 4), ((r.y + y) * largura + r.x) * 4);
}

const juntar = (a: Area, b: Area): Area => {
	const x = Math.min(a.x, b.x);
	const y = Math.min(a.y, b.y);
	return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Deixa o resto do bot trabalhar (o GIF é feito aos pedaços). */
const ceder = () => new Promise<void>((ok) => setImmediate(ok));

/** O GIF da demonstração (repete para sempre). Leva por volta de meio segundo, aos pedaços. */
export async function gifDaDemo(cena: CenaDaDemo): Promise<Buffer> {
	if (!cena.passos.length) throw new Error('a demonstração não tem passos');
	const l = medir(cena);
	const tempo = linhaDoTempo(cena);
	const fundo = desenharFundo(cena, l);
	await ceder();
	const { largura, altura } = l;
	// O quadro: a cena (só o que mudou é redesenhado) com o mouse por cima. O pedaço que fica embaixo
	// do mouse é guardado e volta no quadro seguinte (assim basta uma tela além do fundo).
	const quadro = new Tela(largura, altura, PAGINA);
	const n = cena.passos.length;
	// A paleta: o fundo, tudo aceso e tudo um terço aceso (com as legendas)
	const cores = new ContagemDeCores();
	cores.contar(fundo.dados);
	for (const aceso of [1, 1 / 3]) {
		quadro.dados.set(fundo.dados);
		for (let k = 0; k < n; k++) desenharItem(quadro, l, k, aceso);
		desenharLegenda(quadro, l, 0, aceso);
		cores.contar(quadro.dados);
	}
	const gravador = new GravadorGif(largura, altura, cores.paleta(256));
	await ceder();
	quadro.dados.set(fundo.dados);
	const sprites = new Map<number, Sprite>();
	const sprite = (escala: number) => {
		const chave = Math.round(escala * 20) / 20;
		let s = sprites.get(chave);
		if (!s) sprites.set(chave, (s = spriteDoMouse(chave)));
		return s;
	};
	const acesos = new Array<number>(n).fill(0);
	let legenda: { k: number | null; entrada: number } = { k: null, entrada: -1 };
	/** Onde o mouse (e a onda) foi desenhado no quadro anterior e o que ficou embaixo dele. */
	let mouseAntes: { area: Area; embaixo: Uint8ClampedArray } | null = null;
	let feitos = 0;
	for (let t = 0; t < tempo.total; t += QUADRO) {
		const estado = estadoEm(cena, l, tempo, t);
		const mudou: Area[] = [];
		// Tira o mouse do quadro anterior: a cena volta a ficar limpa
		if (mouseAntes) {
			colar(mouseAntes.embaixo, quadro.dados, largura, mouseAntes.area);
			mudou.push(mouseAntes.area);
		}
		estado.acesos.forEach((a, k) => {
			if (a === acesos[k]) return;
			const area = areaDoItem(l, k);
			copiar(fundo.dados, quadro.dados, largura, altura, area);
			desenharItem(quadro, l, k, a);
			const cortado = parteDeBaixo(l, area);
			if (cortado) copiar(fundo.dados, quadro.dados, largura, altura, cortado);
			acesos[k] = a;
			mudou.push(area);
		});
		if (estado.legenda !== legenda.k || estado.entrada !== legenda.entrada) {
			const area = areaDaLegenda(l);
			copiar(fundo.dados, quadro.dados, largura, altura, area);
			desenharLegenda(quadro, l, estado.legenda, estado.entrada);
			legenda = { k: estado.legenda, entrada: estado.entrada };
			mudou.push(area);
		}
		// A onda do clique (o anel que cresce e some) e o mouse por cima de tudo
		const s = sprite(estado.mouse.escala);
		const mx = Math.round(estado.mouse.x - s.px);
		const my = Math.round(estado.mouse.y - s.py);
		let area: Area = { x: mx, y: my, w: s.w, h: s.h };
		let onda: { x: number; y: number; raio: number; borda: number; alfa: number } | null = null;
		if (estado.onda) {
			const crescer = 0.3 + 1.5 * estado.onda.t;
			const raio = E(11) * crescer;
			// O centro da onda fica um pouco para a esquerda da ponta (como na página)
			onda = { x: estado.onda.x - E(2.6), y: estado.onda.y - E(0.3), raio, borda: E(2) * crescer, alfa: 1 - estado.onda.t };
			const r = Math.ceil(raio + E(2));
			area = juntar(area, { x: Math.floor(onda.x - r), y: Math.floor(onda.y - r), w: r * 2 + 2, h: r * 2 + 2 });
		}
		// Guarda o que fica embaixo antes de desenhar por cima
		area = dentro(area, largura, altura);
		const embaixo = recortar(quadro.dados, largura, area);
		if (onda) quadro.preencher(anel(onda.x, onda.y, onda.raio - onda.borda / 2, onda.borda), DESTAQUE, onda.alfa);
		quadro.imagem({ width: s.w, height: s.h, data: s.data }, mx, my, s.w, s.h);
		mouseAntes = { area, embaixo };
		mudou.push(area);
		gravador.quadro(quadro.dados, QUADRO, mudou);
		if (++feitos % 8 === 0) await ceder();
	}
	return gravador.terminar();
}

// ---------- Para o post ----------

/** Os GIFs já feitos (a mesma atualização vai para vários servidores), pela cena. */
const feitos = new Map<string, Buffer>();
const MAX_GUARDADOS = 4;

/**
 * O GIF da demonstração da atualização para o banner do post, ou null se ela não tem o que
 * mostrar ou se algo deu errado (aí o post sai com o banner de sempre). Ele é feito na fila de
 * imagens do bot (uma imagem por vez, e a memória é limpa logo depois): cada um usa umas três
 * imagens do tamanho dele enquanto é desenhado.
 */
export async function gifDaNovidade(n: Novidade, dominio: string, loja: string): Promise<Buffer | null> {
	const cena = cenaDaNovidade(n, dominio, loja);
	if (!cena) return null;
	const chave = JSON.stringify(cena);
	const pronto = feitos.get(chave);
	if (pronto) return pronto;
	const gif = await naFilaDeImagens(`gif:${chave}`, () => gifDaDemo(cena), (e) => console.error(`Não consegui fazer a animação da atualização "${n.titulo}":`, e));
	if (gif) {
		feitos.set(chave, gif);
		while (feitos.size > MAX_GUARDADOS) feitos.delete(feitos.keys().next().value!);
	}
	return gif;
}
