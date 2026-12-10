import { randomBytes } from 'node:crypto';
import { lerModulo, salvarModulo, verModulo } from '../armazenamento';
import type { ConfigEstoque, PedidoEstoque } from '../tipos';

const MODULO = 'estoque';
const MODULO_PEDIDOS = 'estoque_pedidos';
/** Pedidos guardados por servidor (quando passa disso, os mais antigos saem). */
export const LIMITE_PEDIDOS = 500;
/** Maior espera entre pedidos que dá para escolher, em minutos (24 horas). */
export const MAX_COOLDOWN = 24 * 60;

export const PADRAO_ESTOQUE = {
	titulo: 'Solicitar Produtos para Estoque',
	descricao: 'Peça um novo produto para que a equipe avalie e adicione à loja.',
	botao: 'Solicitar Produto',
	cooldown: 3,
	cor: 0xffffff,
} as const;

const padrao = (): ConfigEstoque => ({
	canalLogs: null,
	mensagem: null,
	...PADRAO_ESTOQUE,
	total: 0,
	avisados: 0,
});

/** Uma cópia da configuração (para mudar, use salvarConfig). */
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO, padrao);
export const salvarConfig = (guildId: string, c: ConfigEstoque, opcoes?: { logo?: boolean }) => salvarModulo(guildId, MODULO, c, opcoes);

/** Os pedidos guardados, do mais antigo ao mais novo. Não mude a lista: use as funções abaixo. */
export const verPedidos = (guildId: string): readonly PedidoEstoque[] => verModulo<PedidoEstoque[]>(guildId, MODULO_PEDIDOS) ?? [];

export const obterPedido = (guildId: string, id: string): PedidoEstoque | undefined => {
	const p = verPedidos(guildId).find((x) => x.id === id);
	return p && { ...p };
};

export function novoIdDePedido(guildId: string): string {
	let id: string;
	do id = randomBytes(4).toString('hex');
	while (obterPedido(guildId, id));
	return id;
}

/** Guarda o pedido (depois que ele chegou no canal de logs) e conta mais um no total. */
export function guardarPedido(guildId: string, p: PedidoEstoque) {
	salvarModulo(guildId, MODULO_PEDIDOS, [...verPedidos(guildId), p].slice(-LIMITE_PEDIDOS), { logo: false });
	const c = lerConfig(guildId);
	c.total++;
	salvarConfig(guildId, c);
}

/** Marca que o cliente foi avisado do reestoque e conta mais um aviso. */
export function marcarAvisado(guildId: string, id: string, porId: string): PedidoEstoque | undefined {
	const pedidos = verPedidos(guildId).map((x) => ({ ...x }));
	const p = pedidos.find((x) => x.id === id);
	if (!p) return undefined;
	p.avisadoEm = Date.now();
	p.avisadoPor = porId;
	salvarModulo(guildId, MODULO_PEDIDOS, pedidos, { logo: false });
	const c = lerConfig(guildId);
	c.avisados++;
	salvarConfig(guildId, c);
	return { ...p };
}

/** Quando a pessoa pode pedir de novo (0 = já pode). */
export function liberadoEm(guildId: string, userId: string, cooldown: number, agora = Date.now()): number {
	if (cooldown <= 0) return 0;
	const pedidos = verPedidos(guildId);
	for (let k = pedidos.length - 1; k >= 0; k--) {
		if (pedidos[k].userId !== userId) continue;
		const fim = pedidos[k].criadoEm + cooldown * 60_000;
		return fim > agora ? fim : 0;
	}
	return 0;
}

/** Pedidos que ainda esperam o aviso de reestoque. */
export const aguardando = (guildId: string) => verPedidos(guildId).filter((p) => !p.avisadoEm).length;
