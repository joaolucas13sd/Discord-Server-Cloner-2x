/** As recompensas por faturamento, em centavos. A linha de progresso entre elas está em src/util/progresso.ts. */

/** As de fábrica, enquanto o site não manda as dele. Pela ordem das placas da imagem. */
export const METAS: readonly number[] = [2_500, 5_000, 10_000, 50_000, 100_000, 1_000_000, 5_000_000, 10_000_000].map((reais) => reais * 100);
