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
 * A imagem do perfil do afiliado, montada a cada vez com os números dele: o cabeçalho com o avatar e o cargo, os seis
 * indicadores, as placas de faturamento e a linha de progresso. As peças em 3D (os pedestais, os quadros e a coroa do
 * cargo) já vêm prontas de assets/afiliados, sem nenhum dado dentro: quem é, quanto fez e o que abriu é escrito aqui.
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
	/** As metas das placas, em centavos e em ordem. */
	metas: readonly number[];
}

const [W, H] = [1600, 1096];
const BRANCO: Cor = [255, 255, 255];
const CINZA: Cor = [161, 161, 170];
const APAGADO: Cor = [113, 113, 122];
const PRETO: Cor = [0, 0, 0];
const CARTAO: Cor = [10, 10, 11];
const BORDA: Cor = [30, 30, 33];
const ROSA: Cor = [232, 121, 249];
const DOURADO: Cor = [250, 204, 21];
const CLARO: Cor = [255, 240, 170];

const raiz = (...p: string[]) => path.join(__dirname, '..', '..', ...p);
const fonte = (nome: string) => Fonte.ler(raiz('assets', 'fontes', `${nome}.woff`));

// ---------- Formas ----------

const ladoDeDentro = (c: Contorno): Contorno => {
	const r: Contorno = [];
	for (let k = c.length - 2; k >= 0; k -= 2) r.push(c[k], c[k + 1]);
	return r;
};
const anel = (x: number, y: number, r: number, espessura: number): Contorno[] => [elipse(x, y, r), ladoDeDentro(elipse(x, y, r - espessura))];
/** Uma luz que se apaga nas beiradas. */
const luz = (t: Tela, x: number, y: number, rx: number, ry: number, cor: Cor, alfa: number) => t.preencher([elipse(x, y, rx, ry)], { radial: [x, y, rx, ry], paradas: [[0, cor, alfa], [0.35, cor, alfa * 0.45], [1, cor, 0]] });
const deCimaABaixo = (y0: number, y1: number, a: Cor, b: Cor): Tinta => ({ linear: [0, y0, 0, y1], paradas: [[0, a], [1, b]] });
/** Uma estrela de quatro pontas finas. */
const brilho4 = (x: number, y: number, r: number): Contorno => Array.from({ length: 8 }, (_, k) => [x + Math.cos((k * Math.PI) / 4) * (k % 2 ? r * 0.2 : r), y + Math.sin((k * Math.PI) / 4) * (k % 2 ? r * 0.2 : r)]).flat();
function cartao(t: Tela, x: number, y: number, w: number, h: number) {
	t.preencher([retanguloRedondo(x, y, w, h, 24)], BORDA);
	t.preencher([retanguloRedondo(x + 1.5, y + 1.5, w - 3, h - 3, 22.5)], CARTAO);
}

/** Uma peça pronta de assets/afiliados, no tamanho em que foi feita. */
async function peca(t: Tela, nome: string, x: number, y: number, alfa = 1) {
	const p = await lerPngReduzido(fs.readFileSync(raiz('assets', 'afiliados', `${nome}.png`)), W, H);
	if (!p) throw new Error(`não li a peça ${nome} da imagem`);
	t.imagem(p, x, y, p.width, p.height, { alfa });
}
/** Um ícone do bot, na cor pedida. */
async function icone(t: Tela, nome: NomeIcone, x: number, y: number, lado: number, cor: Cor, alfa = 1) {
	const p = await lerPngReduzido(fs.readFileSync(raiz('emojis', `${nome}.png`)), Math.round(lado), Math.round(lado));
	if (!p) return;
	for (let i = 0; i < p.data.length; i += 4) p.data.set(cor, i);
	t.imagem(p, x, y, lado, lado, { alfa });
}

// ---------- As placas ----------

/** A luz de cada placa, da mais baixa à mais alta: a mesma do certificado dela. */
const LUZES: readonly Cor[] = [[255, 122, 48], [190, 212, 255], [255, 190, 40], [60, 240, 160], [90, 160, 255], [170, 80, 255], [255, 50, 70], [255, 206, 90]];
/** As peças das placas têm 184 × 284. */
const LARGURA_DA_PLACA = 184;
/** Onde o quadro fica dentro da peça: o meio dele. */
const MEIO_DO_QUADRO = [91, 101] as const;
/** Os cantos de cima (esquerdo e direito) e o de baixo (esquerdo) da cápsula do nome, na peça: o quadro é visto um pouco de lado. */
const CAPSULA = [[57.5, 165.4], [115.7, 170.8], [56.8, 176.2]] as const;
/** O mesmo, do lugar do número. */
const NUMERO = [[47.4, 97.6], [134.8, 104.8], [45.4, 130.4]] as const;

