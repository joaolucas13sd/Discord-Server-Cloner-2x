import type { Guild } from 'discord.js';
import { escrito, registrarEvento, type Registro } from '../logs/registrar';
import { linhasDosItens, valorDe, type PedidoNitro } from './pedidos';

/** Os registros da fila: todos dizem o pedido, o cliente, o produto, o valor, o canal e o entregador. */

type EventoDaFila = 'novo' | 'status' | 'entregue' | 'notificacao' | 'canal' | 'falha';

const linhasDoPedido = (p: PedidoNitro): NonNullable<Registro['linhas']> => [
	['Pedido', `\`#${p.id}\`${p.teste ? ' (teste)' : ''}`],
	['Cliente', p.pessoa ? `<@${p.pessoa}>${p.cliente ? ` (${escrito(p.cliente, 80)})` : ''}` : p.cliente ? `${escrito(p.cliente, 80)}, sem Discord conectado no site` : 'sem Discord conectado no site'],
	['Produto', escrito(linhasDosItens(p).join(', '), 400)],
	['Valor', valorDe(p)],
	['Canal', p.canal && `<#${p.canal}>`],
	['Entregador', p.entregador && `<@${p.entregador}>`],
];

export const registrar = (guild: Guild, evento: EventoDaFila, p: PedidoNitro, r: Registro = {}) => registrarEvento(guild, `nitro.${evento}`, { ...r, linhas: [...linhasDoPedido(p), ...(r.linhas ?? [])] });
