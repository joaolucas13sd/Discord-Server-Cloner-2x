import { formatarPreco, type Cupom } from '../loja/ereemby';

/**
 * A conferência de um cupom no Discord: diz se ele vale para a opção escolhida e quanto fica.
 * Só um aviso para o cliente: quem decide de verdade é o site, na hora do pagamento.
 */

/** A opção que o cliente está vendo. */
export interface AlvoDoCupom {
	produtoId: string;
	varianteId: string | null;
	/** A categoria do produto e as de cima dela. */
	categorias: string[];
	/** Preço de uma unidade, em centavos. */
	preco: number;
	moeda: string;
}

export type ConferenciaDoCupom =
	| { ok: true; codigo: string; desconto: number; final: number; avisos: string[] }
	/** `geral`: não depende da opção (não existe, expirou, acabou): não adianta tentar em outro produto. */
	| { ok: false; motivo: string; geral: boolean };

const NOMES_DOS_METODOS: Record<string, string> = { pix: 'Pix', card: 'cartão', ltc: 'Litecoin', crypto: 'cripto', balance: 'saldo' };
const nomeDoMetodo = (m: string) => NOMES_DOS_METODOS[m.toLowerCase()] ?? m;
const juntar = (nomes: string[]) => (nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} ou ${nomes.at(-1)}` : nomes.join(''));

/** Quando o código não existe ou está desligado: a mesma frase, para não dizer quais existem. */
export const CUPOM_INVALIDO = 'esse cupom não existe ou não está valendo agora';

/** Confere o cupom para uma unidade da opção escolhida. */
export function conferirCupom(c: Cupom | null, alvo: AlvoDoCupom, agora = Date.now()): ConferenciaDoCupom {
	if (!c || !c.ativo) return { ok: false, motivo: CUPOM_INVALIDO, geral: true };
	if (c.inicio !== null && agora < c.inicio) return { ok: false, motivo: `esse cupom só começa a valer <t:${Math.floor(c.inicio / 1000)}:f>`, geral: true };
	if (c.fim !== null && agora >= c.fim) return { ok: false, motivo: 'esse cupom já expirou', geral: true };
	if (c.maxUsos !== null && c.usos >= c.maxUsos) return { ok: false, motivo: 'esse cupom já foi usado todas as vezes que podia', geral: true };
	const restrito = c.produtos.length + c.categorias.length + c.variacoes.length > 0;
	if (restrito) {
		const vale =
			c.produtos.includes(alvo.produtoId) ||
			(alvo.varianteId !== null && c.variacoes.includes(alvo.varianteId)) ||
			alvo.categorias.some((id) => c.categorias.includes(id));
		if (!vale) return { ok: false, motivo: alvo.varianteId ? 'esse cupom não vale para essa opção' : 'esse cupom não vale para esse produto', geral: false };
	}
	const avisos: string[] = [];
	if (c.maximo !== null && alvo.preco > c.maximo) return { ok: false, motivo: `esse cupom só vale em compras de até ${formatarPreco(c.maximo, alvo.moeda)}`, geral: false };
	if (c.minimo !== null && alvo.preco < c.minimo) {
		avisos.push(`Ele vale em compras a partir de ${formatarPreco(c.minimo, alvo.moeda)}: só com esta opção ainda não chega lá.`);
	}
	let desconto = c.porcentagem !== null ? Math.round((alvo.preco * c.porcentagem) / 100) : Math.min(c.valor ?? 0, alvo.preco);
	if (c.teto !== null) desconto = Math.min(desconto, c.teto);
	desconto = Math.max(0, Math.min(desconto, alvo.preco));
	if (c.metodos.length) avisos.push(`Vale só no pagamento com ${juntar(c.metodos.map(nomeDoMetodo))}.`);
	if (c.porCliente !== null) avisos.push(c.porCliente === 1 ? 'Cada cliente pode usar uma vez.' : `Cada cliente pode usar ${c.porCliente} vezes.`);
	if (c.fim !== null) avisos.push(`Vale até <t:${Math.floor(c.fim / 1000)}:f>.`);
	return { ok: true, codigo: c.codigo, desconto, final: alvo.preco - desconto, avisos };
}

/** "10% de desconto" ou "R$ 5,00 de desconto" (com o teto, se tiver). */
export function descreverCupom(c: Pick<Cupom, 'porcentagem' | 'valor' | 'teto'>, moeda: string): string {
	const base = c.porcentagem !== null ? `${c.porcentagem}% de desconto` : `${formatarPreco(c.valor ?? 0, moeda)} de desconto`;
	return c.porcentagem !== null && c.teto !== null ? `${base} (até ${formatarPreco(c.teto, moeda)})` : base;
}

// ---------- Limite de tentativas ----------

/** Tentativas de cupom por pessoa nessa janela (para ninguém ficar chutando códigos). */
export const MAX_TENTATIVAS = 5;
export const JANELA_DAS_TENTATIVAS = 10 * 60_000;
const tentativas = new Map<string, number[]>();

/** Conta uma tentativa; devolve quando a pessoa pode tentar de novo (ms), ou null se pode agora. */
export function tentarCupom(guildId: string, userId: string, agora = Date.now()): number | null {
	const chave = `${guildId}:${userId}`;
	const recentes = (tentativas.get(chave) ?? []).filter((t) => agora - t < JANELA_DAS_TENTATIVAS);
	if (recentes.length >= MAX_TENTATIVAS) {
		tentativas.set(chave, recentes);
		return recentes[0] + JANELA_DAS_TENTATIVAS;
	}
	recentes.push(agora);
	tentativas.set(chave, recentes);
	// Não deixa o mapa crescer para sempre
	if (tentativas.size > 5000) {
		for (const [k, lista] of tentativas) if (!lista.some((t) => agora - t < JANELA_DAS_TENTATIVAS)) tentativas.delete(k);
	}
	return null;
}

/** Para os testes: esquece as tentativas. */
export const _limparTentativas = () => tentativas.clear();
