import fs from 'node:fs';
import path from 'node:path';
import { Fonte } from '../util/fonte';
import { naFilaDeImagens } from '../util/fila-de-imagens';
import { lerPngReduzido } from '../util/png';
import { Tela, encaixarTexto, type Cor } from '../util/tela';
import { explicarErro } from '../util/validacao';

/**
 * A arte de feedback da Rei Dos Nitros: o Kiro, o nome de quem avaliou, as estrelas, o produto, o
 * comentário e a nota, numa imagem de 1400 × 1116. O fundo já vem pronto (assets/feedback, feito por
 * tools/arte-feedback); aqui o bot só escreve o que muda de uma avaliação para a outra.
 */

export const LARGURA_DA_ARTE = 1400;
export const ALTURA_DA_ARTE = 1116;
export const NOME_DA_ARTE = 'feedback.jpg';
/** A cor da barra da mensagem com a arte: o roxo da marca. */
export const ROXO_DA_ARTE = 0x7204bf;

const PASTA = path.join(__dirname, '..', '..', 'assets', 'feedback');
const PASTA_DAS_FONTES = path.join(__dirname, '..', '..', 'assets', 'fontes');

const BRANCO: Cor = [255, 255, 255];
const LILAS: Cor = [169, 155, 194];
const TEXTO: Cor = [221, 211, 234];

/** A faixa das estrelas no fundo, e onde cada uma começa (as mesmas medidas de tools/arte-feedback/gerar.js). */
const ESTRELAS = { x: 80, y: 490, width: 760, height: 164 };
const INICIO_DAS_ESTRELAS = [80, 198, 337, 492, 662] as const;

/** O nome não encosta no selo do site. */
const LARGURA_DO_NOME = 634;
/** O produto e o comentário, dentro do painel e à esquerda da nota. */
const PAINEL = { x: 116, largura: 810, topo: 672, altura: 298 };
/** O produto numa linha e, se o nome for comprido, em duas. */
const PRODUTO = { maior: 42, menor: 34, emDuas: 32, altura: 64, alturaEmDuas: 104 };
const TAMANHO_DO_COMENTARIO = { maior: 38, menor: 22 };
const ENTRELINHA = 1.44;

let fontes: { media: Fonte; forte: Fonte } | null = null;
const lerFontesDaArte = () =>
	(fontes ??= {
		media: Fonte.ler(path.join(PASTA_DAS_FONTES, 'jakarta-500.woff')),
		forte: Fonte.ler(path.join(PASTA_DAS_FONTES, 'jakarta-800.woff')),
	});

export interface DadosDaArte {
	nome: string;
	nota: number;
	produto: string;
	/** null: só a nota, sem comentário. */
	comentario: string | null;
	criadaEm: number;
}

export interface ArteDaAvaliacao {
	imagem: Buffer;
	/** O nome saiu inteiro? (Uma letra que a fonte não tem, como as japonesas, não aparece.) */
	nomeInteiro: boolean;
	/** O comentário saiu inteiro? Se não, ele também vai escrito na mensagem. */
	comentarioInteiro: boolean;
}

/** Só o que a fonte sabe desenhar (os emojis saem), e se alguma letra ou número ficou de fora. */
function desenhavel(fonte: Fonte, t: string): { texto: string; faltou: boolean } {
	let texto = '';
	let faltou = false;
	for (const c of t.normalize('NFC')) {
		if (/\s/.test(c) || fonte.letrasQueTem(c)) texto += c;
		else if (/[\p{L}\p{N}]/u.test(c)) faltou = true;
	}
	return { texto: texto.replace(/\s+/g, ' ').trim(), faltou };
}

