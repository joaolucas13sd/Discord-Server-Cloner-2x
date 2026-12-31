import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import type { Evidencia } from './sinais';

/**
 * O que o Olho de Deus guarda: a configuração, as ocorrências (abertas e resolvidas) e a última auditoria de cada lado.
 * Nenhum texto aqui tem dado de cliente: tudo passa por `limpar` (sinais.ts) antes.
 */

export const MODULO_OLHO = 'olho';
export const MODULO_OLHO_DADOS = 'olho_dados';

export const DESTINOS = ['central', 'criticos', 'site', 'bot', 'restaurados'] as const;
export type Destino = (typeof DESTINOS)[number];
export type Gravidade = 'critico' | 'alto' | 'medio' | 'baixo';
export const GRAVIDADES: readonly Gravidade[] = ['critico', 'alto', 'medio', 'baixo'];
export const maisGrave = (a: Gravidade, b: Gravidade): Gravidade => (GRAVIDADES.indexOf(a) <= GRAVIDADES.indexOf(b) ? a : b);

export interface ConfigOlho {
	ativo: boolean;
	canais: Record<Destino, string | null>;
	/** Religar sozinho o que é seguro (um serviço que não ligou ou uma tarefa que parou). */
	recuperar: boolean;
	/** Mandar os relatórios das auditorias (o meu e o do site). Os avisos de problema não dependem disto. */
	relatorios: boolean;
	/** Quem marcar nos problemas graves, e a partir de qual gravidade. */
	cargo: string | null;
	mencionar: 'critico' | 'alto';
	erroDoCanal: { em: number; motivo: string } | null;
}
const padrao = (): ConfigOlho => ({ ativo: false, canais: { central: null, criticos: null, site: null, bot: null, restaurados: null }, recuperar: true, relatorios: true, cargo: null, mencionar: 'critico', erroDoCanal: null });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_OLHO, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigOlho) => void) => mudarModulo(guildId, MODULO_OLHO, padrao, mudar);
/** O servidor da central: um só, porque o que é vigiado é o bot inteiro. */
export const servidorDaCentral = (): string | null => servidoresComModulo(MODULO_OLHO).find((id) => verModulo<ConfigOlho>(id, MODULO_OLHO)?.ativo) ?? null;

/** Algo que a equipe pode autorizar com um botão. */
export type Correcao = { tipo: 'servico'; nome: string } | { tipo: 'comandos' } | { tipo: 'reiniciar' };

/** Um problema, do jeito que quem percebeu descreve. */
export interface Achado {
	/** Único por problema: é por ele que sei que já existe uma ocorrência aberta. */
	chave: string;
	origem: 'bot' | 'site';
	area: string;
	problema: string;
	gravidade: Gravidade;
	/** O que foi visto de fato. */
	evidencias: string[];
	causas: string[];
	solucoes: string[];
	/** 'estado' = eu confiro se continua; 'evento' = aconteceu, e só sei se volta a acontecer. */
	tipo: 'estado' | 'evento';
	/** Quem confere esse estado: só ele pode dizer que passou. */
	conferidoPor?: string;
	modulo?: string;
	correcao?: Correcao;
	evidencia?: Evidencia;
}

/** Um problema como o site mandou. A gravidade e a contagem são dele. */
export interface ProblemaDoSite {
	id: string;
	gravidade: Gravidade;
	anterior: Gravidade | null;
	area: string;
	alvo: string | null;
	pagina: string | null;
	tipo: string;
	titulo: string;
	descricao: string | null;
	codigo: string | null;
	evidencias: { nome: string; valor: string }[];
	causa: string | null;
	sugestao: string | null;
	abertoEm: number;
	vistoEm: number;
	vezes: number;
	reaberturas: number;
	resolvidoEm: number | null;
	/** Quanto durou (ms). */
	duracao: number | null;
}
export interface MensagemNoCanal {
	canalId: string;
	id: string;
}
/** Um aviso do site esperando para ir aos canais. */
export interface Publicacao {
	/** O ID do aviso. */
	id: string;
	tipo: 'problema' | 'atualizado' | 'resolvido' | 'auditoria';
	ocorrencia: string | null;
	problema: ProblemaDoSite | null;
	auditoria: AuditoriaDoSite | null;
	/** Quem da equipe encerrou, quando não foi o site. */
	por?: string;
	/** Em quais canais comecei a mandar: se caí no meio, procuro antes de repetir. */
	comecados: Destino[];
	/** Os passos que já terminei. */
	feitos: string[];
}

