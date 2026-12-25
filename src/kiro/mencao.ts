import type { Message } from 'discord.js';
import { comONomeDaIa, contextoDaResposta, imagensDa, marcouOBot, temTexto } from '../ia/mensagem';
import { verIa } from '../ia/dados';
import { ehDaEquipe } from '../tickets/atendimento';
import { verTickets } from '../tickets/dados';
import { semRespostaNoCanal } from '../tickets/eventos';
import { trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { atenderMensagem, ehRespostaPara } from './conversa';
import { atendeQuemMarca, nomeDoKiro } from './dados';

/** Quem marca o bot, ou responde uma resposta que o Kiro deu a essa pessoa, conversa com ele em qualquer canal. */

const MAX_LETRAS = 2000;

/** Os tickets e os canais de dúvidas têm as regras deles (tickets/eventos.ts). */
const temDono = (m: Message<true>) => !!verTickets(m.guildId)?.abertos[m.channelId] || (verIa(m.guildId).ligada && verIa(m.guildId).duvidas.canais.includes(m.channelId));

export async function aoMensagemKiro(m: Message): Promise<void> {
	if (!m.inGuild() || m.author.bot || m.webhookId || m.system) return;
	const marcou = marcouOBot(m);
	if (!marcou && !ehRespostaPara(m.reference?.messageId ?? '', m.author.id)) return;
	if (!atendeQuemMarca(m.guildId) || temDono(m)) return;
	const nome = nomeDoKiro(m.guildId);
	const ref = m.reference?.messageId ? await m.fetchReference().catch(() => null) : null;
	const imagens = imagensDa(m);
	const doBot = ref?.author.id === m.client.user.id;
	const contexto = ref ? contextoDaResposta(ref, doBot ? 'ia' : ref.author.id === m.author.id ? 'propria' : ref.member && ehDaEquipe(ref.member) ? 'equipe' : 'outra') : '';
	// Marcou e não escreveu nada: não há o que perguntar à IA
	if (!temTexto(m.content) && !imagens.length && !contexto) {
		if (!marcou) return;
		await m.reply({ content: `Oi, ${trecho(m.member?.displayName ?? m.author.displayName, 40)}! Sou ${nome}. Me diga do seu jeito o que você precisa: preço, estoque, um pedido, uma dúvida…`, allowedMentions: { parse: [], repliedUser: true } }).catch((e) => console.warn('Kiro: não consegui responder quem me marcou:', explicarErro(e)));
		return;
	}
	await atenderMensagem(m, { texto: `${contexto}${comONomeDaIa(m, nome).slice(0, MAX_LETRAS)}`, imagens, semResposta: (r) => semRespostaNoCanal(m.guild, r) });
}
