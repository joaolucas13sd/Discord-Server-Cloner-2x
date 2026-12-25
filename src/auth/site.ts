import { createHmac, randomBytes } from 'node:crypto';
import { ErroDaFila, conexaoDoSite, pedirAoSite } from '../site/fila';
import { lerAplicativo } from './dados';

/**
 * O lado de fora do Auth: as páginas do login ficam no mesmo Worker da Cloudflare que já recebe as encomendas
 * (tools/worker-pedidos), porque a hospedagem do bot não recebe visitas. Ele confere e guarda o retorno por alguns
 * minutos; o bot busca, termina o login com o Discord e responde o que a página mostra.
 */

const ROTA_DE_RETORNO = '/auth/retorno';

/** O endereço que vai no portal do Discord (null = o site não está conectado). */
export function enderecoDeRetorno(): string | null {
	const proprio = lerAplicativo().retorno;
	if (proprio) return proprio;
	const c = conexaoDoSite();
	return c && new URL(ROTA_DE_RETORNO, c.url).href;
}
/** Um endereço próprio da loja, apontado para o mesmo Worker (null = não serve). */
export function lerRetorno(digitado: string): string | null {
	try {
		const u = new URL(/^https?:\/\//i.test(digitado.trim()) ? digitado.trim() : `https://${digitado.trim()}`);
		// Um domínio de verdade: o do Worker nunca é um IP
		const dominio = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(u.hostname);
		return u.protocol === 'https:' && !u.username && !u.password && !u.port && dominio && !u.search && !u.hash && ['/', ROTA_DE_RETORNO].includes(u.pathname) ? u.origin + ROTA_DE_RETORNO : null;
	} catch {
		return null;
	}
}
/** A página que os clientes abrem se o servidor principal sair do ar. */
export const paginaDeContingencia = (): string | null => {
	const r = enderecoDeRetorno();
	return r && new URL('/auth/contingencia', r).href;
};

/**
 * O endereço único de um login (o "state" do OAuth2): um número sorteado, até quando vale e a assinatura. O Worker
 * confere os três antes de guardar qualquer coisa, e o bot só aceita um que ele mesmo abriu. null = site não conectado.
 */
export function novoEstado(ate: number): { id: string; estado: string } | null {
	const c = conexaoDoSite();
	if (!c) return null;
	const id = `v${randomBytes(16).toString('base64url')}`;
	const corpo = `${id}.${Math.floor(ate / 1000).toString(36)}`;
	const chave = createHmac('sha256', c.segredo).update('auth:state').digest();
	return { id, estado: `${corpo}.${createHmac('sha256', chave).update(corpo).digest().subarray(0, 16).toString('base64url')}` };
}

export interface Retorno {
	id: string;
	/** Começou na página de contingência, e não num botão do bot. */
	daPagina: boolean;
	dados: { codigo: string; verificador?: string } | { erro: 'negado' | 'outro' };
}
function lerRetornoDoSite(bruto: unknown): Retorno | null {
	const o = (bruto ?? {}) as { id?: unknown; dados?: Record<string, unknown> };
	if (typeof o.id !== 'string' || !/^[vc][\w-]{22}$/.test(o.id) || !o.dados || typeof o.dados !== 'object') return null;
	const { codigo, verificador, erro } = o.dados;
	const daPagina = o.id[0] === 'c';
	if (typeof codigo === 'string' && /^[\w-]{10,200}$/.test(codigo)) return { id: o.id, daPagina, dados: { codigo, ...(typeof verificador === 'string' && /^[\w-]{43,128}$/.test(verificador) ? { verificador } : {}) } };
	return { id: o.id, daPagina, dados: { erro: erro === 'negado' ? 'negado' : 'outro' } };
}

/** Quem já voltou do Discord e espera uma resposta. */
export async function buscarRetornos(): Promise<Retorno[]> {
	const { itens } = await pedirAoSite('/v1/bot/auth');
	return Array.isArray(itens) ? itens.map(lerRetornoDoSite).filter((r) => r !== null) : [];
}

export interface RespostaDaPagina {
	certo: boolean;
	titulo: string;
	/** Texto puro: a página não entende Markdown. */
	texto: string;
	link?: string | null;
	rotulo?: string;
}
/** O que a página aberta no navegador mostra. O código do login é apagado do Worker aqui. */
export const responderPagina = (id: string, r: RespostaDaPagina) => pedirAoSite('/v1/bot/auth/resultado', { id, ...r });

export interface PaginaDoSite {
	nome: string;
	/** null = ninguém entra por ela agora. */
	contingencia: { client_id: string; titulo: string; texto: string } | null;
}
let contingenciaAgora: () => PaginaDoSite['contingencia'] = () => null;
/** Quem decide se a página de contingência está no ar (a migração). */
export const contingenciaPor = (f: typeof contingenciaAgora) => void (contingenciaAgora = f);
/** Manda ao Worker o que as páginas dele mostram agora. */
export const atualizarPagina = (nome: string) => pedirAoSite('/v1/bot/auth/pagina', { nome: nome.slice(0, 60), contingencia: contingenciaAgora(), retorno: enderecoDeRetorno() } satisfies PaginaDoSite & { retorno: string | null });

/** O que falta no Worker publicado e não se resolve sozinho (null = nada, ou ainda não conferi). */
let faltaNoWorker: string | null = null;
export const problemaFixoDoWorker = () => faltaNoWorker;
/** O Worker publicado já sabe fazer o login? (null = sim) */
export async function problemaDoWorker(): Promise<string | null> {
	if (!conexaoDoSite()) return 'o site ainda não está conectado';
	try {
		const s = await pedirAoSite('/v1/saude');
		faltaNoWorker =
			s.auth === true
				? null
				: typeof s.versao === 'number' && s.versao >= 4
					? 'falta o banco D1 ou o SEGREDO_BOT no Worker'
					: 'o Worker publicado na Cloudflare ainda é o antigo: cole o worker.js novo (tools/worker-pedidos)';
		return faltaNoWorker;
	} catch (e) {
		// Fora do ar agora não quer dizer que falta algo nele
		if (e instanceof ErroDaFila) return e.message;
		throw e;
	}
}
export const _esquecerWorker = () => void (faltaNoWorker = null);
