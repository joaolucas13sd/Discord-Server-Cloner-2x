import { GLOBAL, lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import type { FormatoId } from './formatos';

/**
 * Depois da compra: o Sistema de Entregas (o produto na DM de quem comprou) e o Sistema de Feedback (os pedidos de
 * avaliação). Os dois olham para o mesmo registro, um por pedido, no disco: é ele que impede uma entrega em dobro e
 * que faz os lembretes continuarem depois de um reinício. O conteúdo entregue (a conta, a chave) nunca fica aqui: ele
 * está na loja, e o bot lê na hora de mandar.
 */

export const MODULO_ENTREGAS = 'entregas_dm';
export const MODULO_FEEDBACK = 'feedback_dm';
const MODULO_FILA = 'posvenda_fila';

const HORA = 3_600_000;
export const DIA = 24 * HORA;

// ---------- Ajustes ----------

export const BOTOES = ['avaliar', 'ticket', 'pedido'] as const;
export type BotaoDaEntrega = (typeof BOTOES)[number];

export interface ConfigEntregas {
	ativo: boolean;
	/** Só as compras pagas depois disto são entregues. */
	desde: number | null;
	/** Só entrega se o site confirmar que o pedido é desse Discord (com a integração Rei dos Nitros ligada). */
	conferirNoSite: boolean;
	titulo: string;
	abertura: string;
	agradecimento: string;
	/** As instruções de cada formato que alguém editou. */
	instrucoes: Partial<Record<FormatoId, string>>;
	/** O formato que alguém escolheu para um produto (id do produto → formato). */
	formatos: Record<string, FormatoId>;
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
	desde: null,
	conferirNoSite: true,
	...PADRAO_DA_ENTREGA,
	instrucoes: {},
	formatos: {},
	botoes: { avaliar: { ligado: true, texto: '⭐ Avaliar produto' }, ticket: { ligado: true, texto: '🎫 Atendimento' }, pedido: { ligado: true, texto: '📦 Meu pedido' } },
	ticket: null,
});
export const lerEntregas = (guildId: string) => lerModulo(guildId, MODULO_ENTREGAS, padraoEntregas);
export const mudarEntregas = (guildId: string, f: (c: ConfigEntregas) => void) => mudarModulo(guildId, MODULO_ENTREGAS, padraoEntregas, f);

