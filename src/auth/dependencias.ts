import { declararModulo, erroGuardado, type EventoDeclarado } from '../registro/registro';
import { ENVIAR } from '../util/canais';
import { definirCanais, definirCargos, problemasDoAuth } from './ajustes';
import { MAX_CARGOS, MAX_PAINEIS, MODULO_AUTH, lerConfig } from './dados';
import { TIPOS, type TipoDeEvento } from './eventos';
import { ID_AUTH } from './ids';
import { problemasDaReserva } from './migracao/comum';
import { MODULO_RESERVA } from './migracao/dados';
import { paineisPublicados } from './paineis';
import { falhaDoSite } from './sessoes';

/** O que cada registro do Auth mostra. As mudanças de configuração vão para "Alterações", como as dos outros módulos. */
const DESCRICOES: Record<Exclude<TipoDeEvento, 'config'>, string> = {
	iniciada: 'Alguém tocou no botão de verificar e recebeu um link: quem, em que canal e até quando ele vale.',
	concluida: 'O Discord confirmou quem é a pessoa: o nome, quanto tempo levou e até quando a verificação vale.',
	falhou: 'Um login que não terminou, com o motivo.',
	expirada: 'O link venceu antes de a pessoa terminar.',
	vinculada: 'Uma conta nova ligada a este servidor.',
	desvinculada: 'A própria pessoa ou a equipe desfez a verificação.',
	venceu: 'A verificação passou da validade escolhida no painel.',
	cargo: 'Os cargos que dei ou tirei de alguém na verificação.',
	cargo_falhou: 'Um cargo que não consegui dar ou tirar, com o motivo. Tento de novo sozinho.',
	admin: 'O que a equipe fez no painel do Auth: trocar o login do Discord, exportar a lista, apagar dados ou reiniciar.',
	api: 'O login do Discord ou o site não respondeu como deveria.',
	autorizou: 'Alguém autorizou receber o convite do servidor reserva numa emergência: quem e quando.',
	recusou: 'Alguém respondeu que não quer receber o convite do servidor reserva.',
	revogou: 'Uma autorização que deixou de valer: a própria pessoa mudou de ideia, ou a conta foi desvinculada.',
	migracao: 'Cada passo de uma migração: começou, pausou, continuou, terminou ou foi cancelada, com os números. As simulações aparecem marcadas.',
	convite: 'O convite do servidor reserva chegou na DM de alguém que autorizou.',
	convite_falhou: 'Um convite que não chegou, com o motivo (DM fechada, sem servidor em comum...).',
	entrou: 'Alguém da migração entrou no servidor reserva.',
	incidente: 'O servidor principal caiu ou voltou: desde quando, por quanto tempo e o que o Discord respondeu.',
};

const SEMPRE: ReadonlySet<TipoDeEvento> = new Set(['admin', 'migracao', 'incidente']);

declararModulo({
	id: MODULO_AUTH,
	nome: 'Auth',
	emoji: 'verificado',
	ordem: 8,
	funcao: 'auth',
	abrir: ID_AUTH.inicio,
	cargos: (guild) => {
		const c = lerConfig(guild.id);
		return [
			{
				id: 'dar',
				nome: 'Cargos de quem se verifica',
				curto: 'Verificado',
				descricao: 'Quem confirma a conta com o login do Discord ganha estes cargos.',
				emoji: 'verificado',
				max: MAX_CARGOS,
				vazio: 'nenhum: a verificação só registra a conta',
				dar: 'a quem se verifica',
				ids: c.dar,
				salvar: (ids, quem) => definirCargos(guild, 'dar', ids, quem),
			},
			{
				id: 'tirar',
				nome: 'Cargos de quem ainda não se verificou',
				curto: 'Não verificado',
				descricao: 'Saem quando a pessoa se verifica. No painel do Auth, dá para eu dar estes cargos a quem entra.',
				emoji: 'cadeado',
				max: MAX_CARGOS,
				vazio: 'nenhum cargo sai na verificação',
				dar: 'a quem ainda não se verificou',
				ids: c.tirar,
				salvar: (ids, quem) => definirCargos(guild, 'tirar', ids, quem),
			},
		];
	},
	canais: (guild) => {
		const { ativo, paineis } = lerConfig(guild.id);
		return [
			{
				id: 'painel',
				nome: 'Canais do painel de verificação',
				curto: 'Verificação',
				descricao: 'Onde fica a mensagem com o botão de verificar. Quem ainda não se verificou precisa ver o canal.',
				emoji: 'verificado',
				max: MAX_PAINEIS,
				vazio: 'nenhum: ninguém tem onde tocar para se verificar',
				obrigatorio: ativo,
				precisa: ENVIAR,
				ids: paineis.map((p) => p.canalId),
				salvar: (ids, { member }) => definirCanais(guild, ids, member.id),
				...(ativo ? { automatico: { nome: 'verificação', emoji: '✅', aceita: ['verificar', 'verifique-se'], quemVe: 'todos' as const, nota: 'Publico nele o painel de verificação.' } } : {}),
			},
		];
	},
	permanentes: paineisPublicados,
	logs: (Object.keys(DESCRICOES) as (keyof typeof DESCRICOES)[]).map(
		// O que a equipe faz e as emergências ficam sempre no histórico, mesmo que tirem do canal
		(id): EventoDeclarado => ({ id, nome: TIPOS[id].nome, descricao: DESCRICOES[id], emoji: TIPOS[id].emoji, ...(SEMPRE.has(id) ? { sempreGuarda: true } : {}) }),
	),
	logsNaLista: { curto: 'Registros do Auth', automatico: { nome: 'logs-auth', emoji: '🔐', quemVe: 'administradores', funcao: 'auth' } },
	alteracoes: [
		{
			dados: MODULO_AUTH,
			campos: {
				ativo: 'Verificação',
				dar: 'Cargos de quem se verifica',
				tirar: 'Cargos de quem ainda não se verificou',
				naEntrada: 'Cargo para quem entra sem se verificar',
				validade: 'Validade da verificação (dias)',
				tirarAoVencer: 'Tirar os cargos quando vence',
				paineis: 'Canais do painel de verificação',
				'aparencia.titulo': 'Título do painel',
				'aparencia.texto': 'Texto do painel',
				'aparencia.botao': 'Texto do botão',
				'aparencia.porque': 'Texto de "Por que verificar?"',
				'aparencia.cor': 'Cor do painel',
				'aparencia.imagem': 'Imagem do painel',
				certo: 'Mensagem de quando dá certo',
				erro: 'Mensagem de quando não dá certo',
			},
		},
		{
			dados: MODULO_RESERVA,
			campos: {
				servidorId: 'Migração: servidor reserva',
				canalId: 'Migração: canal que abre com o convite',
				responsaveis: 'Migração: quem comanda',
				sozinho: 'Migração: recuperação automática (horas)',
				pedir: 'Migração: pedir a autorização',
				nota: 'Migração: texto do pedido de autorização',
				ritmo: 'Migração: segundos entre as mensagens',
				pagina: 'Migração: página de contingência',
				'aviso.titulo': 'Migração: título da mensagem',
				'aviso.texto': 'Migração: texto da mensagem',
				'aviso.atendimento': 'Migração: como a pessoa é atendida',
			},
		},
	],
	problemas: (guild) => {
		const c = lerConfig(guild.id);
		const reserva = problemasDaReserva(guild);
		if (!c.ativo) return reserva;
		const site = falhaDoSite();
		return [...problemasDoAuth(guild), ...erroGuardado(c.ultimoErro), ...(site ? [`não consigo buscar os logins no site: ${site}`] : []), ...reserva];
	},
});
