import { ErroDosPedidos, chamar, chamarAssinado, type Loja } from './api';
import { conexaoDosPedidos, servidorDosPedidos } from './dados';

/**
 * As filas do site que o bot atende pela conexão dos Pedidos do site: as entregas por DM, os pedidos de avaliação e os
 * avisos de restock. O site decide quem recebe e quando; o bot busca, manda a DM e conta o que aconteceu.
 */

function conexao() {
	const c = conexaoDosPedidos();
	if (!c) throw new ErroDosPedidos('os Pedidos do site não estão conectados', 'sem_conexao');
	return c;
}
export const chamarSite = async <T>(pedir: (loja: Loja) => Promise<T>): Promise<T> => chamar(conexao(), pedir);
/** As rotas que o rdn-loja.mjs ainda não tem. */
export const chamarRota = async (metodo: 'GET' | 'POST', rota: string, dados: Record<string, unknown>, opcoes?: { respostaAssinada?: boolean }) => chamarAssinado(conexao(), metodo, rota, dados, opcoes);

/** O que falta na conexão para as filas funcionarem neste servidor (vazio = pronto). */
export function faltaDoSite(guildId: string): string[] {
	if (!conexaoDosPedidos()) return ['conectar o site, em **Pedidos do site** → **Conexão com a loja**'];
	return servidorDosPedidos() === guildId ? [] : ['receber os pedidos do site neste servidor, em **Pedidos do site** → **Conexão com a loja**'];
}

// ---------- Ler as respostas ----------

export type Objeto = Record<string, unknown>;
export const objeto = (v: unknown): Objeto => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Objeto) : {});
export const objetos = (v: unknown): Objeto[] => (Array.isArray(v) ? v.filter((x): x is Objeto => !!x && typeof x === 'object' && !Array.isArray(x)) : []);
/** O primeiro texto (ou número) que existir, aparado. */
export function escrita(max: number, ...valores: unknown[]): string | null {
	for (const v of valores) {
		const t = typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
		if (t) return t.slice(0, max);
	}
	return null;
}
/** Uma data em texto ISO ou em milissegundos; null se não é uma data. */
export function dataDe(...valores: unknown[]): number | null {
	for (const v of valores) {
		const n = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : Number.NaN;
		if (Number.isFinite(n) && n > 0) return n;
	}
	return null;
}
const ID_DO_DISCORD = /^\d{17,20}$/;
export const pessoaDe = (v: unknown): string | null => (typeof v === 'string' && ID_DO_DISCORD.test(v) ? v : null);
/** Um ID do site: entra em botões e volta para ele, então só letras, números, "_" e "-". */
export const idDoSite = (v: unknown): string | null => (typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : null);

const DIGITOS = /^[\w-]+$/;
/**
 * Os totais de uma rota `saude`, por nome. O contrato diz o que ela traz, mas não o formato: aceito os números soltos,
 * dentro de outro objeto ou numa lista de { status, total }.
 */
export function lerTotais(r: unknown): Map<string, number> {
	const totais = new Map<string, number>();
	const ver = (v: unknown, fundo: number) => {
		if (fundo > 3) return;
		if (Array.isArray(v)) {
			for (const x of objetos(v)) {
				const nome = escrita(60, x.status, x.nome, x.tipo);
				const n = [x.total, x.quantidade, x.n].find((y) => typeof y === 'number');
				if (nome && DIGITOS.test(nome) && typeof n === 'number') totais.set(nome.toLowerCase(), n);
			}
			return;
		}
		for (const [k, x] of Object.entries(objeto(v))) {
			if (typeof x === 'number' && Number.isFinite(x) && x >= 0) {
				if (!totais.has(k.toLowerCase())) totais.set(k.toLowerCase(), x);
			} else ver(x, fundo + 1);
		}
	};
	ver(r, 0);
	return totais;
}
/** O total com um destes nomes; null se o site não mandou nenhum. */
export function total(totais: ReadonlyMap<string, number>, ...nomes: string[]): number | null {
	for (const n of nomes) if (totais.has(n)) return totais.get(n)!;
	return null;
}
