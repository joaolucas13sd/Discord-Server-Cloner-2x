import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import type { Fila, Perguntas, Textos } from './fila';
import { FILAS } from './todas';

/** Os ajustes de cada fila, cada uma no módulo dela. Os pedidos ficam no banco (src/filas/pedidos.ts). */

/** Os canais que a fila criou, fora do banco para o backup saber, mesmo com ele fechado, que são passageiros. */
export const moduloDosCanais = (f: Fila) => `${f.id}_canais`;

export const MINUTO = 60_000;
export const DIA = 86_400_000;

/** O que acontece com o canal quando o pedido termina. */
export const DEPOIS = {
	arquivar: { nome: 'Arquivar', descricao: 'Vai para a categoria dos finalizados. O cliente vê, mas não escreve.' },
	esconder: { nome: 'Arquivar e tirar o cliente', descricao: 'Vai para a categoria dos finalizados, só para a equipe.' },
	manter: { nome: 'Deixar como está', descricao: 'O canal continua no lugar, e o cliente escreve nele.' },
	apagar: { nome: 'Apagar o canal', descricao: 'A conversa fica guardada nos registros.' },
} as const;
export type Depois = keyof typeof DEPOIS;
export const ehDepois = (v: string): v is Depois => Object.hasOwn(DEPOIS, v);

export const MAX_TEXTO: Record<keyof Textos, number> = { topo: 300, titulo: 100, entrega: 600, fim: 600 };
export const MAX_PERGUNTA: Record<keyof Perguntas, number> = { titulo: 80, escolha: 300, outras: 600 };

export const MAX_PRESENTES = 300;
export const LIMITES = { espera: [0, 10_080], apagarDepois: [0, 365], entregadores: 10, perguntas: 10 } as const;

export interface ConfigDaFila {
	ativo: boolean;
	/** Quando a fila foi ligada pela primeira vez: pedidos bem mais velhos que isso o site não devia mandar. */
	desde: number | null;
	/** Os cargos dos entregadores. */
	entregadores: string[];
	/** Marca esses cargos em cada pedido novo. */
	marcar: boolean;
	/** O pedido passa para "em atendimento" quando um entregador escreve no canal. */
	assumirAoEscrever: boolean;
	/** Onde ficam os pendentes e os finalizados (null = acho pelo nome, ou crio). */
	categoriaId: string | null;
	arquivoId: string | null;
	depois: Depois;
	/** Quantos minutos depois do fim. */
	espera: number;
	/** Depois de quantos dias um canal arquivado some (0 = nunca). */
	apagarDepois: number;
	/** Os textos que a equipe trocou. */
	textos: Partial<Textos>;
	/** As perguntas que ela trocou, nas filas que perguntam (vazia = não pergunto). */
	perguntas?: Partial<Perguntas>;
	/** As palavras dos produtos que, dados de presente, abrem um canal nesta fila (sem isto, as de fábrica; vazio = nenhum). */
	presentes?: string;
	/** O canal com uma mensagem para cada pedido, nas filas que têm um, e os cargos que eu pus nele. */
	quadroId?: string | null;
	quadroCargos?: string[];
	/** Cor da barra do cartão enquanto o pedido espera (null = sem cor). */
	cor: number | null;
}
const padrao = (): ConfigDaFila => ({ ativo: false, desde: null, entregadores: [], marcar: false, assumirAoEscrever: true, categoriaId: null, arquivoId: null, depois: 'arquivar', espera: 0, apagarDepois: 0, textos: {}, cor: null });
export const lerConfig = (f: Fila, guildId: string) => lerModulo(guildId, f.id, padrao);
export const mudarConfig = (f: Fila, guildId: string, mudar: (c: ConfigDaFila) => void) => mudarModulo(guildId, f.id, padrao, mudar);
/** As perguntas que valem agora: as de fábrica, com o que a equipe trocou (null = esta fila não pergunta nada). */
export const perguntasDaFila = (f: Fila, guildId: string): Perguntas | null => f.perguntas && { ...f.perguntas.textos, ...lerConfig(f, guildId).perguntas };
export const palavrasDosPresentes = (f: Fila, guildId: string): string => lerConfig(f, guildId).presentes ?? f.presente.palavras;
/** Os servidores com esta fila ligada. */
export const servidoresLigados = (f: Fila) => servidoresComModulo(f.id).filter((id) => lerConfig(f, id).ativo);

/** Outra fila que já usa esta categoria. Cada uma tem as suas: os pedidos de uma nunca vão parar na da outra. */
export const outraNaCategoria = (f: Fila, guildId: string, id: string): Fila | undefined =>
	FILAS.find((x) => x !== f && [lerConfig(x, guildId).categoriaId, lerConfig(x, guildId).arquivoId].includes(id));

/** Antes de apagar o canal, o cliente tem este tempo para ver que o pedido foi entregue. */
const MINIMO_PARA_APAGAR = 10;
/** Quantos minutos depois do fim eu cuido do canal, conforme o que estiver escolhido nessa hora. */
export const esperaAntesDeGuardar = (c: Pick<ConfigDaFila, 'depois' | 'espera'>) => (c.depois === 'apagar' ? Math.max(c.espera, MINIMO_PARA_APAGAR) : c.espera);

interface Canais {
	canais: string[];
}
const semCanais = (): Canais => ({ canais: [] });
const canaisDaFila = (f: Fila, guildId: string): readonly string[] => verModulo<Canais>(guildId, moduloDosCanais(f))?.canais ?? [];
/** De que fila é este canal (null = de nenhuma). */
export const filaDoCanal = (guildId: string, canalId: string): Fila | null => FILAS.find((f) => canaisDaFila(f, guildId).includes(canalId)) ?? null;
export function guardarCanais(f: Fila, guildId: string, canais: string[]) {
	const antes = canaisDaFila(f, guildId);
	if (antes.length === canais.length && canais.every((id) => antes.includes(id))) return;
	mudarModulo(guildId, moduloDosCanais(f), semCanais, (c) => void (c.canais = canais));
}
