import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { naPastaDeDados } from '../armazenamento';
import { Fonte, type Contorno } from '../util/fonte';
import { Tela, brilho, encaixarTexto, lerCor, misturar, retanguloRedondo, type Cor, type Pixels } from '../util/tela';
import { lerPngReduzido } from '../util/png';
import { GravadorJpeg } from '../util/jpeg';
import { coletarLixo } from '../util/memoria';
import { baixarImagem, lerPixels } from './cor-da-capa';
import type { AbaDaConta, ItemDoVestiario } from './descricao';

/**
 * O banner de uma aba do vestiário das contas (Trajes, Picaretas...): uma imagem só, com os itens
 * em cartões no estilo do armário do jogo (a cor da raridade, a imagem, o nome e a raridade).
 * Cada jogo tem o seu tema de cores, e os jogos da Steam aparecem como capas. Até 24 itens por
 * imagem: com mais, a aba vira páginas (uma imagem por página, feita quando alguém abre). Cada
 * imagem fica guardada no disco: abrir de novo a mesma página (sem mudanças) não gera outra.
 */

/** Muda quando o desenho muda: as imagens guardadas da versão anterior deixam de valer. */
const VERSAO = 2;
const PASTA = naPastaDeDados('vestiario');
const MAX_ARQUIVOS = 300;
const VALIDADE = 7 * 24 * 60 * 60_000;
/** Itens por imagem: passando disso, a aba ganha mais páginas (◀ ▶), cada uma com a sua imagem. */
export const POR_PAGINA = 24;
/** Colunas das abas com mais de uma página: a mesma grade (6 × 4) e a mesma largura em todas elas. */
const COLUNAS_POR_PAGINA = 6;
const BAIXANDO_JUNTOS = 6;
const TEMPO_POR_IMAGEM = 8_000;
/** Depois disso, as imagens que ainda não começaram a baixar ficam de fora (o cartão sai com a inicial). */
const TEMPO_PARA_BAIXAR = 15_000;
/** Imagens esperando a vez (cada uma usa uns MB enquanto é desenhada): passando disso, a aba sai sem o banner. */
const MAX_NA_FILA = 8;

const MARGEM = 40;
/** Espaço entre os cartões. Com ele, cada linha de cartões começa num múltiplo de 8 (o JPG é feito de faixa em faixa). */
const ESPACO = 18;
const TOPO = 136;
const LARGURA_MINIMA = 720;
const CARTAO = 180;
/** Altura do cartão com nome (imagem quadrada e a faixa do nome) e da capa (2:3). */
const ALTURA_COM_NOME = 238;
const ALTURA_CAPA = 270;
const FAIXA = 60;

export type Jogo = 'fortnite' | 'valorant' | 'lol' | 'brawl' | 'roblox' | 'minecraft' | 'discord' | 'steam' | 'outro';

interface Tema {
	/** Nome do jogo no topo da imagem. */
	rotulo: string | null;
	/** O que a imagem mostra, em cima do nome da aba. */
	etiqueta: string;
	fundo: readonly [Cor, Cor, Cor];
	brilhos: readonly [Cor, Cor];
	/** Cor de destaque: a faixa embaixo do título e o selo com o total. */
	destaque: Cor;
	/** As cores do cartão de um item sem raridade. */
	cartao: readonly [Cor, Cor];
	/** Capas 2:3 sem a faixa do nome (como os jogos da Steam no site). */
	capa: boolean;
}

const cor = (hex: string): Cor => lerCor(hex) ?? [128, 128, 128];