/** Para onde vai o botão de avaliar. */
export type DestinoDaAvaliacao = 'compras' | 'produto';
export interface ConfigFeedback {
	ativo: boolean;
	desde: number | null;
	/** Horas entre um lembrete e o outro. */
	intervalo: number;
	/** Quantas DMs no máximo por pedido (0 = sem limite, enquanto a avaliação não chega). */
	maximo: number;
	/** Manda a primeira assim que a entrega é confirmada; desligado, a primeira sai depois de um intervalo. */
	primeira: boolean;
	destino: DestinoDaAvaliacao;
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
export const padraoFeedback = (): ConfigFeedback => ({ ativo: false, desde: null, intervalo: 5, maximo: 0, primeira: true, destino: 'compras', parar: false, ...PADRAO_DO_FEEDBACK });
export const lerFeedback = (guildId: string) => lerModulo(guildId, MODULO_FEEDBACK, padraoFeedback);
export const mudarFeedback = (guildId: string, f: (c: ConfigFeedback) => void) => mudarModulo(guildId, MODULO_FEEDBACK, padraoFeedback, f);

/** O servidor em que cada sistema está ligado: a loja é uma só, então um servidor só entrega e pede avaliação. */
const onde = (modulo: string) => servidoresComModulo(modulo).find((id) => id !== GLOBAL && verModulo<{ ativo?: boolean }>(id, modulo)?.ativo) ?? null;
export const servidorDasEntregas = () => onde(MODULO_ENTREGAS);
export const servidorDoFeedback = () => onde(MODULO_FEEDBACK);

// ---------- Um registro por pedido ----------

/** esperando = a loja ou o site ainda não liberou; sem_vinculo = não sei o Discord de quem comprou. */
export type EstadoDaEntrega = 'esperando' | 'sem_vinculo' | 'pendente' | 'enviada' | 'falhou' | 'cancelada';
export interface EntregaDoPedido {
	estado: EstadoDaEntrega;
	motivo?: string;
	/** Tentativas que falharam por um problema passageiro. */
	falhas: number;
	/** Quando tentar. */
	quando: number;
	/** Comecei a mandar e ainda não sei se chegou: antes de repetir, procuro na DM. */
	tentando?: number;
	mensagemId?: string;
	enviadaEm?: number;
	/** Quantas vezes alguém da equipe mandou reenviar. */
	reenvios: number;
}

export type StatusDoFeedback = 'pendente' | 'concluido' | 'cancelado' | 'erro';
export interface CicloDeFeedback {
	status: StatusDoFeedback;
	abertoEm: number;
	primeiroEm: number | null;
	ultimoEm: number | null;
	/** null = não mando mais nada (terminou, chegou ao máximo ou a DM está fechada). */
	proximoEm: number | null;
	enviados: number;
	falhas: number;
	tentando?: number;
	motivo?: string;
	/** A DM está fechada: não insisto, mas continuo vendo se a pessoa já avaliou. */
	dmFechada?: boolean;
	terminouEm?: number;
}

export interface PedidoGuardado {
	/** ord_... */
	id: string;
	pagoEm: number;
	vistoEm: number;
	/** O Discord de quem comprou, já conferido. */
	pessoa: string | null;
	itens: { produtoId: string | null; nome: string; quantidade: number }[];
	pagamento: string;
	/** Todos os itens têm entrega registrada na loja. */
	entregue: boolean;
	/** O site segurou a entrega (entrega manual). */
	segurado?: boolean;
	/** O Discord que o site informou para este pedido. */
	pessoaNoSite?: string;
	/** Por que não sei de quem é. */
	semDono?: string;
	/** Enquanto falta a entrega ou o Discord, quando olho o pedido de novo. */
	olharEm: number;
	olhadas: number;
	entrega: EntregaDoPedido | null;
	/** A compra é de depois que o Sistema de Feedback foi ligado: abro o ciclo quando a entrega sair. */
	querFeedback: boolean;
	feedback: CicloDeFeedback | null;
}

/** O que o site ainda precisa saber. */
export interface ResultadoParaOSite {
	id: string;
	tipo: 'entrega' | 'feedback';
	pedido: string;
	discord_id: string | null;
	mensagem_id: string | null;
	status: string;
	motivo: string | null;
	em: number;
}

interface Fila {
	/** Até onde li os pedidos alterados na loja. */
	marca: string | null;
	/** Até onde li a fila de avaliações (null = ainda não comecei). */
	seq: number | null;
	apiDasAvaliacoes: string | null;
	pedidos: Record<string, PedidoGuardado>;
	/** Pedidos já avaliados (quando), mesmo os que chegaram antes da entrega. */
	avaliados: Record<string, number>;
	resultados: ResultadoParaOSite[];
	/** O site já respondeu às rotas do depois da compra: daí em diante, sem resposta dele nada sai. */
	siteResponde: boolean;
}
const filaVazia = (): Fila => ({ marca: null, seq: null, apiDasAvaliacoes: null, pedidos: {}, avaliados: {}, resultados: [], siteResponde: false });
const VAZIA = filaVazia();
export const verFila = (): Readonly<Fila> => ({ ...VAZIA, ...verModulo<Fila>(GLOBAL, MODULO_FILA) });
export const mudarFila = (f: (d: Fila) => void, logo = true) => void mudarModulo(GLOBAL, MODULO_FILA, filaVazia, f, { logo });
export const verPedido = (id: string): Readonly<PedidoGuardado> | undefined => {
	const { pedidos } = verFila();
	return Object.hasOwn(pedidos, id) ? pedidos[id] : undefined;
};
export const mudarPedido = (id: string, f: (p: PedidoGuardado) => void, logo = true) =>
	mudarFila((d) => {
		if (Object.hasOwn(d.pedidos, id)) f(d.pedidos[id]);
	}, logo);
export const listarPedidos = (): Readonly<PedidoGuardado>[] => Object.values(verFila().pedidos);

const MAX_RESULTADOS = 2000;
export const contarAoSite = (r: ResultadoParaOSite) =>
	mudarFila((d) => {
		d.resultados = [...d.resultados.filter((x) => x.id !== r.id), r].slice(-MAX_RESULTADOS);
	});

/** Uma compra mais antiga que isto nunca entra na fila: é o que permite esquecer os registros velhos sem repetir nada. */
export const IDADE_MAXIMA = 60 * DIA;
const GUARDAR = 90 * DIA;

export const entregaAberta = (p: Readonly<PedidoGuardado>) => !!p.entrega && ['esperando', 'sem_vinculo', 'pendente'].includes(p.entrega.estado);
export const feedbackAberto = (p: Readonly<PedidoGuardado>) => p.feedback?.status === 'pendente';

/** Esquece os pedidos que terminaram há muito tempo. */
export function limparFila(agora = Date.now()) {
	const d = verFila();
	const velho = (p: Readonly<PedidoGuardado>) => agora - p.vistoEm > GUARDAR && agora - p.pagoEm > GUARDAR && !entregaAberta(p) && !feedbackAberto(p);
	const pedidos = Object.values(d.pedidos).filter(velho);
	const avaliados = Object.entries(d.avaliados).filter(([, em]) => agora - em > GUARDAR);
	if (!pedidos.length && !avaliados.length) return;
	mudarFila((f) => {
		for (const p of pedidos) delete f.pedidos[p.id];
		for (const [id] of avaliados) delete f.avaliados[id];
	});
}
