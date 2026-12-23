import type { Guild } from 'discord.js';
import { dadosDaLoja } from '../vendas/catalogo';
import { conexaoDoSite, pedirAoSite } from '../site/fila';

/** O que o bot pede ao banco da Lista de espera (tools/worker-pedidos). Nada do que vem de lá é usado sem conferir. */

type Bruto = Record<string, unknown>;
const texto = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const textoOuNada = (v: unknown, max?: number) => texto(v, max) || null;
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const instante = (v: unknown) => (typeof v === 'number' && v > 0 && v < 8e15 ? v : null);
const linhas = (v: unknown): Bruto[] => (Array.isArray(v) ? v.filter((x): x is Bruto => !!x && typeof x === 'object') : []);
const objeto = (v: unknown): Bruto => (v && typeof v === 'object' ? (v as Bruto) : {});
const DISCORD_ID = /^\d{17,20}$/;
const ID_DO_PEDIDO = /^[\w-]{8,64}$/;

export type Prioridade = 'alta' | 'media' | 'baixa';
export interface ItemDaEspera {
	id: string;
	nome: string;
	categoria: string | null;
	espera: number;
	total: number;
	enviadas: number;
	falhas: number;
	reposicoes: number;
	estoque: number | null;
	disponivel: boolean;
	ultimo: number | null;
	esgotadoEm: number | null;
	prioridade: Prioridade | null;
	motivo: string;
	tendencia: string;
	sentido: 'subindo' | 'caindo' | 'estavel' | null;
}
const lerItem = (b: Bruto): ItemDaEspera => {
	const p = objeto(b.prioridade);
	const t = objeto(b.tendencia);
	return {
		id: texto(b.id, 64),
		nome: texto(b.nome) || 'Produto',
		categoria: textoOuNada(b.categoria, 80),
		espera: numero(b.espera),
		total: numero(b.total),
		enviadas: numero(b.enviadas),
		falhas: numero(b.falhas),
		reposicoes: numero(b.reposicoes),
		estoque: typeof b.estoque === 'number' ? b.estoque : null,
		disponivel: b.disponivel === true,
		ultimo: instante(b.ultimo),
		esgotadoEm: instante(b.esgotado_em),
		prioridade: p.nivel === 'alta' || p.nivel === 'media' || p.nivel === 'baixa' ? p.nivel : null,
		motivo: texto(p.motivo),
		tendencia: texto(t.texto),
		sentido: t.sentido === 'subindo' || t.sentido === 'caindo' || t.sentido === 'estavel' ? t.sentido : null,
	};
};

export interface ReposicaoDoSite {
	em: number;
	nome: string;
	quantidade: number | null;
	interessados: number;
	enviadas: number;
	falhas: number;
}
const lerReposicao = (b: Bruto): ReposicaoDoSite => ({ em: numero(b.em), nome: texto(b.nome), quantidade: typeof b.quantidade === 'number' ? b.quantidade : null, interessados: numero(b.interessados), enviadas: numero(b.enviadas), falhas: numero(b.falhas) });

export interface ResumoDaEspera {
	em: number;
	esperando: number;
	pessoas: number;
	produtos: number;
	esgotados: number;
	enviadas: number;
	falhas: number;
	reposicoes: number;
	prioridades: Record<Prioridade, number>;
	ranking: ItemDaEspera[];
	eventos: ReposicaoDoSite[];
}
let resumo: ResumoDaEspera | null = null;
/** O último resumo buscado, para mostrar na hora. */
export const resumoGuardado = () => resumo;
export const esquecerResumo = () => void (resumo = null);

export async function buscarResumo(): Promise<ResumoDaEspera> {
	const r = await pedirAoSite('/v1/bot/restock/resumo');
	const t = objeto(r.totais);
	const p = objeto(t.prioridades);
	resumo = {
		em: Date.now(),
		esperando: numero(t.esperando),
		pessoas: numero(t.pessoas),
		produtos: numero(t.produtos),
		esgotados: numero(t.esgotados),
		enviadas: numero(t.enviadas),
		falhas: numero(t.falhas),
		reposicoes: numero(t.reposicoes),
		prioridades: { alta: numero(p.alta), media: numero(p.media), baixa: numero(p.baixa) },
		ranking: linhas(r.ranking).map(lerItem),
		eventos: linhas(r.eventos).map(lerReposicao),
	};
	return resumo;
}