/** Três cantos de uma parte do certificado, na peça. */
type Parte = readonly (readonly [number, number])[];
/** Leva um desenho feito reto, de 0 a `w` e de 0 a `h`, para dentro do certificado, inclinado como ele. */
function inclinar([[ax, ay], [bx, by], [cx, cy]]: Parte, x: number, y: number) {
	const [w, h] = [bx - ax, cy - ay];
	return { w, h, leva: (letras: Contorno[], dx = 0, dy = 0): Contorno[] => letras.map((c) => c.map((v, i) => (i % 2 ? y + dy + ay + ((by - ay) * c[i - 1]) / w + v : x + dx + ax + v + ((cx - ax) * c[i + 1]) / h))) };
}

/** O nome de quem ganhou, escrito na cápsula do certificado. */
function assinar(t: Tela, f: Fonte, nome: string, x: number, y: number) {
	const { w, h, leva } = inclinar(CAPSULA, x, y);
	const r = encaixarTexto(f, nome, w - 10, h * 0.74, 5);
	const inicio = (w - f.medir(r.texto, r.tamanho)) / 2;
	const letras = f.contornosDoTexto(r.texto, inicio, h * 0.5 + r.tamanho * 0.34, r.tamanho, 0);
	t.preencher(leva(letras), BRANCO);
}

/** 7.500 vira "7,5K", e 1.500.000 vira "1,5M". Só encurta quando nada se perde. */
export function curto(centavos: number): string {
	for (const [vale, letra] of [[100_000_000, 'M'], [100_000, 'K']] as const) if (centavos >= vale && centavos % (vale / 10) === 0) return `${(centavos / vale).toLocaleString('pt-BR')}${letra}`;
	return (centavos / 100).toLocaleString('pt-BR');
}
/** O número de uma meta que não é de fábrica, no quadro sem número, com o relevo e o metal dos outros. */
function numerar(t: Tela, f: Fonte, meta: number, x: number, y: number, metal: Cor) {
	const { w, h, leva } = inclinar(NUMERO, x, y);
	const r = encaixarTexto(f, curto(meta), w, h * 1.18, 8);
	const letras = f.contornosDoTexto(r.texto, (w - f.medir(r.texto, r.tamanho)) / 2, h * 0.5 + r.tamanho * 0.4, r.tamanho, 0);
	for (const d of [2, 1.5, 1, 0.5]) t.preencher(leva(letras, -d * 0.6, d), misturar(metal, PRETO, 0.62));
	const [cima, baixo] = [y + NUMERO[0][1], y + NUMERO[2][1] + 6];
	t.preencher(leva(letras), { linear: [0, cima, 0, baixo], paradas: [[0, misturar(metal, BRANCO, 0.75)], [0.45, metal], [0.55, misturar(metal, PRETO, 0.25)], [1, misturar(metal, BRANCO, 0.35)]] });
}

const reais = (centavos: number) => `R$ ${(centavos / 100).toLocaleString('pt-BR')}`;

