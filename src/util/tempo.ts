import { GLOBAL, salvarModulo, verModulo } from '../armazenamento';

/**
 * Datas e horários. Tudo que o bot escreve ou agenda usa o mesmo fuso, escolhido em /painel →
 * Configurações → Fuso horário (sem bibliotecas: usa o Intl do Node).
 */

export interface DataLocal {
	ano: number;
	mes: number;
	dia: number;
}

// ---------- Fuso ----------

export const FUSO_BRASILIA = 'America/Sao_Paulo';

/** Os fusos do painel. `cidade` completa "horário de …"; `onde` ajuda a escolher. */
export const FUSOS: readonly { id: string; cidade: string; onde: string }[] = [
	{ id: FUSO_BRASILIA, cidade: 'Brasília', onde: 'Brasil: Sul, Sudeste, Nordeste, GO, TO, PA, AP e DF' },
	{ id: 'America/Manaus', cidade: 'Manaus', onde: 'Brasil: AM, RR e RO' },
	{ id: 'America/Cuiaba', cidade: 'Cuiabá', onde: 'Brasil: MT e MS' },
	{ id: 'America/Rio_Branco', cidade: 'Rio Branco', onde: 'Brasil: AC e oeste do AM' },
	{ id: 'America/Noronha', cidade: 'Fernando de Noronha', onde: 'Brasil: ilhas' },
	{ id: 'Europe/Lisbon', cidade: 'Lisboa', onde: 'Portugal continental e Madeira' },
	{ id: 'Atlantic/Azores', cidade: 'Ponta Delgada', onde: 'Portugal: Açores' },
	{ id: 'Atlantic/Cape_Verde', cidade: 'Praia', onde: 'Cabo Verde' },
	{ id: 'Africa/Luanda', cidade: 'Luanda', onde: 'Angola' },
	{ id: 'Africa/Maputo', cidade: 'Maputo', onde: 'Moçambique' },
	{ id: 'America/Argentina/Buenos_Aires', cidade: 'Buenos Aires', onde: 'Argentina' },
	{ id: 'America/Asuncion', cidade: 'Assunção', onde: 'Paraguai' },
	{ id: 'America/Santiago', cidade: 'Santiago', onde: 'Chile' },
	{ id: 'America/Bogota', cidade: 'Bogotá', onde: 'Colômbia' },
	{ id: 'America/New_York', cidade: 'Nova York', onde: 'Estados Unidos: costa leste' },
	{ id: 'America/Chicago', cidade: 'Chicago', onde: 'Estados Unidos: centro' },
	{ id: 'America/Los_Angeles', cidade: 'Los Angeles', onde: 'Estados Unidos: costa oeste' },
	{ id: 'Europe/London', cidade: 'Londres', onde: 'Reino Unido' },
	{ id: 'Europe/Madrid', cidade: 'Madri', onde: 'Espanha' },
	{ id: 'Asia/Tokyo', cidade: 'Tóquio', onde: 'Japão' },
];

export function fusoValido(fuso: string): boolean {
	try {
		new Intl.DateTimeFormat('pt-BR', { timeZone: fuso });
		return true;
	} catch {
		return false;
	}
}

const MODULO_FUSO = 'fuso';

/** O da variável FUSO_HORARIO (ex.: America/Manaus) ou o de Brasília: vale até alguém escolher no painel. */
const fusoDoEnv = (() => {
	const doEnv = process.env.FUSO_HORARIO?.trim();
	if (!doEnv) return FUSO_BRASILIA;
	if (fusoValido(doEnv)) return doEnv;
	console.warn(`⚠️ FUSO_HORARIO="${doEnv}" não é um fuso válido. Usando o horário de Brasília.`);
	return FUSO_BRASILIA;
})();

/** O fuso do bot inteiro. */
export const fusoDoBot = (): string => verModulo<{ fuso: string }>(GLOBAL, MODULO_FUSO)?.fuso ?? fusoDoEnv;

/** Escolhe o fuso do bot inteiro. Devolve false se o Node não conhece esse fuso. */
export function mudarFuso(fuso: string): boolean {
	if (!fusoValido(fuso)) return false;
	salvarModulo(GLOBAL, MODULO_FUSO, { fuso });
	return true;
}

export function nomeDoFuso(fuso = fusoDoBot()): string {
	const conhecido = FUSOS.find((f) => f.id === fuso);
	return conhecido ? `horário de ${conhecido.cidade}` : `fuso ${fuso}`;
}

// ---------- Escrever datas ----------

