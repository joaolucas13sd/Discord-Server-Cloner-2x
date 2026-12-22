import { MessageFlags, REST, Routes, type APIApplication, type Interaction } from 'discord.js';
import * as agendamentos from './agendamentos/comando';
import * as anuncio from './anuncio/comando';
import * as avaliacoes from './avaliacoes/painel';
import * as convites from './automacoes/convites';
import * as enviarDm from './automacoes/enviar-dm';
import * as feedbacks from './automacoes/feedbacks';
import * as automacoes from './automacoes/hub';
import * as lock from './automacoes/lock';
import * as backup from './backup/painel';
import * as boasVindas from './boas-vindas/comando';
import * as compras from './compras/painel';
import * as customizar from './customizar/comando';
import * as dm from './dm/comando';
import { icone } from './emojis';
import * as entregas from './entregas/comando';
import * as estoque from './estoque/comando';
import * as leiloes from './leilao/comando';
import * as atualizacoes from './loja/atualizacoes-painel';
import * as divulgacao from './loja/divulgacao-painel';
import * as produtos from './loja/painel';
import * as painel from './painel/comando';
import { funcoesLiberadas, painelSemPermissao, podeUsar, type Funcao } from './permissoes';
import * as pontosCliente from './pontos/cliente';
import * as pontosPainel from './pontos/painel';
import * as antiraid from './protecao/antiraid';
import * as protecao from './protecao/hub';
import * as moderacao from './protecao/moderacao';
import * as sorteios from './sorteios/comando';
import * as sorteioDiario from './sorteios/diario-painel';
import * as tema from './tema/painel';
import * as tickets from './tickets/comando';
import * as vendasCliente from './vendas/cliente';
import * as vendas from './vendas/painel';
import { FLAGS_PAINEL_NOVO, type Interacao } from './util/ui';

/** Todos os comandos de barra do bot. */
const comandos = [painel, anuncio, boasVindas, agendamentos, dm, entregas, ...pontosCliente.comandosDosPontos];

/** Quem trata os botões, menus e formulários (cada um olha o começo do customId). */
const modulos: { tratarComponente(i: Interacao): Promise<boolean> }[] = [
	painel,
	tema,
	anuncio,
	agendamentos,
	boasVindas,
	dm,
	sorteios,
	sorteioDiario,
	leiloes,
	estoque,
	produtos,
	atualizacoes,
	divulgacao,
	compras,
	avaliacoes,
	vendas,
	vendasCliente,
	automacoes,
	lock,
	feedbacks,
	convites,
	enviarDm,
	protecao,
	moderacao,
	antiraid,
	backup,
	customizar,
	tickets,
	pontosPainel,
	pontosCliente,
	entregas,
];

/**
 * A permissão de cada painel, pelo começo do customId. Basta poder usar uma das funções.
 * "painel" vale para quem pode usar qualquer função; o que não está aqui (como os botões
 * públicos dos sorteios e do pedido de estoque) qualquer pessoa usa.
 */
const PERMISSAO_POR_PREFIXO: Record<string, readonly Funcao[] | 'qualquer'> = {
	painel: 'qualquer',
	cfg: ['configuracoes'],
	tema: ['configuracoes'],
	anu: ['anuncios'],
	ag: ['automaticas'],
	bv: ['boas_vindas'],
	dm: ['dm'],
	srt: ['sorteios'],
	srtd: ['sorteios'],
	lei: ['leiloes'],
	est: ['estoque'],
	estlog: ['estoque'],
	prod: ['produtos'],
	atu: ['produtos'],
	div: ['produtos'],
	cmp: ['produtos'],
	avs: ['produtos'],
	vnd: ['produtos'],
	auto: ['automaticas', 'automacoes'],
	lock: ['automacoes'],
	fb: ['automacoes'],
	conv: ['automacoes'],
	edm: ['automacoes'],
	prot: ['protecao'],
	mod: ['protecao'],
	raid: ['protecao'],
	bkp: ['protecao'],
	cust: ['customizar'],
	tkc: ['tickets'],
	iac: ['tickets'],
	// Kiro Points: "kp" (a loja pública) e "kpr" (os botões dos resgates, que conferem a equipe) são de todos
	kpa: ['pontos'],
};