const TEMAS: Record<Jogo, Tema> = {
	fortnite: {
		rotulo: 'FORTNITE',
		etiqueta: 'VESTIÁRIO',
		fundo: [cor('#0a1130'), cor('#191550'), cor('#2c0e4e')],
		brilhos: [cor('#4a72ff'), cor('#c03cff')],
		destaque: cor('#ffd23f'),
		cartao: [cor('#bebebe'), cor('#646464')],
		capa: false,
	},
	valorant: {
		rotulo: 'VALORANT',
		etiqueta: 'COLEÇÃO',
		fundo: [cor('#0f1923'), cor('#16222e'), cor('#2a1219')],
		brilhos: [cor('#ff4655'), cor('#3b6cff')],
		destaque: cor('#ff4655'),
		cartao: [cor('#ff4655'), cor('#3a121a')],
		capa: false,
	},
	lol: {
		rotulo: 'LEAGUE OF LEGENDS',
		etiqueta: 'COLEÇÃO',
		fundo: [cor('#010a13'), cor('#0a1428'), cor('#0b1e2a')],
		brilhos: [cor('#c8aa6e'), cor('#0ac8b9')],
		destaque: cor('#c8aa6e'),
		cartao: [cor('#c8aa6e'), cor('#1e2328')],
		capa: false,
	},
	brawl: {
		rotulo: 'BRAWL STARS',
		etiqueta: 'COLEÇÃO',
		fundo: [cor('#0b2466'), cor('#1740a0'), cor('#38177a')],
		brilhos: [cor('#ffd400'), cor('#00c3ff')],
		destaque: cor('#ffd400'),
		cartao: [cor('#3bb4ff'), cor('#0b3a8c')],
		capa: false,
	},
	roblox: {
		rotulo: 'ROBLOX',
		etiqueta: 'INVENTÁRIO',
		fundo: [cor('#101116'), cor('#1b1d24'), cor('#262a33')],
		brilhos: [cor('#00a2ff'), cor('#ffffff')],
		destaque: cor('#ffffff'),
		cartao: [cor('#5b6170'), cor('#1f2229')],
		capa: false,
	},
	minecraft: {
		rotulo: 'MINECRAFT',
		etiqueta: 'INVENTÁRIO',
		fundo: [cor('#151d10'), cor('#24321a'), cor('#3a2a19')],
		brilhos: [cor('#7cbd36'), cor('#c08a4a')],
		destaque: cor('#7cbd36'),
		cartao: [cor('#7cbd36'), cor('#2e4a17')],
		capa: false,
	},
	discord: {
		rotulo: 'DISCORD',
		etiqueta: 'ITENS DA CONTA',
		fundo: [cor('#141518'), cor('#1e1f22'), cor('#24234a')],
		brilhos: [cor('#5865f2'), cor('#eb459e')],
		destaque: cor('#5865f2'),
		cartao: [cor('#5865f2'), cor('#262a6e')],
		capa: false,
	},
	steam: {
		rotulo: 'STEAM',
		etiqueta: 'BIBLIOTECA',
		fundo: [cor('#0b1622'), cor('#1b2838'), cor('#22405a')],
		brilhos: [cor('#66c0f4'), cor('#1a9fff')],
		destaque: cor('#66c0f4'),
		cartao: [cor('#2a475e'), cor('#14212e')],
		capa: true,
	},
	outro: {
		rotulo: null,
		etiqueta: 'ITENS DA CONTA',
		fundo: [cor('#0f1014'), cor('#17181d'), cor('#26170c')],
		brilhos: [cor('#ff7a00'), cor('#ff3d6e')],
		destaque: cor('#ff7a00'),
		cartao: [cor('#3d424d'), cor('#15171c')],
		capa: false,
	},
};

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase();

const JOGOS: [Jogo, RegExp][] = [
	['fortnite', /fortnite/],
	['valorant', /valorant/],
	['lol', /\blol\b|league of legends/],
	['brawl', /brawl/],
	['roblox', /roblox/],
	['minecraft', /minecraft/],
	['discord', /discord|nitro/],
	['steam', /steam/],
];

/** O jogo da conta: pela marca do site no vestiário (data-rv-tipo), ou pelo nome da conta e da categoria. */
export function jogoDaConta(...textos: (string | null | undefined)[]): Jogo {
	for (const t of textos) {
		const n = normalizar(t ?? '');
		if (!n) continue;
		const achado = JOGOS.find(([, re]) => re.test(n));
		if (achado) return achado[0];
	}
	return 'outro';
}

