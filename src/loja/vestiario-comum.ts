import path from 'node:path';
import { Fonte, type Contorno } from '../util/fonte';
import { Tela, brilho, encaixarTexto, lerCor, misturar, retanguloRedondo, type Cor, type Pixels, type Tinta } from '../util/tela';
import type { ResumoDoPerfil } from './brawl';
import type { AbaDaConta, CampoDaConta, ItemDoVestiario } from './descricao';

/**
 * O que os estilos do banner do vestiário dividem: as fontes, as cores das raridades, as formas
 * (moldura, hexágono), o texto com contorno, a grade de cartões e o cabeçalho de sempre. Cada jogo
 * desenha os cartões do seu jeito (veja `Estilo`); a montagem da imagem é a mesma para todos.
 */

export interface Tema {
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

export const cor = (hex: string): Cor => lerCor(hex) ?? [128, 128, 128];
export const BRANCO: Cor = [255, 255, 255];

export const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase();

// ---------- Raridades ----------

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

// ---------- Fontes ----------

const RAIZ = path.join(__dirname, '..', '..');
let fontes: { titulo: Fonte; nome: Fonte; rotulo: Fonte } | null = null;
export const lerFontes = () =>
	(fontes ??= {
		titulo: Fonte.ler(path.join(RAIZ, 'assets', 'fontes', 'titulo.woff')),
		nome: Fonte.ler(path.join(RAIZ, 'assets', 'fontes', 'nome.woff')),
		rotulo: Fonte.ler(path.join(RAIZ, 'assets', 'fontes', 'rotulo.woff')),
	});
export type Fontes = ReturnType<typeof lerFontes>;

// ---------- Formas e texto ----------

/** O mesmo contorno no sentido contrário (para recortar um furo). */
export const inverter = (c: Contorno): Contorno => {
	const saida: Contorno = [];
	for (let k = c.length - 2; k >= 0; k -= 2) saida.push(c[k], c[k + 1]);
	return saida;
};

/** Uma moldura de cantos redondos (o contorno de fora menos o de dentro). */
export const moldura = (x: number, y: number, w: number, h: number, r: number, espessura: number): Contorno[] => [
	retanguloRedondo(x, y, w, h, r),
	inverter(retanguloRedondo(x + espessura, y + espessura, w - espessura * 2, h - espessura * 2, Math.max(0, r - espessura))),
];

/** Os quatro cantos de fora de um retângulo de cantos redondos (para arredondar o que já foi desenhado nele). */
export const cantos = (x: number, y: number, w: number, h: number, r: number): Contorno[] => [
	[x, y, x + w, y, x + w, y + h, x, y + h],
	inverter(retanguloRedondo(x, y, w, h, r)),
];

/** Um hexágono em pé (pontas em cima e embaixo), com o centro em (cx, cy). */
export const hexagono = (cx: number, cy: number, rx: number, ry: number): Contorno => [
	cx,
	cy - ry,
	cx + rx,
	cy - ry / 2,
	cx + rx,
	cy + ry / 2,
	cx,
	cy + ry,
	cx - rx,
	cy + ry / 2,
	cx - rx,
	cy - ry / 2,
];

/** Uma cor clara o bastante para aparecer em cima da faixa escura. */
export const legivel = (c: Cor): Cor => (brilho(c) < 120 ? misturar(c, BRANCO, 0.45) : c);

/** As iniciais de um nome ("Peter Griffin" → "PG"). */
export const iniciais = (nome: string) =>
	normalizar(nome)
		.split(/[^a-z0-9]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((p) => p[0].toUpperCase())
		.join('') || '?';

/** Quebra o texto em linhas que cabem na largura (no máximo `max` linhas; a última pode ganhar reticências). */
export function quebrarLinhas(fonte: Fonte, texto: string, largura: number, tamanho: number, max: number): string[] {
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

/**
 * Texto com contorno grosso (como os títulos dos jogos): o contorno é o próprio texto repetido em
 * volta, tudo pintado de uma vez. `sombra`: o contorno também desce esses pixels, como uma sombra
 * dura embaixo das letras. Devolve a largura do texto.
 */
export function textoComContorno(
	tela: Tela,
	fonte: Fonte,
	texto: string,
	x: number,
	y: number,
	tamanho: number,
	tinta: Tinta,
	contorno: Cor,
	espessura: number,
	opcoes: { alinhar?: 'esquerda' | 'centro' | 'direita'; espaco?: number; sombra?: number } = {},
): number {
	const espaco = opcoes.espaco ?? 0;
	const largura = fonte.medir(texto, tamanho, espaco);
	const x0 = opcoes.alinhar === 'centro' ? x - largura / 2 : opcoes.alinhar === 'direita' ? x - largura : x;
	const letras = fonte.contornosDoTexto(texto, x0, y, tamanho, espaco);
	const em = (dx: number, dy: number) => letras.map((c) => c.map((v, i) => v + (i % 2 ? dy : dx)));
	const voltas = Math.max(8, Math.ceil(espessura * 4));
	const copias: Contorno[] = [];
	for (const dy of opcoes.sombra ? [opcoes.sombra, 0] : [0]) {
		copias.push(...em(0, dy));
		for (let k = 0; k < voltas; k++) {
			const a = (k / voltas) * Math.PI * 2;
			copias.push(...em(Math.cos(a) * espessura, dy + Math.sin(a) * espessura));
		}
	}
	// Todas as cópias têm o mesmo sentido: onde elas se cruzam, a soma só passa de 1 (não abre buracos)
	tela.preencher(copias, contorno);
	tela.preencher(letras, tinta);
	return largura;
}

// ---------- O pedido ----------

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
	/** As informações da conta na descrição (o banner do Brawl Stars mostra as curtas no topo). */
	campos?: CampoDaConta[] | null;
	/** Nos botões Brawlers e Classes: o jogador e os números da conta, do perfil no jogo (o topo da imagem). */
	perfil?: ResumoDoPerfil | null;
}

/** A página que a imagem mostra (para o cabeçalho escrever "PÁGINA 2 DE 5"). */
export interface PaginaDoBanner {
	pagina: number;
	paginas: number;
}

// ---------- A grade ----------

/** As medidas da grade de cartões de um estilo. */
export interface Grade {
	/** Largura e altura de cada cartão. */
	cartao: number;
	altura: number;
	/** Espaço entre os cartões; a altura do cartão mais esse espaço é múltipla de 8 (o JPG é feito de faixa em faixa). */
	espaco: number;
	margem: number;
	/** Onde começa a primeira linha de cartões (múltiplo de 8). */
	topo: number;
	larguraMinima: number;
	/** Colunas das abas com páginas (a mesma grade em todas elas). */
	colunas: number;
	/** Colunas de uma aba de uma página só. */
	colunasPara(cartoes: number): number;
}

export interface Layout {
	grade: Grade;
	largura: number;
	altura: number;
	colunas: number;
	/** Onde começa a grade (centralizada). */
	x0: number;
}

/** A grade com um número certo de colunas. */
export function layoutCom(cartoes: number, g: Grade, colunas: number): Layout {
	const linhas = Math.max(1, Math.ceil(cartoes / colunas));
	const largura0 = colunas * g.cartao + (colunas - 1) * g.espaco;
	const largura = Math.max(g.larguraMinima, g.margem * 2 + largura0);
	const altura = g.topo + linhas * g.altura + (linhas - 1) * g.espaco + g.margem;
	return { grade: g, largura, altura, colunas, x0: Math.round((largura - largura0) / 2) };
}

/** As colunas (até `maximo`) com menos buracos na última linha e o formato mais perto do que o estilo quer (largura ÷ altura). */
export function melhoresColunas(cartoes: number, g: Grade, formato: number, maximo: number): number {
	let melhor = 1;
	let nota = Infinity;
	for (let c = 1; c <= maximo; c++) {
		if (c > cartoes && c > 1) break;
		const l = layoutCom(cartoes, g, c);
		const linhas = Math.ceil(cartoes / c);
		const s = (linhas * c - cartoes) * 2 + Math.abs(l.largura / l.altura - formato) * 6;
		if (s < nota) {
			nota = s;
			melhor = c;
		}
	}
	return melhor;
}

/** A grade da imagem: nas abas com páginas, sempre as mesmas colunas; numa página só, as que o estilo escolhe. */
export const calcularLayout = (cartoes: number, g: Grade, comPaginas = false): Layout => layoutCom(cartoes, g, comPaginas ? g.colunas : g.colunasPara(cartoes));

export const posicao = (l: Layout, k: number) => ({
	x: l.x0 + (k % l.colunas) * (l.grade.cartao + l.grade.espaco),
	y: l.grade.topo + Math.floor(k / l.colunas) * (l.grade.altura + l.grade.espaco),
});

// ---------- O estilo de cada jogo ----------

/** O que muda de um jogo para outro: a grade, o fundo, o cabeçalho e o desenho de cada cartão. */
export interface Estilo {
	/** Itens por imagem: passando disso, a aba ganha mais páginas (◀ ▶). */
	porPagina: number;
	grade(p: PedidoDeBanner, tema: Tema): Grade;
	/** O tamanho em que a imagem de cada item é lida (já diminuída) e se ela cobre a área (sobrando dos lados). */
	imagem(g: Grade, tema: Tema): { largura: number; altura: number; cobrir: boolean };
	/** O fundo, com as medidas da imagem inteira (a tela pode ser só uma faixa dela). */
	fundo(tela: Tela, tema: Tema, w: number, h: number): void;
	/** O que o cabeçalho precisa baixar antes (o ícone do jogador): vai como `preparado` para ele. */
	preparar?(p: PedidoDeBanner): Promise<unknown>;
	cabecalho(tela: Tela, f: Fontes, tema: Tema, p: PedidoDeBanner, l: Layout, pagina: PaginaDoBanner, preparado?: unknown): void;
	/** Um cartão, montado em `camada` (do tamanho do cartão) e colado na tela em (x, y). */
	cartao(tela: Tela, camada: Tela, f: Fontes, tema: Tema, item: ItemDoVestiario, img: Pixels | null, x: number, y: number): void;
	/** O cartão "+N no site" (o que o site diz que a aba tem além dos itens listados). */
	mais(tela: Tela, f: Fontes, resto: number, x: number, y: number, g: Grade): void;
	/** Os lugares vazios que completam a última linha (sem isso, ficam só com o fundo). */
	vazio?(tela: Tela, x: number, y: number, g: Grade): void;
	/** O que mais muda o desenho além dos itens (entra na chave da imagem guardada). */
	extra?(p: PedidoDeBanner): unknown;
}

/** O cabeçalho de sempre: a etiqueta, o nome da aba grande com a faixa e o total, e à direita o código e a loja. */
export function cabecalhoPadrao(tela: Tela, f: Fontes, tema: Tema, p: PedidoDeBanner, l: Layout, pg: PaginaDoBanner) {
	const w = tela.largura;
	const margem = l.grade.margem;
	const direita = w - margem;
	// À direita: o código da conta e, embaixo, o jogo e a loja
	const codigo = encaixarTexto(f.nome, p.codigo.toUpperCase(), 260, 30, 18);
	const larguraCodigo = tela.texto(f.nome, codigo.texto, direita, 70, codigo.tamanho, BRANCO, { alinhar: 'direita', alfa: 0.94 });
	const sub = [tema.rotulo, p.loja.trim().toUpperCase()].filter(Boolean).join(' · ');
	const subEncaixado = encaixarTexto(f.rotulo, sub, 300, 17, 12, 1.2);
	const larguraSub = tela.texto(f.rotulo, subEncaixado.texto, direita, 97, subEncaixado.tamanho, BRANCO, { alinhar: 'direita', alfa: 0.6, espaco: 1.2 });
	const ocupadoDireita = Math.max(larguraCodigo, larguraSub) + 40;

	// À esquerda: a etiqueta (com a página), o nome da aba grande e inclinado, a faixa e o selo com o total
	const etiqueta = pg.paginas > 1 ? `${tema.etiqueta} · PÁGINA ${pg.pagina} DE ${pg.paginas}` : tema.etiqueta;
	tela.texto(f.rotulo, etiqueta, margem + 2, 40, 16, BRANCO, { alfa: 0.55, espaco: 2.4 });
	const total = String(p.aba.total);
	const larguraSelo = f.titulo.medir(total, 34) + 34;
	const titulo = encaixarTexto(f.titulo, p.aba.nome.toUpperCase(), w - margem * 2 - ocupadoDireita - larguraSelo - 24, 70, 34);
	// Sombra leve para o título descolar do fundo
	tela.texto(f.titulo, titulo.texto, margem + 2, 105, titulo.tamanho, [0, 0, 0], { alfa: 0.3 });
	const larguraTitulo = tela.texto(f.titulo, titulo.texto, margem, 102, titulo.tamanho, BRANCO);
	tela.preencher([[margem + 8, 112, margem + larguraTitulo + 6, 112, margem + larguraTitulo - 1, 120, margem + 1, 120]], tema.destaque);
	const xs = margem + larguraTitulo + 20;
	tela.preencher([[xs + 9, 58, xs + larguraSelo + 9, 58, xs + larguraSelo, 98, xs, 98]], tema.destaque);
	const escuro: Cor = brilho(tema.destaque) > 150 ? [18, 16, 40] : BRANCO;
	tela.texto(f.titulo, total, xs + 4 + larguraSelo / 2, 90, 34, escuro, { alinhar: 'centro' });
	tela.retangulo(margem, l.grade.topo - 16, w - margem * 2, 1, BRANCO, 0.08);
}
