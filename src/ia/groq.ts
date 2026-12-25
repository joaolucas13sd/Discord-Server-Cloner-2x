import { GLOBAL, salvarModulo, verModulo } from '../armazenamento';
import { lerAte } from '../util/baixar';
import { guardarSegredo, lerSegredo } from '../util/segredos';
import { ErroDaIa, juntarFalas, naVez, type FalaParaIa, type Imagem, type PedidoDaIa, type RespostaDaIa, type TipoDeErroDaIa } from './comum';
import { repetir } from '../util/acompanhar';

/**
 * A IA grátis do atendimento: o Groq (api.groq.com), que roda modelos abertos (como o GPT-OSS 120B)
 * e tem um plano grátis com limites: pedidos por dia e tokens por minuto e por dia.
 *
 * A API é no formato da OpenAI (chat completions), chamada aqui com o fetch do Node (sem SDK).
 * A chave (começa com gsk_) é do dono do bot: a do .env (GROQ_API_KEY) ou a que ele colou no
 * painel. Ela nunca aparece no painel, nos registros nem nas mensagens.
 *
 * O plano grátis aceita poucos tokens por minuto (uns 8 mil): o pedido é montado sob medida, com as
 * regras inteiras, a conversa recente e só os trechos do site e do que a equipe ensinou que têm a
 * ver com a conversa. O limite é lido das respostas do Groq e o pedido cresce junto quando a conta
 * tem um plano maior.
 *
 * Imagens: o GPT-OSS não vê imagens. Quando o cliente manda imagem nova e a chave tem um modelo que vê
 * (o Qwen 3.8 27B), esse pedido vai para ele, com as imagens mais recentes (quantas couberem no limite
 * por minuto: cada uma conta uns 2 mil tokens). Se o Groq não conseguir abrir a imagem pelo link, o bot
 * baixa e manda junto. Se ele não responder, o pedido vai para o modelo escolhido, que fica sabendo que
 * há imagem e chama a equipe se precisar dela. Depois, a conversa segue no modelo escolhido.
 */

const API = 'https://api.groq.com/openai/v1';
const MODULO = 'ia-groq';

/** Os modelos que eu prefiro, em ordem: o primeiro que a chave tiver vira o padrão. */
const PREFERIDOS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
export const MODELO_PADRAO_DO_GROQ = PREFERIDOS[0];
/** Os que não são de conversa (voz, transcrição, moderação, sistemas compostos). */
const NAO_CONVERSA = /whisper|tts|playai|orpheus|guard|compound|distil|embed|transcri|speech|audio/i;
/** Os que seguem o JSON Schema à risca (strict). Os outros recebem o schema no texto. */
const SCHEMA_ESTRITO = /gpt-oss|qwen3|muse-spark/i;
const MAX_MODELOS = 25;

const NOMES: Record<string, { nome: string; descricao: string }> = {
	'openai/gpt-oss-120b': { nome: 'GPT-OSS 120B', descricao: 'O mais capaz do plano grátis (recomendado).' },
	'openai/gpt-oss-20b': { nome: 'GPT-OSS 20B', descricao: 'Mais rápido e leve, um pouco menos esperto.' },
	'qwen/qwen3.8-27b': { nome: 'Qwen 3.8 27B', descricao: 'Vê imagens (o bot já usa ele sozinho nos pedidos com imagem).' },
};

// ---------- Imagens ----------

/** Os modelos do Groq que veem imagens (o Qwen 3.x 27B; o Muse Spark é só para quem pediu acesso). */
const VEEM_IMAGENS = /qwen3\.\d+-27b|muse-spark|vision/i;
const PREFERIDOS_COM_IMAGEM = ['qwen/qwen3.8-27b', 'meta-models/muse-spark-open'];
/** Cada imagem conta 2048 tokens no Qwen (no Muse Spark, até 1026). */
const TOKENS_POR_IMAGEM = 2048;
/** Imagens num pedido (o Qwen aceita até 3). */
const MAX_IMAGENS = 3;
/** O que precisa sobrar para o texto e a resposta num pedido com imagens. */
const MIN_SEM_IMAGENS = 2600;
/** Quando o Groq não consegue baixar a imagem pelo link, o bot baixa e manda junto, em base64: até 2,5 MB
 * de imagens por pedido (em base64 elas crescem um terço, e o Groq aceita até 4 MB num pedido assim). */
const MAX_BAIXADO_NO_PEDIDO = 2.5 * 1024 * 1024;
const LINK_DO_DISCORD = /^https:\/\/(?:cdn|media)\.discordapp\.(?:com|net)\//i;

const contarImagens = (falas: FalaParaIa[]) => falas.reduce((n, f) => n + (f.imagens?.length ?? 0), 0);
/** As imagens que a pessoa mandou depois da última resposta (só elas levam o pedido para o modelo que vê imagens). */
function imagensNovas(falas: FalaParaIa[]): number {
	let n = 0;
	for (let k = falas.length - 1; k >= 0 && falas[k].papel === 'user'; k--) n += falas[k].imagens?.length ?? 0;
	return n;
}
export const nomeDoModeloDoGroq = (id: string) => NOMES[id]?.nome ?? id.split('/').pop() ?? id;
export const descricaoDoModeloDoGroq = (id: string) => NOMES[id]?.descricao ?? 'Modelo do Groq.';

// ---------- O tamanho do pedido ----------

