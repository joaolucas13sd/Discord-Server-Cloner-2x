/** O caminho entre valores que vão abrindo coisas: as recompensas do afiliado e os cargos do cliente. Tudo em centavos. */

export interface Progresso {
	/** Quantos já abriram. */
	feitas: number;
	/** O valor do que vem agora; null = todos abertos. */
	proxima: number | null;
	/** Quanto do próximo valor já foi alcançado, de 0 a 99: só chega a 100 quando ele abre. */
	porcento: number;
	/** Até onde a linha vai, em pontos: 2,3 = passou do 2º e andou 30% do caminho até o 3º. */
	linha: number;
}

/** Quantos já abriram com esse total. `metas` vem em ordem. */
export const desbloqueadas = (total: number, metas: readonly number[]): number => metas.filter((m) => total >= m).length;

export function progressoDe(total: number, metas: readonly number[]): Progresso {
	const feitas = desbloqueadas(total, metas);
	if (feitas === metas.length) return { feitas, proxima: null, porcento: 100, linha: feitas };
	const proxima = metas[feitas];
	const antes = feitas ? metas[feitas - 1] : 0;
	const andou = Math.max(0, total);
	return { feitas, proxima, porcento: Math.floor((andou / proxima) * 100), linha: feitas + Math.max(0, andou - antes) / (proxima - antes) };
}
