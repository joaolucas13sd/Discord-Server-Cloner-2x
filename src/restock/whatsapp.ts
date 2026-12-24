import { escrita, objeto } from '../pedidos/site';

/** O WhatsApp de quem se inscreveu por ele. O bot nunca manda mensagem lá: quem chama é a equipe. */

const SITUACOES = ['esperando', 'avisar', 'avisado', 'falhou', 'cancelada'] as const;
export type SituacaoNoWhatsapp = (typeof SITUACOES)[number];

export interface Whatsapp {
	/** "+5511912345678". null = o site não mandou, ou já foi apagado. */
	numero: string | null;
	/** O que fica depois que o número é apagado: "+55 (11) 9••••-5678". */
	mascarado: string | null;
	autorizado: boolean;
	situacao: SituacaoNoWhatsapp | null;
	/** O link que abre a conversa com a mensagem pronta (só quando é para chamar). */
	link: string | null;
}

const NUMERO = /^\+[1-9]\d{7,14}$/;
const DO_BRASIL = /^\+55(\d{2})(\d{4,5})(\d{4})$/;

/** +5511912345678 → +55 (11) 91234-5678 */
export const formatarNumero = (n: string) => n.replace(DO_BRASIL, '+55 ($1) $2-$3');
/** +5511912345678 → +55 (11) 9••••-5678 */
export const mascararNumero = (n: string) => (DO_BRASIL.test(n) ? n.replace(DO_BRASIL, (_, ddd: string, meio: string, fim: string) => `+55 (${ddd}) ${meio[0]}${'•'.repeat(meio.length - 1)}-${fim}`) : `+••••${n.slice(-4)}`);

/** Abre a conversa, sem mensagem pronta. */
export const conversaCom = (numero: string) => `https://wa.me/${numero.slice(1)}`;

/** O link só vale se for do WhatsApp e abrir a conversa deste número. Senão, faço um sem a mensagem pronta. */
export function linkDaConversa(link: string | null, numero: string): string {
	const digitos = numero.slice(1);
	const reserva = conversaCom(numero);
	if (!link || !URL.canParse(link)) return reserva;
	const u = new URL(link);
	const para = u.hostname === 'wa.me' ? u.pathname.slice(1) : ['api.whatsapp.com', 'web.whatsapp.com'].includes(u.hostname) ? u.searchParams.get('phone') : null;
	return u.protocol === 'https:' && !u.username && !u.port && para?.replace(/\D/g, '') === digitos && u.href.length <= 512 ? u.href : reserva;
}

export function lerWhatsapp(bruto: unknown): Whatsapp {
	const w = objeto(bruto);
	const numero = typeof w.numero === 'string' && NUMERO.test(w.numero) ? w.numero : null;
	const link = escrita(2000, w.link_conversa);
	return {
		numero,
		mascarado: numero && mascararNumero(numero),
		autorizado: w.autorizado === true,
		situacao: SITUACOES.find((s) => s === w.situacao) ?? null,
		link: numero && linkDaConversa(link, numero),
	};
}