const FORMATOS = {
	/** 25/12/2026 */
	data: { dateStyle: 'short' },
	/** 25/12/2026, 18:05 */
	dataEHora: { dateStyle: 'short', timeStyle: 'short' },
	/** 25/12/2026, 18:05:09 */
	comSegundos: { dateStyle: 'short', timeStyle: 'medium' },
	/** 25 de dezembro de 2026 */
	porExtenso: { dateStyle: 'long' },
	/** 18:05 */
	hora: { timeStyle: 'short' },
	/** 18:05:09 */
	horaCompleta: { timeStyle: 'medium' },
	/** sexta-feira, 25/12, 18:05 */
	comODia: { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' },
	partes: { hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

/** Criar um formato é caro: guardo um de cada por fuso. */
const formatos = new Map<string, Intl.DateTimeFormat>();
function formato(nome: keyof typeof FORMATOS, fuso: string): Intl.DateTimeFormat {
	const chave = `${nome}:${fuso}`;
	let f = formatos.get(chave);
	if (!f) {
		f = new Intl.DateTimeFormat('pt-BR', { ...FORMATOS[nome], timeZone: fuso });
		formatos.set(chave, f);
	}
	return f;
}

/** Um instante (ms) escrito no fuso do bot, para onde o Discord não aceita <t:…> (menus, imagens, arquivos). */
export const escreverData = (instante: number, como: Exclude<keyof typeof FORMATOS, 'partes'> = 'data', fuso = fusoDoBot()): string => formato(como, fuso).format(new Date(instante));

const doisDigitos = (n: number) => String(n).padStart(2, '0');
/** 1085 → "18:05" */
export const formatarHorario = (minutos: number) => `${doisDigitos(Math.floor(minutos / 60))}:${doisDigitos(minutos % 60)}`;
export const formatarData = (d: DataLocal) => `${doisDigitos(d.dia)}/${doisDigitos(d.mes)}/${d.ano}`;
/** "2026-12-25": em ordem alfabética, também fica em ordem de data. */
export const dataISO = (d: DataLocal) => `${d.ano}-${doisDigitos(d.mes)}-${doisDigitos(d.dia)}`;

/** Bom dia, Boa tarde ou Boa noite. */
export function saudacao(agora = Date.now(), fuso = fusoDoBot()): string {
	const { hora } = partesNoFuso(agora, fuso);
	return hora >= 5 && hora < 12 ? 'Bom dia' : hora >= 12 && hora < 18 ? 'Boa tarde' : 'Boa noite';
}

// ---------- Contas ----------

/** Data e hora de um instante no fuso. */
export function partesNoFuso(instante: number, fuso = fusoDoBot()) {
	const p: Record<string, number> = {};
	for (const { type, value } of formato('partes', fuso).formatToParts(new Date(instante))) {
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
export function instanteLocal(data: DataLocal, minutos: number, fuso = fusoDoBot()): number {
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

/** null para uma data que não existe (31/02). */
export function dataValida(ano: number, mes: number, dia: number): DataLocal | null {
	const x = new Date(Date.UTC(ano, mes - 1, dia));
	return x.getUTCFullYear() === ano && x.getUTCMonth() === mes - 1 && x.getUTCDate() === dia ? { ano, mes, dia } : null;
}

export function lerDataISO(texto: string | null): DataLocal | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto ?? '');
	return m ? dataValida(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** 0 = domingo. */
export const diaDaSemana = (d: DataLocal) => new Date(Date.UTC(d.ano, d.mes - 1, d.dia)).getUTCDay();

export function hojeNoFuso(instante = Date.now(), fuso = fusoDoBot()): DataLocal {
	const { ano, mes, dia } = partesNoFuso(instante, fuso);
	return { ano, mes, dia };
}

/** Os minutos desde a meia-noite. */
export const minutosDoDia = (p: { hora: number; minuto: number }) => p.hora * 60 + p.minuto;

/** "18:00", "18h", "18h30", "9:05", "18.30", "1830" → minutos desde a meia-noite. */
export function lerHorario(texto: string): number | null {
	const t = texto.trim().toLowerCase();
	const m = /^(\d{1,2})(?:\s*[:h.]\s*(\d{2}))?\s*(?:h|hs|hrs?|horas?|min)?$/.exec(t) ?? /^(\d{2})(\d{2})$/.exec(t);
	if (!m) return null;
	const hora = Number(m[1]);
	const minuto = Number(m[2] ?? 0);
	return hora <= 23 && minuto <= 59 ? hora * 60 + minuto : null;
}
