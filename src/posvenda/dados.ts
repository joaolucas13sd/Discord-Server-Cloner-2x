import { GLOBAL, lerModulo, mudarModulo, verModulo } from '../armazenamento';
import { conexaoDosPedidos, servidorDosPedidos } from '../pedidos/dados';
import type { FormatoId } from './formatos';

/**
 * Depois da compra: o Sistema de Entregas (o produto na DM de quem comprou) e o Sistema de Feedback (os pedidos de
 * avaliação). O site decide o que sai e para quem; aqui fica o que o bot já mandou, no disco: é o que impede uma DM em
 * dobro e o que faz os lembretes continuarem depois de um reinício. O conteúdo entregue (a conta, a chave) nunca fica
 * aqui: ele chega do site e vai direto para a DM.
 */

export const MODULO_ENTREGAS = 'entregas_dm';
export const MODULO_FEEDBACK = 'feedback_dm';
const MODULO_MEMORIA = 'posvenda_envios';

const DIA = 86_400_000;

// ---------- Ajustes ----------

export const BOTOES = ['avaliar', 'ticket', 'pedido'] as const;
export type BotaoDaEntrega = (typeof BOTOES)[number];

export interface ConfigEntregas {
	ativo: boolean;
	titulo: string;
	abertura: string;
	agradecimento: string;
	/** As instruções de cada formato que alguém editou. */
	instrucoes: Partial<Record<FormatoId, string>>;
	botoes: Record<BotaoDaEntrega, { ligado: boolean; texto: string }>;
	/** O assunto do ticket que o botão Atendimento abre (null = o primeiro que serve). */
	ticket: { painelId: string; opcaoId: string } | null;
}
export const PADRAO_DA_ENTREGA = {
	titulo: '👑 {LOJA} | PEDIDO ENTREGUE',
	abertura: 'Olá, {USUARIO}! Sua compra foi processada e seu produto está disponível!',
	agradecimento: 'Agradecemos por escolher a {LOJA}!\nEsperamos que tenha uma ótima experiência.',
};
export const padraoEntregas = (): ConfigEntregas => ({
	ativo: false,
	...PADRAO_DA_ENTREGA,
	instrucoes: {},
	botoes: { avaliar: { ligado: true, texto: '⭐ Avaliar produto' }, ticket: { ligado: true, texto: '🎫 Atendimento' }, pedido: { ligado: true, texto: '📦 Meu pedido' } },
	ticket: null,
});
export const lerEntregas = (guildId: string) => lerModulo(guildId, MODULO_ENTREGAS, padraoEntregas);
export const mudarEntregas = (guildId: string, f: (c: ConfigEntregas) => void) => mudarModulo(guildId, MODULO_ENTREGAS, padraoEntregas, f);

export interface ConfigFeedback {
	ativo: boolean;
	/** Desde quando está ligado: o que o site liberou antes não recebe pedido de avaliação. */
	desde: number | null;
	/** Horas entre um lembrete e o outro. */
	intervalo: number;
	/** Quantas DMs no máximo por pedido (0 = sem limite, enquanto a avaliação não chega). */
	maximo: number;
	/** Manda a primeira assim que a entrega é confirmada; desligado, a primeira sai depois de um intervalo. */
	primeira: boolean;
	/** Um botão na DM para o cliente parar os lembretes daquele pedido. */
	parar: boolean;
	titulo: string;
	texto: string;
	botao: string;
}
export const LIMITES_DO_FEEDBACK = { intervalo: [1, 720], maximo: [0, 1000] } as const;
export const PADRAO_DO_FEEDBACK = {
	titulo: '⭐ SUA AVALIAÇÃO É IMPORTANTE!',
	texto: 'Sua compra foi entregue com sucesso!\n\nQueremos saber o que você achou do produto. Sua avaliação ajuda a {LOJA} a melhorar cada vez mais nossos serviços.\n\nClique no botão abaixo para avaliar sua compra.',
	botao: '⭐ AVALIAR PRODUTO',
};
export const padraoFeedback = (): ConfigFeedback => ({ ativo: false, desde: null, intervalo: 5, maximo: 0, primeira: true, parar: false, ...PADRAO_DO_FEEDBACK });
export const lerFeedback = (guildId: string) => lerModulo(guildId, MODULO_FEEDBACK, padraoFeedback);
export const mudarFeedback = (guildId: string, f: (c: ConfigFeedback) => void) => mudarModulo(guildId, MODULO_FEEDBACK, padraoFeedback, f);

