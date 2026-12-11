import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { CORES_DO_TEMA, type CorDoTema } from '../emojis';
import { lerFontes } from '../loja/vestiario-banner';
import type { Contorno } from '../util/fonte';
import { Tela, elipse, encaixarTexto, lerCor, misturar, retanguloRedondo, type Cor, type Pixels } from '../util/tela';

/**
 * O banner da escolha do Tema da loja: o título, alguns ícones do bot já na cor e, embaixo, as
 * cores do tema com a escolhida marcada.
 */

const LARGURA = 1200;
const ALTURA = 420;
const PASTA_DOS_ICONES = path.join(__dirname, '..', '..', 'emojis');
/** Os ícones que aparecem no cartão da direita. */
const AMOSTRA = ['sacola', 'carrinho', 'presente', 'diamante', 'estrela', 'coroa', 'foguete', 'sino'] as const;

const FUNDO: Cor = [14, 15, 19];
const FUNDO_DIREITA: Cor = [22, 24, 31];
const CARTAO: Cor = [29, 32, 40];
const BRANCO: Cor = [255, 255, 255];

const rgb = (cor: CorDoTema): Cor => lerCor(CORES_DO_TEMA[cor].hex) ?? BRANCO;
/** O contorno ao contrário: dentro de outro, vira um furo. */
const furo = (c: Contorno): Contorno => {
	const r: Contorno = [];
	for (let k = c.length - 2; k >= 0; k -= 2) r.push(c[k], c[k + 1]);
	return r;
};

/** Um ícone de emojis/ pintado na cor (null se o arquivo não existe). */
function iconePintado(nome: string, cor: Cor): Pixels | null {
	let png: PNG;
	try {
		png = PNG.sync.read(fs.readFileSync(path.join(PASTA_DOS_ICONES, `${nome}.png`)));
	} catch {
		return null;
	}
	const d = png.data;
	for (let i = 0; i < d.length; i += 4) {
		const luz = (d[i] + d[i + 1] + d[i + 2]) / 765;
		d[i] = cor[0] * luz;
		d[i + 1] = cor[1] * luz;
		d[i + 2] = cor[2] * luz;
	}
	return { width: png.width, height: png.height, data: d };
}

function desenhar(escolhida: CorDoTema): Buffer {
	const f = lerFontes();
	const cor = rgb(escolhida);
	// No branco e no cinza, o brilho atrás fica mais fraco (senão parece névoa)
	const neutra = escolhida === 'branco' || escolhida === 'cinza';
	const tela = new Tela(LARGURA, ALTURA, FUNDO);
	tela.retangulo(0, 0, LARGURA, ALTURA, { linear: [0, 0, LARGURA, ALTURA], paradas: [[0, FUNDO], [1, FUNDO_DIREITA]] });
	tela.retangulo(0, 0, LARGURA, ALTURA, {
		radial: [930, 200, 560, 380],
		paradas: [
			[0, cor, neutra ? 0.12 : 0.3],
			[1, cor, 0],
		],
	});

	// Título
	const x = 64;
	tela.texto(f.rotulo, 'PERSONALIZAÇÃO', x, 88, 17, BRANCO, { alfa: 0.55, espaco: 3 });
	tela.texto(f.titulo, 'Tema da loja', x, 158, 64, BRANCO);
	tela.texto(f.rotulo, 'A cor de todos os ícones do bot', x, 204, 26, BRANCO, { alfa: 0.72 });

	// As cores, com a escolhida marcada por um anel
	const chaves = Object.keys(CORES_DO_TEMA) as CorDoTema[];
	const raio = 15;
	const passo = 46;
	const y = 300;
	chaves.forEach((c, k) => {
		const cx = x + raio + k * passo;
		if (c === escolhida) tela.preencher([elipse(cx, y, raio + 7), furo(elipse(cx, y, raio + 4))], BRANCO, 0.95);
		tela.preencher([elipse(cx, y, raio)], rgb(c));
		// O branco ganha um contorno fino para não sumir no fundo
		if (c === 'branco') tela.preencher([elipse(cx, y, raio), furo(elipse(cx, y, raio - 1.5))], [0, 0, 0], 0.25);
	});
	const nome = encaixarTexto(f.nome, `Cor escolhida: ${CORES_DO_TEMA[escolhida].nome}`, 540, 26, 18);
	tela.texto(f.nome, nome.texto, x, 372, nome.tamanho, BRANCO, { alfa: 0.88 });

	// O cartão com os ícones na cor
	const cx0 = 700;
	const cy0 = 56;
	const cw = 436;
	const ch = 308;
	tela.preencher([retanguloRedondo(cx0, cy0, cw, ch, 28)], misturar(CARTAO, cor, neutra ? 0.03 : 0.06), 0.92);
	tela.preencher([retanguloRedondo(cx0, cy0, cw, ch, 28), furo(retanguloRedondo(cx0 + 1.5, cy0 + 1.5, cw - 3, ch - 3, 26.5))], cor, neutra ? 0.18 : 0.35);
	const colunas = 4;
	const celula = cw / colunas;
	const tamanho = 60;
	AMOSTRA.forEach((nomeDoIcone, k) => {
		const img = iconePintado(nomeDoIcone, cor);
		if (!img) return;
		const col = k % colunas;
		const lin = Math.floor(k / colunas);
		const ix = cx0 + col * celula + (celula - tamanho) / 2;
		const iy = cy0 + 54 + lin * 124;
		tela.imagem(img, ix, iy, tamanho, tamanho);
	});
	return tela.jpeg(90);
}

const feitos = new Map<CorDoTema, Buffer>();

/** O banner da cor (fica guardado: são só 12). */
export function bannerDoTema(cor: CorDoTema): Buffer {
	let b = feitos.get(cor);
	if (!b) feitos.set(cor, (b = desenhar(cor)));
	return b;
}

export const NOME_DO_BANNER = 'tema.jpg';