/** As cores das raridades mais comuns, para quando o site diz só o nome da raridade. A ordem importa. */
const RARIDADES: [RegExp, string, string][] = [
	[/lendas dos jogos|gaming/, '#8078ff', '#0d0027'],
	[/ultra lend|ultra legend/, '#ff3df2', '#5a0b6e'],
	[/lend|legend/, '#ea8d23', '#78371d'],
	[/epic/, '#c359ff', '#4b2483'],
	[/incomum|uncommon/, '#69bb1e', '#175117'],
	[/comum|common/, '#bebebe', '#646464'],
	[/rar[oa]|rare/, '#2cc1ff', '#143977'],
	[/mitic|mythic/, '#ffd84a', '#8a5a13'],
	[/marvel/, '#ed1c24', '#280102'],
	[/\bdc\b/, '#5475c7', '#243462'],
	[/icone|icon/, '#5cf2f3', '#000f2b'],
	[/star ?wars/, '#e8e8e8', '#1c2b4a'],
	[/sombria|dark/, '#fb22df', '#520c6f'],
	[/glup|slurp/, '#1df9f7', '#1c8bda'],
	[/congelad|frozen/, '#c4dff7', '#4f8ce0'],
	[/lava/, '#ff7b29', '#6a1218'],
	[/sombra|shadow/, '#8a8a8a', '#191919'],
	[/select/, '#5a9fe2', '#1d3a5c'],
	[/deluxe/, '#009587', '#003b35'],
	[/premium/, '#d1548d', '#4e1b35'],
	[/exclusiv/, '#f5955b', '#5e3215'],
	[/ultra/, '#fad663', '#6b5614'],
];

/** As duas cores do cartão: as do site, as da raridade pelo nome, ou as do tema. */
export function coresDoItem(item: ItemDoVestiario, tema: Pick<Tema, 'cartao'>): readonly [Cor, Cor] {
	const c1 = lerCor(item.raridade?.c1);
	const c2 = lerCor(item.raridade?.c2);
	if (c1 && c2) return [c1, c2];
	const nome = normalizar(item.raridade?.nome ?? '');
	const achada = nome ? RARIDADES.find(([re]) => re.test(nome)) : undefined;
	return achada ? [cor(achada[1]), cor(achada[2])] : tema.cartao;
}

