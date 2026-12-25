import {
	ButtonStyle,
	ChannelType,
	MessageFlags,
	PermissionFlagsBits,
	type ButtonInteraction,
	type Client,
	type Guild,
	type ModalSubmitInteraction,
	type NewsChannel,
	type StringSelectMenuInteraction,
	type TextChannel,
	type UserSelectMenuInteraction,
} from 'discord.js';
import { icone } from '../../emojis';
import { servidorPronto } from '../../util/discord';
import { mandarNaDm } from '../../util/membros';
import { FLAGS_PAINEL, botao, container, linha, maiuscula, separador, texto, type Painel } from '../../util/ui';
import { anotarEm, type TipoDeEvento } from '../eventos';
import { responsaveisDe, type Nivel } from './acesso';
import { lerReserva } from './dados';
import { ID_MIG } from './ids';

/** O que as várias partes da migração usam juntas. */

/** O nome do servidor principal, mesmo que eu não esteja mais nele. */
export const nomeDoPrincipal = (client: Client, id: string): string => client.guilds.cache.get(id)?.name || lerReserva(id).visto?.nome || 'servidor principal';
export const nomeDoReserva = (client: Client, id: string | null): string => (id && client.guilds.cache.get(id)?.name) || 'servidor reserva';
export const principalNoAr = (client: Client, id: string): boolean => !!servidorPronto(client, id);

/** Guarda no histórico do principal, e manda o registro para o servidor que estiver de pé. */
export function registrar(client: Client, principal: string, tipo: TipoDeEvento, novo: Parameters<typeof anotarEm>[3] = {}): void {
	const onde = servidorPronto(client, principal) ?? servidorPronto(client, lerReserva(principal).servidorId);
	anotarEm({ id: principal, nome: nomeDoPrincipal(client, principal) }, onde, tipo, novo);
}

/** Um aviso na DM dos responsáveis (ou só de alguns), com o botão que abre a migração ali mesmo: funciona sem nenhum servidor. Devolve quem não recebeu. */
export async function avisarResponsaveis(client: Client<true>, principal: string, titulo: string, linhas: readonly string[], cor = 0xed4245, quem = responsaveisDe(client, principal)): Promise<string[]> {
	const mensagem = {
		components: [
			container([texto(`## ${icone('sino')} ${titulo}\n${linhas.map(maiuscula).join('\n')}`.slice(0, 3800)), separador(), linha(botao(`${ID_MIG.abrir}:${principal}`, 'Abrir a migração', { estilo: ButtonStyle.Primary, emoji: icone('raid') }))], cor),
		],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] },
	};
	const r = await Promise.all(quem.map((id) => mandarNaDm(client, id, mensagem)));
	return quem.filter((_, k) => r[k] !== 'ok');
}

/** O canal do servidor reserva para onde o convite leva: o escolhido, ou o de regras, o do sistema ou o primeiro que todos veem. */
export function canalDoConvite(reserva: Guild, escolhido: string | null): TextChannel | NewsChannel | null {
	const eu = reserva.members.me;
	const serve = (id: string | null | undefined): TextChannel | NewsChannel | null => {
		const c = id ? reserva.channels.cache.get(id) : undefined;
		return c && (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement) && eu && c.permissionsFor(eu)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.CreateInstantInvite]) ? c : null;
	};
	const aberto = (id: string) => !!reserva.channels.cache.get(id) && !!serve(id)?.permissionsFor(reserva.roles.everyone)?.has(PermissionFlagsBits.ViewChannel);
	const outros = [...reserva.channels.cache.values()].filter((c) => aberto(c.id)).sort((a, b) => ('rawPosition' in a && 'rawPosition' in b ? a.rawPosition - b.rawPosition : 0));
	return serve(escolhido) ?? serve(reserva.rulesChannelId) ?? serve(reserva.systemChannelId) ?? serve(outros[0]?.id);
}

/** O que impediria uma migração deste servidor agora, para o Diagnóstico e o Olho de Deus. */
export function problemasDaReserva(guild: Guild): string[] {
	const { servidorId, conferido } = lerReserva(guild.id);
	if (!servidorId) return [];
	if (!guild.client.guilds.cache.has(servidorId)) return ['migração de emergência: eu não estou mais no servidor reserva'];
	return conferido?.graves ? ['migração de emergência: o servidor reserva não está pronto. Veja em Auth → Migração → Servidor reserva'] : [];
}

// ---------- O painel ----------

/** Um clique no painel da migração: de qualquer um dos dois servidores, ou da DM. */
export type Clique = ButtonInteraction | StringSelectMenuInteraction | UserSelectMenuInteraction | ModalSubmitInteraction;
/** Quem está com o painel aberto, e de qual servidor principal ele é. */
export interface Quem {
	client: Client<true>;
	principal: string;
	pessoa: string;
	nivel: Nivel;
	/** Dá para voltar ao painel do Auth daqui? */
	temAuth: boolean;
}
export const ir = (acao: string, o: Pick<Quem, 'principal'>, ...resto: (string | number)[]): string => [acao, o.principal, ...resto].join(':');

/** Troca a tela. O `mostrar` dos outros painéis só serve dentro de um servidor. */
export async function mostrar(i: Clique, p: Painel): Promise<void> {
	const novo = { ...p, flags: FLAGS_PAINEL } as const;
	if (!i.deferred && !i.replied) {
		if (!i.isModalSubmit()) return void (await i.update(novo));
		await i.deferUpdate();
	}
	await i.editReply(novo);
}
