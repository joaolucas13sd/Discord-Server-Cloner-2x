import type { Guild } from 'discord.js';
import { escrito, registrarEvento, type Registro } from '../logs/registrar';
import type { Fila } from './fila';
import { linhasDosItens, valorDe, type Pedido } from './pedidos';

/** Os registros de cada fila: os de um pedido dizem qual é, o cliente, o produto, o valor, o canal e o entregador. */

type Linhas = NonNullable<Registro['linhas']>;
/** O tipo de produto, em todo registro da fila (só nas que têm um). */
export const linhasDoTipo = (f: Fila): Linhas => (f.produto ? [['Tipo de produto', f.produto.tipo]] : []);

const linhasDoPedido = (p: Pedido): Linhas => [
	['Pedido', `\`#${p.id}\`${p.teste ? ' (teste)' : ''}`],
	['Cliente', p.presente ? null : p.pessoa ? `<@${p.pessoa}>${p.cliente ? ` (${escrito(p.cliente, 80)})` : ''}` : p.cliente ? `${escrito(p.cliente, 80)}, sem Discord conectado no site` : 'sem Discord conectado no site'],
	['Presenteador', p.presente && (p.presenteador ? `<@${p.presenteador}>${p.presenteadorNome ? ` (${escrito(p.presenteadorNome, 80)})` : ''}` : p.presenteadorNome ? `${escrito(p.presenteadorNome, 80)}, sem Discord conectado no site` : 'sem Discord conectado no site')],
	['Presenteado', p.presente && (p.presenteado ? `<@${p.presenteado}>` : 'ainda não identificado')],
	['Produto', escrito(linhasDosItens(p).join(', '), 400)],
	['Impulsos', p.impulsos],
	['Servidor', p.servidor],
	['Valor', valorDe(p)],
	['Canal', p.canal && `<#${p.canal}>`],
	['Entregador', p.entregador && `<@${p.entregador}>`],
];

/** O que não é de um pedido só: os ajustes e a conversa com o site. */
export const registrarNaFila = (f: Fila, guild: Guild, evento: 'integracao' | 'ajustes', r: Registro) => registrarEvento(guild, `${f.id}.${evento}`, { ...r, linhas: [...linhasDoTipo(f), ...(r.linhas ?? [])] });

type EventoDoPedido = 'novo' | 'status' | 'entregue' | 'presente' | 'notificacao' | 'canal' | 'falha';
export const registrar = (guild: Guild, evento: EventoDoPedido, p: Pedido, r: Registro = {}) =>
	registrarEvento(guild, `${p.fila.id}.${evento}`, { ...r, linhas: [...linhasDoTipo(p.fila), ...linhasDoPedido(p), ...(r.linhas ?? [])] });
