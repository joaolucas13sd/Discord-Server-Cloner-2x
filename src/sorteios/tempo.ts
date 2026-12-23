import type { DuracaoSorteio, UnidadeDeTempo } from '../tipos';
import { fusoDoBot, instanteLocal, minutosDoDia, partesNoFuso } from '../util/tempo';

/** Durações dos sorteios: segundos, minutos, horas, dias ou meses (meses contam pelo calendário). */

export const UNIDADES: Record<UnidadeDeTempo, { singular: string; plural: string; ms: number; max: number; exemplo: string }> = {
	segundos: { singular: 'segundo', plural: 'segundos', ms: 1000, max: 86_400, exemplo: '30 segundos' },
	minutos: { singular: 'minuto', plural: 'minutos', ms: 60_000, max: 43_200, exemplo: '15 minutos' },
	horas: { singular: 'hora', plural: 'horas', ms: 3_600_000, max: 8_760, exemplo: '2 horas' },
	dias: { singular: 'dia', plural: 'dias', ms: 86_400_000, max: 365, exemplo: '7 dias' },
	meses: { singular: 'mês', plural: 'meses', ms: 0, max: 12, exemplo: '1 mês' },
};

export const ehUnidade = (u: string): u is UnidadeDeTempo => Object.hasOwn(UNIDADES, u);

/** O sorteio mais curto: tempo de as pessoas verem a mensagem. */
export const MIN_SEGUNDOS = 10;

export const descreverDuracao = (d: DuracaoSorteio) => `${d.valor} ${d.valor === 1 ? UNIDADES[d.unidade].singular : UNIDADES[d.unidade].plural}`;

/** Quando o sorteio termina, se começar em `inicio`. */
export function fimDoSorteio(d: DuracaoSorteio, inicio: number, fuso = fusoDoBot()): number {
	if (d.unidade !== 'meses') return inicio + d.valor * UNIDADES[d.unidade].ms;
	const p = partesNoFuso(inicio, fuso);
	const meses = p.mes - 1 + d.valor;
	const ano = p.ano + Math.floor(meses / 12);
	const mes = (meses % 12) + 1;
	// 31/01 + 1 mês → 28/02 (ou 29): o último dia do mês
	const dia = Math.min(p.dia, new Date(Date.UTC(ano, mes, 0)).getUTCDate());
	return instanteLocal({ ano, mes, dia }, minutosDoDia(p), fuso) + p.segundo * 1000;
}

/** O que está errado na duração (ou null se ela é válida). */
export function problemaDaDuracao(valor: number | null, unidade: UnidadeDeTempo): string | null {
	const u = UNIDADES[unidade];
	if (valor === null || !Number.isInteger(valor) || valor < 1) return 'a duração precisa ser um número inteiro, como 30';
	if (valor > u.max) return `em ${u.plural} dá para escolher até ${u.max.toLocaleString('pt-BR')}`;
	if (unidade === 'segundos' && valor < MIN_SEGUNDOS) return `o sorteio precisa durar pelo menos ${MIN_SEGUNDOS} segundos`;
	return null;
}
