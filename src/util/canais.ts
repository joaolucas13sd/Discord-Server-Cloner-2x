import { PermissionFlagsBits, type Guild, type GuildBasedChannel, type PermissionsString } from 'discord.js';
import { icone } from '../emojis';
import { canalDeTexto } from './ui';

/** As permissões que os módulos pedem num canal, com o nome que aparece no Discord em português. */
export const NOME_DA_PERMISSAO = {
	ViewChannel: 'Ver canal',
	SendMessages: 'Enviar mensagens',
	SendMessagesInThreads: 'Enviar mensagens em tópicos',
	CreatePublicThreads: 'Criar tópicos públicos',
	CreatePrivateThreads: 'Criar tópicos privados',
	EmbedLinks: 'Inserir links',
	AttachFiles: 'Anexar arquivos',
	AddReactions: 'Adicionar reações',
	ReadMessageHistory: 'Ler histórico de mensagens',
	ManageMessages: 'Gerenciar mensagens',
	ManageThreads: 'Gerenciar tópicos',
	ManageChannels: 'Gerenciar canais',
	ManageRoles: 'Gerenciar permissões',
	Connect: 'Conectar',
	MentionEveryone: 'Mencionar @everyone, @here e todos os cargos',
} as const satisfies Partial<Record<PermissionsString, string>>;
export type PermissaoNoCanal = keyof typeof NOME_DA_PERMISSAO;

/** O mínimo para mandar uma mensagem. */
export const ENVIAR: readonly PermissaoNoCanal[] = ['ViewChannel', 'SendMessages'];

/** As permissões que me faltam nesse canal (vazio = tenho todas). */
export function permissoesFaltando(guild: Guild, canal: GuildBasedChannel, precisa: readonly PermissaoNoCanal[] = ENVIAR): PermissaoNoCanal[] {
	const eu = guild.members.me;
	if (!eu) return [];
	const minhas = canal.permissionsFor(eu);
	return precisa.filter((p) => !minhas.has(PermissionFlagsBits[p]));
}

/** As mesmas, com o nome em português: ['Ver canal', 'Enviar mensagens']. */
export const nomesFaltando = (guild: Guild, canal: GuildBasedChannel, precisa: readonly PermissaoNoCanal[] = ENVIAR): string[] =>
	permissoesFaltando(guild, canal, precisa).map((p) => NOME_DA_PERMISSAO[p]);

/** O que falta para eu mandar mensagens no canal escolhido, para a lista "Falta: …" dos painéis (null = tudo certo). */
export function problemaDoCanal(
	guild: Guild,
	canalId: string | null | undefined,
	{ escolher = 'escolher o canal', precisa = ENVIAR }: { escolher?: string; precisa?: readonly PermissaoNoCanal[] } = {},
): string | null {
	if (!canalId) return escolher;
	const canal = canalDeTexto(guild, canalId);
	if (!canal) return 'escolher outro canal (o escolhido não existe mais)';
	if (!guild.members.me) return 'me achar no servidor (tente de novo em instantes)';
	const sem = nomesFaltando(guild, canal, precisa);
	return sem.length ? `me dar permissão em ${canal}: ${sem.join(', ')}` : null;
}

/** O aviso de um canal escolhido em que eu não consigo mandar (null = consigo, ou nenhum canal foi escolhido). */
export function avisoDoCanal(guild: Guild, canalId: string | null | undefined, precisa: readonly PermissaoNoCanal[] = ENVIAR): string | null {
	const canal = canalDeTexto(guild, canalId ?? null);
	if (!canal) return null;
	const sem = nomesFaltando(guild, canal, precisa);
	return sem.length ? `${icone('aviso')} Não consigo enviar em ${canal}: falta a permissão ${sem.join(' e ')}.` : null;
}

/** Por que marcar esse cargo no canal não avisaria ninguém (null = avisa, ou nenhum cargo foi escolhido). */
export function problemaDaMencao(guild: Guild, cargoId: string | null, canalId: string | null): string | null {
	if (!cargoId) return null;
	const cargo = guild.roles.cache.get(cargoId);
	if (!cargo) return 'o cargo escolhido foi apagado: escolha outro ou deixe vazio';
	const eu = guild.members.me;
	if (cargo.mentionable || !eu) return null;
	const canal = canalDeTexto(guild, canalId);
	const pode = canal ? !permissoesFaltando(guild, canal, ['MentionEveryone']).length : eu.permissions.has(PermissionFlagsBits.MentionEveryone);
	return pode ? null : `${cargo} não vai ser notificado: ative **Permitir que todos @mencionem este cargo** nele, ou me dê a permissão **${NOME_DA_PERMISSAO.MentionEveryone}**`;
}
