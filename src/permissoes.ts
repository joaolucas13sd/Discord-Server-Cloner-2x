import { PermissionFlagsBits, Team, type Client, type GuildMember, type PermissionsBitField, type Role } from 'discord.js';
import { mudarConfig, obterConfig } from './armazenamento';
import { icone } from './emojis';
import { container, painel, texto, type Painel } from './util/ui';

/**
 * Quem pode usar cada função do bot. Vale a permissão do Discord de cada função, ser dono do
 * servidor ou Administrador, ter um Cargo de Administrador do bot ou um cargo liberado só para
 * aquela função (os dois em Configurações → Cargos).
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
	| 'emails'
	| 'encomendas'
	| 'premios'
	| 'premios_pagamentos'
	| 'pedidos'
	| 'identificacao'
	| 'restock'
	| 'posvenda'
	| 'streamings'
	| 'nitro'
	| 'decoracoes'
	| 'impulsos'
	| 'entregues'
	| 'presentes'
	| 'esgotados'
	| 'robux'
	| 'afiliados'
	| 'saques'
	| 'niveis'
	| 'olho'
	| 'kiro'
	| 'auth'
	| 'solicitacoes'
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
	// Quem usa liga pedidos a contas e vê o histórico; conectar e remover caixas é só do dono e do Administrador
	emails: { nome: 'os e-mails e códigos de verificação', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	encomendas: { nome: 'as encomendas do site', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	premios: { nome: 'a gestão de prêmios (Raspadinha Pix e Roleta Robux)', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	premios_pagamentos: { nome: 'os pagamentos e entregas de prêmios', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	restock: { nome: 'as Notificações de restock', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	posvenda: { nome: 'o Sistema de Entregas e o Sistema de Feedback', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	// Mostra o e-mail do cliente e muda prazos
	streamings: { nome: 'a administração de streamings', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// As filas de entrega: vê todos os canais dela e muda os ajustes. Os entregadores têm os próprios cargos (src/filas/equipe.ts)
	nitro: { nome: 'a fila de entregas do Nitro', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	decoracoes: { nome: 'a fila de entregas das Decorações de Perfil', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	impulsos: { nome: 'a fila de entregas dos Impulsos Discord', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Escolhe onde as entregas aparecem e quem entrega, e corrige registros
	entregues: { nome: 'a Central de entregas', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Mostra o link que resgata o presente e o e-mail do cliente
	presentes: { nome: 'os logs de presentes', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	esgotados: { nome: 'os alertas de estoque esgotado', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Mostra quem comprou, a conta do Roblox e quanto pagou
	robux: { nome: 'as compras de Robux', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Mostra quanto cada afiliado fatura e ganha
	afiliados: { nome: 'os Afiliados', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Vê a chave Pix dos afiliados e aprova, paga e rejeita os saques: separado de quem só cuida dos afiliados
	saques: { nome: 'os saques dos afiliados', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Mostra quanto cada cliente gastou e escolhe os cargos que ele ganha
	niveis: { nome: 'os Níveis de clientes', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Mostra as falhas por dentro e autoriza correções
	olho: { nome: 'o Olho de Deus', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Liga e desliga o que a IA pode fazer e mostra o que cada pessoa pediu a ela
	kiro: { nome: 'o Kiro (a IA com ferramentas)', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	// Dá e tira os cargos de acesso, mostra quem se verificou e conduz a migração de emergência
	auth: { nome: 'o Auth (verificação das contas e migração)', permissao: PermissionFlagsBits.Administrator, nomeDaPermissao: 'Administrador' },
	identificacao: { nome: 'o Sistema de Compras (identificação nos tickets)', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	solicitacoes: { nome: 'os reembolsos e garantias', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
	pedidos: { nome: 'os pedidos do site (Robux, Gamepass, Roleta e Raspadinha)', permissao: PermissionFlagsBits.ManageGuild, nomeDaPermissao: 'Gerenciar servidor' },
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

export type Permissoes = Readonly<PermissionsBitField>;

/**
 * A pessoa tem essa permissão no servidor inteiro? Num clique, o Discord manda as permissões dela NAQUELE canal:
 * quem ganhou "Gerenciar mensagens" (ou "Gerenciar permissões") só em um canal não pode, por isso, mexer no que
 * vale para o servidor todo. Precisa ter as duas: a do canal do clique e a dos cargos.
 */
