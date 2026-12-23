import { GLOBAL, lerModulo, mudarModulo, verModulo } from '../armazenamento';
import { conexaoDoSite, servidorDoSite } from '../site/fila';

/**
 * Notificações de restock: os ajustes de cada servidor e a fila de DMs. Quem pediu o aviso fica no banco do site
 * (tools/worker-pedidos/restock.js); aqui fica só o que o bot está entregando, para continuar de onde parou se ele
 * reiniciar. A fila é do bot inteiro, e não do servidor: restaurar um backup não manda as mesmas DMs de novo.
 */

export const MODULO_RESTOCK = 'restock';
const MODULO_FILA = 'restock_fila';

export interface ConfigRestock {
	ativo: boolean;
	/** Quantas vezes tento mandar cada DM quando o Discord falha. */
	tentativas: number;
	/** Minutos até a segunda tentativa (depois, o dobro a cada vez). */
	intervalo: number;
	/** Segundos entre uma DM e a outra. */
	pausa: number;
	/** Horas em que uma reposição ainda vale um aviso. */
	validade: number;
	titulo: string;
	texto: string;
	botao: string;
	imagens: boolean;
	/** Sites aceitos nos links, além do da loja. */
	dominios: string[];
}

export const PADRAO_DA_MENSAGEM = {
	titulo: '👋 REABASTECIMENTO!',
	texto: '{SAUDACAO}, {USUARIO}!\n\nViemos avisar que, graças ao restock, o produto **{NOME_DO_PRODUTO}** está novamente disponível em nosso site!\n\nAproveite para garantir o seu antes que o estoque acabe novamente.',
	botao: 'COMPRAR PRODUTO',
};
export const LIMITES = { tentativas: [1, 10], intervalo: [1, 120], pausa: [1, 30], validade: [1, 72] } as const;

const padrao = (): ConfigRestock => ({ ativo: false, tentativas: 5, intervalo: 5, pausa: 2, validade: 24, ...PADRAO_DA_MENSAGEM, imagens: true, dominios: [] });
export const lerRestock = (guildId: string) => lerModulo(guildId, MODULO_RESTOCK, padrao);
export const mudarRestock = (guildId: string, mudar: (c: ConfigRestock) => void) => mudarModulo(guildId, MODULO_RESTOCK, padrao, mudar);

/** Ligado neste servidor, que é o que recebe do site? */
export const restockLigado = (guildId: string) => !!verModulo<ConfigRestock>(guildId, MODULO_RESTOCK)?.ativo && !!conexaoDoSite() && servidorDoSite() === guildId;

// ---------- A fila ----------

export type EstadoDaEntrega = 'pendente' | 'enviada' | 'falhou' | 'cancelada';
export interface Entrega {
	/** O pedido, no banco do site. */
	pedido: string;
	pessoa: string;
	estado: EstadoDaEntrega;
	/** Tentativas que falharam. */
	falhas: number;
	/** Quando tentar. */
	quando: number;
	motivo?: string;
	/** A conta do Discord não existe mais: o pedido termina no site. */
	sumiu?: boolean;
	/** O site ainda não sabe do resultado. */
	contar?: boolean;
}

export type EstadoDoEvento = 'buscar' | 'enviando' | 'feito' | 'vencido' | 'recusado';
export interface EventoDeRestock {
	id: string;
	item: string;
	produto: string;
	nome: string;
	imagem: string | null;
	link: string;
	/** null = a loja não conta o estoque desse produto. */
	quantidade: number | null;
	em: number;
	recebidoEm: number;
	/** Quantos esperavam, pela conta do site. */
	interessados: number;
	estado: EstadoDoEvento;
	motivo?: string;
	/** Buscas da lista de interessados que falharam, e quando tentar de novo. */
	falhas: number;
	quando: number;
	entregas: Entrega[];
	/** Quando as entregas foram resumidas (os nomes saem, os números ficam). */
	numeros?: Record<Exclude<EstadoDaEntrega, 'pendente'>, number>;
	repetidos: number;
}

interface FilaDeRestock {
	eventos: EventoDeRestock[];
}
const filaVazia = (): FilaDeRestock => ({ eventos: [] });
export const verFila = (): readonly Readonly<EventoDeRestock>[] => verModulo<FilaDeRestock>(GLOBAL, MODULO_FILA)?.eventos ?? [];
/** `logo: false` junta as mudanças de dois segundos numa gravação só. */
export const mudarFila = (mudar: (eventos: EventoDeRestock[]) => void, logo = true) => void mudarModulo(GLOBAL, MODULO_FILA, filaVazia, (f) => mudar(f.eventos), { logo });
export const mudarEvento = (id: string, mudar: (e: EventoDeRestock) => void, logo = true) =>
	mudarFila((eventos) => {
		const e = eventos.find((x) => x.id === id);
		if (e) mudar(e);
	}, logo);

export function contar(e: Readonly<EventoDeRestock>) {
	const n = { enviada: 0, falhou: 0, cancelada: 0, pendente: 0, ...e.numeros };
	for (const x of e.entregas) n[x.estado]++;
	return n;
}

const DIA = 86_400_000;
const MAX_EVENTOS = 100;
const TERMINOU = new Set<EstadoDoEvento>(['feito', 'vencido', 'recusado']);

/** Depois de 30 dias, de cada reposição ficam só os números (o histórico completo é o do site). */
export function limparFila() {
	const agora = Date.now();
	const velho = (e: Readonly<EventoDeRestock>) => TERMINOU.has(e.estado) && agora - e.recebidoEm > 30 * DIA && !e.entregas.some((x) => x.contar);
	const fila = verFila();
	if (fila.length <= MAX_EVENTOS && !fila.some((e) => velho(e) && e.entregas.length)) return;
	mudarFila((eventos) => {
		for (const e of eventos) {
			if (!velho(e) || !e.entregas.length) continue;
			const { enviada, falhou, cancelada } = contar(e);
			e.numeros = { enviada, falhou, cancelada };
			e.entregas = [];
		}
		while (eventos.length > MAX_EVENTOS) {
			const i = eventos.findIndex(velho);
			if (i < 0) break;
			eventos.splice(i, 1);
		}
	});
}
