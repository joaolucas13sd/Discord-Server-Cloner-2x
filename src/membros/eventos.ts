import type { Client, Guild, GuildMember, PartialGuildMember } from 'discord.js';
import { aoEntrarNoAuth } from '../auth/acoes';
import { registrarEntradaConvite, registrarSaidaConvite } from '../automacoes/convites';
import { aoEntrarEnviarDm, aoSairEnviarDm } from '../automacoes/enviar-dm';
import { aoEntrarMembro } from '../boas-vindas/evento';
import { aoEntrarCliente } from '../clientes/cargo-rodada';
import { estado } from '../estado';
import { registraEvento } from '../logs/registrar';
import type { Fila } from '../filas/fila';
import { aoEntrarNaFila, aoSairDaFila } from '../filas/rodada';
import { FILAS } from '../filas/todas';
import { aoEntrarNoNivel } from '../niveis/motor';
import { darCargoDeMembro } from './cargo';
import { registrarEntrada, registrarSaida } from './registros';

/**
 * Até quantos membros eu guardo na memória para o registro de saídas mostrar quando a pessoa
 * entrou e os cargos dela. Em servidores maiores o registro sai sem essas duas informações
 * para quem entrou antes de o bot ligar (assim o bot continua cabendo em pouca RAM).
 */
export const LIMITE_MEMBROS_NA_MEMORIA = 5000;

export const acompanhaSaidas = (guild: Guild) =>
	registraEvento(guild, 'membros.saida') && guild.memberCount <= LIMITE_MEMBROS_NA_MEMORIA;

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
	for (const guild of client.guilds.cache.values()) await carregarMembros(guild);
}

/** Faz tudo junto. O que falhar aparece no console, sem impedir o resto (as boas-vindas, o cargo, os registros...). */
async function fazerTudo(tarefas: Record<string, () => unknown>) {
	await Promise.all(
		Object.entries(tarefas).map(async ([oQue, fazer]) => {
			try {
				await fazer();
			} catch (e) {
				console.error(`Erro em ${oQue}:`, e instanceof Error ? e.message : e);
			}
		}),
	);
}

/** Uma tarefa para cada fila de entrega: "o canal dos pedidos de Nitro"… */
const nasFilas = (fazer: (f: Fila) => unknown) => Object.fromEntries(FILAS.map((f) => [`o canal dos ${f.pedidos}`, () => fazer(f)]));

/** Alguém entrou: boas-vindas, Cargo de Membro, cargo e nível de cliente, cargos da verificação, o canal dos pedidos dela nas filas de entrega, registro de entradas, Invite Tracker e a DM do Enviar DM, tudo junto. */
export async function aoEntrar(member: GuildMember) {
	await fazerTudo({
		'a fila do Enviar DM': () => aoEntrarEnviarDm(member),
		'as boas-vindas': () => aoEntrarMembro(member),
		'o Cargo de Membro': () => darCargoDeMembro(member),
		'o cargo de cliente': () => aoEntrarCliente(member),
		'o nível de cliente': () => aoEntrarNoNivel(member),
		'os cargos da verificação': () => aoEntrarNoAuth(member),
		...nasFilas((f) => aoEntrarNaFila(f, member)),
		'o registro de entradas': () => registrarEntrada(member),
		'o Invite Tracker': () => registrarEntradaConvite(member),
	});
}

export async function aoAtualizar(antigo: GuildMember | PartialGuildMember, novo: GuildMember) {
	// Quem acabou de aceitar as regras do servidor ganha os cargos agora
	if (antigo.pending && !novo.pending) await fazerTudo({ 'o Cargo de Membro': () => darCargoDeMembro(novo), 'o cargo de cliente': () => aoEntrarCliente(novo), 'o nível de cliente': () => aoEntrarNoNivel(novo), 'os cargos da verificação': () => aoEntrarNoAuth(novo) });
}

export async function aoSair(member: GuildMember | PartialGuildMember) {
	await fazerTudo({
		'a fila do Enviar DM': () => aoSairEnviarDm(member),
		...nasFilas((f) => aoSairDaFila(f, member)),
		'o registro de saídas': () => registrarSaida(member),
		'o Invite Tracker': () => registrarSaidaConvite(member),
	});
}