/** O texto em linhas que cabem na largura (uma palavra maior que a linha é partida). */
function emLinhas(fonte: Fonte, t: string, largura: number, tamanho: number): string[] {
	const linhas: string[] = [];
	let atual = '';
	for (let palavra of t.split(' ')) {
		const junto = atual ? `${atual} ${palavra}` : palavra;
		if (fonte.medir(junto, tamanho) <= largura) {
			atual = junto;
			continue;
		}
		if (atual) linhas.push(atual);
		while (fonte.medir(palavra, tamanho) > largura) {
			const letras = [...palavra];
			let n = letras.length - 1;
			while (n > 1 && fonte.medir(letras.slice(0, n).join(''), tamanho) > largura) n--;
			linhas.push(letras.slice(0, n).join(''));
			palavra = letras.slice(n).join('');
		}
		atual = palavra;
	}
	if (atual) linhas.push(atual);
	return linhas;
}

/** As mesmas linhas, com larguras parecidas (sem uma palavra sozinha no fim). */
function equilibrar(fonte: Fonte, t: string, tamanho: number, linhas: string[]): string[] {
	let melhor = linhas;
	for (let largura = PAINEL.largura - 15; linhas.length > 1 && largura > PAINEL.largura * 0.55; largura -= 15) {
		const outras = emLinhas(fonte, t, largura, tamanho);
		if (outras.length > linhas.length) break;
		melhor = outras;
	}
	return melhor;
}

/** As primeiras `max` linhas, com "…" no fim se sobrou texto. */
function cortar(fonte: Fonte, linhas: string[], max: number, tamanho: number): string[] {
	if (linhas.length <= max) return linhas;
	const ultima = [...linhas[max - 1]];
	while (ultima.length > 1 && fonte.medir(`${ultima.join('').trimEnd()}…`, tamanho) > PAINEL.largura) ultima.pop();
	return [...linhas.slice(0, max - 1), `${ultima.join('').trimEnd()}…`];
}

/** O comentário no maior tamanho em que cabe no painel; se nem no menor couber, cortado com "…". */
export function encaixarComentario(fonte: Fonte, t: string, espaco = PAINEL.altura - PRODUTO.altura): { linhas: string[]; tamanho: number; coube: boolean } {
	const cabem = (tamanho: number) => Math.floor(espaco / (tamanho * ENTRELINHA));
	for (let tamanho = TAMANHO_DO_COMENTARIO.maior; tamanho >= TAMANHO_DO_COMENTARIO.menor; tamanho--) {
		const linhas = emLinhas(fonte, t, PAINEL.largura, tamanho);
		if (linhas.length <= cabem(tamanho)) return { linhas: equilibrar(fonte, t, tamanho, linhas), tamanho, coube: true };
	}
	const tamanho = TAMANHO_DO_COMENTARIO.menor;
	return { linhas: cortar(fonte, emLinhas(fonte, t, PAINEL.largura, tamanho), cabem(tamanho), tamanho), tamanho, coube: false };
}

/** O nome do produto: numa linha, se couber sem ficar pequeno demais, ou em duas. */
function encaixarProduto(fonte: Fonte, t: string): { linhas: string[]; tamanho: number; altura: number } {
	const uma = encaixarTexto(fonte, t, PAINEL.largura, PRODUTO.maior, PRODUTO.menor);
	if (uma.texto === t) return { linhas: [t], tamanho: uma.tamanho, altura: PRODUTO.altura };
	return { linhas: cortar(fonte, emLinhas(fonte, t, PAINEL.largura, PRODUTO.emDuas), 2, PRODUTO.emDuas), tamanho: PRODUTO.emDuas, altura: PRODUTO.alturaEmDuas };
}

/** "18 de dezembro de 2026", no horário de Brasília. */
const dataPorExtenso = (ms: number) => new Date(ms).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'long', year: 'numeric' });

async function lerFundo(nome: string, largura: number, altura: number) {
	const img = await lerPngReduzido(await fs.promises.readFile(path.join(PASTA, nome)), largura, altura);
	if (!img || img.width !== largura || img.height !== altura) throw new Error(`não consegui ler assets/feedback/${nome}`);
	return img;
}