export interface Ocorrencia extends Omit<Achado, 'evidencia'> {
	id: string;
	abertaEm: number;
	ultimaEm: number;
	vezes: number;
	/** Quantas vezes em cada hora (o número da hora desde 1970), das últimas 24. */
	horas: Record<string, number>;
	/** Está acontecendo mais do que na hora anterior. */
	piorando: boolean;
	/** Quantas vezes voltou depois de resolvida. */
	voltou: number;
	resolvida: { em: number; como: string; /** Quanto ficou fora do ar (ms); null = não dá para medir. */ parado: number | null } | null;
	/** A equipe marcou como resolvida: enquanto for o mesmo problema, não aviso de novo. `visto` = a última vez que ele apareceu. */
	silencio?: { ate: number; visto: number };
	/** O que tentei fazer sozinho. */
	recuperacoes: { em: number; oQue: string; certo: boolean }[];
	/** A mensagem em cada canal. */
	mensagens: Partial<Record<Destino, MensagemNoCanal>>;
	/** Veio do site: quem confere, soma e encerra é ele. */
	doSite?: ProblemaDoSite;
	/** Comecei a mandar para este canal: se caí no meio, procuro antes de repetir. */
	mandando?: Partial<Record<Destino, number>>;
	/** Mudou algo que as mensagens ainda não mostram. */
	mudou: boolean;
	editadaEm: number;
}

export interface AuditoriaDoSite {
	/** Quando terminou. */
	em: number;
	completa: boolean;
	pulados: number | null;
	situacao: 'ok' | 'atencao' | 'alerta' | 'critico';
	paginas: number | null;
	funcionalidades: number | null;
	problemas: Record<Gravidade | 'total', number | null>;
	/** A loja está bloqueando o monitor. */
	bloqueado: boolean;
}
export interface Auditoria {
	em: number;
	/** Quanto demorou (ms). */
	durou: number;
	modulos: number;
	servicos: number;
	/** Os que este código tem e os que faltam no Discord (null = não consegui perguntar a ele). */
	comandos: { total: number; faltando: string[] | null };
	botoes: number;
	integracoes: { total: number; usadas: number; comProblema: number };
	tarefas: { total: number; comProblema: number };
	eventos: { total: number; semOuvinte: number };
	/** Comandos e botões usados desde a auditoria anterior. */
	usos: number;
	usosComErro: number;
	novos: string[];
	sairam: string[];
	/** O que não deu para conferir desta vez, com o motivo. */
	semConferir: string[];
}

export interface DadosDoOlho {
	numero: number;
	ocorrencias: Ocorrencia[];
	auditoria: Auditoria | null;
	proxima: number | null;
	/** A auditoria que ainda não virou mensagem. */
	relatorio: { em: number; desde?: number } | null;
	/** Quando cada auditoria terminou e quantos problemas abertos havia (as últimas 48). */
	historico: { em: number; abertos: number }[];
	inventario: string[];
	site: AuditoriaDoSite | null;
	/** Os avisos do site que já li: um repetido não conta duas vezes. */
	vistos: string[];
	/** Os avisos do site que ainda não foram para os canais, na ordem. */
	publicar: Publicacao[];
	/** As mensagens de cada problema aberto no site, pelo ID dele. */
	mensagensDoSite: Record<string, Partial<Record<Destino, MensagemNoCanal>>>;
	/** O último relatório do site no canal. `calmo` = sem nenhum problema. */
	relatorioDoSite: (MensagemNoCanal & { calmo: boolean }) | null;
}
const vazio = (): DadosDoOlho => ({ numero: 0, ocorrencias: [], auditoria: null, proxima: null, relatorio: null, historico: [], inventario: [], site: null, vistos: [], publicar: [], mensagensDoSite: {}, relatorioDoSite: null });
export const verDados = (guildId: string): Readonly<DadosDoOlho> => ({ ...vazio(), ...verModulo<DadosDoOlho>(guildId, MODULO_OLHO_DADOS) });
export const mudarDados = (guildId: string, mudar: (d: DadosDoOlho) => void, { logo = false } = {}) => mudarModulo(guildId, MODULO_OLHO_DADOS, vazio, mudar, { logo });

