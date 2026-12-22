import { PermissionFlagsBits, Team, type Client, type GuildMember, type PermissionsBitField, type Role } from 'discord.js';
import { mudarConfig, obterConfig } from './armazenamento';
import { icone } from './emojis';
import { container, painel, texto, type Painel } from './util/ui';

/**
 * Quem pode usar cada função do bot. Vale a permissão do Discord de cada função, ou ser
 * dono do servidor, Administrador, ou ter o Cargo de Administrador escolhido no /painel.
 */
export type Funcao =
	| 'anuncios'
	| 'automaticas'
	| 'dm'
	| 'sorteios'
	| 'leiloes'
	| 'tickets'
	| 'estoque'
	| 'produtos'
	| 'pontos'
	| 'boas_vindas'
	| 'automacoes'
	| 'configuracoes'
	| 'customizar'
	| 'protecao';

export const FUNCOES: Record<Funcao, { nome: string; permissao: bigint; nomeDaPermissao: string; soAdministrador?: true }> = {
	anuncios: { nome: 'os anúncios', permissao: PermissionFlagsBits.ManageMessages, nomeDaPermissao: 'Gerenciar mensagens' },
	automaticas: { nome: 'as mensagens automáticas', permissao: PermissionFlagsBits.ManageMessages, nomeDaPermissao: 'Gerenciar mensagens' },
	dm: { nome: 'o envio de DM', permissao: PermissionFlagsBits.ManageMessages, nomeDaPermissao: 'Gerenciar mensagens' },
	sorteios: { nome: 'os sorteios', permissao: PermissionFlagsBits.ManageMessages, nomeDaPermissao: 'Gerenciar mensagens' },
	leiloes: { nome: 'os leilões', permissao: PermissionFlagsBits.ManageMessages, nomeDaPermissao: 'Gerenciar mensagens' },
	tickets: { nome: 'os tickets e a IA de atendimento', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	estoque: { nome: 'os pedidos de estoque', permissao: PermissionFlagsBits.ManageMessages, nomeDaPermissao: 'Gerenciar mensagens' },
	produtos: { nome: 'os posts de produtos da loja', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	pontos: { nome: 'a Loja de Pontos (Kiro Points)', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	boas_vindas: { nome: 'as boas-vindas', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	automacoes: {
		nome: 'o Lock-Unlock, o monitor de feedbacks, o Invite Tracker e o Enviar DM',
		permissao: PermissionFlagsBits.ManageGuild,
		nomeDaPermissao: 'Gerenciar servidor',
	},
	configuracoes: { nome: 'as configurações', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	customizar: { nome: 'a personalização do bot', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	// O Anti-Raid existe para segurar staff comprometido: o Cargo de Administrador do bot não basta aqui
	protecao: { nome: 'a proteção do servidor', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador', soAdministrador: true },
};

type Permissoes = Readonly<PermissionsBitField>;

export type TipoCargo = 'admin' | 'suporte' | 'membro';

/** Os cargos escolhidos de cada tipo. Quem ainda não salvou de novo tem os campos antigos (um cargo e o "+1"). */
export function cargosDoTipo(guildId: string, tipo: TipoCargo): string[] {
	const c = obterConfig(guildId);
	const [lista, antigos] =
		tipo === 'admin'
			? [c.cargosAdmin, [c.cargoAdmin, c.cargoAdminExtra]]
			: tipo === 'suporte'
				? [c.cargosSuporte, [c.cargoSuporte, c.cargoSuporteExtra]]
				: [c.cargosMembro, [c.cargoMembro]];
	return [...new Set((lista ?? antigos).filter((id): id is string => !!id))];
}

/** Troca os cargos de um tipo (e tira os campos antigos dele). */
export function salvarCargosDoTipo(guildId: string, tipo: TipoCargo, ids: string[]) {
	mudarConfig(guildId, (c) => {
		if (tipo === 'admin') {
			c.cargosAdmin = ids;
			delete c.cargoAdmin;
			delete c.cargoAdminExtra;
		} else if (tipo === 'suporte') {
			c.cargosSuporte = ids;
			delete c.cargoSuporte;
			delete c.cargoSuporteExtra;
		} else {
			c.cargosMembro = ids;
			delete c.cargoMembro;
		}
	});
}

/** Os Cargos de Administrador do bot. */
export const cargosDeAdmin = (guildId: string) => cargosDoTipo(guildId, 'admin');
/** Os Cargos de Suporte. */
export const cargosDeSuporte = (guildId: string) => cargosDoTipo(guildId, 'suporte');
/** Os Cargos de Membro (dados a quem entra). */
export const cargosDeMembro = (guildId: string) => cargosDoTipo(guildId, 'membro');

/** Dono do servidor, Administrador no Discord ou quem tem um Cargo de Administrador do bot. */
export function ehAdminDoBot(member: GuildMember, permissoes: Permissoes = member.permissions): boolean {
	if (member.id === member.guild.ownerId || permissoes.has(PermissionFlagsBits.Administrator)) return true;
	return cargosDeAdmin(member.guild.id).some((id) => member.roles.cache.has(id));
}

/** Quem atende os clientes: um Cargo de Suporte, ou quem é administrador do bot. */
export function ehSuporte(member: GuildMember, permissoes: Permissoes = member.permissions): boolean {
	return ehAdminDoBot(member, permissoes) || cargosDeSuporte(member.guild.id).some((id) => member.roles.cache.has(id));
}

export function podeUsar(member: GuildMember, funcao: Funcao, permissoes: Permissoes = member.permissions): boolean {
	if (FUNCOES[funcao].soAdministrador) return member.id === member.guild.ownerId || permissoes.has(PermissionFlagsBits.Administrator);
	return ehAdminDoBot(member, permissoes) || permissoes.has(FUNCOES[funcao].permissao);
}

/** As funções que a pessoa pode usar (vazio = não pode abrir o painel). */
export const funcoesLiberadas = (member: GuildMember, permissoes: Permissoes = member.permissions) =>
	(Object.keys(FUNCOES) as Funcao[]).filter((f) => podeUsar(member, f, permissoes));

/** O dono do aplicativo do bot no Developer Portal (ou alguém da equipe dele): só ele mexe no que vale para o bot inteiro. */
export async function ehDonoDoBot(client: Client<true>, userId: string): Promise<boolean> {
	const app = client.application.owner ? client.application : await client.application.fetch().catch(() => null);
	const dono = app?.owner;
	if (!dono) return false;
	return dono instanceof Team ? dono.members.has(userId) : dono.id === userId;
}

/**
 * Trocar os cargos do bot pede a permissão Gerenciar cargos: o Cargo de Administrador
 * sozinho não basta (senão quem tem esse cargo poderia dar ele para todo mundo).
 */
export const podeMudarCargos = (member: GuildMember, permissoes: Permissoes = member.permissions) =>
	member.id === member.guild.ownerId || permissoes.has(PermissionFlagsBits.ManageRoles);

/** Só o dono passa por cima da ordem dos cargos; os outros só escolhem cargos abaixo do seu mais alto. */
export const estaAcimaDe = (member: GuildMember, cargo: Role) =>
	member.id === member.guild.ownerId || member.roles.highest.comparePositionTo(cargo) > 0;

/** Permissões que não faz sentido dar a todo mundo que entra no servidor. */
const PERIGOSAS: [bigint, string][] = [
	[PermissionFlagsBits.Administrator, 'Administrador'],
	[PermissionFlagsBits.ManageGuild, 'Gerenciar servidor'],
	[PermissionFlagsBits.ManageRoles, 'Gerenciar cargos'],
	[PermissionFlagsBits.ManageChannels, 'Gerenciar canais'],
	[PermissionFlagsBits.ManageWebhooks, 'Gerenciar webhooks'],
	[PermissionFlagsBits.ManageMessages, 'Gerenciar mensagens'],
	[PermissionFlagsBits.BanMembers, 'Banir membros'],
	[PermissionFlagsBits.KickMembers, 'Expulsar membros'],
];

export function permissoesPerigosas(cargo: Role): string[] {
	if (cargo.permissions.has(PermissionFlagsBits.Administrator)) return ['Administrador'];
	return PERIGOSAS.filter(([bit]) => cargo.permissions.has(bit, false)).map(([, nome]) => nome);
}

/** Os nomes das permissões perigosas que estão nesses bits. */
export const nomesDasPerigosas = (bits: bigint): string[] => PERIGOSAS.filter(([bit]) => (bits & bit) === bit).map(([, nome]) => nome);

/** Resposta para quem tenta usar algo sem permissão. */
export function painelSemPermissao(funcao?: Funcao): Painel {
	const linhas = funcao
		? [
				`${icone('cadeado')} **Você não tem permissão para usar ${FUNCOES[funcao].nome}.**`,
				FUNCOES[funcao].soAdministrador
					? `-# Só o dono do servidor e quem tem a permissão **Administrador** do Discord.`
					: `-# Precisa da permissão **${FUNCOES[funcao].nomeDaPermissao}** ou do Cargo de Administrador do bot.`,
			]
		: [
				`${icone('cadeado')} **Você não tem acesso ao painel.**`,
				'-# Ele é para quem tem a permissão **Gerenciar mensagens** ou **Gerenciar servidor**, ou o Cargo de Administrador do bot.',
			];
	return painel(container([texto(linhas.join('\n'))], 0xed4245));
}