async function desenharPlaca(t: Tela, { k, meta }: { k: number; meta: number }, meio: number, y: number, estado: 'aberta' | 'proxima' | 'bloqueada', nome: string, letra: Fonte, forte: Fonte) {
	const x = Math.round(meio - LARGURA_DA_PLACA / 2);
	const [qx, qy] = [x + MEIO_DO_QUADRO[0], y + MEIO_DO_QUADRO[1]];
	if (estado === 'aberta') {
		// A luz sobe do pedestal e contorna o quadro
		luz(t, meio, y + 130, 98, 150, LUZES[k], 0.5);
		luz(t, qx, qy, 104, 128, LUZES[k], 0.4);
		// As metas de fábrica têm o número em 3D; as outras são escritas num quadro igual
		if (METAS[k] === meta) await peca(t, `placa-${k + 1}`, x, y);
		else {
			await peca(t, `quadro-${k + 1}`, x, y);
			numerar(t, forte, meta, x, y, LUZES[k]);
		}
		if (nome) assinar(t, letra, nome, x, y);
		luz(t, meio, y + 206, 74, 26, LUZES[k], 0.3);
		t.preencher([brilho4(x + 24, y + 12, 9)], BRANCO, 0.9);
		t.preencher([brilho4(x + 160, y + 44, 6)], BRANCO, 0.75);
		return;
	}
	const proxima = estado === 'proxima';
	if (proxima) luz(t, meio, y + 210, 100, 84, DOURADO, 0.55);
	await peca(t, 'pedestal', x, y);
	// Só a silhueta do quadro, sem o certificado: o desenho é surpresa
	await peca(t, 'silhueta', x, y, proxima ? 0.72 : 0.42);
	t.preencher([elipse(qx, qy, 21)], [20, 20, 23], 0.96);
	t.preencher(anel(qx, qy, 21, 1.5), proxima ? DOURADO : [72, 72, 80]);
	await icone(t, 'cadeado', qx - 11, qy - 11.5, 22, proxima ? DOURADO : [228, 228, 231]);
}

// ---------- O cabeçalho ----------

/** A cor de cada cargo, do primeiro ao mais alto: a da faixa do alto, a do aro, a do nome e a do cargo. */
const TONS: readonly Cor[] = [[232, 130, 62], [190, 202, 226], [250, 204, 21], [45, 212, 191], [84, 160, 255], [178, 100, 255], [255, 76, 92]];
const degrau = (altura: number) => Math.min(Math.max(altura, 0), TONS.length - 1);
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

/** O avatar, num círculo limpo: só um aro fino, na cor do cargo. */
function avatarNoCirculo(t: Tela, d: DadosDaImagem, tom: Cor, letra: Fonte) {
	const [x, y, r] = [W / 2, 318, 108];
	luz(t, x, y, 176, 176, tom, 0.4);
	t.preencher([elipse(x, y, r + 10)], PRETO);
	t.preencher(anel(x, y, r + 5, 4), tom);
	if (d.avatar) {
		const camada = new Tela(r * 2, r * 2, [24, 24, 30]);
		camada.imagem(d.avatar, 0, 0, r * 2, r * 2);
		t.preencher([elipse(x, y, r - 2)], { camada, x: x - r, y: y - r });
	} else {
		t.preencher([elipse(x, y, r - 2)], [28, 28, 34]);
		t.texto(letra, [...d.nome][0]?.toUpperCase() ?? '?', x, y + 38, 104, BRANCO, { alinhar: 'centro' });
	}
}

/** O nome e o cargo podem ter letras que a fonte não desenha (um emoji viraria um buraco). */
const desenhavel = (f: Fonte, texto: string) => [...texto.normalize('NFC')].filter((c) => c === ' ' || f.letrasQueTem(c)).join('').replace(/\s+/g, ' ').trim();

// ---------- Os indicadores ----------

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

// ---------- Tudo junto ----------

