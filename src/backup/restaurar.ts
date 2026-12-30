import fs from 'node:fs';
import path from 'node:path';
import {
	AuditLogEvent,
	ChannelType,
	DiscordAPIError,
	GuildFeature,
	OverwriteType,
	PermissionFlagsBits,
	PermissionsBitField,
	RESTJSONErrorCodes,
	type Client,
	type GuildChannelCreateOptions,
	type GuildChannelEditOptions,
	type NonThreadGuildBasedChannel,
	type TextChannel,
	type Guild,
	type GuildBasedChannel,
	type OverwriteData,
	type Role,
} from 'discord.js';
import { colocarDadosNoServidor, dadosDoServidor, substituirDadosDoServidor, type DadosDoServidor } from '../armazenamento';
import { problemaDoBanco } from '../auth/banco';
import { levarContas } from '../auth/contas';
import { MODULO_AUTH, type ConfigDoAuth } from '../auth/dados';
import { MODULO_RESERVA, lerReserva } from '../auth/migracao/dados';
import { moduloDosCanais } from '../filas/dados';
import { FILAS } from '../filas/todas';
import { quemFez } from '../logs/autor';
import { acharEvento, definirCanalDoEvento, definirCanalDoGrupo, definirCanalPadrao, situacaoDoEvento } from '../logs/dados';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { linhasDe } from '../permanentes/banco';
import { canaisSalvos } from '../permanentes/registro';
import { restaurarMensagens } from '../permanentes/restaurar';
import { levarLojaDePontos } from '../pontos/mudanca';
import { refazerTicketsRestaurados } from '../tickets/atendimento';
import { MAX_PAINEIS, MODULO_TICKETS, type DadosTickets } from '../tickets/dados';
import type { ConfigServidor, ContaVista } from '../tipos';
import { diagnosticar } from '../registro/conferir';
import { servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { avisarHistoricoNoCanal } from '../historico/exportar';
import { OPCOES_DO_CANAL, casarEstruturas, emOrdem, grupoDe, mesmaOpcao, mesmasPermissoes, voltarConfig } from './comparar';
import {
	canaisDosTickets,
	guardarBackup,
	lerBackup,
	listarBackups,
	mudarResumo,
	pastaDoBackup,
	pastaDosFeedbacks,
	trocarIds,
	type BackupDoServidor,
	type CanalSalvo,
	type CargoSalvo,
	type FeedbackSalvo,
	type ResumoDoBackup,
} from './dados';
import { apagarDiario, contarFalhas, falhasEmTexto, guardarRelatorio, lerDiario, relatorioVazio, salvarDiario, servidoresComDiario, type Diario, type OpcoesDaRestauracao, type RelatorioDaRestauracao, type RelatorioGuardado } from './diario';
import { atualizarDoDiscord, fazerBackup, retratar } from './fazer';
import { idsDe, idsTrocados, saiuDeProposito, trocouDeId, uidDe, veioDe } from './identidade';

export type { OpcoesDaRestauracao, RelatorioDaRestauracao };
export type Progresso = (etapa: string) => void;

const MOTIVO = 'Restauração do backup';
const ESPERA_ENTRE_FEEDBACKS = 1200;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Nomes dos canais que o Discord cria num servidor novo. */
const PADRAO = new Set(['text channels', 'voice channels', 'canais de texto', 'canais de voz', 'general', 'geral']);
const SERVIDOR_NOVO = 7 * 24 * 60 * 60_000;
/** O mesmo código do Discord vale para canais e cargos: aqui é um cargo. */
const porqueDoCargo = (e: unknown): string => (e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.MissingPermissions ? 'preciso da permissão Gerenciar cargos, com o meu cargo acima dele' : explicarErro(e));

/** As permissões do @everyone daqui são diferentes das do backup? */
export const mudaOEveryone = (guild: Guild, b: Pick<BackupDoServidor, 'everyone'>) => guild.roles.everyone.permissions.bitfield.toString() !== b.everyone;

/** Módulos que não fazem sentido em outro servidor (mensagens, convites e clientes de lá, e caixas autorizadas só para lá). O reserva de um não é o do outro. */
export const SO_DE_LA = ['feedbacks_alertas', 'estoque_pedidos', 'convites_dados', 'emails', 'emails_na_tela', 'encomendas', 'identificacao_tickets', 'identificacao_emails', 'solicitacoes_casos', 'cargo_cliente', 'streamings', 'streamings_dados', 'presentes', 'presentes_dados', 'esgotados', 'esgotados_alertas', 'olho', 'olho_dados', ...FILAS.map(moduloDosCanais), 'kiro_memoria', MODULO_RESERVA];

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
	readonly mapa: Map<string, string>;
	readonly relatorio: RelatorioDaRestauracao;
	private readonly admin: boolean;
	private readonly minhas: bigint;
	readonly mesmo: boolean;
	readonly b: BackupDoServidor;
	readonly opcoes: OpcoesDaRestauracao;
	private readonly so: ReadonlySet<string> | null;

	constructor(
		readonly guild: Guild,
		b: BackupDoServidor,
		readonly diario: Diario,
		readonly progresso: Progresso,
	) {
		const eu = guild.members.me!;
		this.admin = eu.permissions.has(PermissionFlagsBits.Administrator);
		this.minhas = eu.permissions.bitfield;
		this.mesmo = guild.id === b.guildId;
		this.opcoes = diario.opcoes;
		this.relatorio = diario.relatorio;
		// Neste servidor, o que já foi recriado antes tem outro ID: o backup passa a falar dos IDs de quando comecei
		const trocados = new Map(diario.trocados);
		this.b = this.mesmo ? trocarIds(b, trocados) : b;
		this.so = this.mesmo && this.opcoes.so ? new Set(this.opcoes.so.map((id) => trocados.get(id) ?? id)) : null;
		this.mapa = new Map(diario.mapa);
		this.mapa.set(b.guildId, guild.id);
		const meuCargo = eu.roles.botRole?.id;
		if (b.cargoDoBot && meuCargo) this.mapa.set(b.cargoDoBot, meuCargo);
	}

	private pedido = (id: string) => !this.so || this.so.has(id);
	private existe = (id: string | null | undefined): boolean => !!id && this.guild.channels.cache.has(id);

	/** Anota cada passo na hora: se o bot cair, continuo daqui, sem criar nada duas vezes. */
	private anotar(antigo: string, novo: string, tipo: 'canal' | 'cargo') {
		this.mapa.set(antigo, novo);
		this.diario.mapa = [...this.mapa];
		salvarDiario(this.guild.id, this.diario);
		if (this.mesmo && antigo !== novo) trocouDeId(this.guild.id, uidDe(this.guild.id, tipo, antigo), novo);
	}

	/** Faz a etapa uma vez só, mesmo que a restauração seja retomada. */
	async etapa(nome: string, fazer: () => unknown) {
		if (this.diario.feitas.includes(nome)) return;
		await fazer();
		this.diario.feitas.push(nome);
		salvarDiario(this.guild.id, this.diario);
	}

	/** Foi criado nesta restauração (e não por alguém antes dela). */
	private criadoAgora = (x: { createdTimestamp: number | null }) => (x.createdTimestamp ?? 0) >= this.diario.em;

	/** Num servidor que já está montado: o que tem o mesmo nome é o mesmo, e não crio outro. */
	casar() {
		const { canais, cargos, ids } = casarEstruturas(this.b, retratar(this.guild));
		for (const [antigo, novo] of ids) this.mapa.set(antigo, novo);
		this.relatorio.adotados += canais.size + cargos.size;
		this.diario.mapa = [...this.mapa];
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
			// O mesmo, ou criado antes de o bot cair no meio desta restauração
			const ja = this.guild.roles.cache.get(this.mapa.get(c.id) ?? (this.mesmo ? c.id : ''));
			if (ja) {
				this.mapa.set(c.id, ja.id);
				if (this.opcoes.alterados && this.pedido(c.id)) await this.voltarCargo(c, ja);
				continue;
			}
			if (!this.pedido(c.id)) continue;
			const pronto = this.guild.roles.cache.find((r) => r.name === c.nome && !r.managed && r.id !== this.guild.id && !this.b.cargos.some((x) => x.id === r.id) && ![...this.mapa.values()].includes(r.id) && (this.mesmo || this.criadoAgora(r)));
			if (pronto) {
				this.anotar(c.id, pronto.id, 'cargo');
				this.relatorio.adotados++;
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
				this.relatorio.cargos++;
				this.relatorio.criados.push(`@${c.nome}`);
				this.anotar(c.id, r.id, 'cargo');
			} catch (e) {
				this.aviso(`cargo @${c.nome}: ${porqueDoCargo(e)}`);
			}
		}
		if (this.mesmo && this.relatorio.cargos) await this.arrumarOrdemDosCargos();
		// Quem ataca um servidor costuma mexer no @everyone: ele volta ao que era no backup (só quando alguém pediu)
		if (this.opcoes.sozinho || !this.pedido(this.guild.id)) return;
		try {
			if (mudaOEveryone(this.guild, this.b)) await this.guild.roles.everyone.setPermissions(this.podeDar(this.b.everyone), MOTIVO);
		} catch (e) {
			this.aviso(`permissões de @everyone: ${porqueDoCargo(e)}`);
		}
	}

	/** Um cargo que mudou volta a ser como era. */
	private async voltarCargo(c: CargoSalvo, r: Role) {
		if (r.name === c.nome && r.permissions.bitfield.toString() === c.permissoes && r.hoist === c.separado && r.mentionable === c.mencionavel && (r.colors?.primaryColor ?? r.color) === c.cores[0]) return;
		try {
			await r.edit({ name: c.nome, permissions: this.podeDar(c.permissoes), hoist: c.separado, mentionable: c.mencionavel, colors: { primaryColor: c.cores[0], ...(c.cores[1] !== null ? { secondaryColor: c.cores[1] } : {}), ...(c.cores[2] !== null ? { tertiaryColor: c.cores[2] } : {}) }, reason: MOTIVO });
			this.relatorio.alterados++;
		} catch (e) {
			this.aviso(`cargo @${c.nome}: ${porqueDoCargo(e)}`);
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
			this.aviso(`ordem dos cargos: ${porqueDoCargo(e)}`);
		}
	}

	private permissoes(c: CanalSalvo, comPessoas: boolean): OverwriteData[] {
		const r: OverwriteData[] = [];
		for (const p of c.permissoes) {
			// Os cargos dos outros bots não entram no backup (só eles podem criar), mas neste servidor continuam os mesmos
			const id = p.tipo === 1 ? p.id : (this.mapa.get(p.id) ?? (this.mesmo && this.guild.roles.cache.has(p.id) ? p.id : undefined));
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

	/** Um canal igual que já está aqui e não é nenhum do backup: alguém já criou de novo, ou eu criei e caí antes de anotar. */
	private acharPronto(c: CanalSalvo): GuildBasedChannel | undefined {
		const pai = c.paiId ? (this.mapa.get(c.paiId) ?? null) : null;
		const usados = new Set([...this.mapa.values(), ...(this.mesmo ? this.b.canais.map((x) => x.id) : [])]);
		return this.guild.channels.cache.find(
			(x) =>
				!x.isThread() &&
				x.name === c.nome &&
				[c.tipo, ...(PLANO_B[c.tipo] ?? [])].includes(x.type) &&
				(x.parentId ?? null) === pai &&
				!usados.has(x.id) &&
				// Num servidor novo, o "geral" que o Discord cria não é o meu
				(this.mesmo || this.criadoAgora(x)),
		);
	}

	/** Só o essencial, para um servidor reserva: os tickets, os webhooks e o histórico de lá continuam lá. */
	get soOEssencial() {
		return !!this.opcoes.completar && !this.opcoes.config;
	}

	/** O canal de um ticket só volta se ele continua aberto. */
	private ticketFechado(c: CanalSalvo): boolean {
		if (!(c.ticket || canaisDosTickets(this.b.config).has(c.id))) return false;
		if (!this.mesmo) return this.soOEssencial;
		return !canaisDosTickets(dadosDoServidor(this.guild.id)).has(c.id);
	}

	/** Um canal feito depois do backup, com um painel ou um anúncio nele, também volta: a cópia da mensagem guardou como ele era. */
	private canaisDasMensagens() {
		if (this.so || this.soOEssencial) return;
		const tenho = new Set(this.b.canais.map((c) => c.id));
		const trocados = new Map(this.diario.trocados);
		for (const l of linhasDe(this.b.guildId)) {
			// O canal já não estava lá quando o backup foi feito: a escolha da equipe vale
			if (l.situacao === 'perdida' && l.desde < this.b.feitoEm) continue;
			for (const c of trocarIds(canaisSalvos(l), trocados)) {
				if (tenho.has(c.id) || (this.mesmo && this.existe(c.id)) || saiuDeProposito(this.b.guildId, uidDe(this.b.guildId, 'canal', c.id))) continue;
				tenho.add(c.id);
				this.b.canais.push(c);
			}
		}
	}

	async canais() {
		this.canaisDasMensagens();
		const categorias = this.b.canais.filter((c) => c.tipo === ChannelType.GuildCategory).sort(emOrdem);
		const posicaoDoPai = new Map(categorias.map((c, k) => [c.id, k]));
		const outros = this.b.canais
			.filter((c) => c.tipo !== ChannelType.GuildCategory)
			.sort((x, y) => (posicaoDoPai.get(x.paiId ?? '') ?? -1) - (posicaoDoPai.get(y.paiId ?? '') ?? -1) || emOrdem(x, y));
		const antes = new Set(this.guild.channels.cache.keys());
		const total = categorias.length + outros.length;
		let feitos = 0;
		for (const c of [...categorias, ...outros]) {
			this.progresso(`Canais: ${++feitos}/${total}`);
			if (this.mesmo && this.existe(c.id)) {
				this.mapa.set(c.id, c.id);
				continue;
			}
			// Criado antes de o bot cair no meio desta restauração
			if (this.existe(this.mapa.get(c.id))) continue;
			if (!this.pedido(c.id) || this.ticketFechado(c)) continue;
			const pronto = this.acharPronto(c);
			if (pronto) {
				this.relatorio.adotados++;
				this.anotar(c.id, pronto.id, 'canal');
				continue;
			}
			const novo = await this.criarCanal(c);
			if (novo) {
				this.relatorio.canais++;
				if (c.tipo === ChannelType.GuildCategory) this.relatorio.categorias++;
				this.relatorio.criados.push(`${c.tipo === ChannelType.GuildCategory ? '' : '#'}${c.nome}`);
				this.anotar(c.id, novo.id, 'canal');
			}
		}
		if (!this.mesmo && this.opcoes.limparPadrao && Date.now() - this.guild.createdTimestamp < SERVIDOR_NOVO) await this.limparCanaisPadrao(antes);
	}

	/** Os canais do backup que estão neste servidor, com o ID de agora. */
	private *daqui(): Generator<[salvo: CanalSalvo, canal: NonThreadGuildBasedChannel]> {
		for (const c of this.b.canais) {
			const canal = this.guild.channels.cache.get(this.mapa.get(c.id) ?? '');
			if (canal && !canal.isThread()) yield [c, canal];
		}
	}

	/** Os canais que ficaram soltos quando a categoria sumiu voltam para ela; e o que foi criado (ou mudou de lugar) volta para a posição. */
	async lugares() {
		const mudar = new Set<string>();
		for (const [c, canal] of this.daqui()) {
			const novo = canal.id !== c.id;
			// O que o servidor reserva já tinha fica onde a equipe dele pôs
			if (this.opcoes.completar && !this.opcoes.alterados && !this.criadoAgora(canal)) continue;
			const pai = c.paiId ? this.mapa.get(c.paiId) : undefined;
			const categoriaVoltou = !!pai && pai !== c.paiId && canal.parentId === null;
			const voltar = !!this.opcoes.alterados && this.pedido(c.id) && !c.ticket;
			if (novo || categoriaVoltou || voltar) mudar.add(canal.id);
			const destino = pai && this.existe(pai) ? pai : null;
			if (c.tipo === ChannelType.GuildCategory || !(categoriaVoltou || (voltar && (canal.parentId ?? null) !== destino && (!c.paiId || destino)))) continue;
			try {
				await (canal as TextChannel).setParent(destino, { lockPermissions: false, reason: MOTIVO });
				this.relatorio.reposicionados++;
			} catch (e) {
				this.aviso(`#${c.nome} na categoria: ${explicarErro(e)}`);
			}
		}
		if (!mudar.size) return;
		// Num grupo (os canais de uma categoria), quem não mudou fica na ordem de agora; os outros entram depois do vizinho que tinham no backup
		const agora = retratar(this.guild).canais;
		const noBackup = new Map(this.b.canais.map((c) => [this.mapa.get(c.id) ?? c.id, c]));
		const posicoes: { channel: string; position: number }[] = [];
		for (const grupo of new Set(agora.filter((c) => mudar.has(c.id)).map(grupoDe))) {
			const atuais = agora.filter((c) => grupoDe(c) === grupo).sort(emOrdem);
			const comoEra = atuais.filter((c) => noBackup.has(c.id)).sort((x, y) => emOrdem(noBackup.get(x.id)!, noBackup.get(y.id)!)).map((c) => c.id);
			const ordem = atuais.map((c) => c.id).filter((id) => !(mudar.has(id) && noBackup.has(id)));
			for (const id of comoEra.filter((x) => mudar.has(x))) {
				const k = comoEra.indexOf(id);
				const antes = comoEra.slice(0, k).reverse().find((x) => ordem.includes(x));
				const depois = comoEra.slice(k + 1).find((x) => ordem.includes(x));
				ordem.splice(antes ? ordem.indexOf(antes) + 1 : depois ? ordem.indexOf(depois) : ordem.length, 0, id);
			}
			if (ordem.some((id, k) => id !== atuais[k].id)) ordem.forEach((id, k) => posicoes.push({ channel: id, position: k }));
		}
		if (!posicoes.length) return;
		try {
			await this.guild.channels.setPositions(posicoes);
			this.relatorio.reposicionados += posicoes.length;
		} catch (e) {
			this.aviso(`ordem dos canais: ${explicarErro(e)}`);
		}
	}

	/** Quando um cargo é apagado, o Discord tira as permissões dele de todos os canais: o cargo recriado ganha elas de volta. */
	async permissoesDosCargos() {
		for (const [c, canal] of this.daqui()) {
			if (canal.id !== c.id) continue;
			for (const p of c.permissoes) {
				const novo = p.tipo === 0 ? this.mapa.get(p.id) : undefined;
				if (!novo || novo === p.id || canal.permissionOverwrites.cache.has(novo)) continue;
				const bits = (b: bigint, valor: boolean) => Object.fromEntries(new PermissionsBitField(b).toArray().map((nome) => [nome, valor]));
				try {
					await canal.permissionOverwrites.edit(novo, { ...bits(this.podeDar(p.permitir), true), ...bits(this.podeDar(p.negar), false) }, { type: OverwriteType.Role, reason: MOTIVO });
					this.relatorio.alterados++;
				} catch (e) {
					this.aviso(`permissões do cargo recriado em #${c.nome}: ${explicarErro(e)}`);
				}
			}
		}
	}

	/** Os canais que existiam e mudaram voltam a ser como no backup. */
	async alterados() {
		if (!(this.mesmo || this.opcoes.completar) || !this.opcoes.alterados) return;
		const agora = new Map(retratar(this.guild).canais.map((c) => [c.id, c]));
		for (const [c, canal] of this.daqui()) {
			const hoje = agora.get(canal.id);
			if (!hoje || (this.mesmo ? canal.id !== c.id : this.criadoAgora(canal)) || c.ticket || hoje.ticket || !this.pedido(c.id)) continue;
			if (this.mesmo && hoje.tipo !== c.tipo) {
				this.aviso(`#${c.nome}: o tipo do canal mudou, e isso o Discord não deixa eu voltar`);
				continue;
			}
			const salvo = { ...c, permissoes: trocarIds(c.permissoes, this.mapa) };
			const permissoes = !mesmasPermissoes(salvo, hoje);
			if (!permissoes && c.nome === hoje.nome && OPCOES_DO_CANAL.every((k) => mesmaOpcao(c[k], hoje[k]))) continue;
			const editar = async (comPessoas: boolean) => {
				const { type: _, parent: _pai, permissionOverwrites, ...resto } = this.opcoesDoCanal(c, hoje.tipo, comPessoas);
				// O que no backup estava vazio também volta a ficar vazio
				const limpar = c.tipo === ChannelType.GuildCategory ? {} : { ...('topic' in canal && !c.topico ? { topic: null } : {}), ...('rateLimitPerUser' in canal && !c.lento ? { rateLimitPerUser: 0 } : {}), ...('rtcRegion' in canal && !c.regiao ? { rtcRegion: null } : {}) };
				await (canal as TextChannel).edit({ ...resto, ...limpar, ...(permissoes ? { permissionOverwrites } : {}) } as GuildChannelEditOptions);
			};
			try {
				try {
					await editar(true);
				} catch (e) {
					// Uma pessoa da permissão pode ter saído do servidor
					if (!permissoes || !c.permissoes.some((p) => p.tipo === 1)) throw e;
					await editar(false);
				}
				this.relatorio.alterados++;
			} catch (e) {
				this.aviso(`#${c.nome}: ${explicarErro(e)}`);
			}
		}
	}

	/** Num servidor novo, os canais que o Discord criou sozinho ("geral" e as categorias de texto e voz) saem. */
	private async limparCanaisPadrao(antes: Set<string>) {
		if (!this.relatorio.canais) return;
		const usados = new Set(this.mapa.values());
		for (const id of antes) {
			const canal = this.guild.channels.cache.get(id);
			if (!canal || canal.isThread() || id === this.opcoes.manter || usados.has(id) || !PADRAO.has(canal.name.toLowerCase())) continue;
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

	/** O que está guardado agora (mais novo que o backup), ou o do backup se o servidor de lá não tem mais nada. */
	private configDeLa(): DadosDoServidor {
		const atual = dadosDoServidor(this.b.guildId);
		return atual.servidor || Object.keys(atual.modulos).length ? atual : structuredClone(this.b.config);
	}

	/** As minhas configurações de lá, com os canais e cargos novos. */
	async config() {
		const fonte = this.configDeLa();
		if (!this.mesmo) {
			for (const nome of SO_DE_LA) delete fonte.modulos[nome];
			// Quem pode usar o /entregar foi liberado pelo dono do bot só para aquele servidor
			delete fonte.modulos.entregas;
		}
		// As contas à venda são postadas de novo onde os posts não existem mais (no mesmo servidor, só nos canais recriados)
		const vistos = fonte.modulos.produtos_vistos as { contas?: Record<string, ContaVista> | null } | undefined;
		for (const vista of Object.values(vistos?.contas ?? {})) {
			if (this.mesmo && (!vista.post || this.existe(vista.post.canalId))) continue;
			delete vista.post;
			vista.qtd = 0;
		}
		const dados = trocarIds(fonte, this.mapa);
		if (this.opcoes.completar) this.manterOQueJaAtende(dados);
		if (this.mesmo && this.opcoes.alterados && !this.so) this.relatorio.alterados += voltarConfig(dados, trocarIds(this.b.config, this.mapa)).length;
		if (this.mesmo) substituirDadosDoServidor(this.guild.id, dados);
		else {
			colocarDadosNoServidor(this.guild.id, dados);
			// Quem já confirmou a conta lá não precisa confirmar de novo aqui
			if (!problemaDoBanco()) levarContas(this.b.guildId, this.guild.id, null);
		}
		this.relatorio.config = true;
		await refazerTicketsRestaurados(this.guild).catch(() => 0);
		try {
			const pontos = await levarLojaDePontos(this.guild, this.b.guildId, this.mapa);
			this.relatorio.lojaDePontos = pontos.levou;
		} catch (e) {
			this.aviso(`Loja de Pontos: ${explicarErro(e)}`);
		}
	}

	/** Os anúncios e os painéis que faltam nos canais, já com as configurações e os canais no lugar. */
	async mensagens() {
		const r = await restaurarMensagens(this.guild, { por: this.diario.por, mapa: this.mapa, origem: this.b.guildId, soRecriados: !!(this.opcoes.so || this.opcoes.sozinho), apagados: this.opcoes.anunciosApagados, soDeclaradas: this.soOEssencial, progresso: this.progresso });
		const { relatorio } = this;
		relatorio.mensagens = r.mensagens;
		relatorio.paineis = r.paineis;
		relatorio.componentes = r.componentes;
		relatorio.falhas = r.falhas;
		relatorio.mensagensDePedidos = r.porModulo.estoque ?? 0;
		relatorio.paineisDeTicket = r.porModulo[MODULO_TICKETS] ?? 0;
		relatorio.paineisDoAuth = r.porModulo[MODULO_AUTH] ?? 0;
	}

	/** O servidor reserva já atende: os painéis publicados e os tickets dele continuam, junto com o que vem de lá. */
	private manterOQueJaAtende(dados: DadosDoServidor) {
		const aqui = dadosDoServidor(this.guild.id).modulos;
		const [de, daqui] = [dados.modulos, aqui].map((m) => m[MODULO_TICKETS] as DadosTickets | undefined);
		if (de && daqui) {
			for (const p of de.paineis) {
				const publicado = daqui.paineis.find((x) => x.id === p.id && x.mensagemId);
				if (publicado) [p.canalId, p.mensagemId] = [publicado.canalId, publicado.mensagemId];
			}
			de.paineis.push(...daqui.paineis.filter((x) => !de.paineis.some((p) => p.id === x.id)));
			de.abertos = { ...de.abertos, ...daqui.abertos };
			de.fechados = [...de.fechados, ...daqui.fechados];
			de.apagar = [...de.apagar, ...daqui.apagar];
			de.config.contador = Math.max(de.config.contador, daqui.config.contador);
		}
		const [auth, authDaqui] = [dados.modulos, aqui].map((m) => m[MODULO_AUTH] as ConfigDoAuth | undefined);
		if (auth && authDaqui?.paineis.length) auth.paineis = authDaqui.paineis;
	}

	/**
	 * Num servidor reserva: os cargos da equipe, os tickets, a verificação e as boas-vindas de lá, só onde ele ainda não
	 * tem nada, ou onde a escolha dele aponta para algo que alguém apagou (e que acabei de criar de novo).
	 */
	async essencial() {
		const de = trocarIds(this.configDeLa(), this.mapa);
		const aqui = dadosDoServidor(this.guild.id);
		const existe = (id: unknown) => typeof id === 'string' && (this.guild.roles.cache.has(id) || this.existe(id));
		/** Um cargo de outro bot não vem para cá: sem ele, a escolha fica vazia. */
		const daqui = (v: unknown): unknown => (Array.isArray(v) ? v.filter(existe) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, daqui(x)])) : existe(v) ? v : null);
		const vazio = (v: unknown): boolean => !v || (typeof v === 'object' && !Object.values(v).some((x) => !vazio(x)));

		/** A escolha daqui fica. Vazia, ou só com o que sumiu, vale a de lá. */
		const juntar = (meu: unknown, dela: unknown): unknown => {
			if (!dela || typeof dela !== 'object' || Array.isArray(dela)) return vazio(daqui(meu)) ? daqui(dela) : meu;
			const base = (meu && typeof meu === 'object' ? meu : {}) as Record<string, unknown>;
			return { ...base, ...Object.fromEntries(Object.entries(dela).map(([k, v]) => [k, juntar(base[k], v)])) };
		};
		/** Aqui, vazio também é uma escolha: só troco se tudo o que havia sumiu. */
		const consertar = (meus: string[], deLa: string[]) => (meus.length && !meus.some(existe) ? deLa.filter(existe) : meus);

		const modulos: Record<string, unknown> = {};
		const tickets = de.modulos[MODULO_TICKETS] as DadosTickets | undefined;
		if (tickets?.paineis.length) modulos[MODULO_TICKETS] = this.ticketsDoReserva(tickets, aqui.modulos[MODULO_TICKETS] as DadosTickets | undefined, consertar);
		const auth = de.modulos[MODULO_AUTH] as ConfigDoAuth | undefined;
		if (auth) {
			const daquiAuth = aqui.modulos[MODULO_AUTH] as ConfigDoAuth | undefined;
			const base = daquiAuth && (daquiAuth.ativo || daquiAuth.dar.length || daquiAuth.paineis.length) ? daquiAuth : { ...auth, dar: auth.dar.filter(existe), tirar: auth.tirar.filter(existe), ultimoErro: null };
			modulos[MODULO_AUTH] = { ...base, dar: consertar(base.dar, auth.dar), tirar: consertar(base.tirar, auth.tirar), paineis: base.paineis.some((p) => existe(p.canalId)) ? base.paineis : auth.paineis } satisfies ConfigDoAuth;
		}
		const { boasVindas } = aqui;
		const recebe = boasVindas && (!boasVindas.canalId || existe(boasVindas.canalId));
		colocarDadosNoServidor(this.guild.id, { servidor: juntar(aqui.servidor, de.servidor ?? {}) as ConfigServidor, boasVindas: recebe ? null : de.boasVindas, modulos, agendamentos: [] });
	}

	/** Os painéis de ticket de lá que faltam aqui, e os daqui que perderam o canal, a categoria ou os cargos. Os tickets daqui continuam. */
	private ticketsDoReserva(deLa: DadosTickets, daqui: DadosTickets | undefined, consertar: (meus: string[], deLa: string[]) => string[]): DadosTickets {
		const [canal, zero] = [(id: string | null) => (this.existe(id) ? id : null), { abertos: 0, fechados: 0, notas: 0, somaNotas: 0 }];
		const { config } = deLa;
		const r: DadosTickets = daqui?.paineis.length
			? daqui
			: {
					config: { ...config, logsId: canal(config.logsId), avaliacoesId: canal(config.avaliacoesId), contador: daqui?.config.contador ?? 0, estatisticas: daqui?.config.estatisticas ?? zero, equipe: daqui?.config.equipe ?? {} },
					paineis: [],
					abertos: daqui?.abertos ?? {},
					fechados: daqui?.fechados ?? [],
					apagar: daqui?.apagar ?? [],
				};
		for (const modelo of deLa.paineis) {
			const p = r.paineis.find((x) => x.id === modelo.id);
			if (!p) {
				if (r.paineis.length < MAX_PAINEIS) r.paineis.push({ ...modelo, canalId: canal(modelo.canalId), opcoes: modelo.opcoes.map((o) => ({ ...o, categoriaId: canal(o.categoriaId), cargos: o.cargos.filter((id) => this.guild.roles.cache.has(id)) })) });
				continue;
			}
			// O número da mensagem de lá não existe aqui: é o sinal para publicar de novo
			if (!this.existe(p.canalId) && modelo.mensagemId) [p.canalId, p.mensagemId] = [modelo.canalId, modelo.mensagemId];
			for (const o of p.opcoes) {
				const igual = modelo.opcoes.find((x) => x.id === o.id);
				if (!igual) continue;
				if (o.categoriaId && !this.existe(o.categoriaId)) o.categoriaId = igual.categoriaId;
				o.cargos = consertar(o.cargos, igual.cargos);
			}
		}
		return r;
	}

	/** Os registros (logs) que estavam num canal que sumiu voltam a ter canal, do mesmo jeito que era. Uma escolha nova da equipe não é mexida. */
	logs() {
		for (const l of this.b.logs ?? []) {
			const destino = l.canalId && this.mapa.get(l.canalId);
			const achado = acharEvento(l.evento);
			if (!l.ligado || !destino || !achado || !this.existe(destino)) continue;
			const agora = situacaoDoEvento(this.guild.id, achado.modulo, achado.evento);
			const recriado = destino !== l.canalId;
			if (agora.canalId ? this.existe(agora.canalId) : !recriado) {
				if (recriado && agora.canalId === destino) this.relatorio.logs++;
				continue;
			}
			if (l.origem === 'evento') definirCanalDoEvento(this.guild, achado.modulo, achado.evento, destino);
			else if (l.origem === 'modulo') definirCanalDoGrupo(this.guild, achado.modulo, destino);
			else definirCanalPadrao(this.guild, destino);
			this.relatorio.logs++;
		}
	}

	/** O que o bot guardou de um canal de registros recriado aparece nele: o Discord não devolve as mensagens antigas. */
	async historico() {
		const deLogs = new Set((this.b.logs ?? []).map((l) => l.canalId));
		for (const [c, canal] of this.daqui()) {
			if (canal.id === c.id || !deLogs.has(c.id) || !canal.isTextBased()) continue;
			const ids = this.mesmo ? idsDe(this.guild.id, uidDe(this.guild.id, 'canal', canal.id)) : [c.id];
			await avisarHistoricoNoCanal(canal, [this.guild.id, this.b.guildId], ids).catch((e) => this.aviso(`histórico em #${c.nome}: ${explicarErro(e)}`));
		}
	}

	/** Os webhooks dos canais recriados. O endereço muda: quem usava o antigo precisa trocar. */
	async webhooks() {
		const faltam = (this.b.webhooks ?? []).filter((w) => !w.deAplicativo && this.mapa.has(w.canalId) && this.mapa.get(w.canalId) !== w.canalId);
		if (!faltam.length) return;
		const prontos = await this.guild.fetchWebhooks().catch(() => null);
		for (const w of faltam) {
			const canal = this.guild.channels.cache.get(this.mapa.get(w.canalId)!);
			if (!canal || !('createWebhook' in canal) || prontos?.some((x) => x.channelId === canal.id && x.name === w.nome)) continue;
			try {
				await canal.createWebhook({ name: nomeDeWebhook(w.nome), reason: MOTIVO });
				this.relatorio.webhooks.push(`“${w.nome}” em #${canal.name}`);
			} catch (e) {
				this.aviso(`webhook “${w.nome}”: ${explicarErro(e)}`);
			}
		}
	}

	/** O que ainda está diferente do backup, e o que ainda aponta para algo apagado. */
	async conferir() {
		await atualizarDoDiscord(this.guild);
		const problemas: string[] = [];
		const agora = new Map(retratar(this.guild).canais.map((c) => [c.id, c]));
		for (const c of this.b.canais) {
			if (!this.pedido(c.id) || this.ticketFechado(c)) continue;
			const id = this.mapa.get(c.id);
			const hoje = id ? agora.get(id) : undefined;
			if (!hoje) problemas.push(`#${c.nome} não existe`);
			else if (id !== c.id || this.opcoes.alterados) {
				const pai = c.paiId ? this.mapa.get(c.paiId) : null;
				if (pai !== undefined && (hoje.paiId ?? null) !== pai) problemas.push(`#${c.nome} está fora da categoria dele`);
				// Só entre os cargos e as pessoas que estão aqui
				const aqui = (ps: CanalSalvo['permissoes']) => ps.filter((p) => (p.tipo === 1 ? this.guild.members.cache.has(p.id) : this.guild.roles.cache.has(p.id)));
				if (!mesmasPermissoes({ ...c, permissoes: aqui(trocarIds(c.permissoes, this.mapa)) }, { ...hoje, permissoes: aqui(hoje.permissoes) })) problemas.push(`as permissões de #${c.nome} estão diferentes`);
			}
		}
		for (const d of diagnosticar(this.guild)) for (const p of d.problemas) if (/ apagad[oa]/.test(p.motivo)) problemas.push(`${d.modulo.nome}${p.onde ? `, ${p.onde}` : ''}: ${p.motivo}`);
		this.relatorio.problemas = problemas.slice(0, 40);
	}

	/** Reenvia os feedbacks por webhook: o nome e a foto de cada cliente, o texto e as imagens. */
	async feedbacks() {
		const porCanal = new Map<string, FeedbackSalvo[]>();
		const reenviados = new Map(this.diario.feedbacks);
		for (const f of this.b.feedbacks) {
			// Reenviado antes de o bot cair no meio desta restauração
			const feito = reenviados.get(f.id);
			if (feito) {
				[f.id, f.canalId] = [feito, this.mapa.get(f.canalId) ?? f.canalId];
				continue;
			}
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
					this.diario.feedbacks.push([f.id, msg.id]);
					salvarDiario(this.guild.id, this.diario);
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
			// Aqui eles são outros: o identificador começa de novo, com o ID daqui
			cargos: this.b.cargos.filter((c) => this.mapa.has(c.id)).map((c) => ({ ...c, id: this.mapa.get(c.id)!, uid: undefined })),
			canais: trocarIds(this.b.canais.filter((c) => this.mapa.has(c.id)), this.mapa).map((c) => ({ ...c, uid: undefined })),
			logs: retratar(this.guild).logs,
			webhooks: trocarIds(this.b.webhooks ?? [], this.mapa),
			config: dadosDoServidor(this.guild.id),
			feedbacks: this.b.feedbacks.filter((f) => this.guild.channels.cache.has(f.canalId)),
		};
		guardarBackup(novo, { motivo: 'restauracao' });
		veioDe(this.guild.id, this.b.guildId);
	}
}

