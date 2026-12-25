import fs from 'node:fs';
import path from 'node:path';
import {
	AuditLogEvent,
	ChannelType,
	DiscordAPIError,
	GuildFeature,
	OverwriteType,
	PermissionFlagsBits,
	type GuildChannelCreateOptions,
	type Guild,
	type GuildBasedChannel,
	type OverwriteData,
} from 'discord.js';
import { colocarDadosNoServidor, dadosDoServidor, substituirDadosDoServidor, type DadosDoServidor } from '../armazenamento';
import { reenviarMensagensDePedidos } from '../estoque/comando';
import { quemFez } from '../logs/autor';
import { escrito, registrarEvento } from '../logs/registrar';
import { levarLojaDePontos } from '../pontos/mudanca';
import { refazerTicketsRestaurados } from '../tickets/atendimento';
import { reenviarPaineisDeTicket } from '../tickets/paineis';
import type { ContaVista } from '../tipos';
import { explicarErro } from '../util/validacao';
import {
	guardarBackup,
	lerBackup,
	listarBackups,
	mudarResumo,
	pastaDoBackup,
	pastaDosFeedbacks,
	trocarIds,
	type BackupDoServidor,
	type CanalSalvo,
	type FeedbackSalvo,
	type ResumoDoBackup,
} from './dados';

/** O que fazer na restauração. */
export interface OpcoesDaRestauracao {
	/** Reenviar os feedbacks por webhook (com o nome e a foto de cada cliente). */
	feedbacks: boolean;
	/** Pôr as minhas configurações de lá aqui (com os canais e cargos novos). */
	config: boolean;
	/** O nome, o ícone e as configurações gerais do servidor. */
	servidor: boolean;
	/** Num servidor novo: apagar os canais que o Discord cria sozinho ("geral", "Geral"). */
	limparPadrao: boolean;
	/** Canal que não pode ser apagado (de onde pediram a restauração). */
	manter?: string | null;
}

export interface RelatorioDaRestauracao {
	cargos: number;
	canais: number;
	feedbacks: number;
	mensagensDePedidos: number;
	/** Painéis de ticket enviados de novo (e tickets abertos refeitos). */
	paineisDeTicket: number;
	/** A Loja de Pontos veio do servidor antigo (ou teve os canais e cargos trocados pelos novos). */
	lojaDePontos: boolean;
	config: boolean;
	/** O que não deu certo (já explicado). */
	avisos: string[];
}

export type Progresso = (etapa: string) => void;

const MOTIVO = 'Restauração do backup';
const ESPERA_ENTRE_FEEDBACKS = 1200;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Nomes dos canais que o Discord cria num servidor novo. */
const PADRAO = new Set(['text channels', 'voice channels', 'canais de texto', 'canais de voz', 'general', 'geral']);
const SERVIDOR_NOVO = 7 * 24 * 60 * 60_000;

/** As permissões do @everyone daqui são diferentes das do backup? */
export const mudaOEveryone = (guild: Guild, b: Pick<BackupDoServidor, 'everyone'>) => guild.roles.everyone.permissions.bitfield.toString() !== b.everyone;

/** Módulos que não fazem sentido em outro servidor (mensagens, convites e clientes de lá, e caixas autorizadas só para lá). */
export const SO_DE_LA = ['feedbacks_alertas', 'estoque_pedidos', 'convites_dados', 'emails', 'emails_na_tela', 'encomendas', 'identificacao_tickets', 'identificacao_emails', 'solicitacoes_casos', 'cargo_cliente', 'streamings', 'streamings_dados', 'presentes', 'presentes_dados', 'olho', 'olho_dados'];