/** Tokens por minuto do plano grátis (até o Groq dizer o da conta). */
const TPM_PADRAO = 8000;
/** A parte do limite por minuto que um pedido usa (sobra para outro pedido no mesmo minuto). */
const PARTE_DO_MINUTO = 0.6;
/** Com a memória permanente da IA, o pedido pode chegar até aqui. */
const PARTE_COM_MEMORIA = 0.9;
/** Um pedido que vem logo depois de outro cabe no que ele deixou. */
const PARTE_DO_CURTO = 0.3;
const MIN_PEDIDO = 2500;
const MAX_PEDIDO = 24_000;
/** Conta por baixo (português dá uns 4 caracteres por token): o pedido nunca passa do limite. */
const CARACTERES_POR_TOKEN = 3;
/** O máximo que a resposta pode ter (o raciocínio do modelo conta junto). */
const SAIDA_JSON = 1600;
const SAIDA_TEXTO = 1200;
/** Espera de no máximo isso quando o Groq pede (limite por minuto); mais que isso, desiste. */
const ESPERA_MAXIMA = 20;
const TEMPO_DO_PEDIDO = 60_000;

// ---------- Chave e modelo ----------

interface ConfigDoGroq {
	chave: string | null;
	modelo: string | null;
	/** Os modelos de conversa que a chave tinha na última conferida. */
	modelos: string[];
	modelosEm: number;
}

const salva = () => verModulo<ConfigDoGroq>(GLOBAL, MODULO);
function gravar(mudar: Partial<ConfigDoGroq>) {
	const s = salva();
	salvarModulo(GLOBAL, MODULO, {
		chave: s?.chave ?? null,
		modelo: s?.modelo ?? null,
		modelos: Array.isArray(s?.modelos) ? [...s.modelos] : [],
		modelosEm: s?.modelosEm ?? 0,
		...mudar,
	} satisfies ConfigDoGroq);
}

const chaveDoEnv = () => process.env.GROQ_API_KEY?.trim() ?? '';
const chaveDoPainel = () => lerSegredo(MODULO);
/** A do .env (ou das variáveis da hospedagem) vale mais que a do painel. */
export const chaveDoGroq = () => chaveDoEnv() || chaveDoPainel();
export const groqConfigurado = () => chaveDoGroq().length > 0;
export const origemDaChaveDoGroq = (): 'env' | 'painel' | null => (chaveDoEnv() ? 'env' : chaveDoPainel() ? 'painel' : null);

/** Os modelos de conversa da chave (antes da primeira conferida, os dois GPT-OSS). */
export function modelosDoGroq(): string[] {
	const l = salva()?.modelos;
	return Array.isArray(l) && l.length ? [...l] : PREFERIDOS.slice(0, 2);
}

const melhorModelo = (lista: string[]) => PREFERIDOS.find((m) => lista.includes(m)) ?? lista[0] ?? MODELO_PADRAO_DO_GROQ;

export function modeloDoGroq(): string {
	const m = salva()?.modelo;
	const lista = modelosDoGroq();
	return typeof m === 'string' && lista.includes(m) ? m : melhorModelo(lista);
}

/** Cada modelo tem o seu limite por dia. O que chegou no dele descansa até quando o Groq mandou esperar. */
const descansando = new Map<string, number>();
const descansa = (modelo: string) => (descansando.get(modelo) ?? 0) > Date.now();
/** O modelo que responde agora: o escolhido ou, com o limite do dia dele gasto, o próximo bom que a chave tem. */
function modeloDeAgora(): string {
	const escolhido = modeloDoGroq();
	if (!descansa(escolhido)) return escolhido;
	const lista = modelosDoGroq();
	return PREFERIDOS.find((m) => lista.includes(m) && !descansa(m)) ?? escolhido;
}

/** O modelo que lê as imagens: o escolhido, se ele vê imagens; senão, o melhor da chave que vê (ou nenhum). */
export function modeloQueVeImagens(): string | null {
	const escolhido = modeloDoGroq();
	if (VEEM_IMAGENS.test(escolhido)) return escolhido;
	const comImagem = modelosDoGroq().filter((m) => VEEM_IMAGENS.test(m));
	return PREFERIDOS_COM_IMAGEM.find((m) => comImagem.includes(m)) ?? comImagem[0] ?? null;
}

/** A IA do Groq vê imagens? (a chave tem um modelo que vê) */
export const groqVeImagens = () => groqConfigurado() && modeloQueVeImagens() !== null;

export function escolherModeloDoGroq(modelo: string): boolean {
	if (!modelosDoGroq().includes(modelo)) return false;
	gravar({ modelo });
	return true;
}

/** Os modelos de conversa da lista do Groq: os preferidos primeiro, depois em ordem alfabética. */
function filtrarModelos(dados: unknown): string[] {
	const lista = Array.isArray((dados as { data?: unknown })?.data) ? (dados as { data: unknown[] }).data : [];
	const ids = lista
		.filter((m): m is { id: string; active?: boolean } => !!m && typeof (m as { id?: unknown }).id === 'string')
		.filter((m) => m.active !== false && !NAO_CONVERSA.test(m.id))
		.map((m) => m.id);
	const ordem = (id: string) => (PREFERIDOS.includes(id) ? PREFERIDOS.indexOf(id) : PREFERIDOS.length);
	return [...new Set(ids)].sort((a, b) => ordem(a) - ordem(b) || a.localeCompare(b)).slice(0, MAX_MODELOS);
}

