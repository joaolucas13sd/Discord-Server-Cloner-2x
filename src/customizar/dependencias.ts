import { ChannelType } from 'discord.js';
import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { ID_CALL, MODULO_CALL, definirCall, lerCall } from './call';

declararModulo({
	id: 'call',
	nome: 'Customizar e call',
	emoji: 'customizar',
	ordem: 110,
	funcao: 'customizar',
	abrir: ID_CALL.inicio,
	canais: (guild) => {
		const c = lerCall(guild.id);
		return [
			{
				id: 'call',
				nome: 'Call do bot',
				descricao: 'O canal de voz onde eu fico. Se eu já estiver numa call, mudo na hora.',
				emoji: 'call',
				tipos: [ChannelType.GuildVoice, ChannelType.GuildStageVoice],
				precisa: ['ViewChannel', 'Connect'],
				vazio: 'nenhuma',
				obrigatorio: c.ativo,
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCall(guild, id ?? null),
			},
		];
	},
	logs: [
		{ id: 'identidade', nome: 'Aparência do bot mudou', descricao: 'Quem trocou o apelido, a foto, o banner ou o status.', emoji: 'customizar' },
		{ id: 'entrou', nome: 'Entrou ou saiu da call', descricao: 'Quem me chamou ou me tirou da call pelo painel.', emoji: 'call', desligado: true },
	],
	alteracoes: [{ dados: MODULO_CALL, campos: { ativo: 'Bot na call', canalId: 'Call do bot', mutado: 'Microfone desligado', surdo: 'Áudio desligado' } }],
	problemas: (guild) => {
		const c = lerCall(guild.id);
		return c.ativo ? erroGuardado(c.ultimoErro) : [];
	},
});
