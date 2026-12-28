/** As recompensas por faturamento e a linha de progresso entre elas. Tudo em centavos. */

/** As de fábrica, enquanto o site não manda as dele. Pela ordem das placas da imagem. */
export const METAS: readonly number[] = [2_500, 5_000, 10_000, 50_000, 100_000, 1_000_000, 5_000_000, 10_000_000].map((reais) => reais * 100);

/** Quantas já foram desbloqueadas com esse faturamento. */
export const desbloqueadas = (total: number, metas = METAS): number => metas.filter((m) => total >= m).length;

export interface Progresso {
	/** As placas acesas. */
	feitas: number;
	/** A meta que vem agora; null = todas prontas. */
	proxima: number | null;
	/** Quanto da próxima meta já foi faturado, de 0 a 99: só chega a 100 quando ela abre. */
	porcento: number;
	/** Até onde a linha vai, em placas: 2,3 = passou da 2ª e andou 30% do caminho até a 3ª. */
	linha: number;
}
export function progressoDe(total: number, metas = METAS): Progresso {
	const feitas = desbloqueadas(total, metas);
	if (feitas === metas.length) return { feitas, proxima: null, porcento: 100, linha: feitas };
	const proxima = metas[feitas];
	const antes = feitas ? metas[feitas - 1] : 0;
	const andou = Math.max(0, total);
	return { feitas, proxima, porcento: Math.floor((andou / proxima) * 100), linha: feitas + Math.max(0, andou - antes) / (proxima - antes) };
}
