import { ChannelType, type Client, type Guild, type GuildMember } from 'discord.js';
import { canalDoGrupo, definirCanalDoGrupo } from '../logs/dados';
import { criarCanal, nomeSimples } from '../painel/canais-automaticos';
import { moduloDeclarado, type CanalAutomatico } from '../registro/registro';
import { explicarErro } from '../util/validacao';
import { MODULO_KIRO, kiroLigado, mudarKiro, verKiro } from './dados';
import { audienciaDe } from './niveis';
import { ferramentasDeclaradas } from './registro';

/** O canal onde fica registrado tudo o que o Kiro faz: privado, da administração. Preparo uma vez; depois, a equipe escolhe. */

export const CANAL_DO_KIRO: CanalAutomatico = { nome: 'logs-kiro', emoji: '🧠', quemVe: 'administradores', funcao: 'kiro' };

/** O canal escolhido para os registros do Kiro (null = nenhum só dele). */
export const canalDosRegistros = (guildId: string): string | null => canalDoGrupo(guildId, moduloDeclarado(MODULO_KIRO)!);

/** Usa o canal que já tem esse nome, se só a administração vê (os registros contam o que cada um consultou), ou cria um. */
export async function prepararCanal(guild: Guild, quem: GuildMember, motivo?: string): Promise<string> {
	const pronto = guild.channels.cache.find((c) => c.type === ChannelType.GuildText && nomeSimples(c.name) === nomeSimples(CANAL_DO_KIRO.nome) && audienciaDe(c) <= 2);
	const canal = pronto ?? (await criarCanal(CANAL_DO_KIRO, quem, quem.permissions, motivo));
	definirCanalDoGrupo(guild, moduloDeclarado(MODULO_KIRO)!, canal.id);
	mudarKiro(guild.id, (c) => void (c.canalCriado = true));
	return canal.id;
}

/** Ao ligar o bot: as ferramentas carregam já (um erro nelas aparece aqui), e o canal é preparado onde o Kiro atende. */
export async function iniciarKiro(client: Client<true>) {
	console.log(`🧠 Kiro: ${ferramentasDeclaradas().length} ferramentas prontas.`);
	for (const guild of client.guilds.cache.values()) {
		if (!kiroLigado(guild.id) || verKiro(guild.id).canalCriado || canalDosRegistros(guild.id)) continue;
		try {
			await prepararCanal(guild, await guild.members.fetch(guild.ownerId), 'Kiro: canal dos registros das ações da IA');
		} catch (e) {
			// O painel do Kiro mostra que falta e tem um botão para criar
			console.warn(`Kiro: não consegui criar o canal de registros em ${guild.name}:`, explicarErro(e));
		}
	}
}
