/** Acha algo pelo que a pessoa escreveu do jeito dela: sem acento, no plural, com palavras a mais ou só o começo do nome. */

/** Palavras que não dizem do que se fala. */
const DE_LIGACAO =
	'a o as os um uma uns umas de da do das dos em no na nos nas por para pra pro com sem que e ou se eu me meu minha vc voce voces tem ter tinha quanto quanta quantos ta esta estao qual quais queria quero gostaria ver saber sobre mais ainda agora hoje ai aqui isso esse essa este esta tudo todos todas'.split(' ');
/** Procurando um produto, estas também não ajudam: todos têm preço e estoque. */
const VAZIAS = new Set([...DE_LIGACAO, ...'custa custam preco precos valor valores comprar produto produtos loja vende vendem disponivel disponiveis estoque'.split(' ')]);

export const semAcentos = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** "contas" e "conta", "meses" e "mes": a mesma palavra. */
const singular = (p: string) => (p.length > 4 && p.endsWith('es') ? p.slice(0, -2) : p.length > 3 && p.endsWith('s') ? p.slice(0, -1) : p);
const palavras = (t: string) =>
	semAcentos(t)
		.split(/[^a-z0-9]+/)
		.filter(Boolean);

/** Quanto a palavra procurada bate com um texto: inteira, só o começo, ou nada. */
function quanto(p: string, texto: readonly string[]): number {
	let maior = 0;
	for (const t of texto) {
		if (t === p || singular(t) === singular(p)) return 1;
		if (p.length >= 3 && t.startsWith(p)) maior = 0.7;
	}
	return maior;
}

/**
 * Os itens que batem com mais palavras do que foi escrito, do melhor para o pior. `camposDe`: os textos de cada item, do
 * que mais identifica (o nome) para o que menos identifica (a categoria). Sem nenhuma palavra que valha, devolve todos.
 */
export function procurarNaLista<T>(lista: readonly T[], escrito: string, camposDe: (x: T) => readonly string[]): T[] {
	const inteiro = palavras(escrito).join(' ');
	const pedidas = [...new Set(palavras(escrito).filter((p) => !VAZIAS.has(p)))];
	if (!pedidas.length) return [...lista];
	const notas = lista.map((item) => {
		const campos = camposDe(item).map(palavras);
		let batem = 0;
		let nota = campos[0]?.join(' ') === inteiro ? 100 : 0;
		for (const p of pedidas) {
			const maior = Math.max(0, ...campos.map((c, k) => quanto(p, c) / (k + 1)));
			if (maior) batem++;
			nota += maior;
		}
		// Entre dois que batem igual, o de nome mais curto é o mais próximo do que foi pedido
		return { item, batem, nota: nota - (campos[0]?.length ?? 0) / 100 };
	});
	const melhor = Math.max(0, ...notas.map((n) => n.batem));
	return melhor ? notas.filter((n) => n.batem === melhor).sort((a, b) => b.nota - a.nota).map((n) => n.item) : [];
}

/** Quantas letras do começo são iguais: "feche" e "fecha" são a mesma ação. */
function parecidas(a: string, b: string): boolean {
	let n = 0;
	while (n < a.length && n < b.length && a[n] === b[n]) n++;
	return n >= 4 && n >= Math.min(a.length, b.length) * 0.7;
}
/** Os itens que têm a ver com um texto livre, do mais próximo para o menos. O que não bate com nada fica de fora. */
export function porAssunto<T>(lista: readonly T[], escrito: string, camposDe: (x: T) => readonly string[]): T[] {
	const pedidas = [...new Set(palavras(escrito).filter((p) => p.length > 2 && !DE_LIGACAO.includes(p)))];
	return lista
		.map((item) => {
			const campos = camposDe(item).map(palavras);
			return { item, nota: pedidas.reduce((n, p) => n + Math.max(0, ...campos.map((c, k) => (quanto(p, c) || (c.some((t) => parecidas(p, t)) ? 0.6 : 0)) / (k + 1))), 0) };
		})
		.filter((x) => x.nota)
		.sort((a, b) => b.nota - a.nota)
		.map((x) => x.item);
}

/** O item de nome igual ao escrito, ou o único que bate. */
export function oUnico<T>(achados: readonly T[], escrito: string, nomeDe: (x: T) => string): T | null {
	const inteiro = palavras(escrito).join(' ');
	const iguais = achados.filter((x) => palavras(nomeDe(x)).join(' ') === inteiro);
	return iguais.length === 1 ? iguais[0] : achados.length === 1 ? achados[0] : null;
}