/** Restaurações acontecendo agora (uma por servidor). */
const restaurando = new Map<string, Promise<RelatorioDaRestauracao>>();
export const estaRestaurando = (guildId: string) => restaurando.has(guildId);

/**
 * Restaura o backup neste servidor: cria os cargos e os canais que faltam (com as permissões e na posição de antes),
 * põe as minhas configurações com os IDs novos, religa os registros e reenvia os feedbacks. Nada que já existe é
 * apagado (só, num servidor novo, os canais que o Discord cria sozinho). Os dados do bot (tickets, pedidos, pontos,
 * histórico) nunca voltam no tempo: só os IDs dentro deles são trocados.
 */
export function restaurarBackup(guild: Guild, b: BackupDoServidor, pedidas: OpcoesDaRestauracao, progresso: Progresso = () => {}): Promise<RelatorioDaRestauracao> {
	return umaPorVez(guild.id, async () => {
		const mesmo = b.guildId === guild.id;
		// O servidor reserva daquele já está montado, e pode ter clientes conversando: uso o que ele tem, e não apago nada
		const opcoes = !mesmo && lerReserva(b.guildId).servidorId === guild.id ? { ...pedidas, completar: true, limparPadrao: false } : pedidas;
		const por = opcoes.sozinho ? null : quemFez();
		await atualizarDoDiscord(guild);
		const diario: Diario = { em: Date.now(), por, origem: b.guildId, versao: b.n ?? null, backupDe: b.feitoEm, nome: b.servidor.nome, opcoes, tentativas: 1, feitas: [], mapa: [], trocados: mesmo ? [...idsTrocados(guild.id)] : [], feedbacks: [], relatorio: relatorioVazio() };
		salvarDiario(guild.id, diario);
		return executar(guild, b, diario, progresso);
	});
}

