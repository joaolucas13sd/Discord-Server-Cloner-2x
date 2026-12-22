import { lerModulo, salvarModulo } from '../armazenamento';
import { MODULO_AVISOS_DE_ESTOQUE, MODULO_VENDAS } from './ids';

/**
 * Vendas no Discord: os produtos da loja à venda aqui, numa vitrine e em posts de um produto. O
 * cliente escolhe, vê o preço e o estoque de agora, testa o cupom e paga no site da loja (a API da
 * Ereemby não cria pedidos nem cobranças: o pagamento e a entrega são sempre os do site).
 */

export interface TextosDasVendas {
	/** Título da vitrine (aceita {loja}). */
	titulo: string;
	/** Frase de abertura da vitrine (aceita {loja} e {qtd}). */
	descricao: string;
	/** Rótulo do botão que leva ao site. */
	botao: string;
}

export const PADRAO_TEXTOS_VENDAS: Readonly<TextosDasVendas> = {
	titulo: '{loja}',
	descricao: 'Escolha uma categoria para ver os produtos, os preços e o estoque de agora. O pagamento e a entrega são pelo site da loja.',
	botao: 'Comprar no site',
};

/** Uma mensagem das vendas no canal. */
export interface MensagemDasVendas {
	canalId: string;
	mensagemId: string;
	/** Quando foi postada (ms). */
	em: number;
	/** O conteúdo da última versão (sem o horário): só edito quando ele muda. */
	assinatura: string | null;
	/** Quando o conteúdo mudou pela última vez (ms). */
	mudouEm: number;
}

/** O post de um produto só. */
export interface PostDeProduto extends MensagemDasVendas {
	produtoId: string;
	/** O nome na hora de postar (para o painel, se o produto sumir da loja). */
	nome: string;
}

export interface ConfigVendas {
	/** O canal da vitrine. */
	canalId: string | null;
	/** A vitrine postada. */
	vitrine: MensagemDasVendas | null;
	posts: PostDeProduto[];
	/** Vendas pausadas: a vitrine e os posts avisam e não abrem os produtos. */
	pausado: boolean;
	/** Cor da faixa (null = a cor do tema da loja). */
	cor: number | null;
	textos: TextosDasVendas;
	/** Produtos que quem cuida da loja tirou das vendas. */
	tirados: string[];
	/** Produtos que as regras do Discord barram e quem cuida da loja colocou de volta, por conta própria. */
	liberados: string[];
	/** Os esgotados aparecem (com "Avisar quando chegar"). */
	esgotados: boolean;
	/** Avisos de estoque: o cliente pede e recebe uma DM quando o produto volta. */
	avisos: boolean;
	/** DM para quem comprou (a conta do Discord ligada à loja). */
	dm: boolean;
	/** Cargo dado a quem comprou. */
	cargoId: string | null;
	/** Cargo dado a quem já gastou pelo menos `minimo` (centavos) na loja, somando todas as compras pagas. */
	vip: { cargoId: string | null; minimo: number };
	/** Compras aprovadas depois disso ganham a DM e o cargo (null = desligado). */
	posCompraDesde: number | null;
	ultimoErro: { em: number; motivo: string } | null;
	contagem: { avisosEnviados: number; dms: number; cargos: number };
}

/** R$ 200,00: só o ponto de partida, muda no painel. */
export const MINIMO_VIP_PADRAO = 200_00;

/** Posts de um produto só, no máximo, por servidor. */
export const MAX_POSTS = 25;

export const padraoVendas = (): ConfigVendas => ({
	canalId: null,
	vitrine: null,
	posts: [],
	pausado: false,
	cor: null,
	textos: { ...PADRAO_TEXTOS_VENDAS },
	tirados: [],
	liberados: [],
	esgotados: true,
	avisos: true,
	dm: false,
	cargoId: null,
	vip: { cargoId: null, minimo: MINIMO_VIP_PADRAO },
	posCompraDesde: null,
	ultimoErro: null,
	contagem: { avisosEnviados: 0, dms: 0, cargos: 0 },
});

export const lerVendas = (guildId: string) => lerModulo(guildId, MODULO_VENDAS, padraoVendas);
export const salvarVendas = (guildId: string, c: ConfigVendas, opcoes?: { logo?: boolean }) => salvarModulo(guildId, MODULO_VENDAS, c, opcoes);

