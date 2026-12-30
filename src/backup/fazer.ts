import fs from 'node:fs';
import path from 'node:path';
import {
	ChannelType,
	OverwriteType,
	PermissionFlagsBits,
	type AnyThreadChannel,
	type Attachment,
	type Guild,
	type GuildBasedChannel,
	type Message,
} from 'discord.js';
import { dadosDoServidor, verModulo } from '../armazenamento';
import { situacaoDoEvento } from '../logs/dados';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { cargosDeAdmin } from '../permissoes';
import { modulosDeclarados } from '../registro/registro';
import type { ConfigFeedbacks } from '../tipos';
import { gravarAte } from '../util/baixar';
import { explicarErro } from '../util/validacao';
import { compararVersoes, descreverMudanca } from './comparar';
import {
	canaisDosTickets,
	guardarBackup,
	lerBackup,
	pastaDoBackup,
	pastaDosFeedbacks,
	perdeuMuito,
	resumoDoBackup,
	trocarIds,
	type BackupDoServidor,
	type CanalSalvo,
	type CargoSalvo,
	type Estrutura,
	type FeedbackSalvo,
	type LogSalvo,
	type Motivo,
	type PermissaoSalva,
	type ResumoDoBackup,
	type Versao,
	type WebhookSalvo,
	MOTIVOS,
} from './dados';
import { idsTrocados, uidDe } from './identidade';

/** Feedbacks guardados por backup (os mais recentes). */
export const MAX_FEEDBACKS = 1000;
/** Imagens dos feedbacks: até 8 MB cada e 200 MB no total por backup. */
const MAX_IMAGEM = 8 * 1024 * 1024;
const MAX_IMAGENS_TOTAL = 200 * 1024 * 1024;
const MAX_AUTORIZADOS = 25;
const TEMPO_DO_DOWNLOAD = 30_000;

const ehImagem = (a: Attachment) => /^image\/(png|jpe?g|gif|webp)$/i.test(a.contentType ?? '') || /\.(png|jpe?g|gif|webp)$/i.test(a.name);

async function baixar(url: string, destino: string, max: number): Promise<number> {
	const r = await fetch(url, { signal: AbortSignal.timeout(TEMPO_DO_DOWNLOAD) });
	if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
	return gravarAte(r, destino, max, () => new Error('grande demais'));
}

function salvarCargos(guild: Guild): CargoSalvo[] {
	return [...guild.roles.cache.values()]
		.filter((r) => r.id !== guild.id && !r.managed)
		.sort((a, b) => b.position - a.position)
		.map((r) => ({
			id: r.id,
			uid: uidDe(guild.id, 'cargo', r.id),
			nome: r.name,
			cores: [r.colors?.primaryColor ?? r.color, r.colors?.secondaryColor ?? null, r.colors?.tertiaryColor ?? null],
			separado: r.hoist,
			mencionavel: r.mentionable,
			permissoes: r.permissions.bitfield.toString(),
			posicao: r.position,
			emoji: r.unicodeEmoji ?? null,
		}));
}

const TIPOS_SALVOS = new Set<ChannelType>([
	ChannelType.GuildCategory,
	ChannelType.GuildText,
	ChannelType.GuildVoice,
	ChannelType.GuildAnnouncement,
	ChannelType.GuildStageVoice,
	ChannelType.GuildForum,
	ChannelType.GuildMedia,
]);

export function salvarCanal(c: GuildBasedChannel, tickets?: ReadonlySet<string>): CanalSalvo | null {
	if (c.isThread() || !TIPOS_SALVOS.has(c.type)) return null;
	const x = c as GuildBasedChannel & Record<string, unknown>;
	const num = (v: unknown) => (typeof v === 'number' ? v : null);
	const salvo: CanalSalvo = {
		id: c.id,
		uid: uidDe(c.guildId, 'canal', c.id),
		...(tickets?.has(c.id) ? { ticket: true } : {}),
		tipo: c.type,
		nome: c.name,
		posicao: c.rawPosition,
		paiId: c.parentId ?? null,
		topico: typeof x.topic === 'string' ? x.topic : null,
		nsfw: x.nsfw === true,
		lento: num(x.rateLimitPerUser) ?? 0,
		bitrate: num(x.bitrate),
		limite: num(x.userLimit),
		regiao: typeof x.rtcRegion === 'string' ? x.rtcRegion : null,
		permissoes: [...c.permissionOverwrites.cache.values()].map((o): PermissaoSalva => ({
			id: o.id,
			tipo: o.type === OverwriteType.Member ? 1 : 0,
			permitir: o.allow.bitfield.toString(),
			negar: o.deny.bitfield.toString(),
		})).sort((a, b) => a.id.localeCompare(b.id)),
	};
	if (c.type === ChannelType.GuildForum || c.type === ChannelType.GuildMedia) {
		salvo.etiquetas = c.availableTags.map((t) => ({ nome: t.name, emoji: t.emoji?.id ? null : (t.emoji?.name ?? null), moderada: t.moderated }));
		salvo.reacao = c.defaultReactionEmoji?.id ? null : (c.defaultReactionEmoji?.name ?? null);
		salvo.ordem = c.defaultSortOrder ?? null;
		salvo.layout = c.type === ChannelType.GuildForum ? c.defaultForumLayout : null;
	}
	if ('defaultAutoArchiveDuration' in c) salvo.arquivar = num(c.defaultAutoArchiveDuration);
	if ('defaultThreadRateLimitPerUser' in c) salvo.lentoNosTopicos = num(c.defaultThreadRateLimitPerUser);
	return salvo;
}

