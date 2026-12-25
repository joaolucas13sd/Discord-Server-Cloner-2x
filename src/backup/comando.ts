import { InteractionContextType, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';
import { icone } from '../emojis';
import type { Funcao } from '../permissoes';
import { ruim } from '../util/texto';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerBackup, versoesDe } from './dados';
import { antesDeFazer, fazerAMao, painelBackup, telaComparar, telaConfigurar, telaConfirmar, telaHistorico, telaRestaurar, telaVerificar } from './painel';

/** /backup: as telas de Proteção → Backup, direto no comando. Só o dono e quem tem Administrador. */

const VERSAO = 'O número da versão (veja em /backup historico)';
export const data = new SlashCommandBuilder()
	.setName('backup')
	.setDescription('Backup do servidor: criar, restaurar, verificar e comparar (só administradores)')
	.setContexts(InteractionContextType.Guild)
	.addSubcommand((s) => s.setName('criar').setDescription('Faz um backup agora'))
	.addSubcommand((s) => s.setName('restaurar').setDescription('Recria o que falta no servidor (mostro tudo antes de começar)').addIntegerOption((o) => o.setName('versao').setDescription(VERSAO).setMinValue(1)))
	.addSubcommand((s) => s.setName('historico').setDescription('As versões, as restaurações, o que mudou no servidor e os registros guardados'))
	.addSubcommand((s) => s.setName('verificar').setDescription('Confere os backups, os canais, os registros e os módulos'))
	.addSubcommand((s) => s.setName('status').setDescription('O último backup, o próximo e os problemas'))
	.addSubcommand((s) =>
		s
			.setName('comparar')
			.setDescription('O que mudou entre uma versão e agora, ou entre duas versões')
			.addIntegerOption((o) => o.setName('de').setDescription(`${VERSAO}; sem isto, a última`).setMinValue(1))
			.addIntegerOption((o) => o.setName('com').setDescription('A outra versão; sem isto, o servidor agora').setMinValue(1)),
	)
	.addSubcommand((s) => s.setName('configurar').setDescription('Backup automático, recuperação automática e pausa'));

export const funcao: Funcao = 'protecao';

async function responder(i: ChatInputCommandInteraction<'cached'>): Promise<Painel> {
	const { guild } = i;
	switch (i.options.getSubcommand()) {
		case 'criar':
			return antesDeFazer(guild) ?? painelBackup(guild, await fazerAMao(guild, i.user.id));
		case 'restaurar': {
			const n = i.options.getInteger('versao');
			if (n === null) return telaRestaurar(guild, i.user.id);
			const b = versoesDe(guild.id).some((v) => v.n === n) ? lerBackup(guild.id, n) : null;
			return b ? telaConfirmar(guild, b, n) : telaRestaurar(guild, i.user.id, ruim(`a versão ${n} não existe mais, ou está estragada`));
		}
		case 'historico':
			return telaHistorico(guild);
		case 'verificar':
			return telaVerificar(guild);
		case 'comparar':
			return telaComparar(guild, i.options.getInteger('de'), i.options.getInteger('com'));
		case 'configurar':
			return telaConfigurar(guild);
		default:
			return painelBackup(guild);
	}
}

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	await i.deferReply({ flags: FLAGS_PAINEL_NOVO });
	const p = await responder(i).catch((e) => painelBackup(i.guild, `${icone('aviso')} Não consegui: ${explicarErro(e)}.`));
	await i.editReply({ ...p, flags: FLAGS_PAINEL });
}
