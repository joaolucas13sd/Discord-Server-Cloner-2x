import type { Horario } from '../tipos';

/** Datas e horários das mensagens automáticas, no fuso escolhido (sem bibliotecas: usa o Intl do Node). */

export interface DataLocal {
	ano: number;
	mes: number;
	dia: number;
}

export const FUSO_BRASILIA = 'America/Sao_Paulo';

export function fusoValido(fuso: string): boolean {
	try {
		new Intl.DateTimeFormat('pt-BR', { timeZone: fuso });
		return true;
	} catch {
		return false;
	}
}

/** Fuso da variável FUSO_HORARIO (ex.: America/Manaus) ou o horário de Brasília. */
export const FUSO = (() => {
	const doEnv = process.env.FUSO_HORARIO?.trim();
	if (!doEnv) return FUSO_BRASILIA;
	if (fusoValido(doEnv)) return doEnv;
	console.warn(`⚠️ FUSO_HORARIO="${doEnv}" não é um fuso válido. Usando o horário de Brasília.`);
	return FUSO_BRASILIA;
})();

export const nomeDoFuso = (fuso: string) => (fuso === FUSO_BRASILIA ? 'horário de Brasília' : `fuso ${fuso}`);

const formatos = new Map<string, Intl.DateTimeFormat>();
function formato(fuso: string) {
	let f = formatos.get(fuso);
	if (!f) {
		f = new Intl.DateTimeFormat('en-US', {
			timeZone: fuso,
			hourCycle: 'h23',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric',
			second: 'numeric',
		});
		formatos.set(fuso, f);
	}
	return f;
}

/** Data e hora de um instante no fuso. */
export function partesNoFuso(instante: number, fuso: string) {
	const p: Record<string, number> = {};
	for (const { type, value } of formato(fuso).formatToParts(new Date(instante))) {
		if (type !== 'literal') p[type] = Number(value);
	}
	return { ano: p.year, mes: p.month, dia: p.day, hora: p.hour % 24, minuto: p.minute, segundo: p.second };
}

/** Quanto o fuso está adiantado em relação ao UTC nesse instante (ms). */
function deslocamento(instante: number, fuso: string): number {
	const p = partesNoFuso(instante, fuso);
	return Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) - Math.floor(instante / 1000) * 1000;
}

/** O instante (ms) de uma data e horário locais no fuso. */
export function instanteLocal(data: DataLocal, minutos: number, fuso: string): number {
	const comoUtc = Date.UTC(data.ano, data.mes - 1, data.dia, Math.floor(minutos / 60), minutos % 60);
	let t = comoUtc - deslocamento(comoUtc, fuso);
	// Segunda passada para acertar perto de mudanças de horário de verão
	const ajuste = deslocamento(t, fuso);
	if (comoUtc - ajuste !== t) t = comoUtc - ajuste;
	return t;
}

export function somarDias(d: DataLocal, dias: number): DataLocal {
	const x = new Date(Date.UTC(d.ano, d.mes - 1, d.dia + dias));
	return { ano: x.getUTCFullYear(), mes: x.getUTCMonth() + 1, dia: x.getUTCDate() };
}

export const diaDaSemana = (d: DataLocal) => new Date(Date.UTC(d.ano, d.mes - 1, d.dia)).getUTCDay();

export function hojeNoFuso(instante: number, fuso: string): DataLocal {
	const { ano, mes, dia } = partesNoFuso(instante, fuso);
	return { ano, mes, dia };
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');
export const dataISO = (d: DataLocal) => `${d.ano}-${doisDigitos(d.mes)}-${doisDigitos(d.dia)}`;

export function lerDataISO(texto: string | null): DataLocal | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto ?? '');
	return m ? dataValida(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

function dataValida(ano: number, mes: number, dia: number): DataLocal | null {
	const x = new Date(Date.UTC(ano, mes - 1, dia));
	return x.getUTCFullYear() === ano && x.getUTCMonth() === mes - 1 && x.getUTCDate() === dia ? { ano, mes, dia } : null;
}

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

/** "18:00", "18h", "18h30", "9:05", "18.30", "1830" → minutos desde a meia-noite. */
export function lerHorario(texto: string): number | null {
	const t = texto.trim().toLowerCase();
	const m =
		/^(\d{1,2})(?:\s*[:h.]\s*(\d{2}))?\s*(?:h|hs|hrs?|horas?|min)?$/.exec(t) ?? /^(\d{2})(\d{2})$/.exec(t);
	if (!m) return null;
	const hora = Number(m[1]);
	const minuto = Number(m[2] ?? 0);
	return hora <= 23 && minuto <= 59 ? hora * 60 + minuto : null;
}

export const formatarHorario = (minutos: number) => `${doisDigitos(Math.floor(minutos / 60))}:${doisDigitos(minutos % 60)}`;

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

export const formatarData = (d: DataLocal) => `${doisDigitos(d.dia)}/${doisDigitos(d.mes)}/${d.ano}`;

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
