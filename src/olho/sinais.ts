import { createHash } from 'node:crypto';
import diagnostics from 'node:diagnostics_channel';
import path from 'node:path';
import { anonimizar } from '../ia/anonimizar';
import { areaAtual, type Contexto } from '../util/acompanhar';

/**
 * O que o Olho de Deus percebe sozinho, sem os módulos fazerem nada: os erros e avisos do console, cada chamada para
 * fora (só o endereço do servidor e o resultado) e o uso dos comandos e botões. Nada daqui guarda dado de cliente:
 * todo texto passa por `limpar` antes de sair deste arquivo.
 */

/** O que se sabe de um erro. É só disto que o diagnóstico tira conclusões. */
export interface Evidencia {
	/** O tipo: "DiscordAPIError", "TypeError"... */
	nome: string | null;
	/** O código do Discord, da rede ou do sistema: "50013", "ECONNRESET", "ENOSPC". */
	codigo: string | null;
	/** O status HTTP. */
	status: number | null;
	/** O pedido ao Discord, sem IDs: "POST /channels/…/messages". */
	rota: string | null;
	mensagem: string;
	/** Onde no código: "tickets/atendimento.js:212". */
	onde: string | null;
}
export interface Sinal {
	em: number;
	nivel: 'erro' | 'aviso';
	contexto: Contexto | null;
	/** O que o bot escreveu, sem dados pessoais. */
	texto: string;
	/** Igual para o mesmo problema, mesmo que mudem os números e os nomes. */
	assinatura: string;
	evidencia: Evidencia;
}

const MAX = 400;
/** Uma linha, sem e-mail, telefone, IDs, chaves nem links com dados. */
export const limpar = (t: string, max = MAX): string => {
	const limpo = anonimizar(t.slice(0, 4000)).replace(/\s+/g, ' ').trim();
	return limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo;
};