export const temPermissao = (member: GuildMember, permissao: bigint, permissoes: Permissoes = member.permissions): boolean =>
	permissoes.has(permissao) && member.permissions.has(permissao);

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

/** Os cargos que podem usar só essa função, sem ser administrador do bot. */
export const cargosDaFuncao = (guildId: string, funcao: Funcao): string[] => obterConfig(guildId).cargosPorFuncao?.[funcao] ?? [];

export function salvarCargosDaFuncao(guildId: string, funcao: Funcao, ids: string[]) {
	mudarConfig(guildId, (c) => {
		const todos = { ...c.cargosPorFuncao };
		if (ids.length) todos[funcao] = ids;
		else delete todos[funcao];
		c.cargosPorFuncao = todos;
	});
}

/** Dono do servidor ou quem tem a permissão Administrador no Discord. */
export const ehAdministrador = (member: GuildMember, permissoes: Permissoes = member.permissions): boolean =>
	member.id === member.guild.ownerId || temPermissao(member, PermissionFlagsBits.Administrator, permissoes);

/** Dono do servidor, Administrador no Discord ou quem tem um Cargo de Administrador do bot. */
export function ehAdminDoBot(member: GuildMember, permissoes: Permissoes = member.permissions): boolean {
	if (ehAdministrador(member, permissoes)) return true;
	return cargosDeAdmin(member.guild.id).some((id) => member.roles.cache.has(id));
}

/** Quem atende os clientes: um Cargo de Suporte, ou quem é administrador do bot. */
export function ehSuporte(member: GuildMember, permissoes: Permissoes = member.permissions): boolean {
	return ehAdminDoBot(member, permissoes) || cargosDeSuporte(member.guild.id).some((id) => member.roles.cache.has(id));
}

export function podeUsar(member: GuildMember, funcao: Funcao, permissoes: Permissoes = member.permissions): boolean {
	if (FUNCOES[funcao].soAdministrador) return ehAdministrador(member, permissoes);
	return ehAdminDoBot(member, permissoes) || temPermissao(member, FUNCOES[funcao].permissao, permissoes) || cargosDaFuncao(member.guild.id, funcao).some((id) => member.roles.cache.has(id));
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
	member.id === member.guild.ownerId || temPermissao(member, PermissionFlagsBits.ManageRoles, permissoes);

/** Só o dono passa por cima da ordem dos cargos; os outros só escolhem cargos abaixo do seu mais alto. */
export const estaAcimaDe = (member: GuildMember, cargo: Role) =>
	member.id === member.guild.ownerId || member.roles.highest.comparePositionTo(cargo) > 0;

/**
 * Escolher um cargo que o bot vai dar é quase o mesmo que dar o cargo: pede a permissão Gerenciar
 * cargos e um cargo abaixo do mais alto de quem escolhe (senão quem só cuida da loja poderia
 * comprar, ou resgatar, o cargo da equipe). Devolve o motivo da recusa, ou null se pode.
 */
export function recusaParaDar(member: GuildMember, cargo: Role, permissoes: Permissoes = member.permissions): string | null {
	if (cargo.id === member.guild.id) return 'não dá para usar @everyone aqui: escolha um cargo comum';
	if (cargo.managed) return `${cargo} é de um bot ou integração e não pode ser dado a ninguém: escolha outro`;
	if (!podeMudarCargos(member, permissoes)) return 'só quem tem a permissão **Gerenciar cargos** escolhe um cargo que eu dou às pessoas';
	if (!estaAcimaDe(member, cargo)) return 'você só pode escolher cargos abaixo do seu cargo mais alto';
	return null;
}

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
					: `-# Precisa da permissão **${FUNCOES[funcao].nomeDaPermissao}**, de um cargo liberado para isso ou do Cargo de Administrador do bot (Configurações → Cargos).`,
			]
		: [
				`${icone('cadeado')} **Você não tem acesso ao painel.**`,
				'-# Ele é para quem tem a permissão **Gerenciar mensagens** ou **Gerenciar servidor**, um cargo liberado para alguma função ou o Cargo de Administrador do bot.',
			];
	return painel(container([texto(linhas.join('\n'))], 0xed4245));
}
