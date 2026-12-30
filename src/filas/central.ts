import type { Guild } from 'discord.js';
import { problema } from '../entregues/banco';
import { apagarPublicacao, registrada } from '../entregues/motor';
import { lerProva, provaDo } from '../entregues/provas';
import { entregaDo, registrarEntrega } from '../entregues/registro';
import { comTrava } from '../util/trava';
import type { Fila } from './fila';
import { gravar, linhasDosItens, naFila, verPedido, type Pedido } from './pedidos';

/** As entregas das filas na Central de entregas: são os pedidos manuais dela. O registro, a publicação e a DM são de lá. */

/** A captura que o entregador conferiu, se esta fila pede uma (null = falta). */
export function provaConfirmada(p: Pedido): string | null {
	const prova = problema() ? null : provaDo(p.guild, p.fila.id, p.id);
	return prova?.confirmada && lerProva(prova.arquivo) ? prova.arquivo : null;
}

const nomeDe = (guild: Guild, id: string | null) => (id ? (guild.members.cache.get(id)?.user.username ?? null) : null);

/** Conta à Central que o pedido foi entregue, ou que voltou para a fila. Com o banco dela parado, o relógio repete. */
export const contarACentral = (f: Fila, guild: Guild, id: string): Promise<void> =>
	comTrava(`${f.id}-central:${guild.id}:${id}`, async () => {
		const p = verPedido(f, guild.id, id);
		if (!p?.registrar || problema()) return;
		if (p.situacao === 'entregue') {
			const { entrega, nova } = registrarEntrega({
				guild: guild.id,
				categoria: f.id,
				pedido: p.id,
				compra: p.compra,
				origem: 'manual',
				produto: linhasDosItens(p).join(', '),
				quantidade: p.impulsos,
				valor: p.total,
				moeda: p.moeda,
				dados: { compradoEm: p.aprovado },
				pessoa: p.pessoa,
				usuario: nomeDe(guild, p.pessoa),
				presenteador: p.presente ? p.presenteador : null,
				quem: p.entregador ? { id: p.entregador, nome: guild.members.cache.get(p.entregador)?.displayName ?? '' } : null,
				em: p.encerrado ?? p.mudou,
				prova: f.exigeProva ? provaConfirmada(p) : null,
			});
			if (nova) registrada(guild, entrega);
		} else {
			const entrega = entregaDo(guild.id, f.id, p.id);
			if (entrega?.situacao === 'entregue') await apagarPublicacao(guild, entrega.chave, p.entregador, naFila(p.situacao) ? 'o pedido voltou para a fila' : 'o pedido foi cancelado');
		}
		// Enquanto isso ele pode ter mudado de novo: aí fica para a próxima volta
		if (verPedido(f, guild.id, id)?.situacao === p.situacao) gravar(p, { registrar: false });
	});
