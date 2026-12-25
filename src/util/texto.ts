import { icone } from '../emojis';
import { botao, maiuscula } from './ui';

/** Os textos curtos que os painéis repetem: um lugar só, para todos escreverem igual. */

/** Milissegundos → segundos, como o Discord usa em <t:…>. */
export const segundos = (ms: number) => Math.floor(ms / 1000);

/** 1 → "1 pedido"; 1500 → "1.500 pedidos". */
export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/** Os primeiros nomes e quantos ficaram de fora: "A, B e mais 3". */
export const listaCurta = (nomes: string[], max = 8) => (nomes.length > max ? `${nomes.slice(0, max).join(', ')} e mais ${nomes.length - max}` : nomes.join(', '));

/** O aviso de que deu certo. */
export const bom = (t: string) => `${icone('sucesso')} ${t}`;
/** O aviso de que não deu (com maiúscula e ponto, venha como vier). */
export const ruim = (t: string) => `${icone('aviso')} ${maiuscula(t)}${/[.!?]$/.test(t) ? '' : '.'}`;

export const voltarPara = (id: string, rotulo = 'Voltar') => botao(id, rotulo, { emoji: icone('voltar') });

/** "3 dias", "5 horas": para dizer há quanto tempo, a maior unidade basta. */
export function quantoTempo(ms: number): string {
	const min = Math.floor(ms / 60_000);
	if (min < 1) return 'menos de 1 minuto';
	if (min < 60) return plural(min, 'minuto', 'minutos');
	return min < 48 * 60 ? plural(Math.floor(min / 60), 'hora', 'horas') : plural(Math.floor(min / 1440), 'dia', 'dias');
}

/** A lista em pedaços de até `n` (ex.: os menus do Discord, com 25 opções cada). */
export const emPartes = <T>(lista: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(lista.length / n) }, (_, k) => lista.slice(k * n, (k + 1) * n));

/** As primeiras linhas que cabem em `max` letras, sem cortar nenhuma no meio (um corte quebra os ícones e as menções). */
export function caber(linhas: readonly string[], max: number): string[] {
	let n = 0;
	const cabem: string[] = [];
	for (const l of linhas) {
		n += l.length + 1;
		if (n > max) break;
		cabem.push(l);
	}
	return cabem;
}

const semQuebra = (v: string | number) => String(v).replace(/[`\s]+/g, ' ').trim();
/** Uma tabela em letras do mesmo tamanho, que cabe na tela do celular. A primeira coluna cede espaço às outras; as de números ficam à direita. */
export function tabela(titulos: readonly string[], linhas: readonly (readonly (string | number)[])[], largura = 40): string {
	const celulas = linhas.map((l) => titulos.map((_, k) => semQuebra(l[k] ?? '')));
	const larguras = titulos.map((t, k) => Math.max(...[t, ...celulas.map((l) => l[k])].map((v) => [...v].length)));
	larguras[0] = Math.max(6, Math.min(larguras[0], largura - larguras.slice(1).reduce((s, n) => s + n + 2, 0)));
	const deNumeros = titulos.map((_, k) => k > 0 && celulas.length > 0 && celulas.every((l) => /^[-\d.,R$%\s]*$/.test(l[k])));
	const escrever = (l: readonly string[]) =>
		l
			.map((v, k) => {
				const letras = [...v];
				const cabe = letras.length > larguras[k] ? `${letras.slice(0, larguras[k] - 1).join('')}…` : v;
				const falta = ' '.repeat(larguras[k] - Math.min(letras.length, larguras[k]));
				return deNumeros[k] ? `${falta}${cabe}` : `${cabe}${falta}`;
			})
			.join('  ')
			.trimEnd();
	return ['```', escrever(titulos), larguras.map((n) => '─'.repeat(n)).join('  '), ...celulas.map(escrever), '```'].join('\n');
}
