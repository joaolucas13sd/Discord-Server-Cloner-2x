import type { Client, Guild, GuildMember, PartialGuildMember } from 'discord.js';
import { obterConfig, servidoresComSaidas } from '../armazenamento';
import { registrarEntradaConvite, registrarSaidaConvite } from '../automacoes/convites';
import { aoEntrarEnviarDm, aoSairEnviarDm } from '../automacoes/enviar-dm';
import { aoEntrarMembro } from '../boas-vindas/evento';
import { estado } from '../estado';
import { darCargoDeMembro } from './cargo';
import { registrarEntrada, registrarSaida } from './registros';

/**
 * Até quantos membros eu guardo na memória para o registro de saídas mostrar quando a pessoa
 * entrou e os cargos dela. Em servidores maiores o registro sai sem essas duas informações
 * para quem entrou antes de o bot ligar (assim o bot continua cabendo em pouca RAM).
 */
export const LIMITE_MEMBROS_NA_MEMORIA = 5000;

export const acompanhaSaidas = (guild: Guild) =>
	!!obterConfig(guild.id).canalSaidas && guild.memberCount <= LIMITE_MEMBROS_NA_MEMORIA;

/** Traz todos os membros do servidor para a memória, se ele tiver registro de saídas. */
export async function carregarMembros(guild: Guild) {
	if (!estado.intentMembros || !acompanhaSaidas(guild)) return;
	try {
		await guild.members.fetch();
	} catch (e) {
		console.warn(`Não consegui carregar os membros de "${guild.name}":`, e instanceof Error ? e.message : e);
	}
}

/** Ao ligar: carrega os membros dos servidores com registro de saídas, um por vez. */
export async function carregarMembrosDeTodos(client: Client<true>) {
	for (const id of servidoresComSaidas()) {
		const guild = client.guilds.cache.get(id);
		if (guild) await carregarMembros(guild);
	}
}

/** Um erro aqui não pode impedir as boas-vindas, o cargo e os registros de quem entra ou sai. */
function semDerrubar(oQue: string, fazer: () => void) {
	try {
		fazer();
	} catch (e) {
		console.error(`Erro em ${oQue}:`, e instanceof Error ? e.message : e);
	}
}

/** Alguém entrou: boas-vindas, Cargo de Membro, registro de entradas, Invite Tracker e a DM do Enviar DM, tudo junto. */
export async function aoEntrar(member: GuildMember) {
	semDerrubar('a fila do Enviar DM', () => aoEntrarEnviarDm(member));
	await Promise.allSettled([aoEntrarMembro(member), darCargoDeMembro(member), registrarEntrada(member), registrarEntradaConvite(member)]);
}

export async function aoAtualizar(antigo: GuildMember | PartialGuildMember, novo: GuildMember) {
	// Quem acabou de aceitar as regras do servidor ganha o Cargo de Membro agora
	if (antigo.pending && !novo.pending) await darCargoDeMembro(novo);
}

export async function aoSair(member: GuildMember | PartialGuildMember) {
	semDerrubar('a fila do Enviar DM', () => aoSairEnviarDm(member));
	await Promise.allSettled([registrarSaida(member), registrarSaidaConvite(member)]);
}
