import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { CompraNaLista } from './dados';

/**
 * A confirmação do e-mail. Tudo aqui fica só na memória: o código (em resumo), o e-mail e as compras que ele
 * tem, até a pessoa digitar o código. Reiniciou o bot, ela pede outro.
 */

export const VALE_POR = 10 * 60_000;
export const ENTRE_ENVIOS = 60_000;
const MAX_ERROS = 5;
const HORA = 60 * 60_000;
/** Pedidos de código por hora: de cada pessoa e para cada e-mail (ninguém enche a caixa dos outros). */
const POR_PESSOA = 5;
const POR_EMAIL = 4;

const sal = randomBytes(32);
const resumo = (t: string) => createHmac('sha256', sal).update(t).digest();

interface Pendente {
	userId: string;
	email: string;
	/** null = não há compras neste e-mail: nada foi enviado, e nenhum código serve. */
	codigo: Buffer | null;
	compras: CompraNaLista[];
	venceEm: number;
	pedidoEm: number;
	erros: number;
}
const pendentes = new Map<string, Pendente>();
const pedidos = new Map<string, number[]>();

function contar(chave: string, max: number, agora: number): boolean {
	const recentes = (pedidos.get(chave) ?? []).filter((t) => agora - t < HORA);
	if (recentes.length >= max) return false;
	pedidos.set(chave, [...recentes, agora]);
	return true;
}

export const EMAIL_VALIDO = /^[^\s@<>"(),;:\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
/** O e-mail limpo, ou null se o formato não vale. */
export function lerEmail(digitado: string): string | null {
	const e = digitado.trim().toLowerCase();
	return e.length <= 200 && EMAIL_VALIDO.test(e) && !e.includes('..') ? e : null;
}
/** "la•••@g•••.com": dá para a pessoa reconhecer, e não para os outros usarem. */
export function mascararEmail(email: string): string {
	const [antes, dominio = ''] = email.split('@');
	return `${antes.slice(0, antes.length > 3 ? 2 : 1)}•••@${dominio.slice(0, 1)}•••.${dominio.split('.').pop()}`;
}

/** Por que não dá para pedir outro código agora (null = pode, e já conta este pedido). */
export function problemaParaPedir(canalId: string, userId: string, email: string, agora = Date.now()): string | null {
	const p = pendentes.get(canalId);
	if (p && agora - p.pedidoEm < ENTRE_ENVIOS) return `espere <t:${Math.ceil((p.pedidoEm + ENTRE_ENVIOS) / 1000)}:R> para pedir outro código`;
	if (pedidos.size > 5000) for (const [k, v] of pedidos) if (v.every((t) => agora - t >= HORA)) pedidos.delete(k);
	if (!contar(`p:${userId}`, POR_PESSOA, agora) || !contar(`e:${resumo(email).toString('base64')}`, POR_EMAIL, agora)) return 'foram muitos pedidos de código. Tente de novo daqui a uma hora ou continue sem informar a compra';
	return null;
}

/** Começa a confirmação. Devolve o código para enviar, ou null quando não há nada para enviar. */
export function criarCodigo(canalId: string, userId: string, email: string, compras: CompraNaLista[], agora = Date.now()): string | null {
	for (const [k, v] of pendentes) if (v.venceEm < agora) pendentes.delete(k);
	const codigo = compras.length ? String(randomInt(1_000_000)).padStart(6, '0') : null;
	pendentes.set(canalId, { userId, email, codigo: codigo ? resumo(`${canalId}:${codigo}`) : null, compras, venceEm: agora + VALE_POR, pedidoEm: agora, erros: 0 });
	return codigo;
}

/** O e-mail que espera o código neste ticket. */
export const emailPendente = (canalId: string, userId?: string): Readonly<Pick<Pendente, 'email' | 'venceEm'>> | null => {
	const p = pendentes.get(canalId);
	return p && (userId === undefined || p.userId === userId) ? p : null;
};

export type Conferencia = { certo: true; email: string; compras: CompraNaLista[] } | { certo: false; acabou: boolean; motivo: string };
/** Confere o código. Ele serve uma vez, e depois de 5 erros não vale mais. */
export function conferirCodigo(canalId: string, userId: string, digitado: string, agora = Date.now()): Conferencia {
	const p = pendentes.get(canalId);
	if (!p || p.userId !== userId || p.venceEm < agora) {
		pendentes.delete(canalId);
		return { certo: false, acabou: true, motivo: 'esse código não vale mais. Informe o e-mail de novo para receber outro' };
	}
	const limpo = digitado.replace(/\D/g, '');
	if (p.codigo && limpo.length === 6 && timingSafeEqual(p.codigo, resumo(`${canalId}:${limpo}`))) {
		pendentes.delete(canalId);
		return { certo: true, email: p.email, compras: p.compras };
	}
	p.erros++;
	if (p.erros < MAX_ERROS) return { certo: false, acabou: false, motivo: `o código não confere. ${MAX_ERROS - p.erros === 1 ? 'Resta 1 tentativa' : `Restam ${MAX_ERROS - p.erros} tentativas`}` };
	pendentes.delete(canalId);
	return { certo: false, acabou: true, motivo: 'foram muitos códigos errados. Informe o e-mail de novo para receber outro' };
}
export const esquecerCodigo = (canalId: string) => void pendentes.delete(canalId);

export function _zerarVerificacao() {
	pendentes.clear();
	pedidos.clear();
}