function umaPorVez(guildId: string, fazer: () => Promise<RelatorioDaRestauracao>): Promise<RelatorioDaRestauracao> {
	const atual = restaurando.get(guildId);
	if (atual) return atual;
	const tarefa = fazer().finally(() => restaurando.delete(guildId));
	restaurando.set(guildId, tarefa);
	return tarefa;
}

async function executar(guild: Guild, b: BackupDoServidor, diario: Diario, progresso: Progresso): Promise<RelatorioDaRestauracao> {
	const { opcoes, relatorio } = diario;
	const r = new Restauracao(guild, b, diario, progresso);
	await r.etapa('antes', async () => {
		progresso('Guardando como está agora...');
		try {
			await fazerBackup(guild, diario.por ?? guild.ownerId, { motivo: 'antes' });
		} catch (e) {
			// Sem ter como voltar atrás, não mudo o que existe. Criar o que falta não perde nada
			if (opcoes.alterados) {
				apagarDiario(guild.id);
				throw new Error(`não consegui guardar como o servidor está agora, então não mudei nada (${explicarErro(e)})`);
			}
			relatorio.avisos.push(`backup de antes: ${explicarErro(e)}`);
		}
	});
	if (opcoes.completar) await r.etapa('casar', () => r.casar());
	// Os cargos e os canais conferem sozinhos o que já existe: numa retomada, passam de novo
	await r.cargos();
	await r.canais();
	await r.etapa('lugares', () => r.lugares());
	await r.etapa('permissoes', () => r.permissoesDosCargos());
	await r.etapa('alterados', () => r.alterados());
	if (opcoes.servidor) await r.etapa('servidor', () => r.servidor());
	progresso('Religando os registros, os tickets e o resto...');
	if (opcoes.config) await r.etapa('config', () => r.config());
	else if (r.soOEssencial) await r.etapa('essencial', () => r.essencial());
	r.logs();
	if (!r.soOEssencial) await r.etapa('webhooks', () => r.webhooks());
	if (opcoes.feedbacks) await r.etapa('feedbacks', () => r.feedbacks());
	if (!r.soOEssencial) await r.etapa('historico', () => r.historico());
	// Por último: os painéis dependem dos canais, dos cargos e das configurações
	await r.etapa('mensagens', () => r.mensagens().catch((e) => void relatorio.avisos.push(`mensagens e painéis: ${explicarErro(e)}`)));
	progresso('Conferindo se ficou tudo certo...');
	await r.conferir().catch((e) => relatorio.avisos.push(`conferência do fim: ${explicarErro(e)}`));
	if (r.mesmo || r.soOEssencial) await fazerBackup(guild, diario.por ?? guild.ownerId, { motivo: 'restauracao' }).catch((e) => relatorio.avisos.push(`backup de depois: ${explicarErro(e)}`));
	else r.guardarComoBackupDaqui();
	guardarRelatorio(guild.id, paraGuardar(diario, true));
	apagarDiario(guild.id);
	console.log(`♻️ Backup de "${b.servidor.nome}" restaurado em "${guild.name}": ${relatorio.cargos} cargos, ${relatorio.canais} canais, ${relatorio.mensagens} mensagens, ${relatorio.paineis} painéis e ${relatorio.feedbacks} feedbacks.`);
	// Quando o bot recupera sozinho, quem registra é ele (com o que sumiu e quem apagou)
	if (!opcoes.sozinho) {
		void registrarEvento(guild, 'backup.restaurado', {
			por: diario.por,
			cor: contarFalhas(relatorio) ? COR_DO_LOG.atencao : COR_DO_LOG.bom,
			linhas: [['Backup de', escrito(b.servidor.nome)], ['Versão', b.n], ['Cargos criados', relatorio.cargos], ['Categorias', relatorio.categorias], ['Canais', relatorio.canais - relatorio.categorias], ['Mensagens', relatorio.mensagens], ['Painéis reconstruídos', relatorio.paineis], ['Componentes reativados', relatorio.componentes], ['Voltaram ao que eram', relatorio.alterados || null], ['Registros religados', relatorio.logs || null], ['Feedbacks', relatorio.feedbacks], ['Mensagens que falharam', falhasEmTexto(relatorio.falhas, 5)], ['Ainda errado', relatorio.problemas?.slice(0, 5).join('\n')], ['Não deu certo', relatorio.avisos.slice(0, 5).join('\n')]],
		});
	}
	return relatorio;
}