/** Quem pode me fazer restaurar sozinho: o dono, quem fez o backup e quem é administrador (dos que eu conheço). */
function autorizados(guild: Guild, autorId: string): string[] {
	const ids = new Set([guild.ownerId, autorId]);
	const cargos = cargosDeAdmin(guild.id);
	for (const m of guild.members.cache.values()) {
		if (ids.size >= MAX_AUTORIZADOS) break;
		if (m.user.bot) continue;
		if (m.permissions.has(PermissionFlagsBits.Administrator) || cargos.some((id) => m.roles.cache.has(id))) ids.add(m.id);
	}
	return [...ids];
}

interface Coleta {
	feedbacks: FeedbackSalvo[];
	/** Os do backup anterior, pelo ID da mensagem (para reaproveitar o autor e as imagens já baixadas). */
	anteriores: Map<string, FeedbackSalvo>;
	bytes: number;
}

async function guardarFeedback(guild: Guild, m: Message, canalId: string, titulo: string | null, coleta: Coleta) {
	if (m.system || (m.author.bot && !m.webhookId)) return;
	const imagens = [...m.attachments.values()].filter(ehImagem);
	if (!m.content.trim() && !imagens.length) return;
	const antes = coleta.anteriores.get(m.id);
	const arquivos: string[] = [];
	for (const [k, a] of imagens.slice(0, 4).entries()) {
		const ext = (a.name.match(/\.(png|jpe?g|gif|webp)$/i)?.[1] ?? 'png').toLowerCase();
		const nome = `${m.id}-${k}.${ext}`;
		const destino = path.join(pastaDosFeedbacks(guild.id), nome);
		if (fs.existsSync(destino)) {
			arquivos.push(nome);
			continue;
		}
		if (a.size > MAX_IMAGEM || coleta.bytes + a.size > MAX_IMAGENS_TOTAL) continue;
		try {
			coleta.bytes += await baixar(a.url, destino, MAX_IMAGEM);
			arquivos.push(nome);
		} catch {
			/* sem essa imagem */
		}
	}
	// Só imagens, e nenhuma deu para guardar: não sobrou nada para reenviar
	if (!m.content.trim() && !arquivos.length) return;
	coleta.feedbacks.push({
		id: m.id,
		canalId,
		autorId: antes ? antes.autorId : m.webhookId ? null : m.author.id,
		nome: antes?.nome ?? (m.webhookId ? m.author.username : (m.member?.displayName ?? m.author.displayName)),
		avatar: m.author.displayAvatarURL({ extension: 'png', size: 128 }),
		texto: m.content.slice(0, 2000),
		imagens: arquivos,
		titulo,
		em: m.createdTimestamp,
	});
}

/** As mensagens mais recentes de um canal de texto (até o que ainda cabe). */
async function feedbacksDoCanal(guild: Guild, canal: GuildBasedChannel, coleta: Coleta) {
	if (!canal.isTextBased() || canal.isThread()) return;
	let antes: string | undefined;
	while (coleta.feedbacks.length < MAX_FEEDBACKS) {
		const lote = await canal.messages.fetch({ limit: 100, before: antes, cache: false });
		if (!lote.size) break;
		for (const m of lote.values()) {
			if (coleta.feedbacks.length >= MAX_FEEDBACKS) break;
			await guardarFeedback(guild, m, canal.id, null, coleta);
		}
		antes = lote.lastKey();
		if (lote.size < 100) break;
	}
}

/** Num fórum, o feedback é a primeira mensagem de cada post. */
async function feedbacksDoForum(guild: Guild, canal: GuildBasedChannel, coleta: Coleta) {
	if (canal.type !== ChannelType.GuildForum && canal.type !== ChannelType.GuildMedia) return;
	const posts: AnyThreadChannel[] = [...(await canal.threads.fetchActive(false)).threads.values()];
	let antes: string | undefined;
	for (let pagina = 0; pagina < 10 && posts.length < MAX_FEEDBACKS; pagina++) {
		const r = await canal.threads.fetchArchived({ limit: 100, before: antes }, false);
		posts.push(...r.threads.values());
		if (!r.hasMore || !r.threads.size) break;
		antes = r.threads.last()?.id;
	}
	for (const post of posts) {
		if (coleta.feedbacks.length >= MAX_FEEDBACKS) break;
		const m = await post.fetchStarterMessage({ cache: false }).catch(() => null);
		if (m) await guardarFeedback(guild, m, canal.id, post.name, coleta);
	}
}