/** Um tipo de canal que pode não existir no servidor novo (anúncios e palco pedem Comunidade): o que usar no lugar. */
const PLANO_B: Partial<Record<number, number[]>> = {
	[ChannelType.GuildAnnouncement]: [ChannelType.GuildText],
	[ChannelType.GuildStageVoice]: [ChannelType.GuildVoice],
	[ChannelType.GuildForum]: [ChannelType.GuildText],
	[ChannelType.GuildMedia]: [ChannelType.GuildForum, ChannelType.GuildText],
};

/** Nome de webhook: até 80 letras, sem "discord" nem "clyde" (o Discord recusa). */
export function nomeDeWebhook(nome: string): string {
	const limpo = nome
		.replace(/discord/gi, 'dc')
		.replace(/clyde/gi, 'cly')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 80);
	return limpo || 'Cliente';
}

class Restauracao {
	readonly mapa = new Map<string, string>();
	readonly relatorio: RelatorioDaRestauracao = { cargos: 0, canais: 0, feedbacks: 0, mensagensDePedidos: 0, paineisDeTicket: 0, lojaDePontos: false, config: false, avisos: [] };
	private readonly admin: boolean;
	private readonly minhas: bigint;
	readonly mesmo: boolean;

	constructor(
		readonly guild: Guild,
		readonly b: BackupDoServidor,
		readonly opcoes: OpcoesDaRestauracao,
		readonly progresso: Progresso,
	) {
		const eu = guild.members.me!;
		this.admin = eu.permissions.has(PermissionFlagsBits.Administrator);
		this.minhas = eu.permissions.bitfield;
		this.mesmo = guild.id === b.guildId;
		this.mapa.set(b.guildId, guild.id);
		const meuCargo = eu.roles.botRole?.id;
		if (b.cargoDoBot && meuCargo) this.mapa.set(b.cargoDoBot, meuCargo);
	}

	/** Só dá para dar as permissões que eu tenho (com Administrador, todas). */
	private podeDar(bits: string): bigint {
		const p = BigInt(bits);
		return this.admin ? p : p & this.minhas;
	}

	private aviso(texto: string) {
		if (this.relatorio.avisos.length < 20) this.relatorio.avisos.push(texto);
	}

	async cargos() {
		const total = this.b.cargos.length;
		let feitos = 0;
		const degradê = this.guild.features.includes('ENHANCED_ROLE_COLORS' as GuildFeature);
		const icones = this.guild.features.includes(GuildFeature.RoleIcons);
		// Do mais alto para o mais baixo: cada cargo novo entra embaixo, então a ordem fica a mesma
		for (const c of [...this.b.cargos].sort((x, y) => y.posicao - x.posicao)) {
			this.progresso(`Cargos: ${++feitos}/${total}`);
			if (this.mesmo && this.guild.roles.cache.has(c.id)) {
				this.mapa.set(c.id, c.id);
				continue;
			}
			try {
				const r = await this.guild.roles.create({
					name: c.nome,
					colors: degradê && c.cores[1] !== null ? { primaryColor: c.cores[0], secondaryColor: c.cores[1], ...(c.cores[2] !== null ? { tertiaryColor: c.cores[2] } : {}) } : { primaryColor: c.cores[0] },
					hoist: c.separado,
					mentionable: c.mencionavel,
					permissions: this.podeDar(c.permissoes),
					...(icones && c.emoji ? { unicodeEmoji: c.emoji } : {}),
					reason: MOTIVO,
				});
				this.mapa.set(c.id, r.id);
				this.relatorio.cargos++;
			} catch (e) {
				this.aviso(`cargo @${c.nome}: ${explicarErro(e)}`);
			}
		}
		if (this.mesmo && this.relatorio.cargos) await this.arrumarOrdemDosCargos();
		// Quem ataca um servidor costuma mexer no @everyone: ele volta ao que era no backup
		try {
			if (mudaOEveryone(this.guild, this.b)) await this.guild.roles.everyone.setPermissions(this.podeDar(this.b.everyone), MOTIVO);
		} catch (e) {
			this.aviso(`permissões de @everyone: ${explicarErro(e)}`);
		}
	}

