import { GLOBAL, lerModulo, mudarModulo, verModulo } from '../armazenamento';
import { recebeAqui } from '../pedidos/dados';
import type { Whatsapp } from './whatsapp';

/**
 * Notificações de restock: os ajustes de cada servidor e a memória dos avisos. O estoque, a fila e as tentativas são do
 * site; aqui fica só o que o bot já mandou, para não repetir uma DM se ele reiniciar entre mandar e confirmar.
 */

export const MODULO_RESTOCK = 'restock';
const MODULO_MEMORIA = 'restock_envios';

export interface ConfigRestock {
	ativo: boolean;
	/** Segundos entre uma DM e a outra. */
	pausa: number;
	titulo: string;
	texto: string;
	botao: string;
	imagens: boolean;
	/** Avisa os administradores de cada inscrição nova na lista de espera. */
	inscricoes: boolean;
	canalInscricoes: string | null;
	/** Sites aceitos nos links, além do da loja. */
	dominios: string[];
}

export const PADRAO_DA_MENSAGEM = {
	titulo: '👋 REABASTECIMENTO!',
	texto: '{SAUDACAO}, {USUARIO}!\n\nViemos avisar que, graças ao restock, o produto **{NOME_DO_PRODUTO}** está novamente disponível em nosso site!\n\nAproveite para garantir o seu antes que o estoque acabe novamente.',
	botao: 'COMPRAR PRODUTO',
};
export const LIMITES = { pausa: [1, 30] } as const;

/** Já vem ligado: só recebe quem pediu o aviso no site, e o botão de lá só aparece quando o bot busca os avisos. */
const padrao = (): ConfigRestock => ({ ativo: true, pausa: 2, ...PADRAO_DA_MENSAGEM, imagens: true, inscricoes: true, canalInscricoes: null, dominios: [] });
export const lerRestock = (guildId: string) => lerModulo(guildId, MODULO_RESTOCK, padrao);
export const mudarRestock = (guildId: string, mudar: (c: ConfigRestock) => void) => mudarModulo(guildId, MODULO_RESTOCK, padrao, mudar);

/** Ligado neste servidor, que é o que recebe os Pedidos do site? */
export const restockLigado = (guildId: string) => recebeAqui(guildId) && lerRestock(guildId).ativo;

// ---------- O que já foi mandado ----------

/** Um aviso (uma pessoa, um produto). mandando = comecei e ainda não sei se chegou. */
export interface AvisoGuardado {
	estado: 'mandando' | 'enviado' | 'falhou';
	em: number;
	/** Quando comecei a mandar, se não sei no que deu: antes de repetir, procuro na DM. */
	tentando?: number;
	/** O motivo, como o site entende. */
	motivo?: string;
	/** O site ainda não sabe do resultado. */
	contar?: boolean;
}
/** Uma reposição, só com os números: quem recebeu nunca fica junto do produto. */
export interface Reposicao {
	id: string;
	nome: string;
	quantidade: number | null;
	em: number;
	enviados: number;
	falhas: Record<string, number>;
}
interface Memoria {
	avisos: Record<string, AvisoGuardado>;
	reposicoes: Reposicao[];
}
const vazia = (): Memoria => ({ avisos: {}, reposicoes: [] });
const VAZIA = vazia();
export const verMemoria = (): Readonly<Memoria> => verModulo<Memoria>(GLOBAL, MODULO_MEMORIA) ?? VAZIA;
export const mudarMemoria = (f: (d: Memoria) => void) => void mudarModulo(GLOBAL, MODULO_MEMORIA, vazia, f);
export const verAviso = (id: string): Readonly<AvisoGuardado> | undefined => {
	const { avisos } = verMemoria();
	return Object.hasOwn(avisos, id) ? avisos[id] : undefined;
};

const GUARDAR = 90 * 86_400_000;
export const MAX_REPOSICOES = 30;
export function limparMemoria(agora = Date.now()) {
	const velhos = Object.entries(verMemoria().avisos).filter(([, a]) => agora - a.em > GUARDAR && !a.contar);
	if (!velhos.length) return;
	mudarMemoria((d) => {
		for (const [id] of velhos) delete d.avisos[id];
	});
}

// ---------- As inscrições na lista de espera ----------

/** Uma inscrição, como o site mandou (já conferida). */
export interface Inscricao {
	id: string;
	produto: { id: string; nome: string; opcaoId: string | null; opcao: string | null; link: string | null };
	/** null = a pessoa não ligou o Discord à conta do site. */
	pessoa: string | null;
	nome: string | null;
	email: string | null;
	/** null = a inscrição é pelo Discord. */
	whatsapp: Whatsapp | null;
	em: number;
	/** null = o site não usa uma ordem. */
	posicao: number | null;
	interessados: number | null;
	ativa: boolean;
}
