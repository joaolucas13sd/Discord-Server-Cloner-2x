import { GLOBAL, lerModulo, mudarModulo } from '../armazenamento';
import { cifrar, decifrar } from '../util/cofre';

/**
 * Integração com a Rei dos Nitros: a conexão com a API de clientes do site (quem ligou o Discord à conta da loja).
 * Vale para o bot inteiro, mas um servidor só usa: os dados dos clientes não aparecem em nenhum outro. O que a API
 * responde fica só na memória (api.ts), nunca no disco.
 */

const MODULO = 'clientes_do_site';
const USO_DA_CHAVE = 'clientes_do_site:chave';

/** Sem resposta da API: usar o que já sabia e o e-mail da compra, ou ir direto para a equipe. */
export type SemApi = 'email' | 'equipe';
export const SEM_API: readonly SemApi[] = ['email', 'equipe'];

export const LIMITES = { cache: [1, 60], espera: [2, 20], tentativas: [1, 4] } as const;

interface DadosDaIntegracao {
	ativo: boolean;
	url: string | null;
	/** Cifrada (src/util/cofre.ts). */
	chave: string | null;
	/** A página do site em que o cliente liga o Discord. */
	paginaDeConexao: string | null;
	/** O servidor que consulta. */
	guildId: string | null;
	/** Minutos. */
	cache: number;
	/** Segundos. */
	espera: number;
	tentativas: number;
	semApi: SemApi;
}
const padrao = (): DadosDaIntegracao => ({ ativo: false, url: null, chave: null, paginaDeConexao: null, guildId: null, cache: 5, espera: 8, tentativas: 3, semApi: 'email' });
export const lerIntegracao = (): Readonly<DadosDaIntegracao> => lerModulo(GLOBAL, MODULO, padrao);
export const mudarIntegracao = (f: (d: DadosDaIntegracao) => void) => mudarModulo(GLOBAL, MODULO, padrao, f);

/**
 * Um endereço https sem usuário, busca nem âncora, e sem a barra do fim (null = não serve). O que vem a partir de /api
 * sai: as rotas já começam nele, e é comum colarem o endereço de retorno do login (.../api/auth/discord/callback).
 */
export function lerEndereco(digitado: string): string | null {
	try {
		const u = new URL(digitado.trim());
		if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || !u.hostname.includes('.')) return null;
		return `${u.origin}${u.pathname.replace(/\/api(\/.*)?$/i, '')}`.replace(/\/+$/, '');
	} catch {
		return null;
	}
}
/** A página de conexão pode ter busca e âncora: é só um link para o cliente abrir. */
export function lerPagina(digitado: string): string | null {
	try {
		const u = new URL(digitado.trim());
		return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') && u.href.length <= 500 ? u.href : null;
	} catch {
		return null;
	}
}

export interface ConexaoDoSite {
	url: string;
	chave: string;
}
const doEnv = (nome: string) => process.env[nome]?.trim() || null;

/** Quem conectou: o .env vale mais que o painel. `problema`: há algo escrito no .env que não serve. */
export function conexao(): (ConexaoDoSite & { origem: 'env' | 'painel' }) | null {
	const d = lerIntegracao();
	const urlDoEnv = doEnv('RDN_API_URL');
	const url = lerEndereco(urlDoEnv ?? d.url ?? '');
	const chaveDoEnv = doEnv('RDN_API_KEY');
	const chave = chaveDoEnv ?? decifrar(d.chave, USO_DA_CHAVE);
	return url && chave ? { url, chave, origem: chaveDoEnv ? 'env' : 'painel' } : null;
}
export const chaveNoEnv = () => !!doEnv('RDN_API_KEY');
export const urlNoEnv = () => !!doEnv('RDN_API_URL');

export function salvarConexao(c: { url: string; chave: string | null; pagina: string | null } | null, guildId: string) {
	mudarIntegracao((d) => {
		d.url = c?.url ?? null;
		// Sem chave nova, a guardada continua
		if (!c) d.chave = null;
		else if (c.chave) d.chave = cifrar(c.chave, USO_DA_CHAVE);
		d.paginaDeConexao = c?.pagina ?? null;
		if (!c) d.ativo = false;
		d.guildId = c ? guildId : null;
	});
}

/** Este servidor consulta os clientes do site agora? */
export function integracaoAqui(guildId: string): boolean {
	const d = lerIntegracao();
	return d.ativo && d.guildId === guildId && !!conexao();
}