async function listarModelos(chave: string): Promise<string[]> {
	let r: Response;
	try {
		r = await (fetchDeTeste ?? fetch)(`${API}/models`, { headers: { authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(20_000) });
	} catch {
		throw new ErroDaIa('não consegui falar com o Groq', 'fora');
	}
	if (!r.ok) throw await falhaDaResposta(r);
	return filtrarModelos(await r.json().catch(() => null));
}

/** Confere a chave (pede a lista de modelos ao Groq) e, se funcionar, guarda. */
export async function conectarGroq(chave: string): Promise<void> {
	const modelos = await listarModelos(chave);
	if (!modelos.length) throw new ErroDaIa('o Groq não mostrou nenhum modelo de conversa para essa chave', 'chave');
	const atual = salva()?.modelo;
	gravar({ chave: guardarSegredo(MODULO, chave), modelos, modelosEm: Date.now(), modelo: typeof atual === 'string' && modelos.includes(atual) ? atual : melhorModelo(modelos) });
}

/** Apaga a chave guardada pelo painel (a do .env continua valendo). */
export function desconectarGroq() {
	gravar({ chave: null });
}

/** Confere de novo os modelos da chave (o Groq aposenta modelos): se o escolhido sumiu, passa para o melhor. */
export async function atualizarModelosDoGroq(): Promise<void> {
	const chave = chaveDoGroq();
	if (!chave) return;
	try {
		const modelos = await listarModelos(chave);
		if (!modelos.length) return;
		const atual = salva()?.modelo;
		gravar({ modelos, modelosEm: Date.now(), modelo: typeof atual === 'string' && modelos.includes(atual) ? atual : melhorModelo(modelos) });
	} catch {
		/* tenta de novo na próxima vez */
	}
}

let relogio: NodeJS.Timeout | undefined;
/** Confere os modelos ao ligar e a cada 12 horas (só com a chave do Groq). */
export function iniciarGroq() {
	pararGroq();
	void atualizarModelosDoGroq();
	relogio = repetir('IA (Groq): modelos', () => atualizarModelosDoGroq(), 12 * 60 * 60 * 1000);
	relogio.unref();
}
export function pararGroq() {
	if (relogio) clearInterval(relogio);
	relogio = undefined;
}

// ---------- Os limites que o Groq mostra ----------

export interface LimitesDoGroq {
	modelo: string;
	pedidosPorDia: number | null;
	restamPedidos: number | null;
	tokensPorMinuto: number | null;
	em: number;
}

let vistos: LimitesDoGroq | null = null;
const tpmDoModelo = new Map<string, number>();
/** Os limites da última resposta do Groq (para o painel). */
export const limitesDoGroq = (): Readonly<LimitesDoGroq> | null => vistos;

function numero(h: Headers, nome: string): number | null {
	const v = h.get(nome);
	if (v === null || v.trim() === '') return null;
	const n = Number(v);
	return Number.isFinite(n) && n >= 0 ? n : null;
}

function lerLimites(modelo: string, h: Headers) {
	const tpm = numero(h, 'x-ratelimit-limit-tokens');
	const rpd = numero(h, 'x-ratelimit-limit-requests');
	const restam = numero(h, 'x-ratelimit-remaining-requests');
	if (tpm) tpmDoModelo.set(modelo, tpm);
	if (tpm !== null || rpd !== null || restam !== null) vistos = { modelo, pedidosPorDia: rpd, restamPedidos: restam, tokensPorMinuto: tpm, em: Date.now() };
}

/** "7.66s", "2m59.56s", "1h2m", "500ms" ou só segundos ("12") → segundos. */
export function duracaoEmSegundos(texto: string | null | undefined): number | null {
	if (!texto) return null;
	const t = texto.trim();
	if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
	const partes = [...t.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)];
	if (!partes.length) return null;
	const unidade: Record<string, number> = { h: 3600, m: 60, s: 1, ms: 0.001 };
	return partes.reduce((s, [, n, u]) => s + Number(n) * unidade[u], 0);
}

// ---------- Erros ----------

/** Um erro do Groq, com o que preciso para tentar de novo (nunca com a chave nem o corpo do pedido). */
class FalhaDoGroq extends ErroDaIa {
	constructor(
		mensagem: string,
		tipo: TipoDeErroDaIa,
		readonly status: number,
		/** O código e o texto do erro do Groq (em inglês): só para decidir o que fazer, nunca mostrados. */
		readonly detalhe: string,
		readonly esperar: number | null,
		readonly limite: { limite: number; pedido: number } | null,
		readonly porDia: boolean,
	) {
		super(mensagem, tipo);
	}
}

const MODELO_SUMIU = /model_not_found|model_decommissioned|decommissioned|does not exist|no longer supported/i;

async function falhaDaResposta(r: Response, modelo?: string): Promise<FalhaDoGroq> {
	const corpo = (await r.json().catch(() => null)) as { error?: { message?: unknown; code?: unknown; type?: unknown } } | null;
	const e = corpo?.error ?? {};
	const detalhe = `${String(e.code ?? '')} ${String(e.type ?? '')} ${String(e.message ?? '')}`.slice(0, 2000);
	const esperar = duracaoEmSegundos(r.headers.get('retry-after')) ?? duracaoEmSegundos(/try again in ([\d.hms]+)/i.exec(detalhe)?.[1]);
	const lim = /Limit\s+(\d+)\s*,\s*(?:Used\s+\d+\s*,\s*)?Requested\s+(\d+)/i.exec(detalhe);
	const limite = lim ? { limite: Number(lim[1]), pedido: Number(lim[2]) } : null;
	const porDia = /per day|\(RPD\)|\(TPD\)/i.test(detalhe);
	const nome = modelo ? nomeDoModeloDoGroq(modelo) : 'escolhido';
	const s = r.status;
	const [mensagem, tipo]: [string, TipoDeErroDaIa] =
		s === 401
			? ['o Groq recusou a chave da IA', 'chave']
			: s === 403
				? [`a chave do Groq não tem acesso ao modelo ${nome}: escolha outro em Modelo`, 'chave']
				: s === 404 || MODELO_SUMIU.test(detalhe)
					? [`o modelo ${nome} não existe mais no Groq: escolha outro em Modelo`, 'chave']
					: s === 413
						? ['o pedido ficou grande demais para o plano do Groq', 'pedido']
						: s === 429
							? porDia
								? ['o plano grátis do Groq chegou no limite de hoje (até ele liberar, só a equipe atende)', 'limite']
								: ['o Groq pediu para esperar um pouco (limite por minuto do plano)', 'limite']
							: s === 400
								? ['o Groq recusou o pedido', 'pedido']
								: s === 498 || s >= 500
									? ['o Groq está fora do ar ou sem capacidade agora', 'fora']
									: [`o Groq respondeu com o erro ${s}`, 'fora'];
	return new FalhaDoGroq(mensagem, tipo, s, detalhe, esperar, limite, porDia);
}