/**
 * Os feedbacks dos canais do monitor de feedbacks (Automações). Os de um canal que sumiu (ou que
 * não deu para ler) continuam os do backup anterior: um servidor atacado não apaga os feedbacks.
 */
async function salvarFeedbacks(guild: Guild, anterior: BackupDoServidor | null): Promise<FeedbackSalvo[]> {
	const config = verModulo<ConfigFeedbacks>(guild.id, 'feedbacks');
	const coleta: Coleta = { feedbacks: [], anteriores: new Map((anterior?.feedbacks ?? []).map((f) => [f.id, f])), bytes: 0 };
	const lidos = new Set<string>();
	for (const id of config?.canais ?? []) {
		const canal = guild.channels.cache.get(id);
		if (!canal) continue;
		const antes = coleta.feedbacks.length;
		try {
			if (canal.type === ChannelType.GuildForum || canal.type === ChannelType.GuildMedia) await feedbacksDoForum(guild, canal, coleta);
			else await feedbacksDoCanal(guild, canal, coleta);
			lidos.add(id);
		} catch (e) {
			coleta.feedbacks.length = antes;
			console.warn(`Backup de "${guild.name}": não consegui ler os feedbacks de #${canal.name}:`, e instanceof Error ? e.message : e);
		}
	}
	const guardados = (anterior?.feedbacks ?? []).filter((f) => !lidos.has(f.canalId));
	return [...coleta.feedbacks, ...guardados].sort((a, b) => a.em - b.em).slice(-MAX_FEEDBACKS);
}

/** Quanto o servidor tem agora e quanto tinha no último backup, se ele perdeu metade (ou mais) dos canais ou dos cargos. */
export function perdaDesdeOUltimo(guild: Guild): { antes: ResumoDoBackup; cargos: number; canais: number } | null {
	const antes = resumoDoBackup(guild.id);
	const canais = guild.channels.cache.filter((c) => !!salvarCanal(c)).size;
	const cargos = salvarCargos(guild).length;
	return antes && perdeuMuito(antes, { cargos, canais }) ? { antes, cargos, canais } : null;
}

export class BackupSuspeito extends Error {}

/** Para onde vai cada registro (log) dos módulos. As escolhas inteiras ficam nas configurações; isto é o que elas dão. */
export const salvarLogs = (guildId: string): LogSalvo[] =>
	modulosDeclarados().flatMap((m) => (m.logs ?? []).map((e) => ({ evento: `${m.id}.${e.id}`, nome: `${m.nome}: ${e.nome}`, ...situacaoDoEvento(guildId, m, e) })));

/** Os webhooks dos canais, sem o endereço (ele vale como uma senha). null = não deu para ler. */
export async function lerWebhooks(guild: Guild): Promise<WebhookSalvo[] | null> {
	try {
		return [...(await guild.fetchWebhooks()).values()].filter((w) => w.isIncoming()).map((w) => ({ nome: w.name, canalId: w.channelId, deAplicativo: !!w.applicationId }));
	} catch {
		return null;
	}
}

/** Como o servidor está agora. */
export function retratar(guild: Guild): Estrutura {
	const tickets = canaisDosTickets(dadosDoServidor(guild.id));
	return {
		guildId: guild.id,
		servidor: {
			nome: guild.name,
			icone: null,
			verificacao: guild.verificationLevel,
			notificacoes: guild.defaultMessageNotifications,
			filtro: guild.explicitContentFilter,
			afkId: guild.afkChannelId,
			afkTempo: guild.afkTimeout,
			sistemaId: guild.systemChannelId,
		},
		everyone: guild.roles.everyone.permissions.bitfield.toString(),
		cargoDoBot: guild.members.me?.roles.botRole?.id ?? null,
		cargos: salvarCargos(guild),
		canais: [...guild.channels.cache.values()].map((c) => salvarCanal(c, tickets)).filter((c): c is CanalSalvo => !!c).sort((a, b) => a.id.localeCompare(b.id)),
		logs: salvarLogs(guild.id),
	};
}

/** Pergunta ao Discord quais são os canais e os cargos. Sem resposta, lança: um retrato pela metade não serve para nada. */
export async function atualizarDoDiscord(guild: Guild) {
	try {
		await guild.roles.fetch();
		await guild.channels.fetch();
	} catch (e) {
		throw new Error(`não consegui ler os cargos e os canais do servidor (${explicarErro(e)})`);
	}
}

