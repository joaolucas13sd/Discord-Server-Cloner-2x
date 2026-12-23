import type { Horario } from '../tipos';
import { dataISO, dataValida, diaDaSemana, formatarData, formatarHorario, hojeNoFuso, instanteLocal, lerDataISO, somarDias, type DataLocal } from '../util/tempo';

/** Os horários das mensagens automáticas: quando sai a próxima, o que a pessoa digita e a descrição. */

/** O próximo envio depois de `depoisDe` (ms), ou null se não houver mais. */
export function proximoEnvio(h: Horario, depoisDe: number): number | null {
	if (h.repetir === 'uma_vez') {
		const data = lerDataISO(h.data);
		if (!data) return null;
		const t = instanteLocal(data, h.horario, h.fuso);
		return t > depoisDe ? t : null;
	}
	if (h.repetir === 'semanal' && !h.dias.length) return null;
	const hoje = hojeNoFuso(depoisDe, h.fuso);
	for (let i = 0; i <= 8; i++) {
		const dia = somarDias(hoje, i);
		if (h.repetir === 'semanal' && !h.dias.includes(diaDaSemana(dia))) continue;
		const t = instanteLocal(dia, h.horario, h.fuso);
		if (t > depoisDe) return t;
	}
	return null;
}

// ---------- O que a pessoa digita ----------

/**
 * "25/12", "25/12/2026", "25-12-26", "2026-12-25", "hoje", "amanhã" → data.
 * Sem o ano, usa a próxima vez que a data acontece (este ano ou o próximo).
 */
export function lerData(texto: string, agora: number, fuso: string): DataLocal | null {
	const t = texto
		.trim()
		.toLowerCase()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '');
	const hoje = hojeNoFuso(agora, fuso);
	if (t === 'hoje') return hoje;
	if (t === 'amanha') return somarDias(hoje, 1);
	if (t === 'depois de amanha') return somarDias(hoje, 2);

	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
	if (iso) return dataValida(Number(iso[1]), Number(iso[2]), Number(iso[3]));

	const br = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(t);
	if (!br) return null;
	const dia = Number(br[1]);
	const mes = Number(br[2]);
	if (br[3]) {
		const ano = Number(br[3]);
		return dataValida(ano < 100 ? 2000 + ano : ano, mes, dia);
	}
	// A próxima vez que a data acontece (29/02 pode estar a alguns anos de distância)
	for (let ano = hoje.ano; ano <= hoje.ano + 4; ano++) {
		const d = dataValida(ano, mes, dia);
		if (d && dataISO(d) >= dataISO(hoje)) return d;
	}
	return null;
}

// ---------- Descrições ----------

export const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
/** Segunda primeiro, domingo por último. */
const ordemDaSemana = (d: number) => (d + 6) % 7;

function juntar(itens: string[]) {
	return itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : (itens[0] ?? '');
}

/** "Todo dia às 18:00", "De segunda a sexta às 09:30", "Uma vez, em 25/12/2026 às 18:00"... */
export function descreverHorario(h: Horario): string {
	const as = `às ${formatarHorario(h.horario)}`;
	if (h.repetir === 'uma_vez') {
		const data = lerDataISO(h.data);
		return `Uma vez, em ${data ? formatarData(data) : '?'} ${as}`;
	}
	const dias = [...new Set(h.dias)].sort((a, b) => ordemDaSemana(a) - ordemDaSemana(b));
	if (h.repetir === 'diario' || dias.length === 7) return `Todo dia ${as}`;
	if (dias.join() === '1,2,3,4,5') return `De segunda a sexta ${as}`;
	if (dias.join() === '6,0') return `Sábado e domingo ${as}`;
	if (dias.length === 1) {
		const d = dias[0];
		return `${d === 0 || d === 6 ? 'Todo' : 'Toda'} ${DIAS[d]} ${as}`;
	}
	const nomes = dias.map((d) => DIAS_CURTOS[d]);
	return `${nomes[0][0].toUpperCase()}${juntar(nomes).slice(1)} ${as}`;
}