/** A função que falta para usar esse customId, ou null se a pessoa pode usar. */
export function funcaoQueFalta(i: Interacao): Funcao | 'painel' | null {
	const prefixo = i.customId.split(':')[0];
	const exigidas = Object.hasOwn(PERMISSAO_POR_PREFIXO, prefixo) ? PERMISSAO_POR_PREFIXO[prefixo] : undefined;
	if (!exigidas) return null;
	if (exigidas === 'qualquer') return funcoesLiberadas(i.member, i.memberPermissions).length ? null : 'painel';
	return exigidas.some((f) => podeUsar(i.member, f, i.memberPermissions)) ? null : exigidas[0];
}

/** "/painel, /anúncio, /boas_vindas, /mensagens_automáticas e /dm" */
export function nomesDosComandos() {
	const nomes = comandos.map((c) => `/${c.data.name}`);
	return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes.join('');
}

export const comandosJSON = () => comandos.map((c) => c.data.toJSON());

/**
 * Registra os comandos no Discord. Com GUILD_ID eles aparecem na hora naquele servidor;
 * sem ele, valem para todos os servidores do bot (pode levar alguns minutos).
 */
export async function registrarComandos(token: string, guildId = process.env.GUILD_ID?.trim()) {
	const rest = new REST().setToken(token);
	const app = (await rest.get(Routes.currentApplication())) as APIApplication;
	const rota = guildId ? Routes.applicationGuildCommands(app.id, guildId) : Routes.applicationCommands(app.id);
	await rest.put(rota, { body: comandosJSON() });
	return { app, onde: guildId ? `no servidor ${guildId}` : 'em todos os servidores' };
}

export async function tratarInteracao(i: Interaction) {
	try {
		// Os botões "Apagar feedback" e "Manter" chegam na DM dos administradores, fora do servidor
		if (i.isButton() && i.customId.startsWith('fbdm:')) {
			await feedbacks.tratarBotaoDm(i);
			return;
		}
		// A pergunta do fim da rodada do sorteio diário também chega na DM
		if ((i.isButton() || i.isStringSelectMenu()) && i.customId.startsWith('srtdm:')) {
			await sorteioDiario.tratarDm(i);
			return;
		}
		// A avaliação do atendimento (nota e comentário) chega na DM de quem abriu o ticket
		if ((i.isButton() || i.isModalSubmit()) && i.customId.startsWith('tktdm:')) {
			await tickets.tratarDm(i);
			return;
		}
		if (!i.inCachedGuild()) return;

		// A lista que aparece enquanto a pessoa escreve (só o /entregar tem)
		if (i.isAutocomplete()) {
			if (i.commandName === entregas.data.name) await entregas.autocompletar(i);
			return;
		}
		if (i.isChatInputCommand()) {
			const comando = comandos.find((c) => c.data.name === i.commandName);
			if (!comando) return;
			// As permissões são conferidas aqui (e não no Discord) para o Cargo de Administrador valer
			if (comando.funcao && !podeUsar(i.member, comando.funcao, i.memberPermissions)) {
				await i.reply({ ...painelSemPermissao(comando.funcao), flags: FLAGS_PAINEL_NOVO });
				return;
			}
			await comando.executar(i);
			return;
		}

		if (
			i.isButton() ||
			i.isStringSelectMenu() ||
			i.isChannelSelectMenu() ||
			i.isRoleSelectMenu() ||
			i.isUserSelectMenu() ||
			i.isModalSubmit()
		) {
			const falta = funcaoQueFalta(i);
			if (falta) {
				await i.reply({ ...painelSemPermissao(falta === 'painel' ? undefined : falta), flags: FLAGS_PAINEL_NOVO });
				return;
			}
			for (const m of modulos) if (await m.tratarComponente(i)) return;
			// Ninguém conhece mais esse botão (painel aberto antes de uma atualização): sem resposta, o Discord só diria "falhou"
			if (!i.replied && !i.deferred) {
				await i.reply({ content: `${icone('aviso')} Esse botão é de um painel antigo. Abra o painel de novo.`, flags: MessageFlags.Ephemeral });
			}
		}
	} catch (e) {
		console.error('Erro ao processar interação:', e);
		if (!i.isRepliable()) return;
		const content = `${icone('aviso')} Algo deu errado. Tente de novo.`;
		await (i.deferred || i.replied
			? i.followUp({ content, flags: MessageFlags.Ephemeral })
			: i.reply({ content, flags: MessageFlags.Ephemeral })
		).catch(() => {});
	}
}