export async function desenharArte(d: DadosDaArte): Promise<ArteDaAvaliacao> {
	const f = lerFontesDaArte();
	const tela = new Tela(LARGURA_DA_ARTE, ALTURA_DA_ARTE, await lerFundo('fundo.png', LARGURA_DA_ARTE, ALTURA_DA_ARTE));

	// O fundo vem com as 5 estrelas acesas: as que faltam na nota são copiadas da faixa apagada
	const nota = Math.min(5, Math.max(1, Math.round(d.nota)));
	if (nota < 5) {
		const x = INICIO_DAS_ESTRELAS[nota];
		const largura = ESTRELAS.x + ESTRELAS.width - x;
		tela.imagem(await lerFundo('estrelas-vazias.png', ESTRELAS.width, ESTRELAS.height), x, ESTRELAS.y, largura, ESTRELAS.height, { recorte: [x - ESTRELAS.x, 0, largura, ESTRELAS.height] });
	}

	const nome = desenhavel(f.forte, d.nome);
	const n = encaixarTexto(f.forte, nome.texto || 'Cliente da loja', LARGURA_DO_NOME, 56, 30, -1);
	tela.texto(f.forte, n.texto, 66, 450, n.tamanho, BRANCO, { espaco: -1 });
	tela.texto(f.media, `Avaliou em ${dataPorExtenso(d.criadaEm)}`, 68, 493, 26, LILAS);

	// O produto e o comentário, no meio da altura do painel
	const escrito = d.comentario ? desenhavel(f.media, d.comentario) : null;
	const produto = encaixarProduto(f.forte, desenhavel(f.forte, d.produto).texto || 'Produto da loja');
	const comentario = encaixarComentario(f.media, escrito?.texto || `Deixou ${nota} ${nota === 1 ? 'estrela' : 'estrelas'} para esta compra.`, PAINEL.altura - produto.altura);
	const passo = comentario.tamanho * ENTRELINHA;
	const topo = PAINEL.topo + Math.max(0, (PAINEL.altura - produto.altura - comentario.linhas.length * passo) / 2);
	produto.linhas.forEach((l, k) => tela.texto(f.forte, l, PAINEL.x, topo + 44 + k * 40, produto.tamanho, BRANCO, { espaco: -0.8 }));
	comentario.linhas.forEach((l, k) => tela.texto(f.media, l, PAINEL.x, topo + produto.altura + passo * (k + 0.5) + comentario.tamanho * 0.4, comentario.tamanho, TEXTO));

	const dourado = { linear: [1092, 850, 1288, 940] as const, paradas: [[0, [255, 233, 138]], [0.55, [253, 211, 2]], [1, [255, 179, 0]]] as const };
	tela.texto(f.forte, `${nota},0`, 1288, 945, 124, dourado, { alinhar: 'direita', espaco: -6.2 });

	return {
		imagem: tela.jpeg(93),
		nomeInteiro: !!nome.texto && !nome.faltou && n.texto === nome.texto,
		comentarioInteiro: !escrito || (!!escrito.texto && !escrito.faltou && comentario.coube),
	};
}

let ultimoAviso = '';

/** A arte pronta, na fila de imagens do bot. null se não deu: o feedback sai sem ela, no formato de texto. */
export const arteDaAvaliacao = (d: DadosDaArte): Promise<ArteDaAvaliacao | null> =>
	naFilaDeImagens(
		// Pelos dados, e não pelo id: um servidor que esconde quem avaliou não pode receber a imagem de outro
		`arte:${JSON.stringify(d)}`,
		() => desenharArte(d),
		(e) => {
			const motivo = explicarErro(e);
			if (motivo !== ultimoAviso) console.warn(`Feedbacks do site: não consegui montar a arte: ${motivo}`);
			ultimoAviso = motivo;
		},
	);