const paraGuardar = (d: Diario, terminou: boolean): RelatorioGuardado => ({ em: d.em, ate: Date.now(), por: d.por, sozinho: !!d.opcoes.sozinho, nome: d.nome, versao: d.versao, tentativas: d.tentativas, terminou, ...d.relatorio });

/** Três vezes parada no meio: insistir não vai resolver. */
const MAX_TENTATIVAS = 3;

/** O bot caiu no meio de uma restauração: continua de onde parou. Devolve o que retomou. */
export async function retomarRestauracao(guild: Guild): Promise<RelatorioDaRestauracao | null> {
	const diario = lerDiario(guild.id);
	if (!diario || estaRestaurando(guild.id)) return null;
	const b = diario.versao === null ? null : lerBackup(diario.origem, diario.versao);
	if (!b || diario.tentativas >= MAX_TENTATIVAS) {
		diario.relatorio.avisos.push(b ? `parou no meio ${diario.tentativas} vezes, e desisti de continuar sozinho` : 'parou no meio, e o backup que ela usava não abre mais');
		guardarRelatorio(guild.id, paraGuardar(diario, false));
		apagarDiario(guild.id);
		void registrarEvento(guild, 'backup.falhou', { cor: COR_DO_LOG.ruim, linhas: [['Motivo', `a restauração ${diario.relatorio.avisos.at(-1)}`], ['O que fazer', 'use /backup verificar: ele mostra o que ainda falta']] });
		return null;
	}
	diario.tentativas++;
	console.log(`♻️ A restauração em "${guild.name}" tinha parado no meio. Continuando...`);
	return umaPorVez(guild.id, async () => {
		salvarDiario(guild.id, diario);
		await atualizarDoDiscord(guild);
		return executar(guild, b, diario, () => {});
	});
}
/** Ao ligar: retoma as que ficaram pela metade. */
export async function retomarRestauracoes(client: Client<true>) {
	for (const id of servidoresComDiario()) {
		const guild = servidorPronto(client, id);
		if (guild) await retomarRestauracao(guild).catch((e) => console.warn(`Não consegui continuar a restauração de "${guild.name}": ${explicarErro(e)}.`));
	}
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