/** No site, os trajes usam a imagem de corpo inteiro; no cartão fica melhor o busto (o ícone). */
export function imagemDoCartao(url: string | null): string | null {
	if (!url || !/^https:\/\//i.test(url)) return null;
	return url.replace(/^(https:\/\/fortnite-api\.com\/images\/cosmetics\/br\/[\w-]+)\/featured\.png$/i, '$1/icon.png');
}

// ---------- Fontes ----------

const RAIZ = path.join(__dirname, '..', '..');
let fontes: { titulo: Fonte; nome: Fonte; rotulo: Fonte } | null = null;
const lerFontes = () =>
	(fontes ??= {
		titulo: Fonte.ler(path.join(RAIZ, 'assets', 'fontes', 'titulo.woff')),
		nome: Fonte.ler(path.join(RAIZ, 'assets', 'fontes', 'nome.woff')),
		rotulo: Fonte.ler(path.join(RAIZ, 'assets', 'fontes', 'rotulo.woff')),
	});

// ---------- Desenho ----------

interface Layout {
	largura: number;
	altura: number;
	colunas: number;
	/** Onde começa a grade (centralizada). */
	x0: number;
	alturaDoCartao: number;
}

/** A grade com um número certo de colunas. */
function layoutCom(cartoes: number, capa: boolean, colunas: number): Layout {
	const alturaDoCartao = capa ? ALTURA_CAPA : ALTURA_COM_NOME;
	const linhas = Math.max(1, Math.ceil(cartoes / colunas));
	const grade = colunas * CARTAO + (colunas - 1) * ESPACO;
	const largura = Math.max(LARGURA_MINIMA, MARGEM * 2 + grade);
	const altura = TOPO + linhas * alturaDoCartao + (linhas - 1) * ESPACO + MARGEM;
	return { largura, altura, colunas, x0: Math.round((largura - grade) / 2), alturaDoCartao };
}

/**
 * Quantas colunas: numa aba de uma página só, a grade com menos buracos e um formato bom de ver
 * no Discord (mais larga que alta); nas abas com páginas, sempre 6 colunas.
 */
export function calcularLayout(cartoes: number, capa: boolean, comPaginas = false): Layout {
	if (comPaginas) return layoutCom(cartoes, capa, COLUNAS_POR_PAGINA);
	let melhor: Layout | null = null;
	let nota = Infinity;
	for (let c = 1; c <= COLUNAS_POR_PAGINA + 2; c++) {
		if (c > cartoes && c > 1) break;
		const l = layoutCom(cartoes, capa, c);
		const linhas = Math.ceil(cartoes / c);
		const s = (linhas * c - cartoes) * 2 + Math.abs(l.largura / l.altura - 1.45) * 6;
		if (s < nota) {
			nota = s;
			melhor = l;
		}
	}
	return melhor!;
}

const posicao = (l: Layout, k: number) => ({
	x: l.x0 + (k % l.colunas) * (CARTAO + ESPACO),
	y: TOPO + Math.floor(k / l.colunas) * (l.alturaDoCartao + ESPACO),
});

/** O mesmo contorno no sentido contrário (para recortar um furo). */
const inverter = (c: Contorno): Contorno => {
	const saida: Contorno = [];
	for (let k = c.length - 2; k >= 0; k -= 2) saida.push(c[k], c[k + 1]);
	return saida;
};

/** Uma moldura de cantos redondos (o contorno de fora menos o de dentro). */
const moldura = (x: number, y: number, w: number, h: number, r: number, espessura: number): Contorno[] => [
	retanguloRedondo(x, y, w, h, r),
	inverter(retanguloRedondo(x + espessura, y + espessura, w - espessura * 2, h - espessura * 2, Math.max(0, r - espessura))),
];

/** Uma cor clara o bastante para aparecer em cima da faixa escura. */
const legivel = (c: Cor): Cor => (brilho(c) < 120 ? misturar(c, [255, 255, 255], 0.45) : c);

/** As iniciais de um nome ("Peter Griffin" → "PG"). */
const iniciais = (nome: string) =>
	normalizar(nome)
		.split(/[^a-z0-9]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((p) => p[0].toUpperCase())
		.join('') || '?';

/** Quebra o texto em linhas que cabem na largura (no máximo `max` linhas; a última pode ganhar reticências). */
function quebrarLinhas(fonte: Fonte, texto: string, largura: number, tamanho: number, max: number): string[] {
	const linhas: string[] = [];
	let atual = '';
	for (const palavra of texto.split(/\s+/).filter(Boolean)) {
		const tentativa = atual ? `${atual} ${palavra}` : palavra;
		if (fonte.medir(tentativa, tamanho) <= largura || !atual) atual = tentativa;
		else {
			linhas.push(atual);
			atual = palavra;
		}
	}
	if (atual) linhas.push(atual);
	if (linhas.length > max) {
		const ultima = encaixarTexto(fonte, `${linhas.slice(max - 1).join(' ')}`, largura, tamanho, tamanho);
		return [...linhas.slice(0, max - 1), ultima.texto.endsWith('…') ? ultima.texto : `${ultima.texto}…`];
	}
	return linhas.map((l) => encaixarTexto(fonte, l, largura, tamanho, tamanho).texto);
}

/** O fundo, com as medidas da imagem inteira (a tela pode ser só uma faixa dela). */
function desenharFundo(tela: Tela, tema: Tema, w: number, h: number) {
	tela.retangulo(0, 0, w, h, {
		linear: [0, 0, w, h],
		paradas: [
			[0, tema.fundo[0]],
			[0.55, tema.fundo[1]],
			[1, tema.fundo[2]],
		],
	});
	tela.retangulo(0, 0, w, h, { radial: [w * 0.12, -h * 0.1, w * 0.6, h * 0.75], paradas: [[0, tema.brilhos[0], 0.3], [1, tema.brilhos[0], 0]] });
	tela.retangulo(0, 0, w, h, { radial: [w * 0.95, h * 1.05, w * 0.6, h * 0.75], paradas: [[0, tema.brilhos[1], 0.24], [1, tema.brilhos[1], 0]] });
	// Listras diagonais bem fracas, como o fundo dos menus do jogo
	const listras: Contorno[] = [];
	for (let x = -h; x < w; x += 72) listras.push([x, h, x + 26, h, x + 26 + h, 0, x + h, 0]);
	tela.preencher(listras, [255, 255, 255], 0.035);
}

function desenharCabecalho(tela: Tela, f: ReturnType<typeof lerFontes>, tema: Tema, p: PedidoDeBanner) {
	const w = tela.largura;
	const direita = w - MARGEM;
	// À direita: o código da conta e, embaixo, o jogo e a loja
	const codigo = encaixarTexto(f.nome, p.codigo.toUpperCase(), 260, 30, 18);
	const larguraCodigo = tela.texto(f.nome, codigo.texto, direita, 70, codigo.tamanho, [255, 255, 255], { alinhar: 'direita', alfa: 0.94 });
	const sub = [tema.rotulo, p.loja.trim().toUpperCase()].filter(Boolean).join(' · ');
	const subEncaixado = encaixarTexto(f.rotulo, sub, 300, 17, 12, 1.2);
	const larguraSub = tela.texto(f.rotulo, subEncaixado.texto, direita, 97, subEncaixado.tamanho, [255, 255, 255], { alinhar: 'direita', alfa: 0.6, espaco: 1.2 });
	const ocupadoDireita = Math.max(larguraCodigo, larguraSub) + 40;

	// À esquerda: a etiqueta (com a página), o nome da aba grande e inclinado, a faixa e o selo com o total
	const paginas = paginasDaAba(p.aba);
	const etiqueta = paginas > 1 ? `${tema.etiqueta} · PÁGINA ${paginaValida(p.aba, p.pagina ?? 1)} DE ${paginas}` : tema.etiqueta;
	tela.texto(f.rotulo, etiqueta, MARGEM + 2, 40, 16, [255, 255, 255], { alfa: 0.55, espaco: 2.4 });
	const total = String(p.aba.total);
	const larguraSelo = f.titulo.medir(total, 34) + 34;
	const titulo = encaixarTexto(f.titulo, p.aba.nome.toUpperCase(), w - MARGEM * 2 - ocupadoDireita - larguraSelo - 24, 70, 34);
	// Sombra leve para o título descolar do fundo
	tela.texto(f.titulo, titulo.texto, MARGEM + 2, 105, titulo.tamanho, [0, 0, 0], { alfa: 0.3 });
	const larguraTitulo = tela.texto(f.titulo, titulo.texto, MARGEM, 102, titulo.tamanho, [255, 255, 255]);
	tela.preencher(
		[[MARGEM + 8, 112, MARGEM + larguraTitulo + 6, 112, MARGEM + larguraTitulo - 1, 120, MARGEM + 1, 120]],
		tema.destaque,
	);
	const xs = MARGEM + larguraTitulo + 20;
	tela.preencher([[xs + 9, 58, xs + larguraSelo + 9, 58, xs + larguraSelo, 98, xs, 98]], tema.destaque);
	const escuro: Cor = brilho(tema.destaque) > 150 ? [18, 16, 40] : [255, 255, 255];
	tela.texto(f.titulo, total, xs + 4 + larguraSelo / 2, 90, 34, escuro, { alinhar: 'centro' });
	tela.retangulo(MARGEM, TOPO - 16, w - MARGEM * 2, 1, [255, 255, 255], 0.08);
}

/** Um cartão: desenhado numa camada própria e colado com os cantos redondos. */
function desenharCartao(tela: Tela, camada: Tela, f: ReturnType<typeof lerFontes>, tema: Tema, item: ItemDoVestiario, img: Pixels | null, x: number, y: number) {
	const [c1, c2] = coresDoItem(item, tema);
	const w = camada.largura;
	const h = camada.altura;
	// A mesma camada serve para todos os cartões: o degradê cobre o que o anterior deixou
	camada.retangulo(0, 0, w, h, { radial: [w / 2, h * 0.3, w * 1.0, h * 0.85], paradas: [[0, c1], [1, c2]] });
	// Raios de luz em diagonal
	const raios: Contorno[] = [];
	for (let k = 0; k < 3; k++) {
		const bx = w * (0.18 + k * 0.34);
		raios.push([bx, 0, bx + 24, 0, bx - 44, h, bx - 68, h]);
	}
	camada.preencher(raios, [255, 255, 255], 0.08);

	if (tema.capa) {
		if (img) {
			// Capa: cobre o cartão todo (corta as sobras para ficar 2:3)
			const escala = Math.max(w / img.width, h / img.height);
			const sw = w / escala;
			const sh = h / escala;
			camada.imagem(img, 0, 0, w, h, { recorte: [(img.width - sw) / 2, (img.height - sh) / 2, sw, sh] });
			camada.retangulo(0, h * 0.7, w, h * 0.3, { linear: [0, h * 0.7, 0, h], paradas: [[0, [0, 0, 0], 0], [1, [0, 0, 0], 0.35]] });
		} else {
			const linhas = quebrarLinhas(f.nome, item.nome.toUpperCase(), w - 28, 26, 4);
			const topo = h / 2 - (linhas.length * 30) / 2 + 22;
			linhas.forEach((l, k) => camada.texto(f.nome, l, w / 2, topo + k * 30, 26, [255, 255, 255], { alinhar: 'centro', alfa: 0.92 }));
		}
	} else {
		const lado = w + 12;
		if (img) {
			const escala = Math.min(lado / img.width, lado / img.height);
			const iw = img.width * escala;
			const ih = img.height * escala;
			camada.imagem(img, (w - iw) / 2, h - FAIXA - ih + 10, iw, ih);
		} else {
			camada.texto(f.titulo, iniciais(item.nome), w / 2, (h - FAIXA) / 2 + 30, 76, [255, 255, 255], { alinhar: 'centro', alfa: 0.4 });
		}
		// A faixa do nome, com a borda de cima inclinada
		const fy = h - FAIXA;
		camada.preencher([[0, fy + 10, w, fy, w, h, 0, h]], [9, 9, 24], 0.86);
		const temRotulo = !!item.raridade?.nome;
		const nome = encaixarTexto(f.nome, item.nome.toUpperCase(), w - 20, 22, 14);
		camada.texto(f.nome, nome.texto, 10, temRotulo ? h - 29 : h - 20, nome.tamanho, [255, 255, 255]);
		if (temRotulo) {
			const rotulo = encaixarTexto(f.rotulo, item.raridade!.nome!.toUpperCase(), w - 20, 13.5, 10, 0.8);
			camada.texto(f.rotulo, rotulo.texto, 10, h - 12, rotulo.tamanho, legivel(c1), { espaco: 0.8 });
		}
	}
	camada.retangulo(0, h - 4, w, 4, c1);
	camada.retangulo(0, 0, w, 1, [255, 255, 255], 0.2);
	tela.preencher([retanguloRedondo(x, y, w, h, 12)], { camada, x, y });
	tela.preencher(moldura(x, y, w, h, 12, 2), legivel(misturar(c1, [255, 255, 255], 0.15)), 0.95);
}

function desenharMais(tela: Tela, f: ReturnType<typeof lerFontes>, resto: number, x: number, y: number, altura: number) {
	tela.preencher([retanguloRedondo(x, y, CARTAO, altura, 12)], [255, 255, 255], 0.06);
	tela.preencher(moldura(x, y, CARTAO, altura, 12, 2), [255, 255, 255], 0.16);
	const texto = encaixarTexto(f.titulo, `+${resto}`, CARTAO - 24, 64, 30);
	tela.texto(f.titulo, texto.texto, x + CARTAO / 2, y + altura / 2 + 12, texto.tamanho, [255, 255, 255], { alinhar: 'centro' });
	tela.texto(f.rotulo, 'NO SITE', x + CARTAO / 2, y + altura / 2 + 44, 18, [255, 255, 255], { alinhar: 'centro', alfa: 0.65, espaco: 2 });
}

// ---------- Geração (uma por vez) e o que fica guardado ----------

export interface PedidoDeBanner {
	aba: AbaDaConta;
	/** Código de identificação da conta (RDN-050639). */
	codigo: string;
	/** Nome da loja. */
	loja: string;
	/** Nome da conta e da categoria, para achar o jogo quando o site não marca. */
	conta: string;
	categoria?: string | null;
	/** A página da aba (começa em 1; fora do intervalo, vale a mais perto). */
	pagina?: number;
}

/** O que o site diz que a aba tem além dos itens listados (vira um cartão "+N" no fim, se couber). */
const restoNoSite = (aba: AbaDaConta) => Math.max(0, aba.total - aba.itens.length);

/** Quantas páginas (imagens) a aba tem: até 24 itens em cada. */
export function paginasDaAba(aba: AbaDaConta): number {
	return Math.max(1, Math.ceil(aba.itens.length / POR_PAGINA));
}

/** A página válida mais perto (de 1 até o total de páginas). */
export const paginaValida = (aba: AbaDaConta, pagina: number) => Math.min(Math.max(1, Math.floor(pagina) || 1), paginasDaAba(aba));

/** Os itens de uma página, a posição do primeiro e o "+N" do site (só na última, quando sobra lugar nela). */
export function itensDaPagina(aba: AbaDaConta, pagina: number) {
	const p = paginaValida(aba, pagina);
	const inicio = (p - 1) * POR_PAGINA;
	const itens = aba.itens.slice(inicio, inicio + POR_PAGINA);
	return { pagina: p, inicio, itens, resto: p === paginasDaAba(aba) && itens.length < POR_PAGINA ? restoNoSite(aba) : 0 };
}

export interface BannerGerado {
	caminho: string;
	/** Nome do arquivo na mensagem (attachment://). */
	nome: string;
}

const gerando = new Map<string, Promise<BannerGerado | null>>();
let fila: Promise<unknown> = Promise.resolve();
let naFila = 0;
let limpouEm = 0;

const nomeDoArquivo = (p: PedidoDeBanner) => {
	const base = p.aba.chave.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'itens';
	return paginasDaAba(p.aba) > 1 ? `vestiario-${base}-${paginaValida(p.aba, p.pagina ?? 1)}.jpg` : `vestiario-${base}.jpg`;
};

/** Tudo o que muda a imagem: se algo mudar (um item novo, outra loja...), sai uma imagem nova. */
function chaveDoPedido(p: PedidoDeBanner): string {
	const { pagina, itens, resto } = itensDaPagina(p.aba, p.pagina ?? 1);
	const dados = JSON.stringify([
		VERSAO,
		jogoDaConta(p.aba.jogo, p.conta, p.categoria),
		p.aba.nome,
		p.aba.total,
		pagina,
		paginasDaAba(p.aba),
		itens.map((x) => [x.nome, x.imagem, x.raridade?.nome ?? null, x.raridade?.c1 ?? null, x.raridade?.c2 ?? null]),
		resto,
		p.codigo,
		p.loja,
	]);
	return crypto.createHash('sha1').update(dados).digest('hex').slice(0, 24);
}

const caminhoDoPedido = (p: PedidoDeBanner) => path.join(PASTA, `${chaveDoPedido(p)}.jpg`);

/** A imagem dessa aba já está pronta (sai na hora). */
export const bannerPronto = (p: PedidoDeBanner) => p.aba.itens.length > 0 && fs.existsSync(caminhoDoPedido(p));

/** Apaga as imagens antigas (mais de uma semana, ou além das 300 mais novas). No máximo uma vez por hora. */
function limparAntigos() {
	if (Date.now() - limpouEm < 60 * 60_000) return;
	limpouEm = Date.now();
	try {
		const arquivos = fs
			.readdirSync(PASTA)
			.filter((n) => /^[0-9a-f]{24}\.jpg$/.test(n))
			.map((n) => ({ n, em: fs.statSync(path.join(PASTA, n)).mtimeMs }))
			.sort((a, b) => b.em - a.em);
		arquivos.forEach((a, k) => {
			if (k >= MAX_ARQUIVOS || Date.now() - a.em > VALIDADE) fs.rmSync(path.join(PASTA, a.n), { force: true });
		});
	} catch {
		// Pasta sumiu ou sem permissão: tenta de novo na próxima
	}
}

/** Os pixels de uma imagem baixada, já no tamanho do cartão (PNG aos poucos; JPG e PNGs diferentes, inteiros). */
async function lerImagem(bytes: Buffer, largura: number, altura: number, cobrir: boolean): Promise<Pixels | null> {
	try {
		return (await lerPngReduzido(bytes, largura, altura, cobrir)) ?? lerPixels(bytes);
	} catch {
		return null;
	}
}

async function gerar(p: PedidoDeBanner, caminho: string): Promise<BannerGerado> {
	const f = lerFontes();
	const tema = TEMAS[jogoDaConta(p.aba.jogo, p.conta, p.categoria)];
	const { itens: mostrados, resto } = itensDaPagina(p.aba, p.pagina ?? 1);
	const cartoes = mostrados.length + (resto ? 1 : 0);
	const layout = calcularLayout(cartoes, tema.capa, paginasDaAba(p.aba) > 1);
	const { largura, altura, colunas, alturaDoCartao } = layout;
	const passo = alturaDoCartao + ESPACO;
	const linhas = Math.ceil(cartoes / colunas);
	const jpg = new GravadorJpeg(largura, altura, 86);
	// Uma faixa por vez: o topo, depois uma linha de cartões (a última leva a margem de baixo)
	const faixa = new Tela(largura, Math.max(TOPO, passo, alturaDoCartao + MARGEM), tema.fundo[0]);
	desenharFundo(faixa, tema, largura, altura);
	desenharCabecalho(faixa, f, tema, p);
	jpg.linhas(faixa.dados, TOPO);

	// As imagens baixam de 6 em 6, no máximo duas linhas à frente da que está sendo desenhada
	const inicio = Date.now();
	const baixadas: (Promise<Buffer | null> | null)[] = [];
	const avisos: ((b: Buffer | null) => void)[] = [];
	for (let k = 0; k < mostrados.length; k++) baixadas.push(new Promise<Buffer | null>((r) => avisos.push(r)));
	let proxima = 0;
	let baixando = 0;
	let limite = 0;
	const baixarMais = () => {
		while (baixando < BAIXANDO_JUNTOS && proxima < Math.min(limite, mostrados.length)) {
			const k = proxima++;
			const url = imagemDoCartao(mostrados[k].imagem);
			if (!url || Date.now() - inicio > TEMPO_PARA_BAIXAR) {
				avisos[k](null);
				continue;
			}
			baixando++;
			baixarImagem(url, TEMPO_POR_IMAGEM)
				.catch(() => null)
				.then((b) => {
					baixando--;
					avisos[k](b);
					baixarMais();
				});
		}
	};
	const camada = new Tela(CARTAO, alturaDoCartao);
	const lado = CARTAO + 12;
	for (let l = 0; l < linhas; l++) {
		limite = (l + 2) * colunas;
		baixarMais();
		const y0 = TOPO + l * passo;
		faixa.posicionar(y0);
		desenharFundo(faixa, tema, largura, altura);
		for (let k = l * colunas; k < Math.min(cartoes, (l + 1) * colunas); k++) {
			const { x, y } = posicao(layout, k);
			if (k >= mostrados.length) {
				desenharMais(faixa, f, resto, x, y, alturaDoCartao);
				continue;
			}
			const bytes = await baixadas[k];
			baixadas[k] = null;
			const img = bytes ? await lerImagem(bytes, tema.capa ? CARTAO : lado, tema.capa ? alturaDoCartao : lado, tema.capa) : null;
			desenharCartao(faixa, camada, f, tema, mostrados[k], img, x, y);
		}
		jpg.linhas(faixa.dados, l === linhas - 1 ? altura - y0 : passo);
		// As imagens desta linha já foram para o JPEG: tira da memória agora
		coletarLixo();
	}
	const arquivo = jpg.terminar();
	fs.mkdirSync(PASTA, { recursive: true });
	const temporario = `${caminho}.${process.pid}.parte`;
	fs.writeFileSync(temporario, arquivo);
	fs.renameSync(temporario, caminho);
	limparAntigos();
	return { caminho, nome: nomeDoArquivo(p) };
}

/**
 * A imagem da aba (gera, ou usa a que já está guardada). Uma imagem por vez no bot inteiro (para
 * não pesar na memória); null se não deu (sem itens, fila cheia, erro): aí a aba sai sem banner.
 */
export function bannerDaAba(p: PedidoDeBanner): Promise<BannerGerado | null> {
	if (!p.aba.itens.length) return Promise.resolve(null);
	const chave = chaveDoPedido(p);
	const caminho = path.join(PASTA, `${chave}.jpg`);
	if (fs.existsSync(caminho)) return Promise.resolve({ caminho, nome: nomeDoArquivo(p) });
	const andando = gerando.get(chave);
	if (andando) return andando;
	if (naFila >= MAX_NA_FILA) return Promise.resolve(null);
	naFila++;
	const promessa = fila
		.then(() => gerar(p, caminho))
		.catch((e) => {
			console.warn(`Não consegui montar a imagem do vestiário (${p.aba.nome} ${paginaValida(p.aba, p.pagina ?? 1)}/${paginasDaAba(p.aba)}, ${p.codigo}):`, e instanceof Error ? e.message : e);
			return null;
		})
		.finally(() => {
			naFila--;
			gerando.delete(chave);
			coletarLixo();
		});
	fila = promessa;
	gerando.set(chave, promessa);
	return promessa;
}