/** O mesmo problema com outro número, nome ou horário tem o mesmo texto aqui. */
const semDetalhes = (t: string) =>
	t
		.toLowerCase()
		.replace(/"[^"]*"|`[^`]*`|“[^”]*”/g, '"…"')
		.replace(/<[^>]{1,60}>/g, '…')
		.replace(/\d+/g, '#')
		.replace(/[^\p{L}#"… ]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();
export const resumoDe = (...partes: (string | number | null | undefined)[]) => createHash('sha256').update(partes.map((p) => semDetalhes(String(p ?? ''))).join('\n')).digest('hex').slice(0, 12);

const RAIZ = path.join(__dirname, '..');
function ondeNoCodigo(e: Error): string | null {
	for (const l of (e.stack ?? '').split('\n').slice(1)) {
		const m = /\(?((?:\/|[A-Z]:\\)[^():]+):(\d+):\d+\)?$/.exec(l.trim());
		if (m && m[1].startsWith(RAIZ) && !m[1].includes('node_modules')) return `${path.relative(RAIZ, m[1])}:${m[2]}`;
	}
	return null;
}

export function evidenciaDe(e: unknown): Evidencia {
	if (!(e instanceof Error)) return { nome: null, codigo: null, status: null, rota: null, mensagem: limpar(String(e ?? '')), onde: null };
	const x = e as Error & { code?: unknown; status?: unknown; method?: unknown; url?: unknown };
	const causa = e.cause as { code?: unknown } | undefined;
	const codigo = [x.code, causa?.code].find((c) => typeof c === 'number' || typeof c === 'string');
	let rota: string | null = null;
	if (typeof x.method === 'string' && typeof x.url === 'string' && URL.canParse(x.url)) {
		// O caminho pode ter IDs e tokens (webhooks): só ficam as palavras
		const partes = new URL(x.url).pathname.replace(/^\/api\/v\d+/, '').split('/').slice(1, 7).map((p) => (/^@?[a-z-]{2,30}$/.test(p) ? p : '…'));
		rota = `${x.method} /${partes.join('/')}`;
	}
	return { nome: e.name.replace(/\[.*/, '').slice(0, 60) || null, codigo: codigo === undefined ? null : String(codigo).slice(0, 40), status: typeof x.status === 'number' ? x.status : null, rota, mensagem: limpar(e.message), onde: ondeNoCodigo(e) };
}

// ---------- Erros e avisos do console ----------

/** O que não é um defeito, ou já é conferido de outro jeito (com mais certeza do que o texto do console). */
const DEIXAR: readonly RegExp[] = [
	/^🛡️/u,
	/^Erro ao processar interação/,
	/^Não deu para responder /,
	/^❌ Não consegui gravar os dados/,
	/^❌ Registro:|^❌ .*não consegui ligar esse serviço/,
	/^Registros: /,
	/^Anti-Raid em "/,
	/não aceita mensagens na DM/,
	/^⚠️ {1,2}Falta ativar/,
	/^🔁 Religando/,
	/^📦 Restock: |^📥 Lista de espera: /u,
];

type Ouvinte = (s: Sinal) => void;
let ouvinte: Ouvinte | null = null;
/** O que aconteceu antes de o Olho de Deus ligar (o bot ainda entrando no Discord). */
const guardados: Sinal[] = [];
/** Quem recebe os sinais. Os que já esperavam chegam agora. */
export function ouvirSinais(f: Ouvinte | null) {
	ouvinte = f;
	if (f) for (const s of guardados.splice(0)) f(s);
}

function entregar(s: Sinal) {
	if (ouvinte) ouvinte(s);
	else if (guardados.length < 30) guardados.push(s);
}

/** Um erro (ou aviso) que passou pelo console. */
export function notar(nivel: Sinal['nivel'], args: readonly unknown[]) {
	const cru = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : '')).filter(Boolean).join(' ');
	if (!cru || DEIXAR.some((r) => r.test(cru))) return;
	const erro = args.find((a): a is Error => a instanceof Error);
	const evidencia = erro ? evidenciaDe(erro) : { nome: null, codigo: null, status: null, rota: null, mensagem: limpar(cru), onde: null };
	const contexto = areaAtual() ?? null;
	const texto = limpar(cru);
	entregar({ em: Date.now(), nivel, contexto, texto, evidencia, assinatura: resumoDe(contexto?.area, evidencia.codigo, texto) });
}

let capturando = false;
/** Passa a ouvir console.error e console.warn. O que eles escrevem no log da hospedagem não muda. */
export function capturarConsole() {
	if (capturando) return;
	capturando = true;
	for (const [metodo, nivel] of [['error', 'erro'], ['warn', 'aviso']] as const) {
		const original = console[metodo].bind(console);
		console[metodo] = (...args: unknown[]) => {
			original(...args);
			try {
				notar(nivel, args);
			} catch {
				/* vigiar nunca atrapalha o que está sendo vigiado */
			}
		};
	}
}

// ---------- Chamadas para fora ----------

export type TipoDaFalha = 'rede' | 'servidor' | 'autenticacao' | 'limite';
export interface Endereco {
	host: string;
	/** Nesta hora. */
	chamadas: number;
	falhas: number;
	/** Quanto as respostas demoraram, somadas (ms). */
	tempo: number;
	respostas: number;
	/** Falhas uma atrás da outra, sem nenhuma resposta boa no meio. */
	seguidas: number;
	desde: number | null;
	ultimaFalha: { em: number; tipo: TipoDaFalha; codigo: string } | null;
	ultimaBoa: number | null;
	ultima: number;
}
const enderecos = new Map<string, Endereco>();
export const enderecosUsados = (): readonly Readonly<Endereco>[] => [...enderecos.values()];

function enderecoDe(host: string): Endereco | null {
	let e = enderecos.get(host);
	if (!e) {
		// Só os conhecidos importam, mas quem os conhece é a auditoria; aqui, um limite para a memória não crescer
		if (enderecos.size >= 60) {
			const velho = [...enderecos.values()].filter((x) => !x.seguidas).sort((a, b) => a.ultima - b.ultima)[0];
			if (!velho) return null;
			enderecos.delete(velho.host);
		}
		enderecos.set(host, (e = { host, chamadas: 0, falhas: 0, tempo: 0, respostas: 0, seguidas: 0, desde: null, ultimaFalha: null, ultimaBoa: null, ultima: 0 }));
	}
	return e;
}

/** O resultado de uma chamada: o status HTTP, ou o código do erro de rede. */
export function anotarChamada(host: string, resultado: number | string, ms = 0) {
	const e = enderecoDe(host);
	if (!e) return;
	const agora = Date.now();
	const doDiscord = host === 'discord.com';
	// Um 403 do Discord é falta de permissão num canal, e não a conta recusada
	const tipo: TipoDaFalha | null =
		typeof resultado === 'string' ? 'rede' : resultado >= 500 ? 'servidor' : resultado === 401 || (resultado === 403 && !doDiscord) ? 'autenticacao' : resultado === 429 && !doDiscord ? 'limite' : null;
	e.chamadas++;
	e.ultima = agora;
	if (typeof resultado === 'number') {
		e.respostas++;
		e.tempo += ms;
	}
	if (!tipo) {
		e.seguidas = 0;
		e.desde = null;
		e.ultimaBoa = agora;
		return;
	}
	e.falhas++;
	e.seguidas++;
	e.desde ??= agora;
	e.ultimaFalha = { em: agora, tipo, codigo: String(resultado) };
}
/** Fecha a hora: os totais voltam a zero; o que está falhando agora continua. */
export function fecharHoraDosEnderecos() {
	for (const e of enderecos.values()) Object.assign(e, { chamadas: 0, falhas: 0, tempo: 0, respostas: 0 });
}

let observando = false;
/** Observa as chamadas HTTP do bot (as do Discord também). O Node avisa por fora: nenhuma chamada muda. */
export function observarRede() {
	if (observando) return;
	observando = true;
	const comeco = new WeakMap<object, number>();
	const host = (request: { origin?: unknown }) => (URL.canParse(String(request.origin)) ? new URL(String(request.origin)).hostname : null);
	const ouvir = (canal: string, f: (m: { request: { origin?: unknown }; response?: { statusCode: number }; error?: Error & { code?: unknown } }) => void) =>
		diagnostics.subscribe(canal, (m) => {
			try {
				f(m as never);
			} catch {
				/* idem */
			}
		});
	ouvir('undici:request:create', ({ request }) => void comeco.set(request, Date.now()));
	ouvir('undici:request:headers', ({ request, response }) => {
		const h = host(request);
		if (h && response) anotarChamada(h, response.statusCode, Date.now() - (comeco.get(request) ?? Date.now()));
	});
	ouvir('undici:request:error', ({ request, error }) => {
		const h = host(request);
		// Desistir de uma chamada não é falha de ninguém; no Discord, é assim que o tempo esgotado aparece
		if (!h || !error || (error.name === 'AbortError' && h !== 'discord.com')) return;
		anotarChamada(h, error.name === 'TimeoutError' || error.name === 'AbortError' ? 'tempo esgotado' : typeof error.code === 'string' ? error.code : error.name);
	});
}

// ---------- Comandos e botões ----------

export interface Uso {
	chave: string;
	contexto: Contexto;
	/** Nesta hora. */
	usos: number;
	falhas: number;
	/** Quantas vezes deu certo desde a última falha. */
	bonsSeguidos: number;
	ultimaFalha: number | null;
}
const usos = new Map<string, Uso>();
export const usosDaHora = (): readonly Readonly<Uso>[] => [...usos.values()];
export const usoDe = (chave: string): Readonly<Uso> | undefined => usos.get(chave);

/** Um comando ou botão terminou. `erro` = deu erro; `demorou` = o Discord não esperou a resposta. */
export function anotarUso(chave: string, contexto: Contexto, r: { erro?: unknown; demorou?: string } = {}) {
	let u = usos.get(chave);
	if (!u) {
		if (usos.size >= 500) return;
		usos.set(chave, (u = { chave, contexto, usos: 0, falhas: 0, bonsSeguidos: 0, ultimaFalha: null }));
	}
	u.usos++;
	if (!('erro' in r) && !r.demorou) {
		u.bonsSeguidos++;
		return;
	}
	u.falhas++;
	u.bonsSeguidos = 0;
	u.ultimaFalha = Date.now();
	const evidencia = r.demorou ? { nome: null, codigo: 'demorou', status: null, rota: null, mensagem: r.demorou, onde: null } : evidenciaDe(r.erro);
	entregar({ em: Date.now(), nivel: 'erro', contexto, texto: evidencia.mensagem, evidencia, assinatura: `uso-${chave}${r.demorou ? '-demorou' : ''}` });
}
export function fecharHoraDosUsos() {
	for (const u of usos.values()) Object.assign(u, { usos: 0, falhas: 0 });
}
