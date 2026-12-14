import type Anthropic from '@anthropic-ai/sdk';
import { GLOBAL, salvarModulo, verModulo } from '../armazenamento';

/**
 * A IA do atendimento: o Claude, da Anthropic, pelo SDK oficial (@anthropic-ai/sdk).
 *
 * A chave é do dono do bot (quem paga): a do .env (ANTHROPIC_API_KEY) ou a que ele colou no painel.
 * Ela nunca aparece no painel, nos registros nem nas mensagens. O modelo também é escolha dele.
 *
 * Quando o modelo recusa um pedido por segurança, a própria API tenta de novo num modelo
 * reserva (fallbacks "default"), sem o bot precisar fazer nada.
 *
 * O SDK só é carregado no primeiro pedido (ele ocupa uns 18 MB de memória): sem a IA configurada,
 * ele nunca é carregado.
 */

export const MODELOS = {
	'claude-opus-5-5': { nome: 'Claude Opus 5.5', descricao: 'O mais capaz: entende e resolve melhor (recomendado).' },
	'claude-sonnet-5-5': { nome: 'Claude Sonnet 5.5', descricao: 'Rápido e mais barato, ainda muito bom no atendimento.' },
	'claude-haiku-5-5': { nome: 'Claude Haiku 5.5', descricao: 'O mais barato, para muito volume de dúvidas simples.' },
} as const;
export type ModeloDaIa = keyof typeof MODELOS;
export const MODELO_PADRAO: ModeloDaIa = 'claude-opus-5-5';
const ehModelo = (m: unknown): m is ModeloDaIa => typeof m === 'string' && Object.hasOwn(MODELOS, m);

/** Os modelos em que a API troca sozinha para um reserva quando recusa um pedido. */
const COM_RESERVA: ReadonlySet<ModeloDaIa> = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);
const BETA_RESERVA = 'server-side-fallback-2026-07-01';

/** Pedidos à IA ao mesmo tempo (o resto espera a vez). */
const AO_MESMO_TEMPO = 2;
/** Pedidos esperando a vez; mais que isso, recuso (a fila não cresce sem fim). */
const MAX_NA_FILA = 40;

// ---------- Chave e modelo ----------

const MODULO = 'ia-chave';
interface ConfigDaChave {
	chave: string | null;
	modelo: ModeloDaIa;
}

const chaveDoEnv = () => process.env.ANTHROPIC_API_KEY?.trim() ?? '';
const salva = () => verModulo<ConfigDaChave>(GLOBAL, MODULO);
const chaveDoPainel = () => salva()?.chave?.trim() ?? '';
/** A do .env (ou das variáveis da hospedagem) vale mais que a do painel. */
export const chaveDaIa = () => chaveDoEnv() || chaveDoPainel();
export const iaConfigurada = () => chaveDaIa().length > 0;
export const origemDaChaveDaIa = (): 'env' | 'painel' | null => (chaveDoEnv() ? 'env' : chaveDoPainel() ? 'painel' : null);

export function modeloDaIa(): ModeloDaIa {
	const m = salva()?.modelo;
	return ehModelo(m) ? m : MODELO_PADRAO;
}
export const nomeDoModelo = (m: ModeloDaIa = modeloDaIa()) => MODELOS[m].nome;

export function escolherModelo(modelo: string): boolean {
	if (!ehModelo(modelo)) return false;
	salvarModulo(GLOBAL, MODULO, { chave: chaveDoPainel() || null, modelo } satisfies ConfigDaChave);
	return true;
}

// ---------- O SDK (carregado só quando precisa) ----------

type ModuloDoSdk = typeof import('@anthropic-ai/sdk');
let sdk: ModuloDoSdk | undefined;
/** Só para os testes: no lugar da internet, quem responde os pedidos do SDK. */
let fetchDeTeste: typeof fetch | undefined;

async function novoCliente(chave: string, opcoes: { maxRetries: number; timeout: number }): Promise<Anthropic> {
	sdk ??= await import('@anthropic-ai/sdk');
	return new sdk.default({ apiKey: chave, ...opcoes, ...(fetchDeTeste ? { fetch: fetchDeTeste } : {}) });
}