	/** No mesmo servidor, os cargos recriados entram embaixo: volto cada um para perto de onde estava. */
	private async arrumarOrdemDosCargos() {
		const meu = this.guild.members.me!.roles.highest.position;
		const ordem = [...this.b.cargos].sort((x, y) => x.posicao - y.posicao).map((c) => this.guild.roles.cache.get(this.mapa.get(c.id) ?? ''));
		const posicoes = ordem
			.filter((r): r is NonNullable<typeof r> => !!r && r.position < meu)
			.map((r, k) => ({ role: r.id, position: k + 1 }))
			.filter((p) => p.position < meu);
		try {
			if (posicoes.length) await this.guild.roles.setPositions(posicoes);
		} catch (e) {
			this.aviso(`ordem dos cargos: ${explicarErro(e)}`);
		}
	}

	private permissoes(c: CanalSalvo, comPessoas: boolean): OverwriteData[] {
		const r: OverwriteData[] = [];
		for (const p of c.permissoes) {
			const id = p.tipo === 1 ? p.id : this.mapa.get(p.id);
			if (!id || (p.tipo === 1 && !comPessoas)) continue;
			r.push({ id, type: p.tipo === 1 ? OverwriteType.Member : OverwriteType.Role, allow: this.podeDar(p.permitir), deny: this.podeDar(p.negar) });
		}
		return r;
	}

	private opcoesDoCanal(c: CanalSalvo, tipo: number, comPessoas: boolean): GuildChannelCreateOptions {
		const pai = c.paiId ? this.mapa.get(c.paiId) : undefined;
		const base: GuildChannelCreateOptions = {
			name: c.nome,
			type: tipo as GuildChannelCreateOptions['type'],
			permissionOverwrites: this.permissoes(c, comPessoas),
			reason: MOTIVO,
		};
		if (tipo !== ChannelType.GuildCategory && pai && this.guild.channels.cache.get(pai)?.type === ChannelType.GuildCategory) base.parent = pai;
		const voz = tipo === ChannelType.GuildVoice || tipo === ChannelType.GuildStageVoice;
		if (voz) {
			if (c.bitrate) base.bitrate = Math.min(Math.max(c.bitrate, 8000), this.guild.maximumBitrate);
			if (c.limite !== null) base.userLimit = Math.min(c.limite, tipo === ChannelType.GuildVoice ? 99 : 10_000);
			if (c.regiao) base.rtcRegion = c.regiao;
		}
		if (tipo === ChannelType.GuildText || tipo === ChannelType.GuildAnnouncement || tipo === ChannelType.GuildForum || tipo === ChannelType.GuildMedia) {
			if (c.topico) base.topic = c.topico.slice(0, tipo === ChannelType.GuildForum || tipo === ChannelType.GuildMedia ? 4096 : 1024);
			if (c.arquivar) base.defaultAutoArchiveDuration = c.arquivar;
		}
		if (tipo !== ChannelType.GuildCategory) base.nsfw = c.nsfw;
		if ((tipo === ChannelType.GuildText || voz || tipo === ChannelType.GuildForum || tipo === ChannelType.GuildMedia) && c.lento) base.rateLimitPerUser = c.lento;
		if (tipo === ChannelType.GuildForum || tipo === ChannelType.GuildMedia) {
			if (c.etiquetas?.length) base.availableTags = c.etiquetas.slice(0, 20).map((t) => ({ name: t.nome, moderated: t.moderada, ...(t.emoji ? { emoji: { id: null, name: t.emoji } } : {}) }));
			if (c.reacao) base.defaultReactionEmoji = { id: null, name: c.reacao };
			if (c.ordem !== null && c.ordem !== undefined) base.defaultSortOrder = c.ordem;
			if (tipo === ChannelType.GuildForum && c.layout !== null && c.layout !== undefined) base.defaultForumLayout = c.layout;
			if (c.lentoNosTopicos) base.defaultThreadRateLimitPerUser = c.lentoNosTopicos;
		}
		return base;
	}

