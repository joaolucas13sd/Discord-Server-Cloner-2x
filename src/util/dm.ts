import { DiscordAPIError, RESTJSONErrorCodes, type Client, type Guild, type MessageCreateOptions } from 'discord.js';
import { comVersaoSimples, falhaPassageira, umaVezSo } from './discord';
import { buscarMembro, buscarUsuario, naoRecebeDm } from './membros';
import { explicarErro } from './validacao';

/**
 * Uma DM que não pode sair em dobro nem ir para outro lugar: só `usuario.send`, com o mesmo código a cada tentativa.
 * O Discord só lembra do código por alguns minutos; se o bot caiu no meio do envio, procuro a mensagem na própria DM
 * antes de mandar de novo.
 */

type Falha = 'fechada' | 'fora' | 'sumiu' | 'recusada' | 'passageira';
export type ResultadoDaDm = { ok: true; mensagemId: string; canalId: string } | { ok: false; motivo: string; tipo: Falha; codigo?: number };

/** O motivo da falha, como o site entende. Só os três primeiros encerram o envio lá. */
export const MOTIVO_NO_SITE: Record<Falha, 'dm_fechada' | 'fora_do_servidor' | 'usuario_inexistente' | 'temporario'> = {
	fechada: 'dm_fechada',
	fora: 'fora_do_servidor',
	sumiu: 'usuario_inexistente',
	recusada: 'temporario',
	passageira: 'temporario',
};

const FORA = 'a pessoa não está no servidor';

/** `marca`: um texto que só esta mensagem tem. `desde`: quando comecei a mandar da outra vez, se não sei no que deu. */
export async function mandarDm(client: Client<true>, guild: Guild, pessoa: string, m: { completa: MessageCreateOptions; simples: () => MessageCreateOptions }, o: { codigo: string; marca: string; desde?: number }): Promise<ResultadoDaDm> {
	try {
		const usuario = await buscarUsuario(client, pessoa);
		if (!usuario) return { ok: false, tipo: 'sumiu', motivo: 'a conta do Discord não existe mais' };
		if (o.desde) {
			const dm = await usuario.createDM();
			const ultimas = await dm.messages.fetch({ limit: 50, cache: false });
			const ja = ultimas.find((x) => x.author.id === client.user.id && x.createdTimestamp >= o.desde! - 5000 && JSON.stringify(x.components.map((c) => c.toJSON())).includes(o.marca));
			if (ja) return { ok: true, mensagemId: ja.id, canalId: ja.channelId };
		}
		const enviada = await comVersaoSimples(m.completa, m.simples, (x) => usuario.send({ ...x, ...umaVezSo(o.codigo) }));
		return { ok: true, mensagemId: enviada.id, canalId: enviada.channelId };
	} catch (e) {
		const codigo = e instanceof DiscordAPIError && typeof e.code === 'number' ? e.code : undefined;
		if (codigo === RESTJSONErrorCodes.UnknownUser) return { ok: false, tipo: 'sumiu', codigo, motivo: 'a conta do Discord não existe mais' };
		if (codigo === RESTJSONErrorCodes.CannotSendMessagesToThisUserDueToHavingNoMutualGuilds) return { ok: false, tipo: 'fora', codigo, motivo: FORA };
		if (naoRecebeDm(e)) {
			// O Discord usa o mesmo código para a DM fechada e para quem saiu do servidor
			const membro = await buscarMembro(guild, pessoa).catch(() => undefined);
			return membro === null ? { ok: false, tipo: 'fora', codigo, motivo: FORA } : { ok: false, tipo: 'fechada', codigo, motivo: 'DM fechada ou bot bloqueado' };
		}
		return { ok: false, tipo: falhaPassageira(e) ? 'passageira' : 'recusada', codigo, motivo: explicarErro(e) };
	}
}