/** O servidor em que cada sistema está ligado: só o que recebe os Pedidos do site. */
const onde = (ativo: (guildId: string) => boolean) => {
	const id = conexaoDosPedidos() ? servidorDosPedidos() : null;
	return id && ativo(id) ? id : null;
};
export const servidorDasEntregas = () => onde((id) => lerEntregas(id).ativo);
export const servidorDoFeedback = () => onde((id) => lerFeedback(id).ativo);

// ---------- O que já foi mandado ----------

/** mandando = comecei e ainda não sei se chegou. */
export type EstadoDaEntrega = 'mandando' | 'enviada' | 'falhou';
export interface EntregaGuardada {
	/** ent_... */
	id: string;
	/** ord_... (o ID da loja) e o número que o cliente vê. */
	pedidoId: string | null;
	numero: string;
	produto: string;
	pessoa: string;
	estado: EstadoDaEntrega;
	em: number;
	/** Quando comecei a mandar, se não sei no que deu: antes de repetir, procuro na DM. */
	tentando?: number;
	mensagemId?: string;
	canalId?: string;
	motivo?: string;
	/** O motivo da falha, como o site entende. */
	motivoDoSite?: string;
	codigo?: number;
	/** O site ainda não sabe do resultado. */
	contar?: boolean;
}

export type StatusDoFeedback = 'pendente' | 'concluido' | 'cancelado' | 'erro';
export interface CicloDeFeedback {
	/** fbk_... */
	id: string;
	numero: string;
	produto: string;
	pessoa: string;
	status: StatusDoFeedback;
	abertoEm: number;
	ultimoEm: number | null;
	/** null = terminou. */
	proximoEm: number | null;
	enviados: number;
	falhas: number;
	tentando?: number;
	motivo?: string;
	terminouEm?: number;
	/** O bot encerrou e o site ainda não sabe por quê. */
	encerrar?: string;
}

interface Memoria {
	entregas: Record<string, EntregaGuardada>;
	feedbacks: Record<string, CicloDeFeedback>;
	/** Até onde repassei a fila de avaliações da loja (null = ainda não comecei), e de qual API ela é. */
	seq: number | null;
	apiDasAvaliacoes: string | null;
}
const vazia = (): Memoria => ({ entregas: {}, feedbacks: {}, seq: null, apiDasAvaliacoes: null });
const VAZIA = vazia();
export const verMemoria = (): Readonly<Memoria> => verModulo<Memoria>(GLOBAL, MODULO_MEMORIA) ?? VAZIA;
export const mudarMemoria = (f: (d: Memoria) => void) => void mudarModulo(GLOBAL, MODULO_MEMORIA, vazia, f);

const um = <T>(tudo: Readonly<Record<string, T>>, id: string): Readonly<T> | undefined => (Object.hasOwn(tudo, id) ? tudo[id] : undefined);
export const verEntrega = (id: string) => um(verMemoria().entregas, id);
export const verCiclo = (id: string) => um(verMemoria().feedbacks, id);
export const mudarEntrega = (id: string, f: (e: EntregaGuardada) => void) =>
	mudarMemoria((d) => {
		if (Object.hasOwn(d.entregas, id)) f(d.entregas[id]);
	});
export const mudarCiclo = (id: string, f: (c: CicloDeFeedback) => void) =>
	mudarMemoria((d) => {
		if (Object.hasOwn(d.feedbacks, id)) f(d.feedbacks[id]);
	});
export const listarCiclos = (): Readonly<CicloDeFeedback>[] => Object.values(verMemoria().feedbacks);

/** Esquece o que terminou há mais de 90 dias (o histórico completo é o do site). */
export function limparMemoria(agora = Date.now()) {
	const d = verMemoria();
	const entregas = Object.values(d.entregas).filter((e) => agora - e.em > 90 * DIA && !e.contar);
	const ciclos = Object.values(d.feedbacks).filter((c) => c.terminouEm && agora - c.terminouEm > 90 * DIA && !c.encerrar);
	if (!entregas.length && !ciclos.length) return;
	mudarMemoria((m) => {
		for (const e of entregas) delete m.entregas[e.id];
		for (const c of ciclos) delete m.feedbacks[c.id];
	});
}