export const abertas = (guildId: string): Readonly<Ocorrencia>[] =>
	verDados(guildId)
		.ocorrencias.filter((o) => !o.resolvida)
		.sort((a, b) => GRAVIDADES.indexOf(a.gravidade) - GRAVIDADES.indexOf(b.gravidade) || b.ultimaEm - a.ultimaEm);
export const resolvidas = (guildId: string): Readonly<Ocorrencia>[] =>
	verDados(guildId)
		.ocorrencias.filter((o) => o.resolvida)
		.sort((a, b) => b.resolvida!.em - a.resolvida!.em);
export const ocorrenciaDe = (guildId: string, id: string): Readonly<Ocorrencia> | undefined => verDados(guildId).ocorrencias.find((o) => o.id === id);
export const mudarOcorrencia = (guildId: string, id: string, mudar: (o: Ocorrencia) => void, opcoes?: { logo?: boolean }) =>
	mudarDados(
		guildId,
		(d) => {
			const o = d.ocorrencias.find((x) => x.id === id);
			if (o) mudar(o);
		},
		opcoes,
	);

// ---------- Abrir, somar e resolver ----------

const HORA = 3_600_000;
const DIA = 24 * HORA;
/** Voltou logo depois de resolvida: é a mesma ocorrência, e não uma nova. */
export const VOLTA_EM = 6 * HORA;
/** O histórico das resolvidas. */
const GUARDAR = 30 * DIA;
const MAX_RESOLVIDAS = 100;
const MAX_ABERTAS = 100;
const horaDe = (em: number) => Math.floor(em / HORA);

/** Na última hora e na anterior (as horas cheias: a atual e a de antes). */
export const ritmoDe = (o: Pick<Ocorrencia, 'horas'>, agora = Date.now()) => ({ agora: o.horas[horaDe(agora)] ?? 0, antes: o.horas[horaDe(agora) - 1] ?? 0 });

function limparAntigas(d: DadosDoOlho, agora: number) {
	const fim = d.ocorrencias.filter((o) => o.resolvida).sort((a, b) => b.resolvida!.em - a.resolvida!.em);
	const fora = new Set(fim.filter((o, k) => k >= MAX_RESOLVIDAS || agora - o.resolvida!.em > GUARDAR).map((o) => o.id));
	if (fora.size) d.ocorrencias = d.ocorrencias.filter((o) => !fora.has(o.id));
}

/**
 * Conta um problema. Se ele já tem uma ocorrência aberta, só soma; se foi resolvida há pouco, reabre a mesma.
 * Devolve o ID, ou null quando já há ocorrências abertas demais.
 */
export function anotarProblema(guildId: string, a: Achado, { em = Date.now(), vezes = 1, semLimite = false } = {}): string | null {
	let id: string | null = null;
	mudarDados(guildId, (d) => {
		const { evidencia: _, ...achado } = a;
		const hora = String(horaDe(em));
		const mesmas = d.ocorrencias.filter((o) => o.chave === a.chave);
		const existente = mesmas.find((o) => !o.resolvida) ?? mesmas.find((o) => o.resolvida && em - o.resolvida.em < VOLTA_EM);
		if (!existente) {
			if (!semLimite && d.ocorrencias.filter((o) => !o.resolvida).length >= MAX_ABERTAS) return;
			id = `OLHO-${String(++d.numero).padStart(4, '0')}`;
			d.ocorrencias.push({ ...achado, id, abertaEm: em, ultimaEm: em, vezes, horas: { [hora]: vezes }, piorando: false, voltou: 0, resolvida: null, recuperacoes: [], mensagens: {}, mudou: false, editadaEm: 0 });
			limparAntigas(d, em);
			return;
		}
		id = existente.id;
		const antes = existente.gravidade;
		// Uma piora já anotada não é desfeita por um aviso igual ao primeiro
		Object.assign(existente, achado, { gravidade: existente.resolvida ? a.gravidade : maisGrave(antes, a.gravidade) });
		if (existente.resolvida) Object.assign(existente, { resolvida: null, silencio: undefined, voltou: existente.voltou + 1, abertaEm: em, mensagens: {}, mandando: {}, recuperacoes: [], piorando: false });
		existente.vezes += vezes;
		existente.ultimaEm = Math.max(existente.ultimaEm, em);
		existente.horas[hora] = (existente.horas[hora] ?? 0) + vezes;
		for (const h of Object.keys(existente.horas)) if (Number(h) <= horaDe(em) - 24) delete existente.horas[h];
		const r = ritmoDe(existente, em);
		if (a.tipo === 'evento') {
			existente.piorando = r.agora >= 3 && r.agora >= 2 * r.antes && existente.vezes > r.agora;
			if ((existente.piorando || r.agora >= 5) && existente.gravidade === 'medio') existente.gravidade = 'alto';
		}
		existente.mudou = true;
	});
	return id;
}