export async function desenharPerfil(d: DadosDaImagem): Promise<Buffer> {
	const [forte, leve, media, certificado] = [fonte('oswald-600'), fonte('figtree-500'), fonte('figtree-600'), fonte('poppins-500')];
	const t = new Tela(W, H, PRETO);
	const tom = TONS[degrau(d.altura)];
	fundo(t, tom);
	// Entre uma parte e outra, o bot atende o resto
	await respirar();
	avatarNoCirculo(t, d, tom, forte);
	await respirar();

	const dinheiro = (v: number | null) => (v === null ? '—' : formatarPreco(v, d.moeda).replace(/\u00a0/g, ' '));
	const posicao = (n: number | null) => (n === null ? '—' : `#${n.toLocaleString('pt-BR')}`);
	await indicadores(t, 26, [['dinheiro', 'Total', dinheiro(d.total)], ['carrinho', 'Vendas', d.vendas.toLocaleString('pt-BR')], ['moedas', 'Maior Transação', dinheiro(d.maior)]], CINZA, BRANCO, forte, leve);
	await indicadores(t, 921, [['coroa', 'Rank', posicao(d.rank)], ['calendario', 'Rank Mensal', posicao(d.rankMes)], ['grafico', 'Total Mensal', dinheiro(d.totalMes)]], ROSA, ROSA, forte, leve);

	const nome = encaixarTexto(forte, desenhavel(forte, d.nome) || 'Afiliado', 226, 50, 22);
	t.texto(forte, nome.texto, W / 2, 492, nome.tamanho, deCimaABaixo(492 - nome.tamanho * 0.85, 494, misturar(tom, BRANCO, 0.45), tom), { alinhar: 'centro' });
	const cargo = encaixarTexto(media, (d.cargo && desenhavel(media, d.cargo)) || 'Afiliado', 184, 20, 13);
	const inicioDoCargo = W / 2 - (media.medir(cargo.texto, cargo.tamanho) + 40) / 2;
	await peca(t, `coroa-${degrau(d.altura) + 1}`, inicioDoCargo - 9, 502);
	t.texto(media, cargo.texto, inicioDoCargo + 40, 535, cargo.tamanho, tom);

	// As recompensas
	const [x, y, w, h] = [26, 576, W - 52, 494];
	const p = progressoDe(d.total, d.metas);
	cartao(t, x, y, w, h);
	await icone(t, 'trofeu', x + 32, y + 27, 28, BRANCO);
	t.texto(forte, 'RECOMPENSAS', x + 70, y + 50, 25, BRANCO, { espaco: 0.3 });
	const resto = `/${d.metas.length} desbloqueadas`;
	t.texto(leve, resto, x + w - 32, y + 50, 19.5, CINZA, { alinhar: 'direita' });
	t.texto(forte, String(p.feitas), x + w - 33 - leve.medir(resto, 19.5), y + 50, 24, ROSA, { alinhar: 'direita' });

	// Cabem oito: se o site tiver mais, aparecem as que estão em volta da próxima
	const desde = Math.max(0, Math.min(p.feitas - 4, d.metas.length - LUZES.length));
	const metas = d.metas.slice(desde, desde + LUZES.length);
	const feitas = p.feitas - desde;
	const passo = (w - 28) / metas.length;
	const centro = (k: number) => x + 14 + passo * (k + 0.5);
	const noQuadro = desenhavel(certificado, d.nome);
	for (const [k, meta] of metas.entries()) {
		const estado = k < feitas ? 'aberta' : k === feitas ? 'proxima' : 'bloqueada';
		t.texto(media, reais(meta), centro(k), y + 98, 19, estado === 'aberta' ? BRANCO : estado === 'proxima' ? DOURADO : APAGADO, { alinhar: 'centro' });
		// Com mais de oito, as cores se repartem entre todas, da mais baixa à mais alta
		const cor = d.metas.length > LUZES.length ? Math.floor(((desde + k) * LUZES.length) / d.metas.length) : k;
		await desenharPlaca(t, { k: cor, meta }, centro(k), y + 114, estado, noQuadro, certificado, forte);
	}
	await respirar();

	// A linha: começa vazia na borda, e cada placa é um ponto dela
	const yl = y + 422;
	const [inicio, fim] = [x + 34, x + w - 34];
	const onde = (n: number) => (n <= 0 ? inicio : n >= metas.length ? fim : n < 1 ? inicio + (centro(0) - inicio) * n : centro(Math.floor(n) - 1) + passo * (n % 1));
	t.preencher([retanguloRedondo(inicio, yl - 4, fim - inicio, 8, 4)], [36, 36, 41]);
	const ate = onde(p.linha - desde);
	if (ate - inicio > 1) {
		luz(t, (inicio + ate) / 2, yl, (ate - inicio) / 2 + 26, 22, DOURADO, 0.4);
		t.preencher([retanguloRedondo(inicio, yl - 4, Math.max(8, ate - inicio), 8, 4)], { linear: [inicio, 0, ate, 0], paradas: [[0, [180, 120, 10]], [0.6, DOURADO], [1, CLARO]] });
	}
	for (let k = 0; k < metas.length; k++) {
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
	const texto = p.proxima === null ? 'Todas as recompensas desbloqueadas!' : `${p.porcento}% para desbloquear a próxima recompensa!`;
	t.texto(media, texto, inicio, y + 467, 20, DOURADO);
	if (p.proxima !== null) t.texto(leve, `${dinheiro(d.total)} de ${dinheiro(p.proxima)}`, fim, y + 467, 19, CINZA, { alinhar: 'direita' });
	return t.png();
}
