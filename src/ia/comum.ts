/**
 * O que as duas IAs do atendimento (o Claude e o Groq) usam igual: o formato dos pedidos, os
 * erros em português e a fila (no máximo alguns pedidos ao mesmo tempo, para o bot inteiro).
 */

export type TipoDeErroDaIa = 'sem_chave' | 'chave' | 'limite' | 'pedido' | 'fora' | 'recusou' | 'resposta' | 'ocupada';

export class ErroDaIa extends Error {
	constructor(
		mensagem: string,
		readonly tipo: TipoDeErroDaIa,
	) {
		super(mensagem);
	}
}

/** Um pedaço das instruções. `guardar` marca o que é grande e repete (o site e o que a equipe ensinou). */
export interface ParteDoSistema {
	texto: string;
	guardar?: boolean;
	/** A memória permanente: vai sempre inteira (o pedido cresce para ela caber). */
	permanente?: boolean;
}

export type Imagem = { url: string };
export interface FalaParaIa {
	papel: 'user' | 'assistant';
	texto: string;
	imagens?: Imagem[];
}

export interface PedidoDaIa {
	sistema: ParteDoSistema[];
	falas: FalaParaIa[];
	/** O formato da resposta (JSON Schema); sem ele, a resposta é texto. */
	formato?: Record<string, unknown>;
	esforco?: 'low' | 'medium' | 'high';
	maxTokens?: number;
	/** Um pedido curto, que vem logo depois de outro: usa só o que costuma sobrar do limite por minuto (no Groq). */
	curto?: boolean;
}

export interface RespostaDaIa {
	texto: string;
	modelo: string;
}

/** Falas seguidas da mesma pessoa viram uma só (a API pede que se alternem). No máximo 4 imagens, as mais recentes. */
export function juntarFalas(falas: FalaParaIa[]): FalaParaIa[] {
	const juntas: FalaParaIa[] = [];
	for (const f of falas) {
		const ultima = juntas.at(-1);
		if (ultima?.papel === f.papel) {
			ultima.texto = `${ultima.texto}\n${f.texto}`.trim();
			ultima.imagens = [...(ultima.imagens ?? []), ...(f.imagens ?? [])];
		} else juntas.push({ papel: f.papel, texto: f.texto, imagens: f.imagens ? [...f.imagens] : undefined });
	}
	let restam = 4;
	for (let k = juntas.length - 1; k >= 0; k--) {
		const imgs = juntas[k].imagens ?? [];
		juntas[k].imagens = imgs.slice(Math.max(0, imgs.length - restam));
		restam -= juntas[k].imagens!.length;
	}
	return juntas;
}

// ---------- A fila ----------

/** Pedidos à IA ao mesmo tempo (o resto espera a vez). */
const AO_MESMO_TEMPO = 2;
/** Pedidos esperando a vez; mais que isso, recuso (a fila não cresce sem fim). */
const MAX_NA_FILA = 40;

let ativos = 0;
const fila: (() => void)[] = [];

/** Espera a vez (no máximo AO_MESMO_TEMPO pedidos ao mesmo tempo, somando as duas IAs). */
export async function naVez<T>(fazer: () => Promise<T>): Promise<T> {
	if (ativos >= AO_MESMO_TEMPO) {
		if (fila.length >= MAX_NA_FILA) throw new ErroDaIa('a IA está ocupada demais agora', 'ocupada');
		// Quem termina passa a vaga direto para o próximo: ninguém entra na frente, e o limite nunca é passado
		await new Promise<void>((r) => fila.push(r));
	} else ativos++;
	try {
		return await fazer();
	} finally {
		const proximo = fila.shift();
		if (proximo) proximo();
		else ativos--;
	}
}

/** Só para os testes: esvazia a fila. */
export function _zerarFila() {
	ativos = 0;
	fila.length = 0;
}
