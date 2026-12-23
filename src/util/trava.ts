const travas = new Map<string, Promise<unknown>>();

/**
 * Uma de cada vez: o que tem a mesma chave espera a anterior terminar (mesmo que ela falhe). Para o que lê, espera o
 * Discord ou a loja e depois grava: dois cliques seguidos não postam nem gravam duas vezes.
 */
export function comTrava<T>(chave: string, fazer: () => Promise<T>): Promise<T> {
	const atual = (travas.get(chave) ?? Promise.resolve()).then(fazer, fazer);
	const fim = atual.then(
		() => undefined,
		() => undefined,
	);
	travas.set(chave, fim);
	void fim.then(() => {
		if (travas.get(chave) === fim) travas.delete(chave);
	});
	return atual;
}
