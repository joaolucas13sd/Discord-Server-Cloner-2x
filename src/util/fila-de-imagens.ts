import { coletarLixo } from './memoria';

/** Imagens esperando a vez (cada uma usa uns MB enquanto é desenhada): passando disso, sai sem a imagem. */
const MAX_NA_FILA = 8;

const gerando = new Map<string, Promise<unknown>>();
let fila: Promise<unknown> = Promise.resolve();
let naFila = 0;

/**
 * Gera uma imagem na fila do bot inteiro: uma por vez (para não pesar na memória), e pedidos com a
 * mesma chave esperam a mesma imagem. null se a fila está cheia ou se deu erro (`aoFalhar` avisa).
 */
export function naFilaDeImagens<T>(chave: string, gerar: () => Promise<T>, aoFalhar: (e: unknown) => void): Promise<T | null> {
	const andando = gerando.get(chave) as Promise<T | null> | undefined;
	if (andando) return andando;
	if (naFila >= MAX_NA_FILA) return Promise.resolve(null);
	naFila++;
	const promessa: Promise<T | null> = fila
		.then(gerar)
		.catch((e) => {
			aoFalhar(e);
			return null;
		})
		.finally(() => {
			naFila--;
			gerando.delete(chave);
			// A imagem já foi para o disco: tira da memória agora
			coletarLixo();
		});
	fila = promessa;
	gerando.set(chave, promessa);
	return promessa;
}
