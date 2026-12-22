import { AsyncLocalStorage } from 'node:async_hooks';

/** Quem está usando o bot neste momento: vale para tudo o que a interação dessa pessoa chamar. */
const autor = new AsyncLocalStorage<{ id: string; ate: number }>();
/** O que a interação deixou rodando em segundo plano só conta como da pessoa por esse tempo. */
const VALE_POR = 2 * 60_000;

export const comoAutor = <T>(id: string, fazer: () => T): T => autor.run({ id, ate: Date.now() + VALE_POR }, fazer);

/** O ID de quem pediu o que está acontecendo agora, ou null se foi o bot sozinho (um horário, uma leitura da loja...). */
export const quemFez = (): string | null => {
	const a = autor.getStore();
	return a && Date.now() < a.ate ? a.id : null;
};
