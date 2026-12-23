import { randomUUID } from 'node:crypto';
import { GLOBAL, mudarModulo, verModulo } from '../armazenamento';
import { ErroDoEmail, pedirCru, textoDe, type RespostaCrua } from '../emails/provedores/comum';
import { cifrar, decifrar } from '../util/cofre';

/**
 * Quem envia o código de confirmação: a Brevo ou a Resend, pela API de cada uma. A hospedagem do bot não
 * manda e-mail sozinha, e ler a caixa de alguém (módulo E-mails) não dá permissão de enviar.
 */

const MODULO_ENVIO = 'envio_de_email';
const USO = 'envio-de-email';

export type ServicoDeEnvio = 'brevo' | 'resend';
export const SERVICOS_DE_ENVIO: Record<ServicoDeEnvio, { nome: string; comoPegar: string }> = {
	brevo: { nome: 'Brevo', comoPegar: 'Chave em SMTP & API → API Keys. O remetente precisa estar ativo em Senders.' },
	resend: { nome: 'Resend', comoPegar: 'Chave em API Keys. O remetente precisa usar um domínio verificado em Domains.' },
};
export const ehServico = (t: string | undefined): t is ServicoDeEnvio => t === 'brevo' || t === 'resend';

export interface Envio {
	servico: ServicoDeEnvio;
	chave: string;
	remetente: string;
	/** O nome que aparece para quem recebe. */
	nome: string;
}
type Guardado = { envio: (Omit<Envio, 'chave'> & { chave: string }) | null };

export function envioDeEmail(): Envio | null {
	const e = verModulo<Guardado>(GLOBAL, MODULO_ENVIO)?.envio;
	const chave = e && decifrar(e.chave, USO);
	return e && chave ? { ...e, chave } : null;
}
export const salvarEnvio = (e: Envio | null) => mudarModulo<Guardado>(GLOBAL, MODULO_ENVIO, () => ({ envio: null }), (d) => void (d.envio = e && { ...e, chave: cifrar(e.chave, USO) }));

/** O que o serviço respondeu, sem nenhum endereço de e-mail (ele costuma repetir o de quem envia ou recebe). */
const semEnderecos = (t: string) => t.replace(/[^\s@<>"'()]+@[^\s@<>"'()]+/g, '(e-mail)').replace(/\s+/g, ' ').slice(0, 200);

function conferirResposta(r: RespostaCrua, nome: string) {
	if (r.status >= 200 && r.status < 300) return;
	const dito = textoDe(r.corpo.message);
	const motivo = dito ? `: ${semEnderecos(dito)}` : '';
	if (r.status === 401) throw new ErroDoEmail(`a ${nome} recusou a chave da API${motivo}`, 'aplicativo', 0, r.status);
	if (r.status === 429) throw new ErroDoEmail(`a ${nome} chegou ao limite de envios${motivo}`, 'limite', r.esperar, r.status);
	throw new ErroDoEmail(r.status >= 500 ? `a ${nome} está fora do ar (erro ${r.status})` : `a ${nome} não aceitou o e-mail (erro ${r.status})${motivo}`, r.status >= 500 ? 'rede' : 'outro', r.esperar, r.status);
}

const json = (corpo: unknown, cabecalhos: Record<string, string>): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...cabecalhos }, body: JSON.stringify(corpo) });

export async function enviarEmail(e: Envio, para: string, assunto: string, puro: string, html: string): Promise<void> {
	const { nome } = SERVICOS_DE_ENVIO[e.servico];
	const r =
		e.servico === 'brevo'
			? await pedirCru('https://api.brevo.com/v3/smtp/email', json({ sender: { email: e.remetente, name: e.nome }, to: [{ email: para }], subject: assunto, htmlContent: html, textContent: puro }, { 'api-key': e.chave }))
			: await pedirCru('https://api.resend.com/emails', json({ from: `${e.nome} <${e.remetente}>`, to: [para], subject: assunto, html, text: puro }, { Authorization: `Bearer ${e.chave}`, 'Idempotency-Key': randomUUID() }));
	conferirResposta(r, nome);
}

/** Confere a chave e o remetente sem enviar nada (só a Brevo tem como). Devolve o problema, ou null. */
export async function conferirEnvio(e: Envio): Promise<string | null> {
	if (e.servico !== 'brevo') return null;
	const r = await pedirCru('https://api.brevo.com/v3/senders', { headers: { 'api-key': e.chave, Accept: 'application/json' } });
	conferirResposta(r, 'Brevo');
	const ativo = (Array.isArray(r.corpo.senders) ? r.corpo.senders : []).some((s) => (s as { email?: unknown; active?: unknown })?.active === true && String((s as { email?: unknown }).email).toLowerCase() === e.remetente);
	return ativo ? null : 'esse remetente não está ativo na Brevo: confirme ele em Senders';
}

const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** O e-mail do código: diz quem pediu e o que fazer se não foi a pessoa. */
export function textoDoCodigo(loja: string, codigo: string, minutos: number): { assunto: string; puro: string; html: string } {
	const aviso = 'Não passe este código para ninguém. A equipe nunca pede ele. Se não foi você que pediu, ignore este e-mail: ninguém vê as suas compras sem o código.';
	return {
		assunto: `Seu código de verificação · ${loja}`.replace(/[\r\n]+/g, ' ').slice(0, 150),
		puro: `Seu código para ver as suas compras no ticket: ${codigo}\n\nEle vale por ${minutos} minutos.\n\n${aviso}\n\n${loja}`,
		html: `<div style="font:16px/1.5 Arial,sans-serif;color:#1f2328;max-width:480px;margin:0 auto;padding:24px"><p>Seu código para ver as suas compras no ticket:</p><p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:16px 0">${codigo}</p><p>Ele vale por ${minutos} minutos.</p><p style="color:#57606a;font-size:14px">${aviso}</p><p style="color:#57606a;font-size:14px">${escapar(loja)}</p></div>`,
	};
}