/** Confere a chave (pergunta à Anthropic pelo modelo escolhido) e, se funcionar, guarda. */
export async function conectarIa(chave: string): Promise<void> {
	try {
		const c = await novoCliente(chave, { maxRetries: 1, timeout: 20_000 });
		await c.models.retrieve(modeloDaIa());
	} catch (e) {
		throw traduzirErro(e);
	}
	salvarModulo(GLOBAL, MODULO, { chave, modelo: modeloDaIa() } satisfies ConfigDaChave);
	cliente = undefined;
}

/** Apaga a chave guardada pelo painel (a do .env continua valendo). */
export function desconectarIa() {
	salvarModulo(GLOBAL, MODULO, { chave: null, modelo: modeloDaIa() } satisfies ConfigDaChave);
	cliente = undefined;
}

/** O que fazer quando a IA ainda não tem chave. */
export const comoConectarAIa = () =>
	'A IA ainda não tem chave: o dono do bot conecta em **/painel → Tickets → IA → Chave da IA**, com uma chave da API da Anthropic (ou coloca em ANTHROPIC_API_KEY no .env).';

// ---------- Erros ----------

export type TipoDeErroDaIa = 'sem_chave' | 'chave' | 'limite' | 'pedido' | 'fora' | 'recusou' | 'resposta' | 'ocupada';

export class ErroDaIa extends Error {
	constructor(
		mensagem: string,
		readonly tipo: TipoDeErroDaIa,
	) {
		super(mensagem);
	}
}

/** Os erros do SDK, em português (sem a chave nem o corpo do pedido). */
export function traduzirErro(e: unknown): ErroDaIa {
	if (e instanceof ErroDaIa) return e;
	// Sem o SDK carregado, o erro não veio dele
	const Anthropic = sdk?.default;
	if (!Anthropic) return new ErroDaIa(e instanceof Error ? e.message : String(e), 'fora');
	if (e instanceof Anthropic.AuthenticationError) return new ErroDaIa('a Anthropic recusou a chave da IA', 'chave');
	if (e instanceof Anthropic.PermissionDeniedError) return new ErroDaIa('a chave da IA não tem acesso a esse modelo', 'chave');
	if (e instanceof Anthropic.NotFoundError) return new ErroDaIa('esse modelo não está disponível para a chave da IA', 'chave');
	if (e instanceof Anthropic.RateLimitError) return new ErroDaIa('a Anthropic pediu para esperar um pouco (muitos pedidos)', 'limite');
	if (e instanceof Anthropic.BadRequestError) return new ErroDaIa('a Anthropic recusou o pedido (confira o saldo da conta da API)', 'pedido');
	if (e instanceof Anthropic.APIConnectionError) return new ErroDaIa('não consegui falar com a Anthropic', 'fora');
	if (e instanceof Anthropic.APIError) return new ErroDaIa(`a Anthropic respondeu com o erro ${e.status ?? 'desconhecido'}`, 'fora');
	return new ErroDaIa(e instanceof Error ? e.message : String(e), 'fora');
}

// ---------- Pedidos ----------

let cliente: { chave: string; c: Anthropic } | undefined;

async function clienteDaIa(): Promise<Anthropic> {
	const chave = chaveDaIa();
	if (!chave) throw new ErroDaIa('a IA não tem chave', 'sem_chave');
	if (cliente?.chave !== chave) cliente = { chave, c: await novoCliente(chave, { maxRetries: 2, timeout: 90_000 }) };
	return cliente.c;
}

let ativos = 0;
const fila: (() => void)[] = [];

/** Espera a vez (no máximo AO_MESMO_TEMPO pedidos ao mesmo tempo). */
async function naVez<T>(fazer: () => Promise<T>): Promise<T> {
	if (ativos >= AO_MESMO_TEMPO) {
		if (fila.length >= MAX_NA_FILA) throw new ErroDaIa('a IA está ocupada demais agora', 'ocupada');
		await new Promise<void>((r) => fila.push(r));
	}
	ativos++;
	try {
		return await fazer();
	} finally {
		ativos--;
		fila.shift()?.();
	}
}

/** Um pedaço das instruções. `guardar` marca até onde a Anthropic guarda o começo (fica mais barato repetir). */
export interface ParteDoSistema {
	texto: string;
	guardar?: boolean;
}

export type Imagem = { url: string };
export interface FalaParaIa {
	papel: 'user' | 'assistant';
	texto: string;
	imagens?: Imagem[];
}

