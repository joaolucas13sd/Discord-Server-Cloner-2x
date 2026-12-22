import { estado } from '../estado';
import { declararModulo } from '../registro/registro';
import { definirCargosDoAntiRaid, definirLogsDoAntiRaid, lerAntiRaid, PROTECOES } from './antiraid';
import { definirArmadilha, definirLogsDaModeracao, definirWhitelist, lerModeracao } from './moderacao';

const PUNICAO = { 'punicao.tipo': 'punição', 'punicao.minutos': 'minutos de castigo' };
const com = (de: string, nome: string, campos: Record<string, string>) => Object.fromEntries(Object.entries({ ...campos, ...PUNICAO }).map(([k, v]) => [`${de}.${k}`, `${nome}: ${v}`]));

declararModulo({
	id: 'moderacao',
	nome: 'Moderação',
	emoji: 'moderacao',
	ordem: 120,
	funcao: 'protecao',
	abrir: 'mod:inicio',
	cargos: (guild) => [
		{
			id: 'whitelist',
			nome: 'Cargos que podem mandar convites',
			descricao: 'O anti-invite não apaga os convites de quem tem um destes cargos.',
			emoji: 'verificado',
			max: 10,
			vazio: 'só a equipe',
			ids: lerModeracao(guild.id).convites.whitelist,
			salvar: (ids) => definirWhitelist(guild.id, ids),
		},
	],
	canais: (guild) => {
		const c = lerModeracao(guild.id);
		return [
			{
				id: 'armadilha',
				nome: 'Canais armadilha',
				descricao: 'Quem escreve num destes canais é punido na hora (contas invadidas escrevem em todos).',
				emoji: 'armadilha',
				max: 5,
				precisa: ['ViewChannel', 'ManageMessages'],
				vazio: 'nenhum: armadilha desativada',
				obrigatorio: c.armadilha.ativo,
				ids: c.armadilha.canais,
				salvar: (ids) => definirArmadilha(guild.id, ids),
			},
		];
	},
	logs: [
		{ id: 'selfbot', nome: 'Self-bot detectado', descricao: 'Quem mandou a mesma imagem ou link em vários canais e a punição.', emoji: 'selfbot' },
		{ id: 'convite', nome: 'Convite apagado', descricao: 'Quem mandou convite de outro servidor e a punição.', emoji: 'sem_link' },
		{ id: 'armadilha', nome: 'Caiu na armadilha', descricao: 'Quem escreveu no canal armadilha e a punição.', emoji: 'armadilha' },
	],
	canalDosLogs: { ler: (id) => lerModeracao(id).canalLogs, salvar: (guild, id) => void definirLogsDaModeracao(guild.id, id) },
	alteracoes: [
		{
			dados: 'moderacao',
			campos: {
				canalLogs: 'Canal de logs da Moderação',
				...com('selfbot', 'Self-bot', { ativo: 'proteção', limite: 'limite', limiteSuspeito: 'limite suspeito', segundos: 'segundos' }),
				...com('convites', 'Anti-invite', { ativo: 'proteção', whitelist: 'cargos liberados' }),
				...com('armadilha', 'Canal armadilha', { ativo: 'proteção', canais: 'canais' }),
			},
		},
	],
	problemas: (guild) => {
		const c = lerModeracao(guild.id);
		return (c.selfbot.ativo || c.convites.ativo) && !estado.intentConteudo ? ['para eu ler as mensagens, ative **Message Content Intent** no Developer Portal (seu aplicativo → Bot) e me reinicie'] : [];
	},
});

declararModulo({
	id: 'antiraid',
	nome: 'Anti-Raid',
	emoji: 'raid',
	ordem: 122,
	funcao: 'protecao',
	abrir: 'raid:inicio',
	cargos: (guild) => {
		const c = lerAntiRaid(guild.id);
		return [
			{
				id: 'imunes',
				nome: 'Cargos imunes',
				descricao: 'O Anti-Raid não age contra quem tem um destes cargos.',
				emoji: 'escudo',
				max: 10,
				vazio: 'só o dono do servidor é imune',
				ids: c.cargosImunes,
				salvar: (ids) => definirCargosDoAntiRaid(guild.id, 'cargosImunes', ids),
			},
			{
				id: 'bots',
				nome: 'Cargos que podem adicionar bots',
				descricao: 'Um bot adicionado por outra pessoa é expulso, com a proteção de bots ligada.',
				emoji: 'automacao',
				max: 10,
				vazio: 'só o dono e os imunes',
				ids: c.cargosBots,
				salvar: (ids) => definirCargosDoAntiRaid(guild.id, 'cargosBots', ids),
			},
		];
	},
	logs: [
		{ id: 'limite', nome: 'Limite passado', descricao: 'Quem apagou, baniu ou expulsou demais e o que eu fiz.', emoji: 'raid' },
		{ id: 'bot', nome: 'Bot adicionado sem permissão', descricao: 'O bot, quem adicionou e o que eu fiz.', emoji: 'automacao' },
		{ id: 'cargo', nome: 'Cargo sensível dado', descricao: 'Quem deu um cargo ou uma permissão perigosa e se eu consegui desfazer.', emoji: 'cargo' },
		{ id: 'url', nome: 'URL do servidor protegida', descricao: 'Quem mudou a URL personalizada e o que eu fiz.', emoji: 'link' },
	],
	canalDosLogs: { ler: (id) => lerAntiRaid(id).canalLogs, salvar: (guild, id) => void definirLogsDoAntiRaid(guild.id, id) },
	alteracoes: [
		{
			dados: 'antiraid',
			campos: {
				ativo: 'Anti-Raid',
				canalLogs: 'Canal de logs do Anti-Raid',
				cargosImunes: 'Cargos imunes',
				cargosBots: 'Cargos que podem adicionar bots',
				...Object.fromEntries(Object.entries(PROTECOES).map(([id, p]) => [`protecoes.${id}`, `Proteção "${p.nome}"`])),
			},
		},
	],
});
