import { setImmediate as respirar } from 'node:timers/promises';
import { ALTO_DO_CARTAO, APAGADO, BRANCO, DOURADO, LARGURA_DA_PECA, PRETO, brilho4, cartaoDaProgressao, centroDa, comecarPerfil, desenhavel, dinheiro, fonte, linhaDaProgressao, luz, peca, posicao, trancar } from '../util/arte-de-perfil';
import type { Contorno, Fonte } from '../util/fonte';
import { progressoDe } from '../util/progresso';
import { encaixarTexto, misturar, type Cor, type Pixels, type Tela } from '../util/tela';
import { METAS } from './metas';

/**
 * A imagem do perfil do afiliado, montada a cada vez com os números dele. O cabeçalho, os indicadores e a linha de progresso
 * são os de src/util/arte-de-perfil.ts; aqui ficam as placas de faturamento e a cor de cada cargo.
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

// ---------- As placas ----------

/** A luz de cada placa, da mais baixa à mais alta: a mesma do certificado dela. */
const LUZES: readonly Cor[] = [[255, 122, 48], [190, 212, 255], [255, 190, 40], [60, 240, 160], [90, 160, 255], [170, 80, 255], [255, 50, 70], [255, 206, 90]];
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
	const x = Math.round(meio - LARGURA_DA_PECA / 2);
	const [qx, qy] = [x + MEIO_DO_QUADRO[0], y + MEIO_DO_QUADRO[1]];
	if (estado === 'aberta') {
		// A luz sobe do pedestal e contorna o quadro
		luz(t, meio, y + 130, 98, 150, LUZES[k], 0.5);
		luz(t, qx, qy, 104, 128, LUZES[k], 0.4);
		// As metas de fábrica têm o número em 3D; as outras são escritas num quadro igual
		if (METAS[k] === meta) await peca(t, `afiliados/placa-${k + 1}`, x, y);
		else {
			await peca(t, `afiliados/quadro-${k + 1}`, x, y);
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
	await peca(t, 'afiliados/pedestal', x, y);
	// Só a silhueta do quadro, sem o certificado: o desenho é surpresa
	await peca(t, 'afiliados/silhueta', x, y, proxima ? 0.72 : 0.42);
	await trancar(t, qx, qy, proxima);
}

// ---------- Tudo junto ----------

/** A cor de cada cargo, do primeiro ao mais alto. */
const TONS: readonly Cor[] = [[232, 130, 62], [190, 202, 226], [250, 204, 21], [45, 212, 191], [84, 160, 255], [178, 100, 255], [255, 76, 92]];
const degrau = (altura: number) => Math.min(Math.max(altura, 0), TONS.length - 1);

export async function desenharPerfil(d: DadosDaImagem): Promise<Buffer> {
	const [forte, media, certificado] = [fonte('oswald-600'), fonte('figtree-600'), fonte('poppins-500')];
	const t = await comecarPerfil({
		nome: d.nome,
		semNome: 'Afiliado',
		avatar: d.avatar,
		forma: 'redondo',
		cargo: d.cargo,
		enfeite: { peca: `afiliados/coroa-${degrau(d.altura) + 1}`, dx: -9, y: 502 },
		tom: TONS[degrau(d.altura)],
		esquerda: [['dinheiro', 'Total', dinheiro(d.total, d.moeda)], ['carrinho', 'Vendas', d.vendas.toLocaleString('pt-BR')], ['moedas', 'Maior Transação', dinheiro(d.maior, d.moeda)]],
		direita: [['coroa', 'Rank', posicao(d.rank)], ['calendario', 'Rank Mensal', posicao(d.rankMes)], ['grafico', 'Total Mensal', dinheiro(d.totalMes, d.moeda)]],
	});

	const p = progressoDe(d.total, d.metas);
	await cartaoDaProgressao(t, { icone: 'trofeu', titulo: 'RECOMPENSAS', feitas: p.feitas, de: d.metas.length, palavra: 'desbloqueadas' });
	// Cabem oito: se o site tiver mais, aparecem as que estão em volta da próxima
	const desde = Math.max(0, Math.min(p.feitas - 4, d.metas.length - LUZES.length));
	const metas = d.metas.slice(desde, desde + LUZES.length);
	const noQuadro = desenhavel(certificado, d.nome);
	for (const [k, meta] of metas.entries()) {
		const estado = k < p.feitas - desde ? 'aberta' : k === p.feitas - desde ? 'proxima' : 'bloqueada';
		const centro = centroDa(k, metas.length);
		t.texto(media, reais(meta), centro, ALTO_DO_CARTAO + 98, 19, estado === 'aberta' ? BRANCO : estado === 'proxima' ? DOURADO : APAGADO, { alinhar: 'centro' });
		// Com mais de oito, as cores se repartem entre todas, da mais baixa à mais alta
		const cor = d.metas.length > LUZES.length ? Math.floor(((desde + k) * LUZES.length) / d.metas.length) : k;
		await desenharPlaca(t, { k: cor, meta }, centro, ALTO_DO_CARTAO + 114, estado, noQuadro, certificado, forte);
	}
	await respirar();
	await linhaDaProgressao(t, p, {
		quantas: metas.length,
		desde,
		frase: p.proxima === null ? 'Todas as recompensas desbloqueadas!' : `${p.porcento}% para desbloquear a próxima recompensa!`,
		direita: p.proxima === null ? null : `${dinheiro(d.total, d.moeda)} de ${dinheiro(p.proxima, d.moeda)}`,
	});
	return t.png();
}
