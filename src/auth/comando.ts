import { InteractionContextType, MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';
import type { Funcao } from '../permissoes';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO } from '../util/ui';
import { problemaDoBanco } from './banco';
import { painelAuth } from './painel';
import { painelPessoa } from './painel-pessoas';

/** /auth: o painel do Auth, ou direto a conta de alguém. */

export const data = new SlashCommandBuilder()
	.setName('auth')
	.setDescription('Painel do Auth: a verificação das contas, os cargos, os usuários e o histórico')
	.setContexts(InteractionContextType.Guild)
	.addUserOption((o) => o.setName('pessoa').setDescription('Mostra a conta desta pessoa'));
export const funcao: Funcao = 'auth';

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	const pessoa = i.options.getUser('pessoa');
	if (!pessoa || problemaDoBanco()) return i.reply({ ...painelAuth(i.member), flags: FLAGS_PAINEL_NOVO });
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	return i.editReply({ ...(await painelPessoa(i, pessoa.id)), flags: FLAGS_PAINEL });
}