export interface FichaDoItem {
	item: ItemDaEspera;
	eventos: ReposicaoDoSite[];
	interessados: { pessoa: string; em: number; falhou: string | null }[];
}
export async function buscarFicha(id: string, pagina: number): Promise<FichaDoItem> {
	const r = await pedirAoSite(`/v1/bot/restock/item?${new URLSearchParams({ id, pagina: String(pagina) })}`);
	return {
		item: lerItem(objeto(r.item)),
		eventos: linhas(r.eventos).map(lerReposicao),
		interessados: linhas(r.interessados).flatMap((x) => {
			const pessoa = texto(x.discord_id, 20);
			return DISCORD_ID.test(pessoa) ? [{ pessoa, em: numero(x.em), falhou: x.envio === 'falhou' ? texto(x.motivo) || 'motivo não informado' : null }] : [];
		}),
	};
}

export interface ItemDoEstoque {
	id: string;
	produto: string;
	nome: string;
	imagem: string | null;
	link: string;
	categoria: string | null;
	estoque: number | null;
	ativo: boolean;
	/** O estoque veio agora da loja, e não da cópia do catálogo. */
	exato: boolean;
}
/** Manda o estoque e recebe os produtos com alguém esperando. `manter`: o que está na loja, mas ficou para conferir depois. */
export async function mandarEstoque(itens: ItemDoEstoque[], vez = 0, fim = false, manter: string[] = []): Promise<string[]> {
	const r = await pedirAoSite('/v1/bot/restock/estoque', { itens, vez, fim, manter });
	if (typeof r.recusados === 'number' && r.recusados > 0) console.warn(`📦 Restock: o site não aceitou ${r.recusados} item(ns) do catálogo.`);
	return Array.isArray(r.vigiar) ? r.vigiar.filter((x): x is string => typeof x === 'string') : [];
}

/** Todos os que esperam por uma reposição (página por página). */
export async function buscarInteressados(evento: string): Promise<{ pedido: string; pessoa: string }[]> {
	const todos: { pedido: string; pessoa: string }[] = [];
	for (let depois = 0, n = 0; n < 200; n++) {
		const r = await pedirAoSite(`/v1/bot/restock/interessados?${new URLSearchParams({ evento, depois: String(depois) })}`);
		for (const x of linhas(r.interessados)) {
			const pedido = texto(x.pedido, 64);
			const pessoa = texto(x.discord_id, 20);
			if (ID_DO_PEDIDO.test(pedido) && DISCORD_ID.test(pessoa)) todos.push({ pedido, pessoa });
		}
		if (typeof r.proximo !== 'number' || r.proximo <= depois) return todos;
		depois = r.proximo;
	}
	return todos;
}

/** Dos pedidos dados, os que continuam valendo (ninguém cancelou). */
export async function aindaEsperam(pedidos: string[]): Promise<Set<string>> {
	const r = await pedirAoSite('/v1/bot/restock/conferir', { pedidos });
	return new Set(Array.isArray(r.esperando) ? r.esperando.filter((x): x is string => typeof x === 'string') : []);
}

export interface ResultadoDaEntrega {
	pedido: string;
	evento: string;
	status: 'enviada' | 'falhou';
	motivo?: string;
	em: number;
	conta_inexistente?: boolean;
}
export const mandarResultados = (resultados: ResultadoDaEntrega[]) => pedirAoSite('/v1/bot/restock/resultados', { resultados });

/** Um link de uso único para o painel do navegador. Quem confere a permissão é quem chama. */
export async function criarLinkDoPainel(guild: Guild, quem: string, nome: string): Promise<{ link: string; minutos: number }> {
	const c = conexaoDoSite();
	const { icone } = await dadosDaLoja().catch(() => ({ icone: null }));
	const r = await pedirAoSite('/v1/bot/restock/entrar', { quem, nome: nome || guild.name, logo: icone });
	const link = texto(r.link, 512);
	if (!c || !link.startsWith(`${new URL(c.url).origin}/admin/`)) throw new Error('o site mandou um link que não é dele');
	return { link, minutos: numero(r.minutos) };
}
