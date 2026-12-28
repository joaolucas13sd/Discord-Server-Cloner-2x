import { InteractionContextType, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';
import { registrarNegado } from '../logs/negado';
import { painelSemPermissao } from '../permissoes';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO } from '../util/ui';
import { podeAbrir, telaInicial } from './painel';

/** /entregas: a Central para os administradores; os pedidos e as próprias entregas para os entregadores. Confere aqui quem usa. */
export const data = new SlashCommandBuilder().setName('entregas').setDescription('Equipe: os pedidos para entregar e as entregas feitas').setContexts(InteractionContextType.Guild);
export const funcao = undefined;

export async function executar(i: ChatInputCommandInteraction<'cached'>): Promise<void> {
	if (!podeAbrir(i.member)) {
		registrarNegado(i, '`/entregas`');
		await i.reply({ ...painelSemPermissao('entregues'), flags: FLAGS_PAINEL_NOVO });
		return;
	}
	await i.deferReply({ flags: FLAGS_PAINEL_NOVO });
	await i.editReply({ ...(await telaInicial(i.member)), flags: FLAGS_PAINEL });
}
