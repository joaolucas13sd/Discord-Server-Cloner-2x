import { setImmediate as respirar } from 'node:timers/promises';
import { ALTO_DO_CARTAO, APAGADO, BRANCO, CINZA, DOURADO, LARGURA_DA_PECA, brilho4, cartaoDaProgressao, centroDa, comecarPerfil, desenhavel, dinheiro, fonte, linhaDaProgressao, luz, peca, posicao, trancar } from '../util/arte-de-perfil';
import { progressoDe } from '../util/progresso';
import { encaixarTexto, misturar, type Cor, type Pixels } from '../util/tela';
import { CORES_DOS_NIVEIS } from './dados';

/**
 * A imagem do perfil do cliente, montada a cada vez com os números dele. O cabeçalho, os indicadores e a linha de progresso
 * são os de src/util/arte-de-perfil.ts; aqui ficam os sete emblemas. As peças em 3D vêm prontas de assets/clientes.
 */

export interface DadosDaImagem {
	nome: string;
	avatar: Pixels | null;
	/** A posição do nível dele na lista (0 = o primeiro); -1 = nenhum ainda. */
	altura: number;
	moeda: string;
	/** Os valores em centavos. null = sem a informação: aparece um traço, e nunca um número inventado. */
	total: number;
	compras: number;
	maior: number | null;
	rank: number | null;
	rankMes: number | null;
	totalMes: number;
	/** Os sete níveis, do menor valor para o maior. */
	niveis: readonly { nome: string; minimo: number }[];
}

/** O grafite da faixa do alto, e a cor de quem ainda não chegou ao primeiro. */
const SEM_NIVEL: Cor = [150, 150, 160];
/** Onde o emblema fica dentro da peça: o meio dele. */
const MEIO_DO_EMBLEMA = [92, 101] as const;

export async function desenharPerfil(d: DadosDaImagem): Promise<Buffer> {
	const [leve, media] = [fonte('figtree-500'), fonte('figtree-600')];
	const nivel = d.niveis[d.altura];
	const tom = CORES_DOS_NIVEIS[d.altura] ?? SEM_NIVEL;
	const t = await comecarPerfil({
		nome: d.nome,
		semNome: 'Cliente',
		avatar: d.avatar,
		forma: 'quadrado',
		cargo: nivel?.nome ?? null,
		enfeite: nivel ? { peca: `clientes/nivel-${d.altura + 1}-mini`, dx: 0, y: 511 } : null,
		tom,
		faixa: misturar(SEM_NIVEL, tom, 0.22),
		esquerda: [['dinheiro', 'Total', dinheiro(d.total, d.moeda)], ['carrinho', 'Compras', d.compras.toLocaleString('pt-BR')], ['moedas', 'Maior Transação', dinheiro(d.maior, d.moeda)]],
		direita: [['coroa', 'Rank', posicao(d.rank)], ['calendario', 'Rank Mensal', posicao(d.rankMes)], ['grafico', 'Total Mensal', dinheiro(d.totalMes, d.moeda)]],
	});

	const p = progressoDe(d.total, d.niveis.map((n) => n.minimo));
	const quantos = d.niveis.length;
	await cartaoDaProgressao(t, { icone: 'coroa', titulo: 'CARGOS', feitas: p.feitas, de: quantos, palavra: 'desbloqueados' });
	for (const [k, n] of d.niveis.entries()) {
		const estado = k < p.feitas ? 'aberto' : k === p.feitas ? 'proximo' : 'bloqueado';
		const [meio, y, cor] = [centroDa(k, quantos), ALTO_DO_CARTAO + 122, CORES_DOS_NIVEIS[k % CORES_DOS_NIVEIS.length]];
		const x = Math.round(meio - LARGURA_DA_PECA / 2);
		const nome = encaixarTexto(media, desenhavel(media, n.nome), 200, 19, 12);
		t.texto(media, nome.texto, meio, ALTO_DO_CARTAO + 90, nome.tamanho, estado === 'aberto' ? misturar(cor, BRANCO, 0.35) : estado === 'proximo' ? DOURADO : APAGADO, { alinhar: 'centro' });
		t.texto(leve, dinheiro(n.minimo, d.moeda), meio, ALTO_DO_CARTAO + 113, 16, estado === 'bloqueado' ? APAGADO : CINZA, { alinhar: 'centro' });
		const [ex, ey] = [x + MEIO_DO_EMBLEMA[0], y + MEIO_DO_EMBLEMA[1]];
		if (estado === 'aberto') {
			// A luz sobe do pedestal e contorna o emblema
			luz(t, meio, y + 130, 104, 150, cor, 0.42);
			luz(t, ex, ey, 112, 118, cor, 0.42);
			await peca(t, `clientes/nivel-${k + 1}`, x, y);
			luz(t, meio, y + 206, 74, 26, cor, 0.3);
			t.preencher([brilho4(x + 26, y + 42, 9)], BRANCO, 0.9);
			t.preencher([brilho4(x + 160, y + 66, 6)], BRANCO, 0.75);
			continue;
		}
		if (estado === 'proximo') luz(t, meio, y + 210, 100, 84, DOURADO, 0.55);
		await peca(t, 'afiliados/pedestal', x, y);
		// Só a silhueta escura: o emblema é surpresa
		await peca(t, `clientes/nivel-${k + 1}-oculto`, x, y, estado === 'proximo' ? 0.8 : 0.5);
		await trancar(t, ex, ey, estado === 'proximo');
	}
	await respirar();
	await linhaDaProgressao(t, p, {
		quantas: quantos,
		frase: p.proxima === null ? 'Todos os cargos desbloqueados!' : `${p.porcento}% para alcançar ${desenhavel(media, d.niveis[p.feitas].nome)}!`,
		direita: p.proxima === null ? null : `${dinheiro(d.total, d.moeda)} de ${dinheiro(p.proxima, d.moeda)}`,
	});
	return t.png();
}
