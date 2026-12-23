import { chamarSite, lerTotais, total } from '../pedidos/site';

/** Os números da fila de restock, contados pelo site. */

export interface SaudeDoRestock {
	em: number;
	esperando: number | null;
	naFila: number | null;
	enviados: number | null;
	falhas: number | null;
}
let ultima: SaudeDoRestock | null = null;
export const saudeDoRestock = () => ultima;
export const esquecerSaude = () => void (ultima = null);

export async function atualizarSaude(): Promise<void> {
	const t = lerTotais(await chamarSite((l) => l.restockSaude()));
	ultima = {
		em: Date.now(),
		esperando: total(t, 'esperando', 'aguardando'),
		naFila: total(t, 'na_fila', 'nafila', 'fila', 'pendentes'),
		enviados: total(t, 'enviados', 'enviadas', 'enviado'),
		falhas: total(t, 'falhas', 'falha', 'falharam'),
	};
}
const numero = (n: number | null) => (n === null ? '?' : n.toLocaleString('pt-BR'));
/** Uma linha só, para o painel dos Pedidos do site. */
export const saudeEmTexto = (s: SaudeDoRestock) => `${numero(s.esperando)} esperando · ${numero(s.naFila)} na fila · ${numero(s.enviados)} enviados · ${numero(s.falhas)} falhas`;
