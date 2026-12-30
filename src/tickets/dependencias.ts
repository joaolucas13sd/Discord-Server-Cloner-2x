import { ChannelType } from 'discord.js';
import { verIa } from '../ia/dados';
import { iaConfigurada } from '../ia/provedor';
import { estado } from '../estado';
import { ID_PAINEL } from '../painel/ids';
import { declararModulo, soIds, type CanalDeclarado } from '../registro/registro';
import { encurtar, trecho } from '../util/ui';
import { definirCanalDoPainel, definirCanalDosTickets, definirDaOpcao, definirDasDuvidas } from './comando';
import { MODULO_TICKETS, lerTickets, verTickets } from './dados';
import { ID_IAC } from './ids';
import { faltaNoCanal, paineisPublicados } from './paineis';

declararModulo({
	id: 'tickets',
	logsNaLista: { curto: 'Tickets', principal: 8, automatico: { nome: 'logs-atendimento', emoji: '⚙️', aceita: ['logs-tickets', 'logs-ticket', 'logs-atendimentos'], quemVe: 'equipe' } },
	nome: 'Tickets',
	emoji: 'ticket',
	ordem: 5,
	funcao: 'tickets',
	abrir: `${ID_PAINEL.ir}:tickets`,
	cargos: (guild) =>
		lerTickets(guild.id).paineis.flatMap((p) =>
			p.opcoes.map((o) => ({
				id: `atende.${p.id}.${o.id}`,
				nome: `Quem atende "${encurtar(o.nome, 40)}"`,
				descricao: `Opção do painel ${trecho(p.nome, 40)}.`,
				emoji: 'suporte' as const,
				max: 10,
				vazio: 'o Cargo de Suporte atende',
				ids: o.cargos,
				salvar: (cargos: string[]) => definirDaOpcao(guild, p.id, o.id, { cargos }),
			})),
		),
	canais: (guild) => {
		const d = lerTickets(guild.id);
		return [
			{
				id: 'avaliacoes',
				nome: 'Canal de avaliações do atendimento',
				descricao: 'As notas e os comentários que os clientes dão quando o ticket fecha.',
				emoji: 'estrela',
				ids: soIds(d.config.avaliacoesId),
				salvar: ([id]) => definirCanalDosTickets(guild.id, 'avaliacoesId', id ?? null),
			},
			...d.paineis.flatMap((p): CanalDeclarado[] => [
				{
					id: `painel.${p.id}`,
					nome: `Canal do painel "${encurtar(p.nome, 40)}"`,
					descricao: 'Onde os clientes abrem o ticket. Trocar aqui leva o painel para o canal novo.',
					emoji: 'painel',
					sempre: true,
					obrigatorio: !!p.mensagemId,
					ids: soIds(p.canalId),
					problema: p.canalId ? faltaNoCanal(guild, p.canalId, p) : null,
					salvar: ([id]) => definirCanalDoPainel(guild, p.id, id),
				},
				...p.opcoes.map(
					(o): CanalDeclarado => ({
						id: `categoria.${p.id}.${o.id}`,
						nome: `Categoria dos tickets "${encurtar(o.nome, 40)}"`,
						descricao: `Onde os canais dos tickets são criados (painel ${trecho(p.nome, 40)}).`,
						emoji: 'arquivo',
						tipos: [ChannelType.GuildCategory],
						precisa: ['ViewChannel', 'ManageChannels'],
						vazio: 'sem categoria',
						ids: soIds(o.categoriaId),
						salvar: ([id]) => definirDaOpcao(guild, p.id, o.id, { categoriaId: id ?? null }),
					}),
				),
			]),
		];
	},
	permanentes: paineisPublicados,
	logs: [
		{ id: 'aberto', nome: 'Ticket aberto', descricao: 'Quem abriu, o assunto e o canal.', emoji: 'ticket' },
		{ id: 'fechado', nome: 'Ticket fechado', descricao: 'Quem fechou, o atendente, a duração, o motivo e o transcript.', emoji: 'cadeado', anexo: true },
		{ id: 'todos', nome: 'Todos os tickets fechados', descricao: 'Quem usou o /close_all_tickets, quantos fechou e os que continuaram abertos.', emoji: 'cadeado' },
		{ id: 'assumido', nome: 'Ticket assumido', descricao: 'Quem da equipe assumiu ou largou o ticket.', emoji: 'verificado' },
		{ id: 'entregue', nome: 'Entrega no ticket', descricao: 'Quem entregou, para quem e o quê (nunca o conteúdo).', emoji: 'entrega' },
		{ id: 'mudou', nome: 'Ticket mudado', descricao: 'Troca de nome, de assunto, call criada e pessoas adicionadas ou tiradas.', emoji: 'editar', desligado: true },
	],
	canalDosLogs: { ler: (id) => verTickets(id)?.config.logsId ?? null, salvar: (guild, id) => void definirCanalDosTickets(guild.id, 'logsId', id) },
	alteracoes: [
		{
			dados: MODULO_TICKETS,
			campos: {
				'config.logsId': 'Canal de registros dos tickets',
				'config.avaliacoesId': 'Canal de avaliações do atendimento',
				'config.limitePorPessoa': 'Tickets por pessoa',
				'config.espera': 'Espera entre tickets (minutos)',
				'config.transcriptNaDm': 'Transcript na DM',
				'config.avaliar': 'Pedir avaliação',
				'config.assumirAoResponder': 'Assumir ao responder',
				'config.fecharInativo': 'Fechar parado (horas)',
				'config.lembrarEquipe': 'Lembrar a equipe (horas)',
				'config.horario': 'Horário de atendimento',
				'config.bloqueados': 'Pessoas bloqueadas',
			},
			listas: [{ caminho: 'paineis', nome: 'Painel de ticket', titulo: 'nome', ignorar: ['mensagemId'] }],
		},
	],
});