	/** Cria o canal; se o tipo não existir aqui, usa o plano B; se uma pessoa da permissão não estiver aqui, cria sem as permissões de pessoas. */
	private async criarCanal(c: CanalSalvo): Promise<GuildBasedChannel | null> {
		let ultimo: unknown;
		for (const tipo of [c.tipo, ...(PLANO_B[c.tipo] ?? [])]) {
			for (const comPessoas of [true, false]) {
				if (!comPessoas && !c.permissoes.some((p) => p.tipo === 1)) continue;
				try {
					return await this.guild.channels.create(this.opcoesDoCanal(c, tipo, comPessoas));
				} catch (e) {
					ultimo = e;
					// Sem permissão ou limite de canais: tentar de outro jeito não adianta
					if (e instanceof DiscordAPIError && (e.code === 50013 || e.code === 30013)) {
						this.aviso(`canal #${c.nome}: ${explicarErro(e)}`);
						return null;
					}
				}
			}
		}
		this.aviso(`canal #${c.nome}: ${explicarErro(ultimo)}`);
		return null;
	}

	async canais() {
		const categorias = this.b.canais.filter((c) => c.tipo === ChannelType.GuildCategory).sort((x, y) => x.posicao - y.posicao);
		const posicaoDoPai = new Map(categorias.map((c, k) => [c.id, k]));
		const outros = this.b.canais
			.filter((c) => c.tipo !== ChannelType.GuildCategory)
			.sort((x, y) => (posicaoDoPai.get(x.paiId ?? '') ?? -1) - (posicaoDoPai.get(y.paiId ?? '') ?? -1) || x.posicao - y.posicao);
		const antes = new Set(this.guild.channels.cache.keys());
		const total = categorias.length + outros.length;
		let feitos = 0;
		for (const c of [...categorias, ...outros]) {
			this.progresso(`Canais: ${++feitos}/${total}`);
			if (this.mesmo && this.guild.channels.cache.has(c.id)) {
				this.mapa.set(c.id, c.id);
				continue;
			}
			const novo = await this.criarCanal(c);
			if (novo) {
				this.mapa.set(c.id, novo.id);
				this.relatorio.canais++;
			}
		}
		if (!this.mesmo && this.opcoes.limparPadrao && Date.now() - this.guild.createdTimestamp < SERVIDOR_NOVO) await this.limparCanaisPadrao(antes);
	}

	/** Num servidor novo, os canais que o Discord criou sozinho ("geral" e as categorias de texto e voz) saem. */
	private async limparCanaisPadrao(antes: Set<string>) {
		if (!this.relatorio.canais) return;
		for (const id of antes) {
			const canal = this.guild.channels.cache.get(id);
			if (!canal || canal.isThread() || id === this.opcoes.manter || !PADRAO.has(canal.name.toLowerCase())) continue;
			if (canal.type === ChannelType.GuildCategory && this.guild.channels.cache.some((x) => x.parentId === id && !PADRAO.has(x.name.toLowerCase()))) continue;
			await canal.delete(MOTIVO).catch(() => {});
		}
	}

	async servidor() {
		const s = this.b.servidor;
		const icone = s.icone ? path.join(pastaDoBackup(this.b.guildId), s.icone) : null;
		const mudar = async (o: string, fazer: () => Promise<unknown>) => {
			try {
				await fazer();
			} catch (e) {
				this.aviso(`${o}: ${explicarErro(e)}`);
			}
		};
		if (!this.mesmo && s.nome && this.guild.name !== s.nome) await mudar('nome do servidor', () => this.guild.setName(s.nome, MOTIVO));
		if (!this.mesmo && icone && fs.existsSync(icone)) await mudar('ícone do servidor', () => this.guild.setIcon(icone, MOTIVO));
		const afk = s.afkId ? this.mapa.get(s.afkId) : undefined;
		const sistema = s.sistemaId ? this.mapa.get(s.sistemaId) : undefined;
		await mudar('configurações do servidor', () =>
			this.guild.edit({
				verificationLevel: s.verificacao,
				defaultMessageNotifications: s.notificacoes,
				explicitContentFilter: s.filtro,
				afkTimeout: s.afkTempo,
				...(afk ? { afkChannel: afk } : {}),
				...(sistema ? { systemChannel: sistema } : {}),
				reason: MOTIVO,
			}),
		);
	}

