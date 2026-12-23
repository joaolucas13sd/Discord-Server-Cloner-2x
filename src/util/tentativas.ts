/** Depois disso, o que foi escrito é esquecido. */
const VALIDADE = 60 * 60_000;
/** Guardadas ao mesmo tempo em cada formulário: além disso, as mais antigas são esquecidas. */
const MAX = 300;

interface Quem {
	guildId: string | null;
	user: { id: string };
}

/**
 * O que a pessoa escreveu num formulário que deu erro, para ele abrir de novo já preenchido. Fica só na memória, com
 * prazo e limite: um formulário abandonado não ocupa a memória para sempre.
 */
export class Tentativas<T> {
	private readonly guardadas = new Map<string, { valores: T; em: number }>();

	private readonly chave = (i: Quem, qual: string) => `${i.guildId}:${i.user.id}:${qual}`;

	guardar(i: Quem, qual: string, valores: T) {
		const chave = this.chave(i, qual);
		// A nova vai para o fim: as mais antigas ficam no começo
		this.guardadas.delete(chave);
		this.guardadas.set(chave, { valores, em: Date.now() });
		for (const [k, t] of this.guardadas) {
			if (this.guardadas.size <= MAX && Date.now() - t.em < VALIDADE) break;
			this.guardadas.delete(k);
		}
	}

	/** O que foi guardado, sem esquecer. */
	ver(i: Quem, qual: string): T | undefined {
		const t = this.guardadas.get(this.chave(i, qual));
		return t && Date.now() - t.em < VALIDADE ? t.valores : undefined;
	}

	/** O que foi guardado, e esquece. */
	pegar(i: Quem, qual: string): T | undefined {
		const valores = this.ver(i, qual);
		this.esquecer(i, qual);
		return valores;
	}

	esquecer(i: Quem, qual: string) {
		this.guardadas.delete(this.chave(i, qual));
	}

	get quantas() {
		return this.guardadas.size;
	}
}
