import { lerJsonAte } from '../../util/baixar';
/** O que o Gmail, o Outlook e o link do fornecedor têm em comum: o que o bot pede a cada um e como os erros são contados. */

export type ProvedorId = 'google' | 'microsoft' | 'site';

/** O aplicativo que o dono do bot registrou no provedor (nunca uma senha de e-mail). */
export interface Aplicativo {
	clientId: string;
	segredo: string | null;
}

export interface Tokens {
	acesso: string;
	/** Quando o acesso vence (ms). */
	venceEm: number;
	/** A autorização que dura: volta em toda conexão e, no Outlook, em toda renovação. */
	renovacao: string | null;
}

export interface MensagemListada {
	id: string;
	/** Quem mandou e quando (o Gmail só conta na leitura, mas já filtra pelo remetente). */
	de: string | null;
}

export interface MensagemLida {
	id: string;
	de: string;
	/** Para quais endereços ela foi (veja destinosDe). */
	para: string[];
	assunto: string;
	recebidaEm: number;
	/** O texto puro e o HTML já virado texto (o que houver). */
	corpos: string[];
	/** O que o provedor conferiu ao receber (SPF, DKIM e DMARC); null se não veio. */
	autenticacao: string | null;
}

export interface Provedor {
	id: ProvedorId;
	nome: string;
	/** Mensagens recebidas desde `desde`, só destes domínios (o Outlook lista e o monitor filtra). */
	listar(acesso: string, desde: number, dominios: readonly string[]): Promise<MensagemListada[]>;
	ler(acesso: string, id: string): Promise<MensagemLida | null>;
	renovar(app: Aplicativo, renovacao: string): Promise<Tokens>;
	/** Desfaz a autorização no provedor, quando ele deixa. */
	revogar?(renovacao: string): Promise<void>;
	/** Não usa aplicativo nem token: o que está guardado (o link) já é o acesso. */
	semAplicativo?: boolean;
	/** Não conta quem conferiu a assinatura da mensagem (Authentication-Results). */
	semConferencia?: boolean;
	/** Quantas vezes mais devagar que as outras eu leio, quando ninguém está esperando. */
	ritmo?: number;
}

/**
 * - `reconectar`: a autorização acabou (o dono da caixa tirou, trocou a senha, venceu);
 * - `aplicativo`: o registro no Google ou na Microsoft está errado ou incompleto;
 * - `limite`: pedidos demais; `rede`: fora do ar ou sem resposta.
 */
export type TipoDoErro = 'reconectar' | 'aplicativo' | 'limite' | 'rede' | 'outro';

export class ErroDoEmail extends Error {
	constructor(
		mensagem: string,
		readonly tipo: TipoDoErro,
		/** Quantos milissegundos esperar, quando o provedor diz. */
		readonly esperar = 0,
		readonly status = 0,
	) {
		super(mensagem);
	}
}

const TEMPO_LIMITE = 15_000;

export interface RespostaCrua {
	status: number;
	corpo: Record<string, unknown>;
	esperar: number;
}

/** Um pedido ao provedor. As respostas nunca vão para o log: podem ter tokens ou mensagens. */
/** Uma mensagem com anexos enormes não pode encher a memória do bot (os códigos vêm em e-mails pequenos). */
const MAX_RESPOSTA = 8 * 1024 * 1024;

export async function pedirCru(url: string, init: RequestInit = {}): Promise<RespostaCrua> {
	let r: Response;
	try {
		r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TEMPO_LIMITE) });
		const corpo = await lerJsonAte(r, MAX_RESPOSTA);
		const depois = r.headers.get('retry-after') ?? '';
		const esperar = /^\d+$/.test(depois) ? Number(depois) * 1000 : Math.max(0, Date.parse(depois) - Date.now()) || 0;
		return { status: r.status, corpo: corpo && typeof corpo === 'object' ? (corpo as Record<string, unknown>) : {}, esperar: Math.min(esperar, 3_600_000) };
	} catch (e) {
		throw new ErroDoEmail(e instanceof Error && e.name === 'TimeoutError' ? 'o provedor demorou demais para responder' : 'não consegui falar com o provedor', 'rede');
	}
}

export const formulario = (campos: Record<string, string>): RequestInit => ({
	method: 'POST',
	headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
	body: new URLSearchParams(campos).toString(),
});

export const textoDe = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** A resposta de um pedido de token (conectar ou renovar). */
export function lerTokens(r: RespostaCrua, provedor: string): Tokens {
	const erro = textoDe(r.corpo.error);
	if (r.status >= 500) throw new ErroDoEmail(`${provedor} está fora do ar (erro ${r.status})`, 'rede', r.esperar, r.status);
	if (r.status === 429) throw new ErroDoEmail(`${provedor} pediu para esperar`, 'limite', r.esperar, r.status);
	if (erro === 'invalid_grant' || erro === 'interaction_required' || erro === 'consent_required') throw new ErroDoEmail('a autorização da caixa não vale mais', 'reconectar', 0, r.status);
	if (erro) throw new ErroDoEmail(`${provedor} recusou o aplicativo (${erro.replace(/[^\w-]/g, '').slice(0, 40)})`, 'aplicativo', 0, r.status);
	const acesso = textoDe(r.corpo.access_token);
	if (r.status !== 200 || !acesso) throw new ErroDoEmail(`${provedor} respondeu com o erro ${r.status}`, 'outro', 0, r.status);
	const dura = typeof r.corpo.expires_in === 'number' ? r.corpo.expires_in : Number(r.corpo.expires_in) || 3000;
	return { acesso, venceEm: Date.now() + dura * 1000, renovacao: textoDe(r.corpo.refresh_token) };
}

/** Todos os endereços de um cabeçalho To, Cc, Delivered-To... */
export const enderecosDe = (campo: string): string[] => (campo.match(/[^\s@<>",;:()]+@[^\s@<>",;:()]+/g) ?? []).map((e) => e.toLowerCase());

const DA_ENTREGA = new Set(['delivered-to', 'x-forwarded-to', 'x-original-to', 'x-forwarded-for', 'envelope-to', 'x-envelope-to']);

/**
 * Para quem o serviço escreveu. Vale o To (e o Cc): a caixa que recebe um encaminhamento aparece nos
 * cabeçalhos de entrega de todas as mensagens, e usá-la daria o código de uma conta para outra. Os de
 * entrega só entram quando a mensagem não diz para quem foi.
 */
export function destinosDe(cabecalhos: readonly { nome: string; valor: string }[], listados: readonly string[] = []): string[] {
	const de = (serve: (nome: string) => boolean) => cabecalhos.filter((h) => serve(h.nome)).flatMap((h) => enderecosDe(h.valor));
	const escritos = [...listados.map((e) => e.toLowerCase()), ...de((n) => n === 'to' || n === 'cc')];
	return [...new Set(escritos.length ? escritos : de((n) => DA_ENTREGA.has(n)))];
}
