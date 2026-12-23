import type { Client, MessageCreateOptions } from 'discord.js';
import { comVersaoSimples, falhaPassageira, umaVezSo } from '../util/discord';
import { buscarUsuario, naoRecebeDm } from '../util/membros';
import { explicarErro } from '../util/validacao';

/**
 * Uma DM que não pode sair em dobro nem ir para outro lugar: só `usuario.send`, com o mesmo código a cada tentativa.
 * O Discord só lembra do código por alguns minutos; se o bot caiu no meio do envio, procuro a mensagem na própria DM
 * antes de mandar de novo.
 */

export type ResultadoDaDm = { ok: true; mensagemId: string } | { ok: false; motivo: string; tipo: 'fechada' | 'sumiu' | 'recusada' | 'passageira' };

/** `marca`: um texto que só esta mensagem tem. `desde`: quando comecei a mandar da outra vez, se não sei no que deu. */
export async function mandarDm(client: Client<true>, pessoa: string, m: { completa: MessageCreateOptions; simples: () => MessageCreateOptions }, o: { codigo: string; marca: string; desde?: number }): Promise<ResultadoDaDm> {
	try {
		const usuario = await buscarUsuario(client, pessoa);
		if (!usuario) return { ok: false, tipo: 'sumiu', motivo: 'a conta do Discord não existe mais' };
		if (o.desde) {
			const dm = await usuario.createDM();
			const ultimas = await dm.messages.fetch({ limit: 50, cache: false });
			const ja = ultimas.find((x) => x.author.id === client.user.id && x.createdTimestamp >= o.desde! - 5000 && JSON.stringify(x.components.map((c) => c.toJSON())).includes(o.marca));
			if (ja) return { ok: true, mensagemId: ja.id };
		}
		const enviada = await comVersaoSimples(m.completa, m.simples, (x) => usuario.send({ ...x, ...umaVezSo(o.codigo) }));
		return { ok: true, mensagemId: enviada.id };
	} catch (e) {
		if (naoRecebeDm(e)) return { ok: false, tipo: 'fechada', motivo: 'DM fechada, bot bloqueado ou nenhum servidor em comum' };
		return { ok: false, tipo: falhaPassageira(e) ? 'passageira' : 'recusada', motivo: explicarErro(e) };
	}
}