	/** As minhas configurações de lá, com os canais e cargos novos. */
	async config() {
		// O que está guardado agora (mais novo que o backup), ou o do backup se o servidor de lá não tem mais nada
		const atual = dadosDoServidor(this.b.guildId);
		const fonte: DadosDoServidor = atual.servidor || Object.keys(atual.modulos).length ? atual : structuredClone(this.b.config);
		if (!this.mesmo) {
			for (const nome of SO_DE_LA) delete fonte.modulos[nome];
			// Quem pode usar o /entregar foi liberado pelo dono do bot só para aquele servidor
			delete fonte.modulos.entregas;
		}
		// As contas à venda são postadas de novo onde os posts não existem mais (no mesmo servidor, só nos canais recriados)
		const vistos = fonte.modulos.produtos_vistos as { contas?: Record<string, ContaVista> | null } | undefined;
		for (const vista of Object.values(vistos?.contas ?? {})) {
			if (this.mesmo && (!vista.post || this.mapa.get(vista.post.canalId) === vista.post.canalId)) continue;
			delete vista.post;
			vista.qtd = 0;
		}
		const dados = trocarIds(fonte, this.mapa);
		if (this.mesmo) substituirDadosDoServidor(this.guild.id, dados);
		else colocarDadosNoServidor(this.guild.id, dados);
		this.relatorio.config = true;
		this.relatorio.mensagensDePedidos = await reenviarMensagensDePedidos(this.guild).catch(() => 0);
		this.relatorio.paineisDeTicket = await reenviarPaineisDeTicket(this.guild).catch(() => 0);
		await refazerTicketsRestaurados(this.guild).catch(() => 0);
		try {
			const pontos = await levarLojaDePontos(this.guild, this.b.guildId, this.mapa);
			this.relatorio.lojaDePontos = pontos.levou;
		} catch (e) {
			this.aviso(`Loja de Pontos: ${explicarErro(e)}`);
		}
	}

