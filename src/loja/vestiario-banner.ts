import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { naPastaDeDados } from '../armazenamento';
import type { Contorno } from '../util/fonte';
import { Tela, encaixarTexto, misturar, retanguloRedondo, type Pixels } from '../util/tela';
import { lerPngReduzido } from '../util/png';
import { GravadorJpeg } from '../util/jpeg';
import { coletarLixo } from '../util/memoria';
import { naFilaDeImagens } from '../util/fila-de-imagens';
import { baixarImagem, lerPixels } from './cor-da-capa';
import type { AbaDaConta, ItemDoVestiario } from './descricao';
import { jogoDaConta, type Jogo } from './jogo-da-conta';
import {
	BRANCO,
	cabecalhoPadrao,
	calcularLayout,
	cor,
	coresDoItem,
	iniciais,
	legivel,
	lerFontes,
	melhoresColunas,
	moldura,
	posicao,
	quebrarLinhas,
	type Estilo,
	type Fontes,
	type Grade,
	type PedidoDeBanner,
	type Tema,
} from './vestiario-comum';
import { visaoDaAba } from './brawl';
import { ESTILO_BRAWL } from './vestiario-brawl';
import { ESTILO_BRAWL_BRAWLERS, ESTILO_BRAWL_CLASSES } from './vestiario-brawl-perfil';
import { ESTILO_LOL } from './vestiario-lol';

export { jogoDaConta, type Jogo };
export { coresDoItem, legivel, lerFontes, moldura, type PedidoDeBanner };

/**
 * O banner de uma aba do vestiário das contas (Trajes, Picaretas...): uma imagem só, com os itens
 * em cartões no estilo do armário do jogo (a cor da raridade, a imagem, o nome e a raridade).
 * Cada jogo tem o seu tema de cores, e os jogos da Steam aparecem como capas. O Brawl Stars e o
 * League of Legends têm um desenho próprio (veja vestiario-brawl e vestiario-lol). Passando dos
 * itens que cabem numa imagem, a aba vira páginas (uma imagem por página, feita quando alguém abre).
 * Cada imagem fica guardada no disco: abrir de novo a mesma página (sem mudanças) não gera outra.
 */

/** Muda quando o desenho muda: as imagens guardadas da versão anterior deixam de valer. */
const VERSAO = 3;
const PASTA = naPastaDeDados('vestiario');
const MAX_ARQUIVOS = 300;
const VALIDADE = 7 * 24 * 60 * 60_000;
/** Itens por imagem no desenho de sempre: passando disso, a aba ganha mais páginas (◀ ▶), cada uma com a sua imagem. */
export const POR_PAGINA = 24;
const BAIXANDO_JUNTOS = 6;
const TEMPO_POR_IMAGEM = 8_000;
/** Depois disso, as imagens que ainda não começaram a baixar ficam de fora (o cartão sai com a inicial). */
const TEMPO_PARA_BAIXAR = 15_000;