export interface PedidoDaIa {
	sistema: ParteDoSistema[];
	falas: FalaParaIa[];
	/** O formato da resposta (JSON Schema); sem ele, a resposta é texto. */
	formato?: Record<string, unknown>;
	esforco?: 'low' | 'medium' | 'high';
	maxTokens?: number;
}

export interface RespostaDaIa {
	texto: string;
	modelo: string;
}

/** Monta e faz o pedido. O texto vem pronto (sem o raciocínio). */
export async function perguntarAIa(p: PedidoDaIa): Promise<RespostaDaIa> {
	let c: Anthropic;
	try {
		c = await clienteDaIa();
	} catch (e) {
		throw traduzirErro(e);
	}
	const modelo = modeloDaIa();
	const system: Anthropic.Beta.BetaTextBlockParam[] = p.sistema
		.filter((s) => s.texto.trim())
		.map((s) => ({ type: 'text', text: s.texto, ...(s.guardar ? { cache_control: { type: 'ephemeral', ttl: '1h' } } : {}) }));
	const messages: Anthropic.Beta.BetaMessageParam[] = juntarFalas(p.falas).map((f) => ({
		role: f.papel,
		content: [
			...(f.imagens ?? []).map((img): Anthropic.Beta.BetaImageBlockParam => ({ type: 'image', source: { type: 'url', url: img.url } })),
			{ type: 'text', text: f.texto || '(sem texto)' },
		],
	}));
	if (!messages.length || messages[0].role !== 'user') messages.unshift({ role: 'user', content: '(o cliente ainda não escreveu nada)' });
	const resposta = await naVez(async () => {
		try {
			return await c.beta.messages.create({
				model: modelo,
				max_tokens: p.maxTokens ?? 4000,
				system,
				messages,
				output_config: { effort: p.esforco ?? 'low', ...(p.formato ? { format: { type: 'json_schema', schema: p.formato } } : {}) },
				...(COM_RESERVA.has(modelo) ? { betas: [BETA_RESERVA], fallbacks: 'default' as const } : {}),
			});
		} catch (e) {
			throw traduzirErro(e);
		}
	});
	if (resposta.stop_reason === 'refusal') throw new ErroDaIa('a IA não quis responder esse pedido', 'recusou');
	if (resposta.stop_reason === 'max_tokens') throw new ErroDaIa('a resposta da IA ficou grande demais', 'resposta');
	const texto = resposta.content
		.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
		.map((b) => b.text)
		.join('')
		.trim();
	if (!texto) throw new ErroDaIa('a IA respondeu vazio', 'resposta');
	return { texto, modelo: resposta.model };
}

/** Pede uma resposta no formato JSON do schema e devolve o objeto (quem chama confere os campos). */
export async function perguntarJson<T>(p: PedidoDaIa & { formato: Record<string, unknown> }): Promise<T> {
	const { texto } = await perguntarAIa(p);
	try {
		return JSON.parse(texto) as T;
	} catch {
		throw new ErroDaIa('a resposta da IA veio num formato errado', 'resposta');
	}
}

/** Falas seguidas da mesma pessoa viram uma só (a API pede que se alternem). */
function juntarFalas(falas: FalaParaIa[]): FalaParaIa[] {
	const juntas: FalaParaIa[] = [];
	for (const f of falas) {
		const ultima = juntas.at(-1);
		if (ultima?.papel === f.papel) {
			ultima.texto = `${ultima.texto}\n${f.texto}`.trim();
			ultima.imagens = [...(ultima.imagens ?? []), ...(f.imagens ?? [])];
		} else juntas.push({ papel: f.papel, texto: f.texto, imagens: f.imagens ? [...f.imagens] : undefined });
	}
	// No máximo 4 imagens no pedido inteiro (as mais recentes)
	let restam = 4;
	for (let k = juntas.length - 1; k >= 0; k--) {
		const imgs = juntas[k].imagens ?? [];
		juntas[k].imagens = imgs.slice(Math.max(0, imgs.length - restam));
		restam -= juntas[k].imagens!.length;
	}
	return juntas;
}

/** Só para os testes: zera o cliente guardado e a fila e troca quem responde os pedidos do SDK. */
export function _reiniciarIa(f?: typeof fetch) {
	cliente = undefined;
	ativos = 0;
	fila.length = 0;
	fetchDeTeste = f;
}

/** Só para os testes: o SDK já foi carregado? */
export const _sdkCarregado = () => sdk !== undefined;
