import { lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';

/**
 * Os leilões de cada servidor: a configuração (canal padrão, taxa de MM, prorrogação, tempo do
 * "dou-lhe") e os leilões, do rascunho até o fim. Os valores ficam em centavos.
 */

export const MODULO_LEILOES = 'leiloes';

/** Leilões configurando ou acontecendo ao mesmo tempo (cabem num menu). */
export const LIMITE_LEILOES = 25;
/** Leilões que já terminaram e continuam guardados (os mais antigos saem). */
export const GUARDAR_ENCERRADOS = 30;
/** Lances guardados por leilão (os mais baixos saem; o total continua contado). */
export const MAX_LANCES_GUARDADOS = 300;

/** O lance mais alto aceito: R$ 1.000.000,00. */
export const MAX_VALOR = 100_000_000;
export const MIN_DURACAO = 60_000;
export const MAX_DURACAO = 30 * 86_400_000;

export type StatusDoLeilao = 'rascunho' | 'ativo' | 'encerrado' | 'cancelado';

export interface Lance {
	userId: string;
	valor: number;
	em: number;
}

export type ImagemDoLeilao = { url: string } | { arquivo: string; nome: string } | null;

export interface Leilao {
	id: string;
	/** Quem criou no painel. */
	autorId: string;
	/** Quem aparece como "leiloado por" (e não pode dar lance). */
	vendedorId: string;
	titulo: string;
	descricao: string;
	imagem: ImagemDoLeilao;
	/** O primeiro lance precisa ser pelo menos isso. */
	inicial: number;
	/** Cada lance novo precisa passar o atual por pelo menos isso. */
	incremento: number;
	duracao: number;
	canalId: string | null;
	/** Quem pode dar lance (vazio = todo mundo). */
	cargos: string[];
	status: StatusDoLeilao;
	criadoEm: number;
	iniciadoEm: number | null;
	terminaEm: number | null;
	encerradoEm: number | null;
	mensagemId: string | null;
	topicoId: string | null;
	/** Do menor para o maior: o último é quem está na frente. */
	lances: Lance[];
	totalDeLances: number;
	/** O "dou-lhe uma, dou-lhe duas, dou-lhe três": cada etapa dura o tempo da configuração. */
	dole: { etapa: 1 | 2 | 3; proxima: number; por: string } | null;
	prorrogacoes: number;
	vencedor: { userId: string; valor: number } | null;
	/** O Discord não respondeu na hora de escolher o vencedor: quando tento de novo (os lances já fecharam). */
	adiado?: { ate: number; vezes: number; motivo: string } | null;
	/** Já terminou, mas falta contar para alguém. Fica salvo para continuar depois de um reinício ou de uma falha. */
	aConcluir?: { falta: PassoDoFim[]; ate: number; vezes: number } | null;
}

/** O que acontece depois de escolhido o vencedor, nesta ordem. */
export const PASSOS_DO_FIM = ['canal', 'topico', 'vencedor', 'vendedor'] as const;
export type PassoDoFim = (typeof PASSOS_DO_FIM)[number];

export interface ConfigLeiloes {
	/** Canal escolhido para os leilões novos (dá para trocar em cada um). */
	canalId: string | null;
	/** Taxa de MM (intermediação): a porcentagem do valor, com um mínimo em centavos. 0 e 0 = sem taxa. */
	taxa: { porcento: number; minimo: number };
	/** Lance nos últimos N minutos empurra o fim para daqui a N minutos (0 = não prorroga). */
	prorrogar: number;
	/** Segundos entre cada "dou-lhe". */
	dole: number;
	/** Avisar na DM quem teve o lance coberto. */
	avisarSuperado: boolean;
	/** Abrir um tópico "Discussão" em cada leilão. */
	topico: boolean;
	estatisticas: { encerrados: number; vendidos: number; arrecadado: number; lances: number };
}

export interface DadosLeiloes {
	config: ConfigLeiloes;
	leiloes: Record<string, Leilao>;
}

export const padraoLeiloes = (): DadosLeiloes => ({
	config: {
		canalId: null,
		taxa: { porcento: 10, minimo: 50 },
		prorrogar: 2,
		dole: 10,
		avisarSuperado: true,
		topico: true,
		estatisticas: { encerrados: 0, vendidos: 0, arrecadado: 0, lances: 0 },
	},
	leiloes: {},
});

/** Uma cópia dos leilões do servidor. Para mudar, use salvarLeiloes. */
export const lerLeiloes = (guildId: string) => lerModulo(guildId, MODULO_LEILOES, padraoLeiloes);
/** Sem copiar (para olhar rápido). Não mude o objeto. */
export const verLeiloes = (guildId: string) => verModulo<DadosLeiloes>(guildId, MODULO_LEILOES);
export const servidoresComLeiloes = () => servidoresComModulo(MODULO_LEILOES);

/** Salva já: lances e encerramentos não podem se perder se o bot cair logo depois. */
export function salvarLeiloes(guildId: string, d: DadosLeiloes) {
	podar(d);
	salvarModulo(guildId, MODULO_LEILOES, d);
}

/** Tira os encerrados mais antigos e os lances mais baixos dos leilões com muitos lances. */
function podar(d: DadosLeiloes) {
	const terminados = Object.values(d.leiloes)
		.filter((l) => l.status === 'encerrado' || l.status === 'cancelado')
		.sort((a, b) => (b.encerradoEm ?? b.criadoEm) - (a.encerradoEm ?? a.criadoEm));
	for (const l of terminados.slice(GUARDAR_ENCERRADOS)) delete d.leiloes[l.id];
	for (const l of Object.values(d.leiloes)) if (l.lances.length > MAX_LANCES_GUARDADOS) l.lances = l.lances.slice(-MAX_LANCES_GUARDADOS);
}

// ---------- Valores ----------

const NUMERO = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 150 → "R$ 1,50" */
export const brl = (centavos: number) => `R$ ${NUMERO.format(centavos / 100)}`;
/** 150 → "1,50" (para preencher o formulário) */
export const valorDigitavel = (centavos: number) => NUMERO.format(centavos / 100);

/**
 * Lê um valor em reais: "10", "10,5", "R$ 1.234,56", "1234.56", "1.000". Devolve centavos, ou
 * null se não der para entender (ou se tiver mais de 2 casas depois da vírgula).
 */
export function lerValor(texto: string): number | null {
	let t = texto
		.trim()
		.replace(/^r\$\s*/i, '')
		.replace(/[\s ]/g, '');
	if (!/^\d[\d.,]*$/.test(t)) return null;
	const virgula = t.lastIndexOf(',');
	const ponto = t.lastIndexOf('.');
	if (virgula >= 0 && ponto >= 0) {
		// O separador que vem por último é o dos centavos; o outro separa os milhares
		const [milhar, decimal] = virgula > ponto ? ['.', ','] : [',', '.'];
		const [inteira, ...resto] = t.split(decimal);
		if (resto.length !== 1 || !new RegExp(`^\\d{1,3}(\\${milhar}\\d{3})*$`).test(inteira)) return null;
		t = `${inteira.split(milhar).join('')}.${resto[0]}`;
	} else if (virgula >= 0 || ponto >= 0) {
		const sep = virgula >= 0 ? ',' : '.';
		// "1.000" e "1.234.567" são milhares; "10,5", "10,50" e "10.5" são centavos ("10,555" não dá para saber)
		if (sep === '.' && /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.split('.').join('');
		else {
			const partes = t.split(sep);
			if (partes.length !== 2) return null;
			t = `${partes[0]}.${partes[1]}`;
		}
	}
	const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
	if (!m || m[1].length > 12) return null;
	return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

// ---------- Tempo ----------

const UNIDADES: [RegExp, number][] = [
	[/^(s|seg|segs|segundos?)$/, 1000],
	[/^(m|min|mins|minutos?)$/, 60_000],
	[/^(h|hr|hrs|horas?)$/, 3_600_000],
	[/^(d|dias?)$/, 86_400_000],
	[/^(sem|semanas?)$/, 7 * 86_400_000],
];

/** "30 minutos", "2h", "1 dia e 6 horas", "1h30" (sem unidade = minutos). Devolve ms ou null. */
export function lerDuracao(texto: string): number | null {
	const t = texto
		.trim()
		.toLowerCase()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/\s+e\s+/g, ' ');
	if (/^\d+$/.test(t)) return Number(t) * 60_000;
	let total = 0;
	let resto = t;
	const parte = /^\s*(\d+(?:[.,]\d+)?)\s*([a-z]+)?\s*/;
	let anterior = 0;
	while (resto.length) {
		const m = parte.exec(resto);
		if (!m) return null;
		const n = Number(m[1].replace(',', '.'));
		let ms: number | undefined;
		// "1h30": o número sem unidade depois de horas conta como minutos
		if (!m[2]) ms = anterior === 3_600_000 ? 60_000 : undefined;
		else ms = UNIDADES.find(([r]) => r.test(m[2]!))?.[1];
		if (!ms) return null;
		total += n * ms;
		anterior = ms;
		resto = resto.slice(m[0].length);
	}
	return total > 0 ? Math.round(total) : null;
}

const NOMES: [number, string, string][] = [
	[86_400_000, 'dia', 'dias'],
	[3_600_000, 'hora', 'horas'],
	[60_000, 'minuto', 'minutos'],
	[1000, 'segundo', 'segundos'],
];

/** 5_400_000 → "1 hora e 30 minutos" */
export function descreverDuracao(ms: number): string {
	const partes: string[] = [];
	let resto = Math.round(ms / 1000) * 1000;
	for (const [unidade, um, varios] of NOMES) {
		const n = Math.floor(resto / unidade);
		if (!n) continue;
		partes.push(`${n} ${n === 1 ? um : varios}`);
		resto -= n * unidade;
		if (partes.length === 2) break;
	}
	return partes.length ? partes.join(' e ') : '0 segundos';
}

// ---------- Regras do leilão ----------

export const lider = (l: Leilao): Lance | null => l.lances.at(-1) ?? null;
export const valorAtual = (l: Leilao) => lider(l)?.valor ?? l.inicial;
/** O menor lance aceito agora: o inicial, ou o atual mais o incremento. */
export const proximoMinimo = (l: Leilao) => (l.lances.length ? l.lances.at(-1)!.valor + l.incremento : l.inicial);
export const participantes = (l: Leilao) => new Set(l.lances.map((x) => x.userId)).size;

/** A taxa de MM sobre esse valor (ou null se o servidor não cobra taxa). */
export function taxaDoMM(valor: number, c: ConfigLeiloes): number | null {
	if (!c.taxa.porcento && !c.taxa.minimo) return null;
	return Math.max(Math.round((valor * c.taxa.porcento) / 100), c.taxa.minimo);
}

/** Lance muito acima do mínimo (provável erro de digitação): pede confirmação. */
export const precisaConfirmar = (l: Leilao, valor: number) => {
	const minimo = proximoMinimo(l);
	return valor >= minimo * 3 && valor - minimo >= 1000;
};

export const CHAMADAS = { 1: 'Dou-lhe uma…', 2: 'Dou-lhe duas…', 3: 'Dou-lhe três…' } as const;

/** Quando a contagem termina (e o item é vendido), se ninguém der lance. */
export const fimDoDole = (l: Leilao, c: ConfigLeiloes) => (l.dole ? l.dole.proxima + (3 - l.dole.etapa) * c.dole * 1000 : null);

export const linkDoLeilao = (guildId: string, l: Leilao) =>
	l.canalId && l.mensagemId ? `https://discord.com/channels/${guildId}/${l.canalId}/${l.mensagemId}` : null;