// ---------- O pedido sob medida ----------

const PALAVRAS_VAZIAS = new Set(
	(
		'que para com uma por mais como mas foi ser tem sao nao sim seu sua seus suas dos das nos nas num numa pelo pela pelos pelas este esta isso isto esse essa aqui ali voce voces ele ela eles elas meu minha ' +
		'qual quais quando onde quem porque pra pro tambem muito muita ainda ja vai vou estou esta estao tenho temos fazer faz pode posso quero queria gostaria preciso obrigado obrigada ola bom boa dia tarde noite ' +
		'the and for you with this that are was what how can'
	).split(' '),
);

const normalizar = (t: string) =>
	t
		.toLowerCase()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '');

/** As palavras que importam de um texto (sem acento, sem as muito comuns). */
export function palavrasDe(t: string): Set<string> {
	return new Set(
		normalizar(t)
			.split(/[^a-z0-9]+/)
			.filter((p) => (p.length >= 3 || /^\d{2,}$/.test(p)) && !PALAVRAS_VAZIAS.has(p)),
	);
}

/** Corta no meio (o começo e o fim ficam: no fim está o mais recente). */
function encurtar(t: string, max: number): string {
	if (t.length <= max) return t;
	if (max < 40) return t.slice(t.length - max);
	const inicio = Math.floor(max * 0.35);
	return `${t.slice(0, inicio).trimEnd()}\n(…)\n${t.slice(t.length - (max - inicio - 5)).trimStart()}`;
}

/** Uma linha muito longa (um parágrafo inteiro) vira pedaços de até ~500 caracteres, nos fins de frase. */
function quebrarLinhaLonga(linha: string): string[] {
	if (linha.length <= 700) return [linha];
	const pedacos: string[] = [];
	let resto = linha;
	while (resto.length > 700) {
		const fim = resto.lastIndexOf('. ', 500);
		const corte = fim > 200 ? fim + 1 : 500;
		pedacos.push(resto.slice(0, corte).trimEnd());
		resto = resto.slice(corte).trimStart();
	}
	if (resto) pedacos.push(resto);
	return pedacos;
}

interface Trecho {
	indice: number;
	texto: string;
	/** Os títulos (#, ##, ###) de onde o trecho fica. */
	titulos: string[];
	palavras: Set<string>;
	fixo: boolean;
}

/**
 * Do texto grande (o site ou o que a equipe ensinou), só os trechos que têm a ver com a conversa,
 * em até `max` caracteres. Cada produto, parágrafo ou lição é um trecho; os títulos de onde ele
 * fica vêm junto. Sobrando espaço, entram os primeiros trechos (o começo costuma ser o geral).
 */