	/** Reenvia os feedbacks por webhook: o nome e a foto de cada cliente, o texto e as imagens. */
	async feedbacks() {
		const porCanal = new Map<string, FeedbackSalvo[]>();
		for (const f of this.b.feedbacks) {
			const destino = this.mapa.get(f.canalId);
			// No mesmo servidor, os feedbacks dos canais que continuam lá não saíram de lugar nenhum
			if (!destino || (this.mesmo && destino === f.canalId)) continue;
			const lista = porCanal.get(destino) ?? [];
			lista.push(f);
			porCanal.set(destino, lista);
		}
		const total = [...porCanal.values()].reduce((n, l) => n + l.length, 0);
		let feitos = 0;
		const autores = new Map<string, { nome: string; avatar: string } | null>();
		for (const [canalId, lista] of porCanal) {
			const canal = this.guild.channels.cache.get(canalId);
			if (!canal || !('createWebhook' in canal)) continue;
			const forum = canal.type === ChannelType.GuildForum || canal.type === ChannelType.GuildMedia;
			let hook;
			try {
				hook = await canal.createWebhook({ name: 'Feedbacks', reason: MOTIVO });
			} catch (e) {
				this.aviso(`feedbacks em #${canal.name}: ${explicarErro(e)}`);
				continue;
			}
			for (const f of lista) {
				this.progresso(`Feedbacks: ${++feitos}/${total}`);
				let autor = f.autorId ? autores.get(f.autorId) : null;
				if (f.autorId && autor === undefined) {
					const u = await this.guild.client.users.fetch(f.autorId).catch(() => null);
					autor = u ? { nome: u.displayName, avatar: u.displayAvatarURL({ extension: 'png', size: 128 }) } : null;
					autores.set(f.autorId, autor);
				}
				const nome = nomeDeWebhook(autor?.nome ?? f.nome);
				const arquivos = f.imagens.map((n) => path.join(pastaDosFeedbacks(this.b.guildId), n)).filter((a) => fs.existsSync(a));
				if (!f.texto.trim() && !arquivos.length) continue;
				try {
					const msg = await hook.send({
						content: f.texto || undefined,
						username: nome,
						avatarURL: autor?.avatar ?? f.avatar ?? undefined,
						files: arquivos.map((a) => ({ attachment: a, name: path.basename(a) })),
						allowedMentions: { parse: [] },
						...(forum ? { threadName: (f.titulo || `Feedback de ${nome}`).slice(0, 100) } : {}),
					});
					f.id = msg.id;
					f.canalId = canalId;
					this.relatorio.feedbacks++;
				} catch (e) {
					this.aviso(`feedback de ${nome}: ${explicarErro(e)}`);
				}
				await esperar(ESPERA_ENTRE_FEEDBACKS);
			}
			await hook.delete(MOTIVO).catch(() => {});
		}
	}

	/** O backup deste servidor passa a ser o de lá com os IDs daqui (os feedbacks reenviados continuam com o autor de verdade). */
	guardarComoBackupDaqui() {
		if (this.mesmo) return;
		const pastaVelha = pastaDosFeedbacks(this.b.guildId);
		const pastaNova = pastaDosFeedbacks(this.guild.id);
		try {
			if (fs.existsSync(pastaVelha)) fs.cpSync(pastaVelha, pastaNova, { recursive: true, force: false, errorOnExist: false });
		} catch {
			/* sem as imagens */
		}
		const novo: BackupDoServidor = {
			...this.b,
			guildId: this.guild.id,
			feitoEm: Date.now(),
			donoId: this.guild.ownerId,
			autorizados: [...new Set([this.guild.ownerId, ...this.b.autorizados])],
			servidor: { ...this.b.servidor, icone: null, afkId: null, sistemaId: null },
			cargoDoBot: this.guild.members.me?.roles.botRole?.id ?? null,
			cargos: this.b.cargos.filter((c) => this.mapa.has(c.id)).map((c) => ({ ...c, id: this.mapa.get(c.id)! })),
			canais: trocarIds(this.b.canais.filter((c) => this.mapa.has(c.id)), this.mapa),
			config: dadosDoServidor(this.guild.id),
			feedbacks: this.b.feedbacks.filter((f) => this.guild.channels.cache.has(f.canalId)),
		};
		guardarBackup(novo);
	}
}

/** Restaurações acontecendo agora (uma por servidor). */
const restaurando = new Map<string, Promise<RelatorioDaRestauracao>>();
export const estaRestaurando = (guildId: string) => restaurando.has(guildId);

/**
 * Restaura o backup neste servidor: cria os cargos e os canais que faltam (com as permissões),
 * põe as minhas configurações com os IDs novos e reenvia os feedbacks. Nada que já existe é apagado
 * (só, num servidor novo, os canais que o Discord cria sozinho); o @everyone volta às permissões do backup.
 */