async function salvarIcone(guild: Guild, anterior: BackupDoServidor | null): Promise<Pick<Estrutura['servidor'], 'icone' | 'iconeDe'>> {
	const url = guild.iconURL({ extension: 'png', size: 512 });
	if (!url) return { icone: null, iconeDe: null };
	const destino = path.join(pastaDoBackup(guild.id), 'icone.png');
	const guardado = fs.existsSync(destino) ? 'icone.png' : null;
	if (guardado && anterior?.servidor.iconeDe === url) return { icone: guardado, iconeDe: url };
	try {
		await baixar(url, destino, MAX_IMAGEM);
		return { icone: 'icone.png', iconeDe: url };
	} catch {
		return { icone: guardado, iconeDe: anterior?.servidor.iconeDe ?? null };
	}
}

/** Um backup por vez em cada servidor. */
const fazendo = new Map<string, Promise<Versao>>();

export const fazendoBackup = (guildId: string) => fazendo.has(guildId);

/**
 * Faz o backup do servidor: cargos, canais (com as permissões), registros, webhooks, as minhas configurações e os
 * feedbacks. O automático não toma o lugar do que está guardado se o servidor perdeu muitos canais ou cargos
 * (BackupSuspeito): assim um ataque não estraga o backup bom. Se nada mudou desde o último, só anoto que conferi.
 */
export async function fazerBackup(guild: Guild, autorId: string, { automatico = false, motivo = automatico ? 'automatico' : 'manual' }: { automatico?: boolean; motivo?: Motivo } = {}): Promise<Versao> {
	// O de antes (e o de depois) de uma restauração precisa ser feito agora: um que já estava no meio não serve
	for (let atual = fazendo.get(guild.id); atual; atual = fazendo.get(guild.id)) {
		if (motivo !== 'antes' && motivo !== 'restauracao') return atual;
		await atual.catch(() => {});
	}
	const tarefa = criar(guild, autorId, automatico, motivo).finally(() => fazendo.delete(guild.id));
	fazendo.set(guild.id, tarefa);
	return tarefa;
}

async function criar(guild: Guild, autorId: string, automatico: boolean, motivo: Motivo): Promise<Versao> {
	await atualizarDoDiscord(guild);
	const anterior = lerBackup(guild.id);
	const [feedbacks, icone, webhooks] = [await salvarFeedbacks(guild, anterior), await salvarIcone(guild, anterior), await lerWebhooks(guild)];
	// O retrato é o último passo: tudo dele é do mesmo instante
	const retrato = retratar(guild);
	const { canais, cargos } = retrato;
	if (automatico && anterior && perdeuMuito({ cargos: anterior.cargos.length, canais: anterior.canais.length }, { cargos: cargos.length, canais: canais.length })) {
		throw new BackupSuspeito(
			`o servidor tem ${canais.length} canais e ${cargos.length} cargos, bem menos que no último backup (${anterior.canais.length} e ${anterior.cargos.length}). Mantive o backup anterior`,
		);
	}
	const b: BackupDoServidor = {
		...retrato,
		versao: 1,
		feitoEm: Date.now(),
		feitoPor: autorId,
		donoId: guild.ownerId,
		autorizados: autorizados(guild, autorId),
		servidor: { ...retrato.servidor, ...icone },
		webhooks: webhooks ?? anterior?.webhooks ?? [],
		config: dadosDoServidor(guild.id),
		feedbacks,
	};
	const era = anterior && trocarIds(anterior, idsTrocados(guild.id));
	const mudancas = era ? compararVersoes(era, b).map(descreverMudanca) : [];
	const v = guardarBackup(b, { motivo, mudancas, soSeMudou: automatico });
	// O automático só aparece nos registros quando algo mudou (senão seria um aviso por hora), e o que veio depois de uma mudança já teve o aviso dela
	if (v.em === b.feitoEm && motivo !== 'antes' && (!automatico || !anterior || (mudancas.length && motivo !== 'mudanca'))) {
		void registrarEvento(guild, 'backup.feito', {
			cor: COR_DO_LOG.bom,
			por: automatico || motivo === 'restauracao' ? null : autorId,
			linhas: [['Versão', v.n], ['Motivo', MOTIVOS[motivo]], ['Cargos', cargos.length], ['Canais', canais.length], ['Feedbacks', feedbacks.length], ['Mudou', mudancas.length ? mudancas.slice(0, 8).join('\n') + (mudancas.length > 8 ? `\ne mais ${mudancas.length - 8}` : '') : null]],
		});
		console.log(`💾 Backup de "${guild.name}" (versão ${v.n}, ${MOTIVOS[motivo]}): ${cargos.length} cargos, ${canais.length} canais e ${feedbacks.length} feedbacks.`);
	}
	return v;
}
