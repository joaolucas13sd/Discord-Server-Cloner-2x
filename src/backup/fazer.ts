import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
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
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { cargosDeAdmin } from '../permissoes';
import type { ConfigFeedbacks } from '../tipos';
import {
	guardarBackup,
	lerBackup,
	pastaDoBackup,
	pastaDosFeedbacks,
	perdeuMuito,
	resumoDoBackup,
	type BackupDoServidor,
	type CanalSalvo,
	type CargoSalvo,
	type FeedbackSalvo,
	type ResumoDoBackup,
} from './dados';

/** Feedbacks guardados por backup (os mais recentes). */
export const MAX_FEEDBACKS = 1000;
/** Imagens dos feedbacks: até 8 MB cada e 200 MB no total por backup. */
const MAX_IMAGEM = 8 * 1024 * 1024;
const MAX_IMAGENS_TOTAL = 200 * 1024 * 1024;
const MAX_AUTORIZADOS = 25;
const TEMPO_DO_DOWNLOAD = 30_000;

const ehImagem = (a: Attachment) => /^image\/(png|jpe?g|gif|webp)$/i.test(a.contentType ?? '') || /\.(png|jpe?g|gif|webp)$/i.test(a.name);

/** Baixa um arquivo direto para o disco (sem guardar tudo na memória). */
async function baixar(url: string, destino: string, max: number): Promise<number> {
	const r = await fetch(url, { signal: AbortSignal.timeout(TEMPO_DO_DOWNLOAD) });
	if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
	const tamanho = Number(r.headers.get('content-length') ?? 0);
	if (tamanho > max) {
		await r.body.cancel().catch(() => {});
		throw new Error('grande demais');
	}
	fs.mkdirSync(path.dirname(destino), { recursive: true });
	const tmp = `${destino}.parte`;
	let recebido = 0;
	const corpo = Readable.fromWeb(r.body as import('node:stream/web').ReadableStream);
	corpo.on('data', (pedaco: Buffer) => {
		recebido += pedaco.length;
		if (recebido > max) corpo.destroy(new Error('grande demais'));
	});
	try {
		await pipeline(corpo, fs.createWriteStream(tmp));
		fs.renameSync(tmp, destino);
	} catch (e) {
		fs.rmSync(tmp, { force: true });
		throw e;
	}
	return recebido;
}

function salvarCargos(guild: Guild): CargoSalvo[] {
	return [...guild.roles.cache.values()]
		.filter((r) => r.id !== guild.id && !r.managed)
		.sort((a, b) => b.position - a.position)
		.map((r) => ({
			id: r.id,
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

function salvarCanal(c: GuildBasedChannel): CanalSalvo | null {
	if (c.isThread() || !TIPOS_SALVOS.has(c.type)) return null;
	const x = c as GuildBasedChannel & Record<string, unknown>;
	const num = (v: unknown) => (typeof v === 'number' ? v : null);
	const salvo: CanalSalvo = {
		id: c.id,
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
		permissoes: [...c.permissionOverwrites.cache.values()].map((o) => ({
			id: o.id,
			tipo: o.type === OverwriteType.Member ? 1 : 0,
			permitir: o.allow.bitfield.toString(),
			negar: o.deny.bitfield.toString(),
		})),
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

async function salvarIcone(guild: Guild): Promise<string | null> {
	const url = guild.iconURL({ extension: 'png', size: 512 });
	if (!url) return null;
	try {
		await baixar(url, path.join(pastaDoBackup(guild.id), 'icone.png'), MAX_IMAGEM);
		return 'icone.png';
	} catch {
		return fs.existsSync(path.join(pastaDoBackup(guild.id), 'icone.png')) ? 'icone.png' : null;
	}
}

/** Um backup por vez em cada servidor. */
const fazendo = new Map<string, Promise<ResumoDoBackup>>();

export const fazendoBackup = (guildId: string) => fazendo.has(guildId);

/**
 * Faz o backup do servidor: cargos, canais (com as permissões), as minhas configurações e os
 * feedbacks. O automático não troca o backup guardado se o servidor perdeu muitos canais ou cargos
 * (BackupSuspeito): assim um ataque não estraga o backup bom.
 */
export function fazerBackup(guild: Guild, autorId: string, { automatico = false } = {}): Promise<ResumoDoBackup> {
	const atual = fazendo.get(guild.id);
	if (atual) return atual;
	const tarefa = (async () => {
		await guild.roles.fetch().catch(() => null);
		await guild.channels.fetch().catch(() => null);
		const canais = [...guild.channels.cache.values()].map(salvarCanal).filter((c): c is CanalSalvo => !!c);
		const cargos = salvarCargos(guild);
		const anterior = lerBackup(guild.id);
		if (automatico && anterior && perdeuMuito({ cargos: anterior.cargos.length, canais: anterior.canais.length }, { cargos: cargos.length, canais: canais.length })) {
			throw new BackupSuspeito(
				`o servidor tem ${canais.length} canais e ${cargos.length} cargos, bem menos que no último backup (${anterior.canais.length} e ${anterior.cargos.length}). Mantive o backup anterior`,
			);
		}
		const b: BackupDoServidor = {
			versao: 1,
			guildId: guild.id,
			feitoEm: Date.now(),
			feitoPor: autorId,
			donoId: guild.ownerId,
			autorizados: autorizados(guild, autorId),
			servidor: {
				nome: guild.name,
				icone: await salvarIcone(guild),
				verificacao: guild.verificationLevel,
				notificacoes: guild.defaultMessageNotifications,
				filtro: guild.explicitContentFilter,
				afkId: guild.afkChannelId,
				afkTempo: guild.afkTimeout,
				sistemaId: guild.systemChannelId,
			},
			everyone: guild.roles.everyone.permissions.bitfield.toString(),
			cargoDoBot: guild.members.me?.roles.botRole?.id ?? null,
			cargos,
			canais,
			config: dadosDoServidor(guild.id),
			feedbacks: await salvarFeedbacks(guild, anterior),
		};
		const resumo = guardarBackup(b);
		void registrarEvento(guild, 'backup.feito', { cor: COR_DO_LOG.bom, por: automatico ? null : autorId, linhas: [['Cargos', b.cargos.length], ['Canais', b.canais.length], ['Feedbacks', b.feedbacks.length]] });
		console.log(`💾 Backup de "${guild.name}": ${b.cargos.length} cargos, ${b.canais.length} canais e ${b.feedbacks.length} feedbacks.`);
		return resumo;
	})().finally(() => fazendo.delete(guild.id));
	fazendo.set(guild.id, tarefa);
	return tarefa;
}