export function restaurarBackup(guild: Guild, b: BackupDoServidor, opcoes: OpcoesDaRestauracao, progresso: Progresso = () => {}): Promise<RelatorioDaRestauracao> {
	const atual = restaurando.get(guild.id);
	if (atual) return atual;
	const tarefa = (async () => {
		await guild.roles.fetch().catch(() => null);
		await guild.channels.fetch().catch(() => null);
		const r = new Restauracao(guild, b, opcoes, progresso);
		await r.cargos();
		await r.canais();
		if (opcoes.servidor) await r.servidor();
		if (opcoes.config) await r.config();
		if (opcoes.feedbacks) await r.feedbacks();
		r.guardarComoBackupDaqui();
		console.log(
			`♻️ Backup de "${b.servidor.nome}" restaurado em "${guild.name}": ${r.relatorio.cargos} cargos, ${r.relatorio.canais} canais e ${r.relatorio.feedbacks} feedbacks.`,
		);
		void registrarEvento(guild, 'backup.restaurado', { por: quemFez(), linhas: [['Backup de', escrito(b.servidor.nome)], ['Cargos criados', r.relatorio.cargos], ['Canais criados', r.relatorio.canais], ['Feedbacks', r.relatorio.feedbacks]] });
		return r.relatorio;
	})().finally(() => restaurando.delete(guild.id));
	restaurando.set(guild.id, tarefa);
	return tarefa;
}

/** Quem me adicionou nesse servidor (pelo registro de auditoria), se der para saber. */
async function quemMeAdicionou(guild: Guild): Promise<string | null> {
	try {
		const registro = await guild.fetchAuditLogs({ type: AuditLogEvent.BotAdd, limit: 5 });
		return registro.entries.find((e) => e.targetId === guild.client.user.id)?.executorId ?? null;
	} catch {
		return null;
	}
}

/** Os backups de servidores que caíram (eu não estou mais neles) que essa pessoa pode restaurar. */
export function backupsDeServidoresCaidos(guild: Guild, pessoas: string[]): ResumoDoBackup[] {
	return listarBackups().filter((r) => r.guildId !== guild.id && !guild.client.guilds.cache.has(r.guildId) && pessoas.some((p) => r.autorizados.includes(p)));
}

/** O que avisar na DM de quem pode agir quando eu entro num servidor e acho um backup para restaurar. */
export type AvisoDaRestauracao =
	| { tipo: 'sem_permissao'; backup: ResumoDoBackup }
	| { tipo: 'pronto'; backup: ResumoDoBackup; relatorio: RelatorioDaRestauracao };

/**
 * Entrei num servidor: se for o servidor novo de um que caiu (o dono, ou quem me adicionou, pode
 * restaurar aquele backup), restauro sozinho. Devolve o que aconteceu (para avisar na DM), ou null.
 */
export async function restaurarSozinho(guild: Guild): Promise<{ aviso: AvisoDaRestauracao; para: string[] } | null> {
	const candidatos = listarBackups().filter((r) => r.restaurarSozinho && !r.restaurado && r.guildId !== guild.id && !guild.client.guilds.cache.has(r.guildId));
	if (!candidatos.length) return null;
	const adicionou = await quemMeAdicionou(guild);
	const pessoas = [guild.ownerId, ...(adicionou ? [adicionou] : [])];
	const resumo = candidatos.find((r) => pessoas.some((p) => r.autorizados.includes(p)));
	if (!resumo) return null;
	// O dono de lá também fica sabendo (se não for a mesma pessoa)
	const para = [...new Set([...pessoas, resumo.donoId])];
	if (!guild.members.me?.permissions.has(PermissionFlagsBits.Administrator)) return { aviso: { tipo: 'sem_permissao', backup: resumo }, para };
	const b = lerBackup(resumo.guildId);
	if (!b) return null;
	mudarResumo(resumo.guildId, (r) => (r.restaurado = { para: guild.id, em: Date.now() }));
	console.log(`♻️ Entrei em "${guild.name}": é o servidor novo de "${resumo.nome}". Restaurando o backup sozinho...`);
	const relatorio = await restaurarBackup(guild, b, { feedbacks: true, config: true, servidor: true, limparPadrao: true });
	return { aviso: { tipo: 'pronto', backup: resumo, relatorio }, para };
}
