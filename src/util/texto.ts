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
