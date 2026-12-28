import type { Guild } from 'discord.js';
import { ErroDoSite, buscarFicha } from '../clientes/api';
import { integracaoAqui } from '../clientes/dados';
import { ErroDosPedidos } from '../pedidos/api';
import { chamarRota, escrita, faltaDoSite, objeto, pessoaDe } from '../pedidos/site';
import { FUSO_BRASILIA } from '../util/tempo';

/**
 * Os números oficiais de um cliente. Quem sabe tudo, inclusive as posições nos rankings, é a rota `clientes/perfil` do
 * serviço de pedidos (docs/niveis-de-cliente-site.md). Enquanto o site não tem essa rota, somo as compras aprovadas que a
 * API de clientes mostra. Nada vem do que a pessoa escreve.
 */

export interface Numeros {
	nome: string | null;
	moeda: string;
	total: number;
	compras: number;
	maior: number | null;
	/** null = sem posição, ou o site não informou. */
	rank: number | null;
	rankMes: number | null;
	totalMes: number;
	origem: 'site' | 'pedidos';
}

/** O mês de Brasília: "2026-12". */
export const mesDe = (em: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: FUSO_BRASILIA, year: 'numeric', month: '2-digit' }).format(em);

const SEM_ROTA = 10 * 60_000;
const estado = { semRotaAte: 0 };
/** Pergunta à rota do site na próxima vez, mesmo que ela não existisse há pouco. */
export const esquecerQueNaoTinhaRota = () => void (estado.semRotaAte = 0);

const temServico = (guildId: string) => !faltaDoSite(guildId).length;
/** O que falta para eu consultar os clientes daqui (null = nada). */
export const faltaParaConsultar = (guildId: string): string | null =>
	temServico(guildId) || integracaoAqui(guildId) ? null : 'conectar o site, em **Configurações → Rei dos Nitros** ou em **Pedidos do site**';
/** Uma frase para o painel: de onde os números vêm agora. */
export function deOndeVem(guildId: string): string {
	if (temServico(guildId) && Date.now() >= estado.semRotaAte) return 'números oficiais, com a posição nos rankings';
	return integracaoAqui(guildId) ? 'soma das compras aprovadas de cada cliente. O site ainda não manda a posição nos rankings, então ela é entre os clientes com Discord vinculado' : 'o site ainda não manda os números dos clientes, e a API de clientes está desligada';
}

/** R$ 1 bilhão: passou disso, é engano. */
const MAX_VALOR = 100_000_000_000;
const naoEntendi = () => new ErroDosPedidos('o site mandou os números do cliente de um jeito que não entendi', 'resposta');
const vazio = (v: unknown) => v === null || v === undefined;
function inteiro(v: unknown, minimo = 0): number {
	if (!Number.isInteger(v) || (v as number) < minimo || (v as number) > MAX_VALOR) throw naoEntendi();
	return v as number;
}

async function doServico(pessoa: string): Promise<Numeros | null> {
	const r = objeto(await chamarRota('GET', 'clientes/perfil', { discord_id: pessoa }, { respostaAssinada: true }));
	if (r.perfil === null) return null;
	const p = objeto(r.perfil);
	const dono = pessoaDe(p.discord_id);
	if (!dono || (!vazio(p.moeda) && !/^[A-Z]{3}$/.test(String(p.moeda)))) throw naoEntendi();
	// Os números de outra pessoa nunca valem para esta
	if (dono !== pessoa) throw new ErroDosPedidos('o site respondeu com os números de outro cliente, e não usei nada deles', 'resposta');
	return {
		nome: escrita(80, p.nome),
		moeda: vazio(p.moeda) ? 'BRL' : String(p.moeda),
		total: inteiro(p.total_gasto_centavos),
		compras: inteiro(p.compras_total),
		maior: vazio(p.maior_compra_centavos) ? null : inteiro(p.maior_compra_centavos),
		rank: vazio(p.posicao_geral) ? null : inteiro(p.posicao_geral, 1),
		rankMes: vazio(p.posicao_mensal) ? null : inteiro(p.posicao_mensal, 1),
		totalMes: inteiro(p.total_mes_centavos),
		origem: 'site',
	};
}

async function dosPedidos(guild: Guild, pessoa: string): Promise<Numeros | null> {
	const f = await buscarFicha(guild, pessoa, { fresco: true });
	if (!f.cliente) return null;
	// Um pedido a menos na conta daria o nível errado
	if (f.cortada) throw new ErroDoSite('o site não mandou todos os pedidos deste cliente, e não somei pela metade', 'resposta');
	// Reembolsado, cancelado e de graça não contam
	const pagos = f.pedidos.filter((p) => p.pagamento === 'paid' && p.total > 0);
	const soma = (l: typeof pagos) => l.reduce((n, p) => n + p.total, 0);
	const mes = mesDe(Date.now());
	return {
		nome: f.cliente.nome,
		moeda: 'BRL',
		total: soma(pagos),
		compras: pagos.length,
		maior: pagos.length ? Math.max(...pagos.map((p) => p.total)) : null,
		rank: null,
		rankMes: null,
		totalMes: soma(pagos.filter((p) => mesDe(p.criadoEm) === mes)),
		origem: 'pedidos',
	};
}

/** Os números de agora. null = este Discord não está ligado a nenhuma conta do site. Lança se o site não respondeu. */
export async function consultarNumeros(guild: Guild, pessoa: string): Promise<Numeros | null> {
	if (temServico(guild.id) && Date.now() >= estado.semRotaAte) {
		try {
			return await doServico(pessoa);
		} catch (e) {
			// A rota existe, mas o site ainda não contou as compras antigas: somar por outro caminho daria dois totais
			if (e instanceof ErroDosPedidos && e.codigo === 'carga') throw new ErroDosPedidos('o site ainda está lendo as compras antigas. Tento de novo sozinho', 'carga', e.status);
			if (!(e instanceof ErroDosPedidos && (e.status === 404 || e.status === 405))) throw e;
			if (!estado.semRotaAte) console.log('💎 Níveis de clientes: o site ainda não tem a rota dos números. Somo as compras aprovadas de cada cliente.');
			estado.semRotaAte = Date.now() + SEM_ROTA;
		}
	}
	if (!integracaoAqui(guild.id)) throw new ErroDoSite('o site ainda não manda os números dos clientes, e a API de clientes está desligada', 'config');
	return dosPedidos(guild, pessoa);
}
