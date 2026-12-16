import { GLOBAL, salvarModulo, verModulo } from '../armazenamento';
import * as claude from './claude';
import { ErroDaIa, type PedidoDaIa, type RespostaDaIa } from './comum';
import * as groq from './groq';

export { ErroDaIa, type FalaParaIa, type Imagem, type ParteDoSistema, type PedidoDaIa, type RespostaDaIa, type TipoDeErroDaIa } from './comum';

/**
 * Qual IA atende: o Claude (pago, o melhor, vê imagens) ou o Groq (grátis, com limite por dia; vê
 * imagens com o Qwen, quando a chave tem ele).
 * O dono do bot escolhe em /painel → Tickets → IA → Chave da IA. Vale a escolhida, se tiver chave;
 * senão, a outra (se tiver). Tudo o que usa a IA passa por aqui.
 */

export type ProvedorDaIa = 'claude' | 'groq';
export const PROVEDORES_DA_IA = ['claude', 'groq'] as const satisfies readonly ProvedorDaIa[];

export const PROVEDORES: Record<ProvedorDaIa, { nome: string; rotulo: string; descricao: string; env: string }> = {
	claude: { nome: 'Claude', rotulo: 'Claude (pago)', descricao: 'Da Anthropic. Pago por uso: o melhor atendimento e vê imagens.', env: 'ANTHROPIC_API_KEY' },
	groq: { nome: 'Groq', rotulo: 'Groq (grátis)', descricao: 'Grátis, com limite de pedidos por dia. Vê imagens com o Qwen.', env: 'GROQ_API_KEY' },
};

const MODULO = 'ia-provedor';
const escolhido = (): ProvedorDaIa => (verModulo<{ provedor?: unknown }>(GLOBAL, MODULO)?.provedor === 'groq' ? 'groq' : 'claude');

export const temChave = (p: ProvedorDaIa) => (p === 'claude' ? claude.iaConfigurada() : groq.groqConfigurado());
export const origemDaChave = (p: ProvedorDaIa): 'env' | 'painel' | null => (p === 'claude' ? claude.origemDaChaveDaIa() : groq.origemDaChaveDoGroq());
export const outroProvedor = (p: ProvedorDaIa): ProvedorDaIa => (p === 'claude' ? 'groq' : 'claude');

/** A IA que atende agora: a escolhida, se tiver chave; senão a outra, se tiver. */
export function provedorDaIa(): ProvedorDaIa {
	const p = escolhido();
	return temChave(p) || !temChave(outroProvedor(p)) ? p : outroProvedor(p);
}

/** Se a IA de agora vê imagens (o Claude vê; o Groq, com um modelo que vê imagens na chave). */
export const iaVeImagens = () => provedorDaIa() === 'claude' || groq.groqVeImagens();
/** Um pedido com imagem que deu erro vale a pena de novo sem as imagens? (o Groq já tenta sem elas sozinho) */
export const refazerSemImagens = () => provedorDaIa() === 'claude';

export function usarProvedor(p: ProvedorDaIa) {
	salvarModulo(GLOBAL, MODULO, { provedor: p });
}

/** A IA tem chave (de qualquer uma das duas)? */
export const iaConfigurada = () => temChave('claude') || temChave('groq');

/** Pela cara da chave: sk-ant-… é do Claude, gsk_… é do Groq. */
export function provedorDaChave(chave: string): ProvedorDaIa | null {
	if (/^sk-ant-/i.test(chave)) return 'claude';
	if (/^gsk_/i.test(chave)) return 'groq';
	return null;
}

/** Confere a chave na IA dela e passa a usar essa IA. */
export async function conectar(p: ProvedorDaIa, chave: string): Promise<void> {
	if (p === 'claude') await claude.conectarIa(chave);
	else await groq.conectarGroq(chave);
	usarProvedor(p);
}

/** Apaga a chave guardada pelo painel dessa IA (a do .env continua valendo). */
export function desconectar(p: ProvedorDaIa) {
	if (p === 'claude') claude.desconectarIa();
	else groq.desconectarGroq();
}

/** O modelo em uso, sem o nome da IA ("Claude Opus 5.5", "GPT-OSS 120B"). */
export const nomeCurtoDoModelo = () => (provedorDaIa() === 'groq' ? groq.nomeDoModeloDoGroq(groq.modeloDoGroq()) : claude.nomeDoModelo());
/** O modelo em uso, com o nome da IA quando não está no nome do modelo ("Groq · GPT-OSS 120B"). */
export const nomeDoModelo = () => (provedorDaIa() === 'groq' ? `Groq · ${nomeCurtoDoModelo()}` : claude.nomeDoModelo());

/** Troca o modelo da IA em uso; false se ele não é da lista dela. */
export const escolherModelo = (modelo: string) => (provedorDaIa() === 'groq' ? groq.escolherModeloDoGroq(modelo) : claude.escolherModelo(modelo));

export function perguntarAIa(p: PedidoDaIa): Promise<RespostaDaIa> {
	return provedorDaIa() === 'groq' ? groq.perguntarAoGroq(p) : claude.perguntarAIa(p);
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

/** Qualquer erro em ErroDaIa, em português (os do Groq já vêm assim). */
export const traduzirErro = (e: unknown): ErroDaIa => claude.traduzirErro(e);
