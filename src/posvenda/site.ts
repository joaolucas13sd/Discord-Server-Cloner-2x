import { chamarAssinado, ErroDosPedidos } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui } from '../pedidos/dados';
import { emPartes } from '../util/texto';
import { mudarFila, verFila } from './dados';

/**
 * O que o site e o bot contam um ao outro sobre o depois da compra, pela conexão dos Pedidos do site (mesma URL, mesmo
 * segredo, pedidos assinados). São duas rotas, descritas em docs/entregas-e-feedback.md. Enquanto o site nunca respondeu
 * a elas, o bot trabalha só com a loja da Ereemby e com o aviso de avaliação, e guarda os resultados para contar depois.
 * Depois da primeira resposta é o contrário: sem saber o que o site diz de um pedido, nada é enviado.
 */

const ROTAS = { pedidos: 'posvenda/pedidos', resultado: 'posvenda/resultado' } as const;
const SEM_A_ROTA = 10 * 60_000;
const POR_VEZ = 50;
const GUARDAR = 30 * 86_400_000;

/** O que o site sabe de um pedido (o que ele não disse fica undefined). */
export interface NoSite {
	/** O Discord ligado à conta que comprou; null = o site diz que não tem. */
	discordId?: string | null;
	/** A entrega está liberada? */
	liberado?: boolean;
	avaliado?: boolean;
}

export type SituacaoDoSite = 'sem_conexao' | 'sem_rota' | 'ok' | 'falha';
let semRotaAte = 0;
let ultima: { em: number; motivo: string | null } | null = null;
export const temConexao = (guildId: string) => recebeAqui(guildId);
export function situacaoDoSite(guildId: string): SituacaoDoSite {
	if (!temConexao(guildId)) return 'sem_conexao';
	if (semRotaAte > Date.now()) return 'sem_rota';
	return ultima?.motivo ? 'falha' : verFila().siteResponde ? 'ok' : 'sem_rota';
}
export function esquecerSite() {
	semRotaAte = 0;
	ultima = null;
}

async function pedir(guildId: string, rota: string, corpo: unknown): Promise<unknown> {
	const c = recebeAqui(guildId) ? conexaoDosPedidos() : null;
	if (!c || semRotaAte > Date.now()) return null;
	try {
		const r = await chamarAssinado(c, rota, corpo);
		ultima = { em: Date.now(), motivo: null };
		if (!verFila().siteResponde) mudarFila((d) => void (d.siteResponde = true));
		return r ?? {};
	} catch (e) {
		if (e instanceof ErroDosPedidos && !verFila().siteResponde) {
			semRotaAte = Date.now() + SEM_A_ROTA;
			ultima = null;
			return null;
		}
		ultima = { em: Date.now(), motivo: e instanceof ErroDosPedidos ? e.message : 'erro inesperado ao falar com o site' };
		throw e;
	}
}

const ID_DO_DISCORD = /^\d{17,20}$/;

/** O que o site sabe destes pedidos. Vazio = ele ainda não tem a rota. Lança quando não respondeu. */
export async function perguntarAoSite(guildId: string, ids: readonly string[]): Promise<Map<string, NoSite>> {
	const sei = new Map<string, NoSite>();
	for (const parte of emPartes(ids, POR_VEZ)) {
		const r = (await pedir(guildId, ROTAS.pedidos, { pedidos: parte })) as { pedidos?: unknown } | null;
		if (!r) return sei;
		if (!Array.isArray(r.pedidos)) throw new ErroDosPedidos('o site respondeu os pedidos num formato que não entendi', 'resposta');
		for (const x of r.pedidos as Record<string, unknown>[]) {
			// Só o que perguntei: uma resposta com outro pedido não muda nada
			if (!x || typeof x.id !== 'string' || !parte.includes(x.id)) continue;
			sei.set(x.id, {
				...(x.discord_id === null ? { discordId: null } : typeof x.discord_id === 'string' && ID_DO_DISCORD.test(x.discord_id) ? { discordId: x.discord_id } : {}),
				...(typeof x.liberado === 'boolean' ? { liberado: x.liberado } : {}),
				...(typeof x.avaliado === 'boolean' ? { avaliado: x.avaliado } : {}),
			});
		}
	}
	return sei;
}

/** Conta ao site o que aconteceu. O que ele não recebeu fica para a próxima rodada. */
export async function mandarResultados(guildId: string): Promise<void> {
	const agora = Date.now();
	if (verFila().resultados.some((r) => agora - r.em > GUARDAR)) mudarFila((d) => void (d.resultados = d.resultados.filter((r) => agora - r.em <= GUARDAR)));
	for (const parte of emPartes(verFila().resultados, POR_VEZ)) {
		const r = await pedir(guildId, ROTAS.resultado, { resultados: parte.map((x) => ({ ...x, em: new Date(x.em).toISOString() })) });
		if (!r) return;
		mudarFila((d) => {
			// Se o mesmo resultado mudou nesse meio tempo, a versão nova ainda vai
			d.resultados = d.resultados.filter((x) => !parte.some((y) => y.id === x.id && y.em === x.em && y.status === x.status));
		});
	}
}
