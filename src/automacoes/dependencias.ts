import { ChannelType } from 'discord.js';
import { FUSO } from '../agendamentos/tempo';
import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { definirCanalDosConvites, faltasDosConvites, lerConvites } from './convites';
import { lerEnviarDm, pendenciasDoEnviarDm } from './enviar-dm';
import { definirCanaisDosFeedbacks, lerFeedbacks } from './feedbacks';
import { definirCanalDoLock, regrasDoLock } from './lock';

const hora = (minutos: number) => `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

declararModulo({
	id: 'lock',
	nome: 'Lock-Unlock',
	emoji: 'cadeado',
	ordem: 100,
	funcao: 'automacoes',
	abrir: 'lock:inicio',
	canais: (guild) =>
		regrasDoLock(guild.id).map((r) => ({
			id: `regra.${r.id}`,
			nome: `Canal que fecha às ${hora(r.fecha)} e abre às ${hora(r.abre)}`,
			descricao: `${r.ativo ? 'Ligado' : 'Desligado'} · horário de ${FUSO}. Ao trocar, eu abro o canal de antes se ele estiver fechado.`,
			emoji: 'cadeado',
			sempre: true,
			obrigatorio: r.ativo,
			precisa: ['ViewChannel', 'ManageRoles'],
			ids: soIds(r.canalId),
			problema: r.ativo ? (erroGuardado(r.ultimoErro)[0] ?? null) : null,
			salvar: ([id]) => definirCanalDoLock(guild, r.id, id),
		})),
	logs: [
		{ id: 'fechado', nome: 'Canal fechado', descricao: 'Qual canal fechou e se foi pelo horário ou por alguém.', emoji: 'cadeado' },
		{ id: 'aberto', nome: 'Canal aberto', descricao: 'Qual canal abriu e se foi pelo horário ou por alguém.', emoji: 'cadeado_aberto' },
	],
	alteracoes: [{ dados: 'lock', campos: {}, listas: [{ caminho: 'regras', nome: 'Horário do Lock-Unlock', titulo: 'canalId', ignorar: ['estado', 'anterior', 'manual', 'ultimoAvisoId', 'ultimoErro'] }] }],
});

declararModulo({
	id: 'convites',
	nome: 'Invite Tracker',
	emoji: 'convite',
	ordem: 102,
	funcao: 'automacoes',
	abrir: 'conv:inicio',
	canais: (guild) => {
		const c = lerConvites(guild.id);
		return [
			{
				id: 'canal',
				nome: 'Canal do Invite Tracker',
				descricao: 'Mostra quem convidou cada pessoa que entra.',
				emoji: 'convite',
				vazio: 'nenhum: fica desligado',
				obrigatorio: c.ativo,
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCanalDosConvites(guild, id ?? null),
			},
		];
	},
	alteracoes: [{ dados: 'convites', campos: { ativo: 'Invite Tracker', canalId: 'Canal do Invite Tracker', mensagem: 'Mensagem', mensagemDesconhecido: 'Mensagem sem convite', mensagemVanity: 'Mensagem da URL do servidor', recompensas: 'Recompensas' } }],
	problemas: (guild) => (lerConvites(guild.id).ativo ? faltasDosConvites(guild) : []),
});

declararModulo({
	id: 'feedbacks',
	nome: 'Monitor de feedbacks',
	emoji: 'feedback',
	ordem: 104,
	funcao: 'automacoes',
	abrir: 'fb:inicio',
	canais: (guild) => {
		const c = lerFeedbacks(guild.id);
		return [
			{
				id: 'canais',
				nome: 'Canais de feedback',
				descricao: 'Reajo aos feedbacks destes canais e aviso quando um é negativo.',
				emoji: 'feedback',
				max: 5,
				tipos: [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum],
				precisa: ['ViewChannel', 'AddReactions', 'ReadMessageHistory'],
				vazio: 'nenhum: fica desligado',
				obrigatorio: c.ativo,
				ids: c.canais,
				salvar: (ids) => definirCanaisDosFeedbacks(guild, ids),
			},
		];
	},
	logs: [{ id: 'negativo', nome: 'Feedback negativo', descricao: 'Quem escreveu, o canal e o texto. O alerta na DM continua igual.', emoji: 'feedback_negativo' }],
	alteracoes: [{ dados: 'feedbacks', campos: { ativo: 'Monitor de feedbacks', canais: 'Canais de feedback', emojis: 'Reações', alertarNegativos: 'Alertas de feedback negativo', destinatarios: 'Quem recebe os alertas' } }],
});

declararModulo({
	id: 'enviar_dm',
	nome: 'DM de entrada',
	emoji: 'email',
	ordem: 106,
	funcao: 'automacoes',
	abrir: 'edm:inicio',
	logs: [{ id: 'resultado', nome: 'DM de entrada mandada', descricao: 'Quem entrou e se a DM chegou.', emoji: 'email', desligado: true }],
	alteracoes: [{ dados: 'enviar-dm', campos: { ativo: 'DM de entrada', titulo: 'Título da DM', mensagem: 'Mensagem da DM' } }],
	problemas: (guild) => {
		const c = lerEnviarDm(guild.id);
		return c.ativo ? [...pendenciasDoEnviarDm(guild).map((x) => `falta ${x}`), ...erroGuardado(c.ultimoErro)] : [];
	},
});
