/** Prêmios: como ler e mostrar códigos, valores, chaves Pix e nomes do Roblox. */

/** pix = Raspadinha Pix (valor em centavos) · robux = Roleta Robux (valor em Robux). */
export type TipoDePremio = 'pix' | 'robux';
export const TIPOS: readonly TipoDePremio[] = ['pix', 'robux'];
export const ehTipo = (t: string | undefined): t is TipoDePremio => t === 'pix' || t === 'robux';

export const NOME_DO_PRODUTO: Record<TipoDePremio, string> = { pix: 'Raspadinha Pix', robux: 'Roleta Robux' };
export const ICONE_DO_PRODUTO = { pix: 'dinheiro', robux: 'dado' } as const;
export const NOME_DO_CONTATO: Record<TipoDePremio, string> = { pix: 'Chave Pix', robux: 'Usuário do Roblox' };
const MAIOR_VALOR: Record<TipoDePremio, number> = { pix: 10_000_000, robux: 1_000_000 };

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
/** 1000 → "R$ 10,00" ou "1.000 Robux". */
export const formatarValor = (tipo: TipoDePremio, valor: number | null): string =>
	valor === null ? 'não identificado' : tipo === 'pix' ? reais.format(valor / 100).replace(/\s/g, ' ') : `${valor.toLocaleString('pt-BR')} Robux`;

/** "10", "10,50", "R$ 1.234,56" → centavos; "1.000", "1000 robux" → Robux. null = não é um valor. */
export function lerValor(tipo: TipoDePremio, bruto: string): number | null {
	const t = bruto.trim().replace(/^r\$\s*/i, '').replace(/\s*(reais|robux|rbx)$/i, '').trim();
	let valor: number;
	if (tipo === 'robux') {
		if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(t)) return null;
		valor = Number(t.replace(/\./g, ''));
	} else {
		// Centavos com vírgula ou ponto; ponto com três casas é milhar ("1.234")
		const m = /^(\d+|\d{1,3}(?:\.\d{3})+)(?:[,.](\d{1,2}))?$/.exec(t);
		if (!m) return null;
		valor = Number(m[1].replace(/\./g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
	}
	return Number.isSafeInteger(valor) && valor > 0 && valor <= MAIOR_VALOR[tipo] ? valor : null;
}

/** O código como ele é comparado: maiúsculas, sem espaços. null = não parece um código. */
export function lerCodigo(bruto: string): string | null {
	const t = bruto.trim().toUpperCase();
	return /^[A-Z0-9](?:[A-Z0-9_-]{4,38})[A-Z0-9]$/.test(t) ? t : null;
}
export const finalDoCodigo = (codigo: string) => codigo.slice(-4);
export const numeroDaChave = (n: number) => `#CHAVE-${String(n).padStart(4, '0')}`;
export const numeroDoPremio = (n: number) => `#PREMIO-${String(n).padStart(4, '0')}`;

/** Os códigos que podem estar no que a loja entregou (a linha inteira e cada palavra dela). */
export function codigosNoTexto(texto: string): string[] {
	const partes = [texto, ...texto.slice(0, 2000).split(/[\s,;|:]+/)].map(lerCodigo).filter((c): c is string => !!c);
	return [...new Set(partes)];
}
/** Com nenhum cadastrado, o que mais parece o código premiado. */
export const palpiteDoCodigo = (texto: string): string | null => codigosNoTexto(texto).find((c) => /\d/.test(c) && c.includes('-')) ?? lerCodigo(texto);

// ---------- Chave Pix ----------

export type TipoDaChavePix = 'CPF' | 'CNPJ' | 'telefone' | 'e-mail' | 'aleatória';

function digitosCertos(n: string, pesos: number[][]): boolean {
	if (/^(\d)\1+$/.test(n)) return false;
	return pesos.every((p) => {
		const resto = p.reduce((s, peso, i) => s + Number(n[i]) * peso, 0) % 11;
		return Number(n[p.length]) === (resto < 2 ? 0 : 11 - resto);
	});
}
const ehCpf = (n: string) => n.length === 11 && digitosCertos(n, [[10, 9, 8, 7, 6, 5, 4, 3, 2], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]]);
const ehCnpj = (n: string) => n.length === 14 && digitosCertos(n, [[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]]);

/** Confere e arruma a chave Pix que o cliente escreveu. null = não é uma chave Pix. */
export function lerChavePix(bruto: string): { tipo: TipoDaChavePix; chave: string } | null {
	const t = bruto.trim();
	if (t.length > 80) return null;
	if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) return { tipo: 'aleatória', chave: t.toLowerCase() };
	if (t.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(t) ? { tipo: 'e-mail', chave: t.toLowerCase() } : null;
	if (!/^[+\d().\s/-]+$/.test(t)) return null;
	const n = t.replace(/\D/g, '');
	const nacional = n.length > 11 && n.startsWith('55') ? n.slice(2) : n;
	const telefone = /^[1-9][1-9]9\d{8}$/.test(nacional) ? { tipo: 'telefone' as const, chave: `+55${nacional}` } : null;
	// Escrito como telefone: é telefone, mesmo que os números também sirvam de CPF
	if (telefone && /^[+(]/.test(t)) return telefone;
	if (ehCpf(n)) return { tipo: 'CPF', chave: n };
	if (ehCnpj(n)) return { tipo: 'CNPJ', chave: n };
	// Escrito como CPF, mas com um dígito errado: não vira o telefone de outra pessoa
	if (/^\d{3}\.\d{3}\.\d{3}/.test(t)) return null;
	return telefone;
}

/** A chave Pix para os registros: dá para reconhecer, não dá para usar. */
export function esconderPix(chave: string): string {
	const c = lerChavePix(chave);
	if (!c) return '•••';
	const v = c.chave;
	if (c.tipo === 'e-mail') {
		const [nome, dominio] = v.split('@');
		return `${nome[0]}•••@${dominio[0]}•••${dominio.slice(dominio.lastIndexOf('.'))}`;
	}
	if (c.tipo === 'CPF') return `•••.${v.slice(3, 6)}.•••-••`;
	return `•••${v.slice(-4)}`;
}

export const lerRoblox = (bruto: string): string | null => {
	const t = bruto.trim().replace(/^@/, '');
	return /^(?!_)[A-Za-z0-9_]{3,20}(?<!_)$/.test(t) ? t : null;
};

/** Confere o contato para pagar o prêmio (a chave Pix ou o usuário do Roblox). */
export const lerContato = (tipo: TipoDePremio, bruto: string | null | undefined): string | null => (!bruto ? null : tipo === 'pix' ? (lerChavePix(bruto)?.chave ?? null) : lerRoblox(bruto));

/** O contato para um registro ou canal. O usuário do Roblox é público; a chave Pix nunca aparece inteira. */
export const contatoEscondido = (tipo: TipoDePremio, contato: string | null): string => (!contato ? 'não informado' : tipo === 'pix' ? `${esconderPix(contato)} (${lerChavePix(contato)?.tipo ?? '?'})` : contato);