const CARTAO = 180;
/** Altura do cartão com nome (imagem quadrada e a faixa do nome) e da capa (2:3). */
const ALTURA_COM_NOME = 238;
const ALTURA_CAPA = 270;
const FAIXA = 60;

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
	// O vermelho-escuro das coleções de skins (vestiario-lol)
	lol: {
		rotulo: 'LEAGUE OF LEGENDS',
		etiqueta: 'COLEÇÃO',
		fundo: [cor('#62181c'), cor('#3a1618'), cor('#231718')],
		brilhos: [cor('#ff3344'), cor('#c8aa6e')],
		destaque: cor('#c81e2c'),
		cartao: [cor('#b91d2a'), cor('#1d1415')],
		capa: false,
	},
	// O amarelo do jogo, com os cartões na cor da raridade de cada brawler (vestiario-brawl)
	brawl: {
		rotulo: 'BRAWL STARS',
		etiqueta: 'COLEÇÃO',
		fundo: [cor('#ffd83c'), cor('#fdc81c'), cor('#f8b70c')],
		brilhos: [cor('#fff3a6'), cor('#ffffff')],
		destaque: cor('#3b2a00'),
		cartao: [cor('#8f6ee6'), cor('#5b3fb0')],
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

/**
 * As imagens que podem ir no cartão, da melhor para a pior (a seguinte só quando a anterior não
 * baixa). No site, os trajes usam a imagem de corpo inteiro (no cartão fica melhor o busto, o ícone),
 * os brawlers podem vir com a moldura (no cartão vai o retrato sem ela) e as skins do LoL vêm como
 * splash art (larga) ou arte de carregamento (alta): o Data Dragon tem a mesma skin num quadrado já
 * centrado no campeão (o tile), que vai primeiro.
 */
export function imagensDoCartao(url: string | null): string[] {
	if (!url || !/^https:\/\//i.test(url)) return [];
	const skin = /^(https:\/\/ddragon\.leagueoflegends\.com\/cdn\/img\/champion)\/(?:splash|loading|centered)\/(\w+_\d+\.jpg)(?:\?[^#]*)?$/i.exec(url);
	if (skin) return [`${skin[1]}/tiles/${skin[2]}`, url];
	return [
		url
			.replace(/^(https:\/\/fortnite-api\.com\/images\/cosmetics\/br\/[\w-]+)\/featured\.png$/i, '$1/icon.png')
			.replace(/^(https:\/\/cdn\.brawlify\.com\/brawlers)\/borders\/(\d+\.png)$/i, '$1/borderless/$2'),
	];
}

const INICIO_DO_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** JPG ou PNG, o que o bot sabe abrir (uma página de erro que vem com status 200 não conta). */
const abreComoImagem = (b: Buffer) => (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || b.subarray(0, 8).equals(INICIO_DO_PNG);

/** Baixa a primeira das imagens que vier: a de reserva só quando a melhor falha (e ainda dá tempo). */
async function baixarPrimeira(urls: string[], inicio: number): Promise<Buffer | null> {
	for (let k = 0; k < urls.length; k++) {
		if (k > 0 && Date.now() - inicio > TEMPO_PARA_BAIXAR) break;
		const bytes = await baixarImagem(urls[k], TEMPO_POR_IMAGEM).catch(() => null);
		if (bytes && abreComoImagem(bytes)) return bytes;
	}
	return null;
}

// ---------- O desenho de sempre ----------

/** A grade de sempre: cartões de 180 px, 6 colunas nas abas com páginas e até 8 numa página só. */
function gradePadrao(capa: boolean): Grade {
	const g: Grade = {
		cartao: CARTAO,
		altura: capa ? ALTURA_CAPA : ALTURA_COM_NOME,
		espaco: 18,
		margem: 40,
		topo: 136,
		larguraMinima: 720,
		colunas: 6,
		// A grade com menos buracos e um formato bom de ver no Discord (mais larga que alta)
		colunasPara: (n) => melhoresColunas(n, g, 1.45, 8),
	};
	return g;
}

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
	tela.preencher(listras, BRANCO, 0.035);
}

/** Um cartão: desenhado numa camada própria e colado com os cantos redondos. */
function desenharCartao(tela: Tela, camada: Tela, f: Fontes, tema: Tema, item: ItemDoVestiario, img: Pixels | null, x: number, y: number) {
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
	camada.preencher(raios, BRANCO, 0.08);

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
			linhas.forEach((l, k) => camada.texto(f.nome, l, w / 2, topo + k * 30, 26, BRANCO, { alinhar: 'centro', alfa: 0.92 }));
		}
	} else {
		const lado = w + 12;
		if (img) {
			const escala = Math.min(lado / img.width, lado / img.height);
			const iw = img.width * escala;
			const ih = img.height * escala;
			camada.imagem(img, (w - iw) / 2, h - FAIXA - ih + 10, iw, ih);
		} else {
			camada.texto(f.titulo, iniciais(item.nome), w / 2, (h - FAIXA) / 2 + 30, 76, BRANCO, { alinhar: 'centro', alfa: 0.4 });
		}
		// A faixa do nome, com a borda de cima inclinada
		const fy = h - FAIXA;
		camada.preencher([[0, fy + 10, w, fy, w, h, 0, h]], [9, 9, 24], 0.86);
		const temRotulo = !!item.raridade?.nome;
		const nome = encaixarTexto(f.nome, item.nome.toUpperCase(), w - 20, 22, 14);
		camada.texto(f.nome, nome.texto, 10, temRotulo ? h - 29 : h - 20, nome.tamanho, BRANCO);
		if (temRotulo) {
			const rotulo = encaixarTexto(f.rotulo, item.raridade!.nome!.toUpperCase(), w - 20, 13.5, 10, 0.8);
			camada.texto(f.rotulo, rotulo.texto, 10, h - 12, rotulo.tamanho, legivel(c1), { espaco: 0.8 });
		}
	}
	camada.retangulo(0, h - 4, w, 4, c1);
	camada.retangulo(0, 0, w, 1, BRANCO, 0.2);
	tela.preencher([retanguloRedondo(x, y, w, h, 12)], { camada, x, y });
	tela.preencher(moldura(x, y, w, h, 12, 2), legivel(misturar(c1, BRANCO, 0.15)), 0.95);
}

function desenharMais(tela: Tela, f: Fontes, resto: number, x: number, y: number, g: Grade) {
	tela.preencher([retanguloRedondo(x, y, g.cartao, g.altura, 12)], BRANCO, 0.06);
	tela.preencher(moldura(x, y, g.cartao, g.altura, 12, 2), BRANCO, 0.16);
	const texto = encaixarTexto(f.titulo, `+${resto}`, g.cartao - 24, 64, 30);
	tela.texto(f.titulo, texto.texto, x + g.cartao / 2, y + g.altura / 2 + 12, texto.tamanho, BRANCO, { alinhar: 'centro' });
	tela.texto(f.rotulo, 'NO SITE', x + g.cartao / 2, y + g.altura / 2 + 44, 18, BRANCO, { alinhar: 'centro', alfa: 0.65, espaco: 2 });
}

const ESTILO_PADRAO: Estilo = {
	porPagina: POR_PAGINA,
	grade: (_p, tema) => gradePadrao(tema.capa),
	// As capas cobrem o cartão; os itens cabem inteiros no quadrado (um pouco maior que o cartão)
	imagem: (g, tema) => (tema.capa ? { largura: g.cartao, altura: g.altura, cobrir: true } : { largura: g.cartao + 12, altura: g.cartao + 12, cobrir: false }),
	fundo: desenharFundo,
	cabecalho: cabecalhoPadrao,
	cartao: desenharCartao,
	mais: desenharMais,
};

/** O desenho de cada jogo: o Brawl Stars e o LoL têm o deles; os outros, o de sempre com as cores do jogo. */
const estiloDo = (jogo: Jogo): Estilo => (jogo === 'brawl' ? ESTILO_BRAWL : jogo === 'lol' ? ESTILO_LOL : ESTILO_PADRAO);

/** O desenho da aba: os botões Brawlers e Classes (o perfil do jogador) têm o deles; as outras, o do jogo. */
function estiloDaAba(aba: AbaDaConta, jogo: Jogo): Estilo {
	const visao = visaoDaAba(aba);
	return visao === 'brawlers' ? ESTILO_BRAWL_BRAWLERS : visao === 'classes' ? ESTILO_BRAWL_CLASSES : estiloDo(jogo);
}

/** O jogo do banner: a marca da aba (o site, ou o jogo da conta já achado), o nome da conta ou a categoria. */
const jogoDoPedido = (p: PedidoDeBanner) => jogoDaConta(p.aba.jogo, p.conta, p.categoria);

// ---------- Páginas ----------

/** O que o site diz que a aba tem além dos itens listados (vira um cartão "+N" no fim, se couber). */
const restoNoSite = (aba: AbaDaConta) => Math.max(0, aba.total - aba.itens.length);

/** Quantos itens cabem numa imagem da aba: 24 no desenho de sempre; no Brawl Stars, a coleção inteira (até 120, ou 176 no perfil). */
export const porPaginaDaAba = (aba: AbaDaConta) => estiloDaAba(aba, jogoDaConta(aba.jogo)).porPagina;

/** Quantas páginas (imagens) a aba tem. */
export function paginasDaAba(aba: AbaDaConta): number {
	return Math.max(1, Math.ceil(aba.itens.length / porPaginaDaAba(aba)));
}

/** A página válida mais perto (de 1 até o total de páginas). */
export const paginaValida = (aba: AbaDaConta, pagina: number) => Math.min(Math.max(1, Math.floor(pagina) || 1), paginasDaAba(aba));

/** Os itens de uma página, a posição do primeiro e o "+N" do site (só na última, quando sobra lugar nela). */
export function itensDaPagina(aba: AbaDaConta, pagina: number) {
	const por = porPaginaDaAba(aba);
	const p = paginaValida(aba, pagina);
	const inicio = (p - 1) * por;
	const itens = aba.itens.slice(inicio, inicio + por);
	return { pagina: p, inicio, itens, resto: p === paginasDaAba(aba) && itens.length < por ? restoNoSite(aba) : 0 };
}

// ---------- Geração (uma por vez) e o que fica guardado ----------

export interface BannerGerado {
	caminho: string;
	/** Nome do arquivo na mensagem (attachment://). */
	nome: string;
}

let limpouEm = 0;

const nomeDoArquivo = (p: PedidoDeBanner) => {
	const base = p.aba.chave.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'itens';
	return paginasDaAba(p.aba) > 1 ? `vestiario-${base}-${paginaValida(p.aba, p.pagina ?? 1)}.jpg` : `vestiario-${base}.jpg`;
};

/** Tudo o que muda a imagem: se algo mudar (um item novo, outra loja...), sai uma imagem nova. */
function chaveDoPedido(p: PedidoDeBanner): string {
	const jogo = jogoDoPedido(p);
	const { pagina, itens, resto } = itensDaPagina(p.aba, p.pagina ?? 1);
	const dados = JSON.stringify([
		VERSAO,
		jogo,
		p.aba.nome,
		p.aba.total,
		pagina,
		paginasDaAba(p.aba),
		itens.map((x) => [x.nome, x.imagem, x.raridade?.nome ?? null, x.raridade?.c1 ?? null, x.raridade?.c2 ?? null, x.brawl ?? null]),
		resto,
		p.codigo,
		p.loja,
		estiloDaAba(p.aba, jogo).extra?.(p) ?? null,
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
	const jogo = jogoDoPedido(p);
	const tema = TEMAS[jogo];
	const estilo = estiloDaAba(p.aba, jogo);
	const { pagina, itens: mostrados, resto } = itensDaPagina(p.aba, p.pagina ?? 1);
	const paginas = paginasDaAba(p.aba);
	const cartoes = mostrados.length + (resto ? 1 : 0);
	const g = estilo.grade(p, tema);
	const layout = calcularLayout(cartoes, g, paginas > 1);
	const { largura, altura, colunas } = layout;
	const passo = g.altura + g.espaco;
	const linhas = Math.ceil(cartoes / colunas);
	const jpg = new GravadorJpeg(largura, altura, 86);
	// Uma faixa por vez: o topo, depois uma linha de cartões (a última leva a margem de baixo)
	const faixa = new Tela(largura, Math.max(g.topo, passo, g.altura + g.margem), tema.fundo[0]);
	estilo.fundo(faixa, tema, largura, altura);
	const preparado = estilo.preparar ? await estilo.preparar(p).catch(() => null) : undefined;
	estilo.cabecalho(faixa, f, tema, p, layout, { pagina, paginas }, preparado);
	jpg.linhas(faixa.dados, g.topo);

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
			const urls = imagensDoCartao(mostrados[k].imagem);
			if (!urls.length || Date.now() - inicio > TEMPO_PARA_BAIXAR) {
				avisos[k](null);
				continue;
			}
			baixando++;
			baixarPrimeira(urls, inicio)
				.catch(() => null)
				.then((b) => {
					baixando--;
					avisos[k](b);
					baixarMais();
				});
		}
	};
	const camada = new Tela(g.cartao, g.altura);
	const medida = estilo.imagem(g, tema);
	for (let l = 0; l < linhas; l++) {
		limite = (l + 2) * colunas;
		baixarMais();
		const y0 = g.topo + l * passo;
		faixa.posicionar(y0);
		estilo.fundo(faixa, tema, largura, altura);
		for (let k = l * colunas; k < Math.min(cartoes, (l + 1) * colunas); k++) {
			const { x, y } = posicao(layout, k);
			if (k >= mostrados.length) {
				estilo.mais(faixa, f, resto, x, y, g);
				continue;
			}
			const bytes = await baixadas[k];
			baixadas[k] = null;
			const img = bytes ? await lerImagem(bytes, medida.largura, medida.altura, medida.cobrir) : null;
			estilo.cartao(faixa, camada, f, tema, mostrados[k], img, x, y);
		}
		// Os lugares que sobram na última linha (o perfil do Brawl Stars mostra a grade inteira)
		if (estilo.vazio && l === linhas - 1) {
			for (let k = cartoes; k < linhas * colunas; k++) {
				const { x, y } = posicao(layout, k);
				estilo.vazio(faixa, x, y, g);
			}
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
	return naFilaDeImagens(`vestiario:${chave}`, () => gerar(p, caminho), (e) =>
		console.warn(`Não consegui montar a imagem do vestiário (${p.aba.nome} ${paginaValida(p.aba, p.pagina ?? 1)}/${paginasDaAba(p.aba)}, ${p.codigo}):`, e instanceof Error ? e.message : e),
	);
}
