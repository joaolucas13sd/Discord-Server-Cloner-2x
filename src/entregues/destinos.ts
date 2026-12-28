import { ChannelType, MessageFlags, ThreadAutoArchiveDuration, type AnyThreadChannel, type ForumChannel, type Guild, type GuildBasedChannel, type NewsChannel, type TextChannel } from 'discord.js';
import { icone } from '../emojis';
import { nomeSimples, visivelParaTodos } from '../painel/canais-automaticos';
import { NOME_DA_PERMISSAO, permissoesFaltando, type PermissaoNoCanal } from '../util/canais';
import { buscarCanal } from '../util/discord';
import { container, painel, texto } from '../util/ui';
import { lerConfig, mudarConfig } from './dados';
import { CATEGORIAS, PRODUTOS, nomeDoTopico, type Categoria } from './produtos';

/** Onde cada entrega é publicada: um tópico por produto, dentro do canal (ou fórum) principal. Um canal separado também serve. */

export type Principal = TextChannel | NewsChannel | ForumChannel;
export type Destino = TextChannel | NewsChannel | AnyThreadChannel;

export const TIPOS_DO_PRINCIPAL = [ChannelType.GuildForum, ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;
export const TIPOS_DO_DESTINO = [ChannelType.PublicThread, ChannelType.AnnouncementThread, ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;
const NOME_DO_PRINCIPAL = 'pedidos-entregues';

export function canalPrincipal(guild: Guild, id = lerConfig(guild.id).canalId): Principal | null {
	const c = id ? guild.channels.cache.get(id) : undefined;
	return c && (TIPOS_DO_PRINCIPAL as readonly ChannelType[]).includes(c.type) ? (c as Principal) : null;
}

const NO_TOPICO: readonly PermissaoNoCanal[] = ['ViewChannel', 'SendMessagesInThreads', 'ReadMessageHistory', 'AttachFiles'];
const NO_CANAL: readonly PermissaoNoCanal[] = ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AttachFiles'];
const semPermissao = (guild: Guild, canal: GuildBasedChannel, precisa: readonly PermissaoNoCanal[]) => {
	const faltam = permissoesFaltando(guild, canal, precisa);
	return faltam.length ? `me dar permissão em ${canal}: ${faltam.map((p) => NOME_DA_PERMISSAO[p]).join(', ')}` : null;
};

export type Achado = { canal: Destino; falta?: undefined } | { canal: null; falta: string };
const nada = (falta: string): Achado => ({ canal: null, falta });

/** Onde vai a entrega deste produto, ou o que falta para publicar. Lança se o Discord não respondeu. */
export async function destinoDe(guild: Guild, c: Categoria): Promise<Achado> {
	const id = lerConfig(guild.id).destinos[c];
	if (!id) return nada(`escolher o tópico de ${PRODUTOS[c].nome}`);
	const canal = await buscarCanal(guild, id);
	if (!canal || !(TIPOS_DO_DESTINO as readonly ChannelType[]).includes(canal.type)) return nada(`escolher outro tópico de ${PRODUTOS[c].nome} (o escolhido não existe mais)`);
	if (!guild.members.me) return nada('me achar no servidor (tente de novo em instantes)');
	const falta = semPermissao(guild, canal, canal.isThread() ? NO_TOPICO : NO_CANAL) ?? (canal.isThread() && canal.locked ? semPermissao(guild, canal, ['ManageThreads']) : null);
	return falta ? nada(falta) : { canal: canal as Destino };
}

/** Um tópico parado é arquivado pelo Discord: abro de novo antes de escrever. */
export async function acordar(canal: Destino): Promise<void> {
	if (canal.isThread() && canal.archived) await canal.setArchived(false, 'Central de entregas: nova entrega');
}

/** Os destinos de todos os produtos, para o painel. O Discord parado não trava a tela. */
export async function verDestinos(guild: Guild): Promise<Record<Categoria, Achado>> {
	const lista = await Promise.all(CATEGORIAS.map(async (c) => [c, await destinoDe(guild, c).catch(() => nada('o Discord responder (tente de novo em instantes)'))] as const));
	return Object.fromEntries(lista) as Record<Categoria, Achado>;
}

/** Os clientes veem as entregas? Num canal escondido, a menção não avisa ninguém. */
export const clientesVeem = (guild: Guild, canal: GuildBasedChannel | null): boolean => {
	const onde = canal?.isThread() ? canal.parent : canal;
	return !!onde && visivelParaTodos(guild, onde);
};

// ---------- Criar ----------

/** O canal principal que já existe no servidor, pelo nome. */
export function acharPrincipal(guild: Guild): Principal | null {
	const servem = [...guild.channels.cache.values()].filter((c): c is Principal => (TIPOS_DO_PRINCIPAL as readonly ChannelType[]).includes(c.type) && nomeSimples(c.name) === nomeSimples(NOME_DO_PRINCIPAL));
	return servem.find((c) => c.type === ChannelType.GuildForum) ?? servem[0] ?? null;
}

const abertura = (c: Categoria) => ({
	...painel(container([texto(`## ${icone(PRODUTOS[c].icone)} Entregas · ${PRODUTOS[c].nome}\nCada entrega confirmada pela equipe da Rei dos Nitros aparece aqui.`)])),
	flags: MessageFlags.IsComponentsV2 as const,
});

async function topicosDe(canal: Principal): Promise<AnyThreadChannel[]> {
	const { threads: ativos } = await canal.threads.fetchActive();
	const { threads: arquivados } = await canal.threads.fetchArchived({ limit: 100 }).catch(() => ({ threads: new Map<string, AnyThreadChannel>() }));
	return [...ativos.values(), ...arquivados.values()].filter((t) => t.parentId === canal.id);
}

/** Cria (ou acha pelo nome) o tópico de cada produto pedido, e escolhe ele. Devolve o que falta, se não deu. */
export async function criarTopicos(guild: Guild, quais: readonly Categoria[], por: string): Promise<{ criados: Categoria[]; achados: Categoria[]; falta: string | null }> {
	const canal = canalPrincipal(guild);
	const feitos = { criados: [] as Categoria[], achados: [] as Categoria[] };
	if (!canal) return { ...feitos, falta: 'escolher o canal principal' };
	const ehForum = canal.type === ChannelType.GuildForum;
	const falta = semPermissao(guild, canal, ehForum ? ['ViewChannel', 'SendMessages', 'SendMessagesInThreads', 'ReadMessageHistory', 'AttachFiles'] : ['ViewChannel', 'CreatePublicThreads', 'SendMessagesInThreads', 'ReadMessageHistory', 'AttachFiles']);
	if (falta) return { ...feitos, falta };
	const existentes = await topicosDe(canal);
	for (const c of quais) {
		const nome = nomeDoTopico(c);
		const ja = existentes.find((t) => nomeSimples(t.name) === nomeSimples(nome));
		const reason = `Central de entregas: por ${por}`;
		const topico =
			ja ??
			(ehForum
				? await canal.threads.create({ name: nome, message: abertura(c), autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek, reason, ...(canal.availableTags.length ? { appliedTags: [canal.availableTags[0].id] } : {}) })
				: await (canal as TextChannel).threads.create({ name: nome, type: canal.type === ChannelType.GuildAnnouncement ? (ChannelType.AnnouncementThread as never) : ChannelType.PublicThread, autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek, reason }));
		mudarConfig(guild.id, (x) => void (x.destinos[c] = topico.id));
		feitos[ja ? 'achados' : 'criados'].push(c);
	}
	return { ...feitos, falta: null };
}
