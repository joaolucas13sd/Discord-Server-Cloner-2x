import type { Attachment, Message } from 'discord.js';
import { textoDosComponentes } from '../tickets/transcript';
import { anonimizar } from './anonimizar';

/** O que a IA lê de uma mensagem do Discord: o texto, as imagens, a quem ela responde e se chamou o bot. */

const TIPOS_DE_IMAGEM = /^image\/(png|jpe?g|gif|webp)\b/i;
const MAX_IMAGEM = 5 * 1024 * 1024;

/** A IA consegue abrir este arquivo? */
export const ehImagem = (a: Pick<Attachment, 'contentType' | 'size'>) => !!a.contentType && TIPOS_DE_IMAGEM.test(a.contentType) && a.size <= MAX_IMAGEM;

/** As imagens que a pessoa mandou (até 3 por mensagem, até 5 MB cada). */
export const imagensDa = (m: Pick<Message, 'attachments'>): string[] =>
	[...m.attachments.values()]
		.filter(ehImagem)
		.slice(0, 3)
		.map((a) => a.url);

/** O texto da mensagem sem o rodapé que as respostas da IA tinham antes ("-# 🤖 Nome · assistente virtual"). */
export const semRodape = (texto: string) => texto.replace(/\n-# [^\n]*· assistente virtual\s*$/, '').trim();

/** Tem alguma letra ou número (fora emojis e menções)? Só emoji ou só menção não pede resposta. */
export const temTexto = (t: string) => /[\p{L}\p{N}]/u.test(t.replace(/<a?:\w+:\d+>|<(?:@[!&]?|#)\d+>/g, ''));

/** Como o bot aparece marcado no texto: @bot ou o cargo dele. Responder uma mensagem do bot também marca ele, mas sem escrever isso no texto: não conta. */
function marcacoesDoBot(m: Message<true>): string[] {
	const id = m.client.user.id;
	const cargo = m.guild.members.me?.roles.botRole?.id;
	return [`<@${id}>`, `<@!${id}>`, ...(cargo ? [`<@&${cargo}>`] : [])];
}
export const marcouOBot = (m: Message<true>) => marcacoesDoBot(m).some((x) => m.content.includes(x));
/** O texto com a marcação do bot trocada pelo nome da IA: ela entende que foi chamada (e não precisa do número do bot). */
export const comONomeDaIa = (m: Message<true>, nome: string) => marcacoesDoBot(m).reduce((t, x) => t.split(x).join(`@${nome}`), m.content).trim();

/** O texto de uma mensagem com painel (sem os ícones e as marcas), como a IA lê. */
export const textoDoPainel = (m: Pick<Message, 'components'>): string =>
	textoDosComponentes(m.components)
		.textos.join('\n')
		.replace(/<a?:\w+:\d+> ?/g, '')
		.replace(/^(#+|-#) /gm, '')
		.trim();

const DE_QUEM = { equipe: 'da equipe da loja', outra: 'de outra pessoa', propria: 'que ela mesma mandou' } as const;
/** A mensagem que a pessoa respondeu (com o "Responder" do Discord), para a IA entender a conversa. O que é dado pessoal não vai junto. */
export function contextoDaResposta(ref: Message, de: 'ia' | keyof typeof DE_QUEM): string {
	const t = anonimizar(ref.content.trim() ? semRodape(ref.content) : textoDoPainel(ref)).slice(0, 1500);
	if (!t) return '';
	return de === 'ia' ? `(Respondendo à resposta anterior do assistente: "${t}")\n` : `(Respondendo a esta mensagem ${DE_QUEM[de]}: "${t}")\n`;
}
