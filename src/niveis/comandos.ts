import { InteractionContextType, SlashCommandBuilder, type ChatInputCommandInteraction, type SlashCommandBooleanOption } from 'discord.js';
import { responderPerfil as responderPerfilDeAfiliado } from '../afiliados/perfil';
import { consultar } from '../clientes/consulta';
import { responderPerfil } from './perfil';

/** /perfil, /perfil_afiliado e /cliente. O perfil é sempre o de quem usou o comando: não há como pedir o de outra pessoa. */

type Comando = ChatInputCommandInteraction<'cached'>;
const mostrar = (o: SlashCommandBooleanOption) => o.setName('mostrar').setDescription('Mostrar para todos neste canal (sem isto, só você vê)');
const paraTodos = (i: Comando) => i.options.getBoolean('mostrar') ?? false;

export const perfil = {
	data: new SlashCommandBuilder().setName('perfil').setDescription('Mostra o seu perfil de cliente: total gasto, rank e cargos').setContexts(InteractionContextType.Guild).addBooleanOption(mostrar),
	funcao: null,
	executar: (i: Comando) => responderPerfil(i, i.guild, paraTodos(i)),
};

export const perfilDeAfiliado = {
	data: new SlashCommandBuilder().setName('perfil_afiliado').setDescription('Mostra o seu perfil de afiliado: vendas, rank e recompensas').setContexts(InteractionContextType.Guild).addBooleanOption(mostrar),
	funcao: null,
	executar: (i: Comando) => responderPerfilDeAfiliado(i, i.guild, paraTodos(i)),
};

export const cliente = {
	data: new SlashCommandBuilder()
		.setName('cliente')
		.setDescription('Perfil e consulta de clientes')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) => s.setName('perfil').setDescription('Mostra o seu perfil de cliente: total gasto, rank e cargos').addBooleanOption(mostrar))
		.addSubcommand((s) =>
			s
				.setName('consultar')
				.setDescription('Equipe: o cadastro, as compras e o nível de um cliente')
				.addUserOption((o) => o.setName('pessoa').setDescription('O cliente, neste servidor'))
				.addStringOption((o) => o.setName('id').setDescription('Ou o Discord ID dele').setMinLength(17).setMaxLength(20)),
		),
	/** Só /cliente consultar é da equipe, e ele confere quem usou. */
	funcao: null,
	executar: (i: Comando): Promise<unknown> => (i.options.getSubcommand() === 'consultar' ? consultar(i) : perfil.executar(i)),
};