declararModulo({
	id: 'ia',
	nome: 'IA de atendimento',
	emoji: 'cerebro',
	ordem: 6,
	funcao: 'tickets',
	abrir: ID_IAC.inicio,
	canais: (guild) => {
		const { duvidas } = verIa(guild.id);
		return [
			{
				id: 'duvidas',
				nome: 'Canais de dúvidas',
				curto: 'Dúvidas (IA)',
				principal: 9,
				descricao: 'A IA responde o que os clientes perguntam nestes canais.',
				emoji: 'ajuda',
				max: 5,
				precisa: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'],
				vazio: 'a IA só atende nos tickets',
				ids: duvidas.canais,
				salvar: (canais) => definirDasDuvidas(guild.id, { canais }),
			},
			{
				id: 'citar',
				nome: 'Canal que a IA cita',
				descricao: 'Quando ela não sabe responder, manda abrir um ticket neste canal.',
				emoji: 'ticket',
				precisa: [],
				vazio: 'nenhum canal é citado',
				ids: soIds(duvidas.citarId),
				salvar: ([id]) => definirDasDuvidas(guild.id, { citarId: id ?? null }),
			},
		];
	},
	alteracoes: [
		{
			dados: 'ia',
			campos: {
				ligada: 'IA de atendimento',
				nome: 'Nome da IA',
				aprender: 'Aprender com a equipe',
				informacoes: 'Informações da loja',
				'duvidas.canais': 'Canais de dúvidas',
				'duvidas.citarId': 'Canal que a IA cita',
				'duvidas.espera': 'Espera entre respostas (segundos)',
				'duvidas.todas': 'Responder todas as mensagens',
				'limites.porTicket': 'Respostas por ticket',
				'limites.porDia': 'Pedidos por dia',
			},
		},
		{ dados: 'ia_memoria', campos: { instrucoes: 'Memória permanente da IA' } },
	],
	problemas: (guild) => {
		const c = verIa(guild.id);
		if (!c.ligada || !iaConfigurada()) return [];
		return estado.intentConteudo ? [] : ['para a IA ler as mensagens, ative **Message Content Intent** no Developer Portal (seu aplicativo → Bot) e me reinicie'];
	},
});
