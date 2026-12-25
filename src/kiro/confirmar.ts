import { randomBytes } from 'node:crypto';
import type { Lugar, Mudanca, Valores } from './tipos';

/**
 * O que está esperando a pessoa confirmar. Guardo os valores já conferidos: quem confirma vê exatamente o que vai
 * acontecer, e a conversa não muda mais nada. Vale uma vez, por pouco tempo e só para quem pediu. Some se o bot reiniciar.
 */
export interface Pedido {
	id: string;
	guildId: string;
	pessoaId: string;
	ferramenta: string;
	valores: Valores;
	mudanca: Mudanca;
	lugar: Lugar;
	em: number;
	/** Quantas vezes digitou a palavra errada. */
	erros: number;
}

export const VALE_POR = 5 * 60_000;
const MAX_ERROS = 3;
const pedidos = new Map<string, Pedido>();
const venceu = (p: Pedido) => Date.now() - p.em > VALE_POR;

export function guardarPedido(p: Omit<Pedido, 'id' | 'em' | 'erros'>): Pedido {
	const novo: Pedido = { ...p, id: randomBytes(6).toString('hex'), em: Date.now(), erros: 0 };
	pedidos.set(novo.id, novo);
	return novo;
}

/** O pedido, se ainda vale e é desta pessoa. */
export function acharPedido(id: string, guildId: string, pessoaId: string): Pedido | 'venceu' | 'de_outra_pessoa' {
	const p = pedidos.get(id);
	if (!p || p.guildId !== guildId || venceu(p)) return 'venceu';
	return p.pessoaId === pessoaId ? p : 'de_outra_pessoa';
}

/** Este pedido venceu sem ninguém responder? */
export const venceuSemResposta = (p: Pedido): boolean => venceu(p) && pedidos.has(p.id);

/** Tira da espera: dois cliques seguidos só executam uma vez. false = outro clique já levou. */
export const gastarPedido = (p: Pedido): boolean => pedidos.delete(p.id);

const simples = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** A palavra digitada é a certa? Depois de alguns erros, o pedido deixa de valer. */
export function palavraCerta(p: Pedido, digitada: string): boolean {
	if (p.mudanca.palavra && simples(digitada) === simples(p.mudanca.palavra)) return true;
	if (++p.erros >= MAX_ERROS) pedidos.delete(p.id);
	return false;
}

export function _esquecerPedidos() {
	pedidos.clear();
}
/** Só para os testes: faz os pedidos vencerem. */
export function _envelhecerPedidos(ms: number) {
	for (const p of pedidos.values()) p.em -= ms;
}