export function escolherTrechos(texto: string, consulta: Set<string>, max: number): string {
	if (texto.length <= max) return texto;
	const trechos: Trecho[] = [];
	const titulos: string[] = [];
	let atual: Trecho | null = null;
	const fechar = () => {
		if (atual?.texto.trim()) trechos.push(atual);
		atual = null;
	};
	const novo = (linha: string, fixo = false): Trecho => ({ indice: trechos.length, texto: linha, titulos: titulos.filter(Boolean), palavras: new Set(), fixo });
	for (const linha of texto.split('\n').flatMap(quebrarLinhaLonga)) {
		const titulo = /^(#{1,3})\s/.exec(linha);
		if (/^<\/?[a-z_]+>$/.test(linha.trim())) {
			fechar();
			trechos.push(novo(linha, true));
		} else if (titulo) {
			fechar();
			titulos.length = titulo[1].length - 1;
			titulos[titulo[1].length - 1] = linha;
		} else if (!linha.trim()) fechar();
		else if (linha.startsWith('- ') || !atual) {
			fechar();
			atual = novo(linha);
		} else if (/^\s/.test(linha) || atual.texto.length + linha.length <= 500) (atual as Trecho).texto += `\n${linha}`;
		else {
			fechar();
			atual = novo(linha);
		}
	}
	fechar();
	trechos.forEach((t, k) => {
		t.indice = k;
		t.palavras = palavrasDe(t.texto + (t.titulos.length ? ` ${t.titulos.at(-1)}` : ''));
	});
	// Pontos: as palavras da conversa no trecho, as mais raras valendo mais
	const vezes = new Map<string, number>();
	for (const t of trechos) for (const p of t.palavras) if (consulta.has(p)) vezes.set(p, (vezes.get(p) ?? 0) + 1);
	const pontos = (t: Trecho) => [...t.palavras].reduce((s, p) => s + (vezes.has(p) ? Math.log(1 + trechos.length / vezes.get(p)!) : 0), 0);
	const escolhidos = new Set<number>(trechos.filter((t) => t.fixo).map((t) => t.indice));
	const custoDosFixos = trechos.filter((t) => t.fixo).reduce((s, t) => s + t.texto.length + 1, 0);
	let usado = custoDosFixos + 60;
	const titulosUsados = new Set<string>();
	const custo = (t: Trecho) => t.texto.length + 1 + t.titulos.filter((x) => !titulosUsados.has(x)).reduce((s, x) => s + x.length + 1, 0);
	const pegar = (t: Trecho) => {
		const c = custo(t);
		if (usado + c > max) return;
		usado += c;
		escolhidos.add(t.indice);
		for (const x of t.titulos) titulosUsados.add(x);
	};
	const comPontos = trechos
		.filter((t) => !t.fixo)
		.map((t) => ({ t, p: pontos(t) }))
		.filter((x) => x.p > 0)
		.sort((a, b) => b.p - a.p || a.t.indice - b.t.indice);
	for (const { t } of comPontos) pegar(t);
	for (const t of trechos) if (!escolhidos.has(t.indice)) pegar(t);
	// Na ordem do texto, com os títulos
	const saida: string[] = [];
	let ultimos: string[] = [];
	let cortou = false;
	for (const t of trechos) {
		if (!escolhidos.has(t.indice)) {
			cortou = true;
			continue;
		}
		if (t.fixo && /^<\//.test(t.texto.trim()) && cortou) saida.push('(… só os trechos que têm a ver com a conversa: o resto não coube)');
		if (!t.fixo) {
			t.titulos.forEach((x, k) => {
				if (ultimos[k] !== x) saida.push(x);
			});
			ultimos = t.titulos;
		}
		saida.push(t.texto);
	}
	return saida.join('\n');
}

/** Reparte `total` entre partes de tamanhos diferentes: quem precisa de menos devolve a sobra. */
function repartir(tamanhos: number[], pesos: number[], total: number): number[] {
	const r = tamanhos.map(() => 0);
	let restante = total;
	let abertos = tamanhos.map((_, k) => k).filter((k) => tamanhos[k] > 0);
	while (abertos.length && restante > 1) {
		const soma = abertos.reduce((s, k) => s + pesos[k], 0);
		let sobra = 0;
		const ainda: number[] = [];
		for (const k of abertos) {
			const parte = (restante * pesos[k]) / soma;
			const falta = tamanhos[k] - r[k];
			if (falta <= parte) {
				r[k] += falta;
				sobra += parte - falta;
			} else {
				r[k] += parte;
				ainda.push(k);
			}
		}
		if (ainda.length === abertos.length) break;
		restante = sobra;
		abertos = ainda;
	}
	return r.map((x) => Math.floor(x));
}

type ParteDoConteudo = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
interface Mensagem {
	role: 'system' | 'user' | 'assistant';
	content: string | ParteDoConteudo[];
}

/** Quantos tokens a memória permanente da IA ocupa no pedido. */
const tokensPermanentes = (p: PedidoDaIa) => Math.ceil(p.sistema.reduce((n, s) => n + (s.permanente ? s.texto.length : 0), 0) / CARACTERES_POR_TOKEN);

/** Quantas imagens cabem num pedido ao modelo, pelo limite por minuto dele (no plano grátis, 2). */
function imagensQueCabem(modelo: string, permanente = 0): number {
	const tpm = tpmDoModelo.get(modelo) ?? TPM_PADRAO;
	return Math.max(0, Math.min(MAX_IMAGENS, Math.floor((tpm * 0.95 - MIN_SEM_IMAGENS - permanente) / TOKENS_POR_IMAGEM)));
}

/** O aviso no lugar das imagens que ficam fora do pedido ao modelo que vê imagens. */
function avisoDasQueFicamFora(n: number): string {
	if (!n) return '';
	return `\n[${n === 1 ? 'Uma imagem anexada que não vai neste pedido: use o que a conversa já diz dela' : `${n} imagens anexadas que não vão neste pedido: use o que a conversa já diz delas`}.]`;
}

/** As falas com as `max` imagens mais recentes; as mais antigas viram um aviso. */
function falasComImagens(falas: FalaParaIa[], max: number): FalaParaIa[] {
	let restam = max;
	const comAviso = [...falas].reverse().map((f): FalaParaIa => {
		const imgs = f.papel === 'user' ? (f.imagens ?? []) : [];
		const ficam = imgs.slice(Math.max(0, imgs.length - restam));
		restam -= ficam.length;
		const aviso = avisoDasQueFicamFora((f.imagens?.length ?? 0) - ficam.length);
		return { papel: f.papel, texto: `${f.texto}${aviso}`.trim(), imagens: ficam.length ? ficam : undefined };
	});
	return juntarFalas(comAviso.reverse());
}

/** O texto e as imagens da fala, no formato do Groq. */
function conteudoDa(f: FalaParaIa): Mensagem['content'] {
	const texto = f.texto || '(sem texto)';
	if (!f.imagens?.length) return texto;
	return [{ type: 'text', text: texto }, ...f.imagens.map((i): ParteDoConteudo => ({ type: 'image_url', image_url: { url: i.url } }))];
}

/** Para o modelo que não aceita instruções de sistema junto com imagens: elas vão no começo da primeira fala. */
function sistemaNaPrimeiraFala(msgs: Mensagem[]): Mensagem[] {
	const [sis, ...resto] = msgs;
	const k = resto.findIndex((m) => m.role === 'user');
	if (sis?.role !== 'system' || k < 0) return msgs;
	const juntar = (t: string) => `${String(sis.content)}\n\n---\n\n${t}`;
	const m = resto[k];
	resto[k] = {
		...m,
		content: typeof m.content === 'string' ? juntar(m.content) : m.content.map((c, i) => (i === 0 && c.type === 'text' ? { ...c, text: juntar(c.text) } : c)),
	};
	return resto;
}

/** Baixa a imagem do Discord (até `max` bytes): os bytes e o tipo, ou null. */
async function baixarImagem(url: string, max: number): Promise<{ bytes: Buffer; tipo: string } | null> {
	if (!LINK_DO_DISCORD.test(url) || max <= 0) return null;
	try {
		const r = await (fetchDeTeste ?? fetch)(url, { signal: AbortSignal.timeout(20_000) });
		const tipo = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
		if (!r.ok || !/^image\/(png|jpe?g|gif|webp)$/.test(tipo)) return null;
		const bytes = await lerAte(r, max);
		return bytes?.length ? { bytes, tipo } : null;
	} catch {
		return null;
	}
}

/** As falas com as `max` imagens mais recentes baixadas pelo bot (em base64); as outras e as que não baixarem viram um aviso. */
async function comImagensBaixadas(falas: FalaParaIa[], max: number): Promise<FalaParaIa[]> {
	let restam = max;
	let espaco = MAX_BAIXADO_NO_PEDIDO;
	const novas: FalaParaIa[] = [];
	for (const f of [...falas].reverse()) {
		const imagens: Imagem[] = [];
		for (const i of [...(f.imagens ?? [])].reverse()) {
			if (restam <= 0) break;
			restam--;
			const baixada = await baixarImagem(i.url, espaco);
			if (!baixada) continue;
			espaco -= baixada.bytes.length;
			imagens.unshift({ url: `data:${baixada.tipo};base64,${baixada.bytes.toString('base64')}` });
		}
		const aviso = avisoDasQueFicamFora((f.imagens?.length ?? 0) - imagens.length);
		novas.unshift({ ...f, texto: `${f.texto}${aviso}`.trim(), imagens: imagens.length ? imagens : undefined });
	}
	return novas;
}

/** As falas para o modelo que não vê imagens: elas viram um aviso. */
function falasSemImagens(falas: FalaParaIa[]): FalaParaIa[] {
	return juntarFalas(
		falas.map((f) => {
			const n = f.imagens?.length ?? 0;
			const aviso = n
				? `\n[${n === 1 ? 'Uma imagem anexada' : `${n} imagens anexadas`}: você não vê imagens neste pedido. Use o que a conversa já diz ${n === 1 ? 'dela' : 'delas'}; se precisar de algo ${n === 1 ? 'da imagem' : 'das imagens'} que a conversa não diz, chame a equipe.]`
				: '';
			return { papel: f.papel, texto: `${f.texto}${aviso}`.trim() };
		}),
	);
}

/**
 * Monta as mensagens em até `orcamento` caracteres: as regras inteiras; a conversa (a primeira fala,
 * com os dados do ticket, e as mais recentes); e, no espaço que sobra, os trechos do site e do que a
 * equipe ensinou que têm a ver com a conversa (o da equipe vale mais).
 */
export function montarMensagens(p: PedidoDaIa, orcamento: number, schemaNoTexto?: Record<string, unknown>, maxImagens = 0): Mensagem[] {
	const partes = p.sistema.filter((s) => s.texto.trim());
	const fixas = partes.filter((s) => !s.guardar);
	const instrucaoDoJson = schemaNoTexto
		? `Responda só com um objeto JSON válido, sem nada antes ou depois, seguindo este JSON Schema:\n${JSON.stringify(schemaNoTexto)}`
		: '';
	const tamanhoFixo = fixas.reduce((s, x) => s + x.texto.length + 2, 0) + instrucaoDoJson.length;
	const grandes = partes.filter((s) => s.guardar);
	const tamanhoDosGrandes = grandes.reduce((s, x) => s + x.texto.length, 0);
	// A conversa: o que o site e a equipe não usarem, e no mínimo 40% do que sobra das regras
	const falas = maxImagens > 0 ? falasComImagens(p.falas, maxImagens) : falasSemImagens(p.falas);
	const livre = Math.max(0, orcamento - tamanhoFixo);
	const paraFalas = Math.max(1500, livre - Math.min(tamanhoDosGrandes, Math.floor(livre * 0.6)));
	const unica = falas.length === 1;
	const reservaDaPrimeira = unica ? 0 : Math.min(falas[0]?.texto.length ?? 0, 1500) + 1;
	let restante = paraFalas - reservaDaPrimeira;
	const escolhidas: FalaParaIa[] = [];
	let k = falas.length - 1;
	for (; k >= 1; k--) {
		const texto = encurtar(falas[k].texto, Math.min(2500, Math.max(600, restante)));
		if (escolhidas.length && texto.length + 1 > restante) break;
		escolhidas.unshift({ papel: falas[k].papel, texto, imagens: falas[k].imagens });
		restante -= texto.length + 1;
	}
	const pulou = k >= 1;
	if (falas.length) escolhidas.unshift({ papel: falas[0].papel, texto: encurtar(falas[0].texto, Math.max(300, unica ? paraFalas : reservaDaPrimeira - 1 + Math.max(0, restante))), imagens: falas[0].imagens });
	if (pulou && escolhidas.length > 1) escolhidas[1] = { ...escolhidas[1], texto: `(… mensagens mais antigas não couberam)\n${escolhidas[1].texto}` };
	if (!escolhidas.some((f) => f.papel === 'user')) escolhidas.push({ papel: 'user', texto: '(o cliente ainda não escreveu nada)' });
	const usadoNasFalas = escolhidas.reduce((s, f) => s + f.texto.length + 1, 0);
	// O que a conversa fala (as 3 últimas do cliente e a primeira, com o assunto)
	const doCliente = falas.filter((f) => f.papel === 'user');
	const consulta = palavrasDe([doCliente[0]?.texto ?? '', ...doCliente.slice(-3).map((f) => f.texto)].join(' '));
	// O site e o que a equipe ensinou, no espaço que sobra
	const espaco = Math.max(0, orcamento - tamanhoFixo - usadoNasFalas);
	const cotas = repartir(
		grandes.map((s) => s.texto.length),
		grandes.map((s) => (s.texto.includes('<equipe>') ? 1.3 : 1)),
		espaco,
	);
	const sistema = partes
		.map((s) => (s.guardar ? escolherTrechos(s.texto, consulta, cotas[grandes.indexOf(s)] ?? 0) : s.texto))
		.filter((t) => t.trim())
		.join('\n\n');
	return [
		{ role: 'system', content: instrucaoDoJson ? `${sistema}\n\n${instrucaoDoJson}` : sistema },
		...escolhidas.map((f): Mensagem => ({ role: f.papel, content: conteudoDa(f) })),
	];
}

/** O raciocínio de cada modelo: pouco (as respostas são curtas) e fora da resposta. */
function raciocinio(modelo: string, esforco: 'low' | 'medium' | 'high'): Record<string, unknown> {
	if (/gpt-oss/i.test(modelo)) return { reasoning_effort: esforco, include_reasoning: false };
	if (/qwen3/i.test(modelo)) return esforco === 'low' ? { reasoning_effort: 'none' } : { reasoning_effort: esforco, reasoning_format: 'hidden' };
	return {};
}

type Formato = 'schema' | 'json' | 'texto';
const formatoPara = (p: PedidoDaIa, modelo: string): Formato => (!p.formato ? 'texto' : SCHEMA_ESTRITO.test(modelo) ? 'schema' : 'json');

/** O tamanho do pedido em tokens (o que vai e o máximo da resposta): uma parte do limite por minuto, até o `teto`. */
function tamanhoDoPedido(modelo: string, teto: number, permanente = 0, curto = false): number {
	const tpm = tpmDoModelo.get(modelo) ?? TPM_PADRAO;
	if (curto) return Math.floor(Math.min(teto, MAX_PEDIDO, Math.max(MIN_PEDIDO, tpm * PARTE_DO_CURTO)));
	// A memória permanente não disputa espaço com o site e a conversa: o pedido cresce para ela caber
	const comMemoria = Math.min(tpm * PARTE_COM_MEMORIA, tpm * PARTE_DO_MINUTO + permanente);
	return Math.floor(Math.min(teto, MAX_PEDIDO, Math.max(MIN_PEDIDO, comMemoria)));
}

function montarCorpo(p: PedidoDaIa, modelo: string, formato: Formato, comRaciocinio: boolean, total: number, imagens = 0, sistemaNaFala = false) {
	// Num pedido apertado, a resposta também encolhe (o Groq conta o máximo dela no limite)
	// Quem pede mais raciocínio (a análise de um reembolso) precisa de espaço: ele conta como resposta
	const maximo = (p.formato ? SAIDA_JSON : SAIDA_TEXTO) * (p.esforco && p.esforco !== 'low' ? 1.5 : 1);
	const saida = Math.min(p.maxTokens ?? 4000, maximo, Math.max(600, Math.floor(total * 0.35)));
	const entrada = Math.max(600, total - saida);
	const montadas = montarMensagens(p, entrada * CARACTERES_POR_TOKEN, formato === 'json' ? p.formato : undefined, imagens);
	const messages = sistemaNaFala ? sistemaNaPrimeiraFala(montadas) : montadas;
	return {
		model: modelo,
		messages,
		max_completion_tokens: saida,
		...(formato === 'schema'
			? { response_format: { type: 'json_schema', json_schema: { name: 'resposta', strict: true, schema: p.formato } } }
			: formato === 'json'
				? { response_format: { type: 'json_object' } }
				: {}),
		...(comRaciocinio ? raciocinio(modelo, p.esforco ?? 'low') : {}),
	};
}

/** O texto da resposta (sem o raciocínio); no formato JSON, só o objeto (sem ```json em volta). */
function lerResposta(dados: unknown, p: PedidoDaIa, modelo: string): RespostaDaIa {
	const d = dados as { model?: unknown; choices?: { finish_reason?: unknown; message?: { content?: unknown } }[] } | null;
	const escolha = d?.choices?.[0];
	if (!escolha) throw new ErroDaIa('o Groq respondeu vazio', 'resposta');
	if (escolha.finish_reason === 'length') throw new ErroDaIa('a resposta da IA ficou grande demais', 'resposta');
	if (escolha.finish_reason === 'content_filter') throw new ErroDaIa('a IA não quis responder esse pedido', 'recusou');
	let texto = typeof escolha.message?.content === 'string' ? escolha.message.content : '';
	// O raciocínio que escapar vem antes da resposta (um ou mais blocos <think>, às vezes sem o de abertura)
	texto = texto.replace(/^[\s\S]*<\/think>/i, '').trim();
	if (p.formato) texto = extrairJson(texto);
	if (!texto) throw new ErroDaIa('a IA respondeu vazio', 'resposta');
	return { texto, modelo: typeof d?.model === 'string' ? d.model : modelo };
}

/** O objeto JSON da resposta (sozinho, entre crases ```json ou no meio de um texto). */
export function extrairJson(t: string): string {
	const sem = t.trim();
	const valido = (x: string) => {
		try {
			const v = JSON.parse(x);
			return !!v && typeof v === 'object' && !Array.isArray(v);
		} catch {
			return false;
		}
	};
	if (valido(sem)) return sem;
	const inicio = sem.indexOf('{');
	const fim = sem.lastIndexOf('}');
	if (inicio >= 0 && fim > inicio && valido(sem.slice(inicio, fim + 1))) return sem.slice(inicio, fim + 1);
	throw new ErroDaIa('a resposta da IA veio num formato errado', 'resposta');
}

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Faz o pedido ao Groq, ajustando sozinho: diminui o pedido, espera o limite por minuto, troca de formato ou de modelo.
 * Com imagem nova (depois da última resposta), tenta antes o modelo que vê imagens; se ele não responder, vai sem as imagens. */
export async function perguntarAoGroq(p: PedidoDaIa): Promise<RespostaDaIa> {
	const chave = chaveDoGroq();
	if (!chave) throw new ErroDaIa('a IA não tem chave', 'sem_chave');
	return naVez(async () => {
		const visao = imagensNovas(p.falas) ? modeloQueVeImagens() : null;
		if (visao && imagensQueCabem(visao, tokensPermanentes(p)) > 0) {
			try {
				return await pedirAoGroq(p, chave, visao, true);
			} catch (e) {
				if (!(e instanceof ErroDaIa) || (e instanceof FalhaDoGroq && e.status === 401)) throw e;
				if (e instanceof FalhaDoGroq && (e.status === 404 || MODELO_SUMIU.test(e.detalhe))) void atualizarModelosDoGroq();
				const motivo = e instanceof FalhaDoGroq && e.status === 429 && e.porDia ? 'chegou no limite de pedidos de hoje' : `não respondeu (${e.message})`;
				console.warn(`O ${nomeDoModeloDoGroq(visao)} (o modelo do Groq que vê imagens) ${motivo}: a IA responde sem ver as imagens.`);
			}
		}
		return pedirAoGroq(p, chave, modeloDeAgora(), false);
	});
}

async function pedirAoGroq(p: PedidoDaIa, chave: string, modeloInicial: string, comImagens: boolean): Promise<RespostaDaIa> {
	let modelo = modeloInicial;
	const permanente = tokensPermanentes(p);
	let formato = formatoPara(p, modelo);
	let comRaciocinio = true;
	let teto = MAX_PEDIDO;
	let esperou = false;
	let trocouModelo = false;
	let refezJson = false;
	// Com imagens: as falas podem trocar (imagens baixadas pelo bot) e as instruções podem ir na primeira fala
	let pedido = p;
	let baixou = false;
	let sistemaNaFala = false;
	for (let tentativa = 0; tentativa < 8; tentativa++) {
		const imagens = comImagens ? Math.min(imagensQueCabem(modelo, permanente), contarImagens(pedido.falas)) : 0;
		const espacoDoTexto = imagens ? Math.max(MIN_SEM_IMAGENS, Math.floor((tpmDoModelo.get(modelo) ?? TPM_PADRAO) * 0.95) - imagens * TOKENS_POR_IMAGEM) : Infinity;
		const total = Math.min(tamanhoDoPedido(modelo, teto, permanente, p.curto), espacoDoTexto);
		const corpo = montarCorpo(pedido, modelo, formato, comRaciocinio, total, imagens, sistemaNaFala);
		let r: Response;
		try {
			r = await (fetchDeTeste ?? fetch)(`${API}/chat/completions`, {
				method: 'POST',
				headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
				body: JSON.stringify(corpo),
				signal: AbortSignal.timeout(TEMPO_DO_PEDIDO),
			});
		} catch {
			throw new ErroDaIa('não consegui falar com o Groq', 'fora');
		}
		lerLimites(modelo, r.headers);
		if (r.ok) return lerResposta(await r.json().catch(() => null), p, modelo);
		const f = await falhaDaResposta(r, modelo);
		// Maior que o limite por minuto: aprende o limite e refaz o pedido com 80% dele, pela conta do Groq
		// (a minha conta de tokens erra para menos ou para mais: a dele é a que vale)
		if ((f.status === 413 || f.status === 429) && f.limite && f.limite.pedido > f.limite.limite && !f.porDia) {
			if (/\(TPM\)|tokens per minute/i.test(f.detalhe)) tpmDoModelo.set(modelo, f.limite.limite);
			const novoTeto = Math.floor((f.limite.limite * 0.8 * total) / f.limite.pedido);
			if (novoTeto >= 1200 && novoTeto < total) {
				teto = novoTeto;
				continue;
			}
		}
		// Limite do dia deste modelo: o próximo da lista tem o dele
		if (f.status === 429 && f.porDia && !comImagens) {
			descansando.set(modelo, Date.now() + (f.esperar ?? 3600) * 1000);
			const novo = modeloDeAgora();
			// Se todos já chegaram no limite, voltar a um deles só gastaria mais um pedido
			if (!descansa(novo)) {
				console.warn(`O ${nomeDoModeloDoGroq(modelo)} chegou no limite do dia no Groq: a IA segue com o ${nomeDoModeloDoGroq(novo)}.`);
				modelo = novo;
				formato = formatoPara(p, modelo);
				teto = MAX_PEDIDO;
				comRaciocinio = true;
				continue;
			}
		}
		// Limite por minuto: espera o que o Groq pedir (uma vez, se for pouco)
		if (f.status === 429 && !f.porDia && !esperou && f.esperar !== null && f.esperar <= ESPERA_MAXIMA) {
			esperou = true;
			await dormir(f.esperar * 1000 + 250);
			continue;
		}
		if (f.status === 400 && comRaciocinio && /reasoning/i.test(f.detalhe)) {
			comRaciocinio = false;
			continue;
		}
		if (f.status === 400 && formato === 'schema' && /response_format|json_schema|strict|schema/i.test(f.detalhe)) {
			formato = 'json';
			continue;
		}
		if (f.status === 400 && formato !== 'texto' && /json_validate_failed/i.test(f.detalhe) && !refezJson) {
			refezJson = true;
			formato = 'json';
			continue;
		}
		if (f.status === 400 && imagens) {
			// O modelo não aceita instruções de sistema junto com imagens: elas vão no começo da primeira fala
			if (!sistemaNaFala && /\bsystem\b/i.test(f.detalhe)) {
				sistemaNaFala = true;
				continue;
			}
			// O Groq não conseguiu abrir a imagem pelo link: o bot baixa e manda junto (as que não baixarem ficam de fora)
			if (!baixou && /image|media|url|fetch|download|retriev/i.test(f.detalhe)) {
				baixou = true;
				pedido = { ...pedido, falas: await comImagensBaixadas(pedido.falas, imagens) };
				if (contarImagens(pedido.falas)) continue;
				throw f;
			}
		}
		// O modelo foi aposentado: passa para o melhor que a chave tiver (o que vê imagens não troca: o pedido vai sem elas)
		if (!comImagens && (f.status === 404 || MODELO_SUMIU.test(f.detalhe)) && !trocouModelo) {
			trocouModelo = true;
			await atualizarModelosDoGroq();
			const novo = modeloDoGroq();
			if (novo !== modelo) {
				modelo = novo;
				formato = formatoPara(p, modelo);
				continue;
			}
		}
		throw f;
	}
	throw new ErroDaIa('o Groq não aceitou o pedido', 'pedido');
}

// ---------- Testes ----------

let fetchDeTeste: typeof fetch | undefined;
/** Só para os testes: troca quem responde os pedidos e esquece os limites vistos. */
export function _reiniciarGroq(f?: typeof fetch) {
	fetchDeTeste = f;
	vistos = null;
	tpmDoModelo.clear();
	descansando.clear();
}
