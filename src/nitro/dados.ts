import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';

/** A configuração da fila de entregas do Nitro. Os pedidos ficam no banco (src/nitro/pedidos.ts). */

export const MODULO_NITRO = 'nitro';
/** Os canais que a fila criou, fora do banco para o backup saber, mesmo com ele fechado, que são passageiros. */
export const MODULO_CANAIS = 'nitro_canais';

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

/** Os textos da mensagem do canal. `{cliente}`, `{pedido}` e `{produto}` viram os dados do pedido. */
export const TEXTOS = {
	topo: '{cliente} Aguarde a entrega, ela será realizada neste mesmo canal.',
	titulo: '📦 Pagamento confirmado',
	entrega: 'A equipe da Rei Dos Nitros finalizará a entrega neste mesmo canal.\nAguarde o atendimento de um entregador.',
	fim: '{cliente} Seu pedido foi entregue. Obrigado por comprar na Rei Dos Nitros!',
} as const;
export type Textos = Record<keyof typeof TEXTOS, string>;
export const MAX_TEXTO: Record<keyof Textos, number> = { topo: 300, titulo: 100, entrega: 600, fim: 600 };
/** A barra do cartão, como na referência. */
export const COR_PADRAO = 0xffffff;

export const LIMITES = { espera: [0, 10_080], apagarDepois: [0, 365], entregadores: 10 } as const;

export interface ConfigNitro {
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
	cor: number | null;
}
const padrao = (): ConfigNitro => ({ ativo: false, desde: null, entregadores: [], marcar: false, assumirAoEscrever: true, categoriaId: null, arquivoId: null, depois: 'arquivar', espera: 0, apagarDepois: 0, textos: {}, cor: null });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_NITRO, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigNitro) => void) => mudarModulo(guildId, MODULO_NITRO, padrao, mudar);
export const servidoresComNitro = () => servidoresComModulo(MODULO_NITRO).filter((id) => lerConfig(id).ativo);

/** Antes de apagar o canal, o cliente tem este tempo para ver que o pedido foi entregue. */
const MINIMO_PARA_APAGAR = 10;
/** Quantos minutos depois do fim o canal é arquivado ou apagado (null = fica como está). */
export const esperaAntesDeGuardar = (c: Pick<ConfigNitro, 'depois' | 'espera'>) => (c.depois === 'manter' ? null : c.depois === 'apagar' ? Math.max(c.espera, MINIMO_PARA_APAGAR) : c.espera);

interface Canais {
	canais: string[];
}
const semCanais = (): Canais => ({ canais: [] });
const canaisDaFila = (guildId: string): readonly string[] => verModulo<Canais>(guildId, MODULO_CANAIS)?.canais ?? [];
export const ehCanalDaFila = (guildId: string, canalId: string) => canaisDaFila(guildId).includes(canalId);
export function guardarCanais(guildId: string, canais: string[]) {
	const antes = canaisDaFila(guildId);
	if (antes.length === canais.length && canais.every((id) => antes.includes(id))) return;
	mudarModulo(guildId, MODULO_CANAIS, semCanais, (c) => void (c.canais = canais));
}
