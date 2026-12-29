import { lerModulo, mudarModulo, verModulo } from '../armazenamento';
import type { ConfigJogosNoTempo } from '../tipos';

/** O que a postagem automática de jogos guarda: a configuração, a próxima vez e a fila de quem já saiu. */

/** Módulo da postagem automática de jogos (em data/, por servidor). */
export const MODULO_JOGOS_NO_TEMPO = 'jogos_no_tempo';
/** Os jogos já postados que ficam guardados, do mais antigo para o mais novo. */
const MAX_POSTADOS = 5000;

const padraoJogosNoTempo = (): ConfigJogosNoTempo => ({ ativo: false, intervaloMin: 24 * 60, quantidade: 1, proxima: null, ultima: null, postados: [], ultimoErro: null });
export const lerJogosNoTempo = (guildId: string) => lerModulo(guildId, MODULO_JOGOS_NO_TEMPO, padraoJogosNoTempo);
/** Lê, muda e salva de uma vez (postar demora: a equipe pode ter mudado algo no meio). */
export const mudarJogosNoTempo = (guildId: string, mudar: (c: ConfigJogosNoTempo) => void) => mudarModulo(guildId, MODULO_JOGOS_NO_TEMPO, padraoJogosNoTempo, mudar);

/** Esse jogo acabou de sair no canal (na vez dele, como jogo novo ou por "Postar agora"): vai para o fim da fila. */
export function anotarJogoPostado(guildId: string, itemId: string) {
	if (!verModulo(guildId, MODULO_JOGOS_NO_TEMPO)) return;
	mudarJogosNoTempo(guildId, (c) => (c.postados = [...c.postados.filter((id) => id !== itemId), itemId].slice(-MAX_POSTADOS)));
}

/**
 * A ordem em que os jogos saem: primeiro os que ainda não foram postados (sorteados) e, quando todos já
 * saíram, os que foram postados há mais tempo. Assim um jogo só se repete quando não sobra outro.
 */
export function ordemDosJogos<T extends { id: string }>(itens: readonly T[], postados: readonly string[], sortear: () => number = Math.random): T[] {
	const vez = new Map(postados.map((id, k) => [id, k]));
	return itens
		.map((item) => ({ item, vez: vez.get(item.id) ?? -1, sorte: sortear() }))
		.sort((a, b) => a.vez - b.vez || a.sorte - b.sorte)
		.map((x) => x.item);
}
