import { chamarSite, lerTotais, objeto, total } from '../pedidos/site';

/** Os números da fila de restock, contados pelo site. */

export interface SaudeDoRestock {
	em: number;
	esperando: number | null;
	naFila: number | null;
	enviados: number | null;
	falhas: number | null;
	/** Quem espera pelo WhatsApp, contado à parte. null = o site não mandou. */
	whatsapp: { esperando: number | null; paraAvisar: number | null; avisados: number | null } | null;
}
let ultima: SaudeDoRestock | null = null;
export const saudeDoRestock = () => ultima;
export const esquecerSaude = () => void (ultima = null);

export async function atualizarSaude(): Promise<void> {
	// Os do WhatsApp têm os mesmos nomes: saem antes, para não se misturar com os do Discord
	const { whatsapp, ...doDiscord } = objeto(await chamarSite((l) => l.restockSaude()));
	const t = lerTotais(doDiscord);
	const w = lerTotais(whatsapp);
	ultima = {
		em: Date.now(),
		esperando: total(t, 'esperando', 'aguardando'),
		naFila: total(t, 'na_fila', 'nafila', 'fila', 'pendentes'),
		enviados: total(t, 'enviados', 'enviadas', 'enviado'),
		falhas: total(t, 'falhas', 'falha', 'falharam'),
		whatsapp: w.size ? { esperando: total(w, 'esperando'), paraAvisar: total(w, 'para_avisar'), avisados: total(w, 'avisados') } : null,
	};
}
const numero = (n: number | null) => (n === null ? '?' : n.toLocaleString('pt-BR'));
/** Uma linha só, para o painel dos Pedidos do site. */
export const saudeEmTexto = (s: SaudeDoRestock) => `${numero(s.esperando)} esperando · ${numero(s.naFila)} na fila · ${numero(s.enviados)} enviados · ${numero(s.falhas)} falhas`;