/** A DM, o cargo de cliente ou o de VIP ligados (dados antigos não têm o VIP). */
export const posCompraLigado = (c: Pick<ConfigVendas, 'dm' | 'cargoId'> & Partial<Pick<ConfigVendas, 'vip'>>) => c.dm || !!c.cargoId || !!c.vip?.cargoId;

// ---------- Avisos de estoque ----------

/** Um pedido de "avise quando chegar". */
export interface AvisoDeEstoque {
	/** Quem pediu. */
	u: string;
	/** O produto e a opção (null = o produto, qualquer opção). */
	p: string;
	v: string | null;
	/** Quando pediu (ms). */
	em: number;
}

export interface AvisosDeEstoque {
	lista: AvisoDeEstoque[];
}

export const MAX_AVISOS_POR_PESSOA = 10;
export const MAX_AVISOS = 2000;
/** Um aviso não atendido some depois disso. */
export const VALIDADE_DO_AVISO = 60 * 24 * 60 * 60_000;

const padraoAvisos = (): AvisosDeEstoque => ({ lista: [] });
export const lerAvisos = (guildId: string) => lerModulo(guildId, MODULO_AVISOS_DE_ESTOQUE, padraoAvisos);
export const salvarAvisos = (guildId: string, a: AvisosDeEstoque) => salvarModulo(guildId, MODULO_AVISOS_DE_ESTOQUE, a, { logo: false });

/** Os avisos de uma pessoa, do mais novo para o mais antigo. */
export const avisosDe = (guildId: string, userId: string) =>
	lerAvisos(guildId)
		.lista.filter((a) => a.u === userId)
		.sort((a, b) => b.em - a.em);

export type ResultadoDoAviso = 'ligado' | 'desligado' | 'limite' | 'cheio';

/** Liga (ou desliga, se já existe) o aviso de uma pessoa para um produto ou uma opção dele. */
export function alternarAviso(guildId: string, userId: string, produtoId: string, varianteId: string | null): ResultadoDoAviso {
	const a = lerAvisos(guildId);
	const k = a.lista.findIndex((x) => x.u === userId && x.p === produtoId && x.v === varianteId);
	if (k >= 0) {
		a.lista.splice(k, 1);
		salvarAvisos(guildId, a);
		return 'desligado';
	}
	if (a.lista.filter((x) => x.u === userId).length >= MAX_AVISOS_POR_PESSOA) return 'limite';
	if (a.lista.length >= MAX_AVISOS) return 'cheio';
	a.lista.push({ u: userId, p: produtoId, v: varianteId, em: Date.now() });
	salvarAvisos(guildId, a);
	return 'ligado';
}

export const temAviso = (guildId: string, userId: string, produtoId: string, varianteId: string | null) =>
	lerAvisos(guildId).lista.some((x) => x.u === userId && x.p === produtoId && x.v === varianteId);

/** Tira os avisos escolhidos de uma pessoa ("<produto>:<opção ou ->"). Devolve quantos saíram. */
export function cancelarAvisos(guildId: string, userId: string, chaves: string[]): number {
	const a = lerAvisos(guildId);
	const tirar = new Set(chaves);
	const antes = a.lista.length;
	a.lista = a.lista.filter((x) => x.u !== userId || !tirar.has(`${x.p}:${x.v ?? '-'}`));
	if (a.lista.length !== antes) salvarAvisos(guildId, a);
	return antes - a.lista.length;
}

/** Tira os avisos que `tirar` escolher (lendo a lista de agora). Devolve quantos saíram. */
export function tirarAvisos(guildId: string, tirar: (a: AvisoDeEstoque) => boolean): number {
	const a = lerAvisos(guildId);
	const antes = a.lista.length;
	a.lista = a.lista.filter((x) => !tirar(x));
	if (a.lista.length !== antes) salvarAvisos(guildId, a);
	return antes - a.lista.length;
}

/** Muda a configuração lida agora (para quem demora, como o relógio: não desfaz o que o painel mudou no meio). */
export function mudarVendas(guildId: string, mudar: (c: ConfigVendas) => void, opcoes?: { logo?: boolean }): ConfigVendas {
	const c = lerVendas(guildId);
	mudar(c);
	salvarVendas(guildId, c, opcoes);
	return c;
}
