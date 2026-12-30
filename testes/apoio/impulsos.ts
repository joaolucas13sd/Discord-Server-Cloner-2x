/* A fila dos Impulsos Discord nos testes. A entrega é num servidor do cliente, e a equipe também tem um canal com todos os pedidos. */
import { IMPULSOS } from '../../src/filas/impulsos';
import { comoJson } from './discord';
import { daFila, mod } from './filas';

export { IMPULSOS };
export { apagar, apagarMensagens, calma, escreve, mod, pode } from './filas';
export const CONVITE = 'https://discord.gg/exemplo';
const fila = daFila(IMPULSOS, {
	aviso: 'ibe',
	pedido: (codigo) => `ord_${codigo}0000400080000000000000a1`,
	cliente: { discord_usuario: 'lorena', email: 'lo***@exemplo.com' },
	item: { produto_id: 'prod_impulsos', produto: 'Impulsos Servidor', opcao: '14 Impulsos Discord (MENSAL)', descricao: null, impulsos: 14 },
});
export const { canaisDosPedidos, canalDe, cartoes, conferirDocumento, loja, reiniciar, relogio, ver, volta } = fila;
/** O que o site manda nesta fila além do comum. */
const extras = { fila: 'discord_boost', servidor: CONVITE, impulsos: 14, entrega: { situacao: 'aguardando', texto: 'AGUARDANDO ENTREGA MANUAL' } };
export const comprar = (pessoa: string | null, mais: any = {}) => fila.comprar(pessoa, { ...extras, ...mais });
export const mudarNoSite = (id: string, pessoa: string | null, sequencia: number, mais: any = {}) => fila.mudarNoSite(id, pessoa, sequencia, { ...extras, ...mais });

/** O canal da equipe, e as mensagens de um pedido nele. */
export const quadroDe = (g: any) => g.channels.cache.get(mod('filas/dados').lerConfig(IMPULSOS, g.id).quadroId);
export const noQuadro = (g: any, id: string, c = quadroDe(g)) => c.mensagens.filter((m: any) => m.p && comoJson(m.p).includes(`"ipl:status:${id}"`));
