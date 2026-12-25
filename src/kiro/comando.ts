import { InteractionContextType, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';
import { icone } from '../emojis';
import { ehImagem } from '../ia/mensagem';
import { podeUsar } from '../permissoes';
import { ruim } from '../util/texto';
import { FLAGS_PAINEL_NOVO, container, painel, texto } from '../util/ui';
import { atenderInteracao, formularioDaPergunta } from './conversa';
import { kiroLigado, nomeDoKiro, verKiro } from './dados';
import { porQueParou } from './painel';

/** /kiro: a conversa particular com a IA. Qualquer pessoa usa; o que ela pode pedir depende do nível dela. */

export const data = new SlashCommandBuilder()
	.setName('kiro')
	.setDescription('Fale com a inteligência artificial da loja (só você vê a conversa)')
	.setContexts(InteractionContextType.Guild)
	.addStringOption((o) => o.setName('pergunta').setDescription('Escreva do seu jeito: uma dúvida, um pedido, um produto…').setMaxLength(1000))
	.addAttachmentOption((o) => o.setName('imagem').setDescription('Uma imagem para eu ver (PNG, JPG, GIF ou WebP, até 5 MB)'));

export const funcao = null;

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	const nome = nomeDoKiro(i.guildId);
	const avisar = (t: string) => i.reply({ ...painel(container([texto(t)])), flags: FLAGS_PAINEL_NOVO });
	if (!kiroLigado(i.guildId)) {
		if (!podeUsar(i.member, 'kiro', i.memberPermissions)) return avisar(`${icone('pausar')} ${nome} está desligado neste servidor agora. Se precisar de ajuda, abra um ticket.`);
		return avisar(`${icone('pausar')} ${nome} está ${verKiro(i.guildId).ativo ? `parado: ${porQueParou(i.guildId).join(' · ')}. Veja` : 'desligado. Ligue'} em **/painel → Kiro**.`);
	}
	const pergunta = i.options.getString('pergunta')?.trim() ?? '';
	const imagem = i.options.getAttachment('imagem');
	if (imagem && !ehImagem(imagem)) return avisar(ruim('só consigo ver imagens PNG, JPG, GIF ou WebP de até 5 MB'));
	if (!pergunta && !imagem) return i.showModal(formularioDaPergunta(nome));
	await i.deferReply({ flags: FLAGS_PAINEL_NOVO });
	return atenderInteracao(i, pergunta, imagem ? [imagem.url] : []);
}