/** Um estado que continua: só muda a descrição, sem contar de novo. */
export function atualizarProblema(guildId: string, id: string, a: Achado) {
	const o = ocorrenciaDe(guildId, id);
	if (!o) return;
	const igual = o.problema === a.problema && o.gravidade === a.gravidade && JSON.stringify([o.evidencias, o.causas, o.solucoes]) === JSON.stringify([a.evidencias, a.causas, a.solucoes]);
	if (igual) return;
	// O horário e os números da evidência mudam a toda hora: só edito a mensagem se o problema ou a causa mudou
	const importa = o.problema !== a.problema || o.gravidade !== a.gravidade || o.causas[0] !== a.causas[0];
	mudarOcorrencia(guildId, id, (x) => void Object.assign(x, { problema: a.problema, gravidade: a.gravidade, evidencias: a.evidencias, causas: a.causas, solucoes: a.solucoes, ultimaEm: Date.now(), mudou: x.mudou || importa }));
}

/** Quanto dura o silêncio de "Marcar como resolvida". Se o problema continuar depois disso, aviso mais uma vez. */
export const SILENCIO_DA_EQUIPE = DIA;
/** Sumiu por mais tempo que isto e voltou: é outra vez, e merece um aviso. (A auditoria só confere de hora em hora.) */
const sumiuPor = (grupo: string | undefined) => (grupo === 'auditoria' ? 3 * HORA : HORA);

/** A equipe já marcou este mesmo problema como resolvido, e ele continua igual? */
export function silenciado(guildId: string, a: Achado, grupo: string, agora = Date.now()): boolean {
	const o = resolvidas(guildId).find((x) => x.chave === a.chave);
	const s = o?.silencio;
	if (!o || !s || agora >= s.ate || agora - s.visto > sumiuPor(grupo) || maisGrave(o.gravidade, a.gravidade) !== o.gravidade) return false;
	// Basta anotar de vez em quando: a conferência é de minuto em minuto
	if (s.visto === o.resolvida!.em || agora - s.visto > 10 * 60_000) mudarOcorrencia(guildId, o.id, (x) => void (x.silencio = { ...s, visto: agora }));
	return true;
}
/** Os que a equipe marcou como resolvidos e que continuam acontecendo: sem aviso, mas à vista no painel e no relatório. */
export const silenciadas = (guildId: string, agora = Date.now()): Readonly<Ocorrencia>[] =>
	resolvidas(guildId).filter((o) => o.silencio && agora < o.silencio.ate && o.silencio.visto > o.resolvida!.em && agora - o.silencio.visto <= sumiuPor(o.conferidoPor));
/** O que o bot tenta arrumar sozinho precisa continuar aberto para ele tentar. */
export const podeSilenciar = (o: Pick<Ocorrencia, 'tipo' | 'correcao' | 'doSite'>) => o.tipo === 'estado' && !o.doSite && o.correcao?.tipo !== 'servico';

export function resolver(guildId: string, id: string, como: string, { em = Date.now(), medir = true, silenciar = false } = {}) {
	mudarOcorrencia(guildId, id, (o) => {
		if (o.resolvida) return;
		o.resolvida = { em, como, parado: medir ? Math.max(0, em - o.abertaEm) : null };
		if (silenciar) o.silencio = { ate: em + SILENCIO_DA_EQUIPE, visto: em };
		o.mudou = true;
	});
}
