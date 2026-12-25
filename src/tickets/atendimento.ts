import {
	ChannelType,
	DiscordAPIError,
	OverwriteType,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	type CategoryChannel,
	type Client,
	type Guild,
	type GuildMember,
	type Message,
	type OverwriteResolvable,
	type GuildTextBasedChannel,
	type TextChannel,
	type VoiceChannel,
} from 'discord.js';
import { salvarModulo } from '../armazenamento';
import { emailsEmUso } from '../emails/dados';
import { icone } from '../emojis';
import { estado } from '../estado';
import { aprender, type FalaParaAprender } from '../ia/aprendizado';
import { iaConfigurada } from '../ia/provedor';
import { mandarAoLog, registraEvento } from '../logs/registrar';
import { dentroDoLimiteDiario, verIa } from '../ia/dados';
import { cargosDeAdmin, cargosDeSuporte, ehSuporte, podeUsar } from '../permissoes';
import { buscarCanal, insistir, mensagemExiste, falhaPassageira, servidorPronto } from '../util/discord';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { escreverData } from '../util/tempo';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import {
	LIMITE_DA_CATEGORIA,
	MAX_ABERTOS,
	MODULO_TICKETS,
	acharOpcao,
	acharPainel,
	dentroDoHorario,
	descreverHorario,
	lerTickets,
	mudarTickets,
	numeroDoTicket,
	opcaoPadrao,
	salvarTickets,
	servidoresComTickets,
	slug,
	verTickets,
	type DadosTickets,
	type MotivoDaIaParar,
	type OpcaoDeTicket,
	type Ticket,
	type TicketFechado,
} from './dados';
import {
	avisoNoTicket,
	dmDoFechamento,
	ehFalaDaIa,
	mensagemDeAbertura,
	mensagemFechando,
	pedidoDeAvaliacao,
	registroDaAbertura,
	registroDoFechamento,
	situacaoDaIa,
	type InfoDoFechamento,
	type SituacaoDoTicket,
} from './mensagens';
import { lerConversa, montarTranscript, type Nomes } from './transcript';
import { repetir } from '../util/acompanhar';

/**
 * O atendimento: abrir o ticket (o canal privado com as permissões certas), assumir, passar
 * para outra pessoa, adicionar e tirar pessoas, mudar o assunto, a call, fechar (transcript na DM
 * e nos registros, pedido de avaliação) e o relógio que fecha os tickets parados.
 */

const P = PermissionFlagsBits;
const DO_CLIENTE = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks, P.AddReactions, P.UseExternalEmojis];
const DA_EQUIPE = [...DO_CLIENTE, P.ManageMessages];
const DO_BOT = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks, P.ManageChannels, P.ManageMessages];
const NA_CALL = [P.ViewChannel, P.Connect, P.Speak, P.Stream, P.UseVAD];

/** Segundos entre o aviso de fechado e o canal sumir. */
export const APAGAR_EM = 10_000;
/** Dias que o cliente tem para avaliar. */
export const PRAZO_DA_AVALIACAO = 7 * 24 * 60 * 60_000;
/** Minutos entre um "Chamar atendente" e outro, e entre um aviso na DM e outro. */
export const ESPERA_CHAMAR = 10 * 60_000;
export const ESPERA_AVISAR = 10 * 60_000;

// ---------- Quem atende ----------

/** Os cargos que atendem essa opção: os dela, ou os Cargos de Suporte das Configurações. */
export function cargosQueAtendem(guild: Guild, o: Pick<OpcaoDeTicket, 'cargos'> | undefined): string[] {
	const proprios = (o?.cargos ?? []).filter((id) => guild.roles.cache.has(id));
	return proprios.length ? proprios : cargosDeSuporte(guild.id).filter((id) => guild.roles.cache.has(id));
}

/** Quem vê os tickets: os cargos que atendem e os Cargos de Administrador do bot. */
const cargosQueVeem = (guild: Guild, o: OpcaoDeTicket | undefined) => [...new Set([...cargosQueAtendem(guild, o), ...cargosDeAdmin(guild.id).filter((id) => guild.roles.cache.has(id))])];

/** Alguém da equipe: um cargo que atende a opção, um Cargo de Suporte, administrador ou quem configura os tickets. */
export function ehDaEquipe(member: GuildMember, o?: Pick<OpcaoDeTicket, 'cargos'>): boolean {
	if (ehSuporte(member) || podeUsar(member, 'tickets')) return true;
	return (o?.cargos ?? []).some((id) => member.roles.cache.has(id));
}

/** A IA pode atender nesse servidor agora? (tem a chave, está ligada e o bot lê as mensagens: Message Content Intent) */
export function iaDisponivel(guildId: string): boolean {
	return iaConfigurada() && estado.intentConteudo && verIa(guildId).ligada;
}

/** Com a IA ligada, o que impede ela de responder agora (vazio: nada). O painel mostra, e quem é da equipe e marca o bot num canal de dúvidas fica sabendo. */
export function porQueAIaEstaParada(guildId: string): string[] {
	const c = verIa(guildId);
	return [
		!iaConfigurada() && 'falta a chave da IA (o dono do bot conecta em **Chave da IA**)',
		!estado.intentConteudo && 'falta ativar a Message Content Intent no Developer Portal',
		!dentroDoLimiteDiario(guildId) && `os ${c.limites.porDia} pedidos de hoje acabaram (dá para aumentar em **Nome e limites**)`,
	].filter((t): t is string => typeof t === 'string');
}

// ---------- Abrir ----------

const abrindo = new Set<string>();
const ultimaAbertura = new Map<string, number>();

/** Os tickets abertos dessa pessoa nesse servidor. */
export const ticketsDe = (d: Readonly<DadosTickets>, userId: string) => Object.values(d.abertos).filter((t) => t.donoId === userId);

/** As permissões que faltam ao bot para abrir tickets (vazio = pode). */
export function permissoesQueFaltam(guild: Guild): string[] {
	const me = guild.members.me;
	if (!me) return ['entrar no servidor'];
	const p = me.permissions;
	return [
		!p.has(P.ManageChannels) && 'Gerenciar canais',
		!p.has(P.ViewChannel) && 'Ver canais',
		!p.has(P.SendMessages) && 'Enviar mensagens',
		!p.has(P.ReadMessageHistory) && 'Ler histórico de mensagens',
		!p.has(P.AttachFiles) && 'Anexar arquivos',
	].filter((x): x is string => !!x);
}

/** Por que essa pessoa não pode abrir um ticket agora (null = pode). */
export function problemaParaAbrir(guild: Guild, userId: string, agora = Date.now()): string | null {
	const d = verTickets(guild.id);
	if (!d) return null;
	const c = d.config;
	if (c.bloqueados.includes(userId)) return 'você não pode abrir tickets neste servidor';
	const meus = ticketsDe(d, userId).filter((t) => guild.channels.cache.has(t.canalId));
	if (meus.length >= c.limitePorPessoa) {
		return meus.length === 1 ? `você já tem um ticket aberto: <#${meus[0].canalId}>` : `você já tem ${meus.length} tickets abertos (${meus.map((t) => `<#${t.canalId}>`).join(', ')})`;
	}
	const ultima = ultimaAbertura.get(`${guild.id}:${userId}`) ?? 0;
	const espera = c.espera * 60_000;
	if (espera && agora - ultima < espera) return `espere <t:${Math.ceil((ultima + espera) / 1000)}:R> para abrir outro ticket`;
	if (Object.keys(d.abertos).length >= MAX_ABERTOS) return 'há tickets abertos demais agora: tente de novo daqui a pouco';
	const falta = permissoesQueFaltam(guild);
	if (falta.length) return `o bot está sem permissão para abrir tickets (falta ${falta.join(', ')}): avise a equipe`;
	return null;
}

/** A categoria do ticket: a da opção, se ainda existe e tem espaço; senão, nenhuma. */
function categoriaDoTicket(guild: Guild, o: OpcaoDeTicket, painelCanalId: string | null): CategoryChannel | null {
	const cabe = (id: string | null | undefined) => {
		const c = id ? guild.channels.cache.get(id) : undefined;
		return c?.type === ChannelType.GuildCategory && c.children.cache.size < LIMITE_DA_CATEGORIA ? c : null;
	};
	return cabe(o.categoriaId) ?? (o.categoriaId ? cabe(canalDeTexto(guild, painelCanalId)?.parentId) : null);
}

function permissoesDoTicket(guild: Guild, donoId: string, cargos: string[], adicionados: string[]): OverwriteResolvable[] {
	const me = guild.members.me!;
	const podeDar = (lista: bigint[]) => lista.filter((x) => me.permissions.has(x));
	return [
		{ id: guild.roles.everyone.id, deny: [P.ViewChannel], type: OverwriteType.Role },
		{ id: me.id, allow: podeDar(DO_BOT), type: OverwriteType.Member },
		{ id: donoId, allow: podeDar(DO_CLIENTE), type: OverwriteType.Member },
		...adicionados.map((id) => ({ id, allow: podeDar(DO_CLIENTE), type: OverwriteType.Member })),
		...cargos.map((id) => ({ id, allow: podeDar(DA_EQUIPE), type: OverwriteType.Role })),
	];
}

export type ResultadoDaAbertura = { canal: TextChannel; ticket: Ticket } | { erro: string };

/** Abre o ticket: cria o canal privado, manda as boas-vindas e registra. */
export async function abrirTicket(member: GuildMember, painelId: string, opcaoId: string, respostas: Ticket['respostas']): Promise<ResultadoDaAbertura> {
	const guild = member.guild;
	const chave = `${guild.id}:${member.id}`;
	if (abrindo.has(chave)) return { erro: 'seu ticket já está sendo aberto' };
	abrindo.add(chave);
	try {
		const problema = problemaParaAbrir(guild, member.id);
		if (problema) return { erro: problema };
		const d = lerTickets(guild.id);
		const painel = acharPainel(d, painelId);
		const o = acharOpcao(painel, opcaoId);
		if (!painel || !o) return { erro: 'essa opção não existe mais: atualize o painel' };
		const numero = ++d.config.contador;
		salvarTickets(guild.id, d);

		const cargos = cargosQueVeem(guild, o);
		let canal: TextChannel;
		try {
			canal = await guild.channels.create({
				name: `🎫・${slug(o.nome, 24)}-${numeroDoTicket(numero)}`,
				type: ChannelType.GuildText,
				parent: categoriaDoTicket(guild, o, painel.canalId)?.id ?? null,
				topic: `Ticket #${numeroDoTicket(numero)} · ${o.nome} · de ${member.user.username} (${member.id})`.slice(0, 1024),
				permissionOverwrites: permissoesDoTicket(guild, member.id, cargos, []),
				reason: `Ticket #${numeroDoTicket(numero)} aberto por ${member.user.username}`,
			});
		} catch (e) {
			console.warn(`Não consegui criar o canal do ticket em ${guild.name}:`, explicarErro(e));
			return { erro: `não consegui criar o canal do ticket (${explicarErro(e)}): avise a equipe` };
		}

		const agora = Date.now();
		const iaAtende = o.ia && iaDisponivel(guild.id);
		const t: Ticket = {
			canalId: canal.id,
			numero,
			painelId: painel.id,
			opcaoId: o.id,
			donoId: member.id,
			abertoEm: agora,
			respostas,
			mensagemId: null,
			assumidoPor: null,
			adicionados: [],
			ia: { ligada: iaAtende, respostas: 0, parou: null },
			ultimaDoCliente: agora,
			ultimaDaEquipe: 0,
			avisadoInativo: false,
			callId: null,
			chamouEm: 0,
			notificouEm: 0,
			lembrouEm: 0,
		};
		const atual = lerTickets(guild.id);
		atual.abertos[canal.id] = t;
		atual.config.estatisticas.abertos++;
		salvarTickets(guild.id, atual);
		ultimaAbertura.set(chave, agora);
		if (ultimaAbertura.size > 5000) ultimaAbertura.clear();

		try {
			t.embed = mostraEmbed(canal);
			const msg = await canal.send(mensagemDeAbertura(t, o, await situacaoDoTicket(guild, t, o, o.marcarEquipe)));
			mudarTicket(guild.id, canal.id, (x) => {
				x.mensagemId = msg.id;
				x.embed = t.embed;
			});
			t.mensagemId = msg.id;
		} catch (e) {
			console.warn(`Não consegui mandar as boas-vindas do ticket #${numero}:`, explicarErro(e));
		}
		if (registraEvento(guild, 'tickets.aberto')) await mandarAoLog(guild, 'tickets.aberto', registroDaAbertura(t, o));
		return { canal, ticket: t };
	} finally {
		abrindo.delete(chave);
	}
}

// ---------- Mudanças no ticket ----------

/** Muda o ticket aberto nesse canal e salva. Devolve o ticket mudado (ou undefined se não existe). */
export function mudarTicket(guildId: string, canalId: string, mudar: (t: Ticket) => void, { logo = true } = {}): Ticket | undefined {
	const d = lerTickets(guildId);
	const t = d.abertos[canalId];
	if (!t) return undefined;
	mudar(t);
	if (logo) salvarTickets(guildId, d);
	else {
		// Mudanças frequentes (cada mensagem): junta num salvamento só
		salvarSemPressa(guildId, d);
	}
	return t;
}

const salvarSemPressa = (guildId: string, d: DadosTickets) => salvarModulo(guildId, MODULO_TICKETS, d, { logo: false });

/** A IA para de vez nesse ticket (a equipe entrou, o cliente pediu uma pessoa...). */
export function pararIa(guildId: string, canalId: string, tipo: MotivoDaIaParar['tipo']) {
	return mudarTicket(guildId, canalId, (t) => {
		if (!t.ia.ligada) return;
		t.ia.ligada = false;
		t.ia.parou = { tipo, em: Date.now() };
	});
}

/**
 * Chama a equipe no ticket: a IA para e quem atende é marcado (quem assumiu, ou os cargos da
 * opção). `marcar` false avisa sem marcar ninguém (a opção pediu para não marcar). `cargos`: marca estes no lugar
 * dos da opção, e dá a eles o acesso ao canal.
 */
export async function chamarEquipe(guild: Guild, canalId: string, motivo: MotivoDaIaParar['tipo'], frase: string, { marcar = true, cargos = [] }: { marcar?: boolean; cargos?: string[] } = {}): Promise<boolean> {
	const d = verTickets(guild.id);
	const t = d?.abertos[canalId];
	const canal = canalDeTexto(guild, canalId);
	if (!d || !t || !canal) return false;
	const o = acharOpcao(acharPainel(d as DadosTickets, t.painelId), t.opcaoId);
	const iaEstava = t.ia.ligada;
	pararIa(guild.id, canalId, motivo);
	if (cargos.length) await darAcessoAosCargos(guild, t as Ticket, o, cargos);
	const users = t.assumidoPor ? [t.assumidoPor] : [];
	const roles = cargos.length ? cargos : users.length ? [] : cargosQueAtendem(guild, o);
	const mencao = [...users.map((id) => `<@${id}>`), ...roles.map((id) => `<@&${id}>`)].join(' ');
	const linhas = [`${icone('suporte')} ${mencao ? `${mencao} ` : ''}${frase}`];
	const h = d.config.horario;
	if (h.ligado && !dentroDoHorario(h)) linhas.push(`-# ${icone('relogio')} A equipe atende ${descreverHorario(h)} e responde aqui assim que voltar.`);
	await canal.send(avisoNoTicket(linhas.join('\n'), marcar ? { users, roles } : {})).catch(() => {});
	if (iaEstava) await atualizarAbertura(guild, canalId);
	return true;
}

/** Sem a permissão de inserir links, o Discord esconde os embeds: aí a mensagem vai no outro formato. */
const mostraEmbed = (canal: GuildTextBasedChannel) => canal.permissionsFor(canal.guild.members.me!)?.has(P.EmbedLinks) ?? false;

/** O que o começo do ticket mostra além do que está guardado nele. */
async function situacaoDoTicket(guild: Guild, t: Ticket, o: OpcaoDeTicket, marcarEquipe: boolean): Promise<SituacaoDoTicket> {
	const d = verTickets(guild.id) as DadosTickets;
	const h = d.config.horario;
	const dono = await guild.members.fetch(t.donoId).catch(() => null);
	return {
		iaAtende: t.ia.ligada && iaDisponivel(guild.id),
		foraDoHorario: h.ligado && !dentroDoHorario(h) ? h : null,
		equipe: cargosQueAtendem(guild, o),
		marcarEquipe,
		codigos: emailsEmUso(guild.id),
		painel: acharPainel(d, t.painelId),
		dono: dono && { nome: dono.displayName, avatar: dono.displayAvatarURL({ size: 128 }) },
		servidor: { nome: guild.name, icone: guild.iconURL({ size: 128 }) },
	};
}

/**
 * Atualiza a primeira mensagem do ticket (quem atende, os botões). O embed só muda junto com o assunto: refazer
 * ele pede para mandar a imagem de novo.
 */
export async function atualizarAbertura(guild: Guild, canalId: string, { assunto = false } = {}) {
	const d = verTickets(guild.id);
	const t = d?.abertos[canalId];
	if (!d || !t?.mensagemId) return;
	const canal = canalDeTexto(guild, canalId);
	const o = acharOpcao(acharPainel(d as DadosTickets, t.painelId), t.opcaoId);
	if (!canal || !o) return;
	const msg = mensagemDeAbertura(t as Ticket, o, await situacaoDoTicket(guild, t as Ticket, o, false));
	const muda = 'embeds' in msg ? { content: msg.content, components: msg.components, ...(assunto ? { embeds: msg.embeds, files: msg.files, attachments: [] } : {}) } : { components: msg.components };
	await canal.messages.edit(t.mensagemId, { ...muda, allowedMentions: { parse: [] } }).catch(() => {});
}

/**
 * Troca o nome do canal. O Discord só deixa 2 vezes a cada 10 minutos: não espero a vez ('demorou' = muda
 * assim que liberar). Qualquer outro texto é o motivo de não ter dado.
 */
export function renomearCanal(canal: { setName(nome: string, motivo?: string): Promise<unknown> }, nome: string, motivo: string, espera = 6000): Promise<'ok' | 'demorou' | string> {
	return Promise.race([
		canal.setName(nome, motivo).then(
			() => 'ok' as const,
			(e) => explicarErro(e),
		),
		new Promise<'demorou'>((r) => setTimeout(() => r('demorou'), espera).unref()),
	]);
}

/** Alguém da equipe assume o ticket (a IA para). false se ele já é de outra pessoa ou não existe mais. */
export async function assumirTicket(guild: Guild, canalId: string, quem: string): Promise<boolean> {
	const antes = verTickets(guild.id)?.abertos[canalId]?.assumidoPor;
	if (antes && antes !== quem) return false;
	const t = mudarTicket(guild.id, canalId, (x) => {
		x.assumidoPor = quem;
		if (x.ia.ligada) {
			x.ia.ligada = false;
			x.ia.parou = { tipo: 'equipe', em: Date.now() };
		}
	});
	if (!t) return false;
	await atualizarAbertura(guild, canalId);
	return true;
}

export async function largarTicket(guild: Guild, canalId: string): Promise<boolean> {
	const t = mudarTicket(guild.id, canalId, (x) => {
		x.assumidoPor = null;
	});
	if (!t) return false;
	await atualizarAbertura(guild, canalId);
	return true;
}

/** Dá ou tira o acesso de uma pessoa ao canal do ticket (e à call, se tiver). */
async function acessoDe(guild: Guild, t: Ticket, userId: string, dar: boolean) {
	const me = guild.members.me!;
	const canais = [guild.channels.cache.get(t.canalId), t.callId ? guild.channels.cache.get(t.callId) : undefined].filter((c): c is TextChannel | VoiceChannel => !!c && 'permissionOverwrites' in c);
	for (const c of canais) {
		if (!dar) await c.permissionOverwrites.delete(userId, 'Tirado do ticket');
		else {
			const lista = c.type === ChannelType.GuildVoice ? NA_CALL : DO_CLIENTE;
			const allow = Object.fromEntries(lista.filter((x) => me.permissions.has(x)).map((x) => [nomeDaPermissao(x), true]));
			await c.permissionOverwrites.edit(userId, allow, { reason: 'Adicionado ao ticket', type: OverwriteType.Member });
		}
	}
}

/** Um cargo que não atende essa opção passa a ver e escrever neste ticket. */
async function darAcessoAosCargos(guild: Guild, t: Ticket, o: OpcaoDeTicket | undefined, cargos: string[]) {
	const canal = guild.channels.cache.get(t.canalId);
	const jaVeem = cargosQueVeem(guild, o);
	if (!canal || !('permissionOverwrites' in canal)) return;
	const me = guild.members.me!;
	const allow = Object.fromEntries(DO_CLIENTE.filter((x) => me.permissions.has(x)).map((x) => [nomeDaPermissao(x), true]));
	for (const id of cargos.filter((x) => !jaVeem.includes(x)))
		await canal.permissionOverwrites.edit(id, allow, { reason: 'Responsável pela solicitação', type: OverwriteType.Role }).catch((e) => console.warn(`Não consegui dar acesso ao ticket #${t.numero} para um cargo:`, explicarErro(e)));
}

/** "ViewChannel" a partir do bit (para permissionOverwrites.edit). */
function nomeDaPermissao(bit: bigint): keyof typeof PermissionFlagsBits {
	return (Object.keys(P) as (keyof typeof P)[]).find((k) => P[k] === bit)!;
}

/** Adiciona pessoas ao ticket. Devolve quem entrou. */
export async function adicionarPessoas(guild: Guild, canalId: string, ids: string[]): Promise<string[]> {
	const t = verTickets(guild.id)?.abertos[canalId];
	if (!t) return [];
	const novos = ids.filter((id) => id !== t.donoId && !t.adicionados.includes(id) && id !== guild.members.me?.id);
	const entraram: string[] = [];
	for (const id of novos.slice(0, 10)) {
		try {
			await acessoDe(guild, t, id, true);
			entraram.push(id);
		} catch (e) {
			console.warn(`Não consegui adicionar ${id} ao ticket #${t.numero}:`, explicarErro(e));
		}
	}
	if (entraram.length) mudarTicket(guild.id, canalId, (x) => x.adicionados.push(...entraram.filter((id) => !x.adicionados.includes(id))));
	return entraram;
}

export async function tirarPessoa(guild: Guild, canalId: string, id: string): Promise<boolean> {
	const t = verTickets(guild.id)?.abertos[canalId];
	if (!t || !t.adicionados.includes(id)) return false;
	try {
		await acessoDe(guild, t, id, false);
	} catch (e) {
		console.warn(`Não consegui tirar ${id} do ticket #${t.numero}:`, explicarErro(e));
		return false;
	}
	mudarTicket(guild.id, canalId, (x) => {
		x.adicionados = x.adicionados.filter((a) => a !== id);
	});
	return true;
}

/** Muda o assunto do ticket: os cargos que atendem e a categoria passam a ser os da nova opção. */
export async function mudarAssunto(guild: Guild, canalId: string, painelId: string, opcaoId: string): Promise<OpcaoDeTicket | null> {
	const d = lerTickets(guild.id);
	const t = d.abertos[canalId];
	const painel = acharPainel(d, painelId);
	const nova = acharOpcao(painel, opcaoId);
	const canal = canalDeTexto(guild, canalId);
	if (!t || !painel || !nova || !canal) return null;
	const antiga = acharOpcao(acharPainel(d, t.painelId), t.opcaoId);
	const sair = cargosQueVeem(guild, antiga).filter((id) => !cargosQueVeem(guild, nova).includes(id));
	const me = guild.members.me!;
	const allow = Object.fromEntries(DA_EQUIPE.filter((x) => me.permissions.has(x)).map((x) => [nomeDaPermissao(x), true]));
	for (const id of cargosQueVeem(guild, nova)) await canal.permissionOverwrites.edit(id, allow, { reason: 'Assunto do ticket mudou', type: OverwriteType.Role });
	for (const id of sair) await canal.permissionOverwrites.delete(id, 'Assunto do ticket mudou').catch(() => {});
	const categoria = categoriaDoTicket(guild, nova, painel.canalId);
	if (categoria && categoria.id !== canal.parentId) await canal.setParent(categoria.id, { lockPermissions: false, reason: 'Assunto do ticket mudou' }).catch(() => {});
	// Só agora mexo no ticket, em cima do que está salvo (as permissões levaram um tempo)
	const mudou = mudarTicket(guild.id, canalId, (x) => {
		x.painelId = painel.id;
		x.opcaoId = nova.id;
	});
	if (!mudou) return null;
	await atualizarAbertura(guild, canalId, { assunto: true });
	return nova;
}

/** Cria a call do ticket (ou apaga, se já existe). */
export async function alternarCall(guild: Guild, canalId: string): Promise<'criada' | 'apagada' | null> {
	const d = verTickets(guild.id);
	const t = d?.abertos[canalId];
	const canal = canalDeTexto(guild, canalId);
	if (!d || !t || !canal) return null;
	const existente = t.callId ? guild.channels.cache.get(t.callId) : undefined;
	if (existente) {
		await existente.delete('Call do ticket apagada').catch(() => {});
		mudarTicket(guild.id, canalId, (x) => {
			x.callId = null;
		});
		return 'apagada';
	}
	const me = guild.members.me!;
	const o = acharOpcao(acharPainel(d as DadosTickets, t.painelId), t.opcaoId);
	const podeDar = (lista: bigint[]) => lista.filter((x) => me.permissions.has(x));
	const call = await guild.channels.create({
		name: `🔊・ticket-${numeroDoTicket(t.numero)}`,
		type: ChannelType.GuildVoice,
		parent: canal.parentId,
		permissionOverwrites: [
			{ id: guild.roles.everyone.id, deny: [P.ViewChannel, P.Connect], type: OverwriteType.Role },
			{ id: me.id, allow: podeDar([...NA_CALL, P.ManageChannels, P.MoveMembers]), type: OverwriteType.Member },
			...[t.donoId, ...t.adicionados].map((id) => ({ id, allow: podeDar(NA_CALL), type: OverwriteType.Member })),
			...cargosQueVeem(guild, o).map((id) => ({ id, allow: podeDar([...NA_CALL, P.MuteMembers, P.MoveMembers]), type: OverwriteType.Role })),
		],
		reason: `Call do ticket #${numeroDoTicket(t.numero)}`,
	});
	mudarTicket(guild.id, canalId, (x) => {
		x.callId = call.id;
	});
	return 'criada';
}

// ---------- Fechar ----------

const fechando = new Set<string>();
export const estaFechando = (canalId: string) => fechando.has(canalId);

/** Os nomes que aparecem no transcript (de quem falou, dos canais e dos cargos). */
export function nomesPara(guild: Guild, mensagens: Message[]): Nomes {
	const usuarios = new Map<string, string>();
	for (const m of mensagens) {
		usuarios.set(m.author.id, m.member?.displayName ?? m.author.displayName ?? m.author.username);
		for (const [id, u] of m.mentions.users) if (!usuarios.has(id)) usuarios.set(id, m.mentions.members?.get(id)?.displayName ?? u.displayName ?? u.username);
	}
	for (const [id, membro] of guild.members.cache) if (!usuarios.has(id)) usuarios.set(id, membro.displayName);
	return {
		usuarios,
		canais: new Map(guild.channels.cache.map((c) => [c.id, c.name])),
		cargos: new Map(guild.roles.cache.map((r) => [r.id, r.name])),
	};
}

/** Quem falou no ticket, para a IA aprender: o cliente, a equipe ou a própria IA. */
export function falasDoTicket(guild: Guild, t: Ticket, o: OpcaoDeTicket | undefined, mensagens: Message[]): FalaParaAprender[] {
	const meuId = guild.client.user.id;
	const clientes = new Set([t.donoId, ...t.adicionados]);
	const falas: FalaParaAprender[] = [];
	for (const m of mensagens) {
		if (!m.content.trim()) continue;
		if (m.author.id === meuId) {
			// As mensagens de texto do bot no ticket são as respostas da IA (os avisos são painéis)
			if (ehFalaDaIa(m)) falas.push({ quem: 'ia', texto: m.content.replace(/\n-# .*$/s, '') });
			continue;
		}
		if (m.author.bot) continue;
		if (clientes.has(m.author.id)) falas.push({ quem: 'cliente', texto: m.content });
		else if (!m.member || ehDaEquipe(m.member, o)) falas.push({ quem: 'equipe', texto: m.content });
	}
	return falas;
}

export interface Fechamento {
	porId: string;
	porNome: string;
	motivo: string;
}

/**
 * Fecha o ticket: lê a conversa, avisa no canal, monta o transcript, manda na DM de quem abriu (com o
 * pedido de avaliação) e no canal de registros, conta nas estatísticas, manda a IA estudar o atendimento
 * e apaga o canal (e a call) depois de alguns segundos. Devolve null se fechou, ou por que não fechou.
 */
export async function fecharTicket(guild: Guild, canalId: string, f: Fechamento): Promise<string | null> {
	if (fechando.has(canalId)) return 'ele já está fechando';
	const inicio = verTickets(guild.id)?.abertos[canalId];
	if (!inicio) return 'ele já foi fechado';
	fechando.add(canalId);
	try {
		const d = lerTickets(guild.id);
		const t = d.abertos[canalId];
		if (!t) return 'ele já foi fechado';
		const o = acharOpcao(acharPainel(d, t.painelId), t.opcaoId);
		const canal = canalDeTexto(guild, canalId) ?? (guild.channels.cache.get(canalId) as TextChannel | undefined);

		// A conversa vem primeiro: fechar sem ela apagaria o canal com o transcript vazio
		let mensagens: Message[] = [];
		let leu = !!canal;
		if (canal) {
			try {
				mensagens = await lerConversa(canal);
			} catch (e) {
				if (falhaPassageira(e)) return 'o Discord não respondeu quando fui ler a conversa. O ticket continua aberto: tente de novo daqui a pouco';
				// Sem permissão de ler o histórico, esperar não resolve
				leu = false;
				console.warn(`Ticket #${t.numero} de "${guild.name}" fechado sem o transcript: ${explicarErro(e)}`);
			}
		}
		const apagaEm = Date.now() + APAGAR_EM;
		if (canal) await canal.send(mensagemFechando(f.porId, f.motivo, apagaEm)).catch(() => {});
		const agora = Date.now();
		const fechado: TicketFechado = {
			numero: t.numero,
			donoId: t.donoId,
			opcao: o?.nome ?? 'Ticket',
			assumidoPor: t.assumidoPor ?? quemMaisAtendeu(guild, t, o, mensagens),
			abertoEm: t.abertoEm,
			fechadoEm: agora,
			fechadoPor: f.porId,
			motivo: f.motivo.slice(0, 500),
			nota: null,
			comentario: null,
			avaliacao: null,
		};
		const dono = await insistir(() => buscarUsuario(guild.client, t.donoId), 1).catch(() => null);
		const atendente = fechado.assumidoPor ? await buscarMembro(guild, fechado.assumidoPor).catch(() => null) : null;
		const nomeDoArquivo = `ticket-${numeroDoTicket(t.numero)}.html`;
		let arquivo: Buffer | null = null;
		if (leu) {
			arquivo = montarTranscript(
				mensagens,
				{
					servidor: guild.name,
					icone: guild.iconURL({ size: 128, extension: 'png' }),
					titulo: `Ticket #${numeroDoTicket(t.numero)} · ${o?.nome ?? 'Ticket'}`,
					linhas: [
						['Cliente', dono ? `${dono.username} (${dono.id})` : t.donoId],
						['Assunto', o?.nome ?? '—'],
						['Atendente', atendente?.displayName ?? (fechado.assumidoPor ? fechado.assumidoPor : '—')],
						['Aberto em', escreverData(t.abertoEm, 'dataEHora')],
						['Fechado em', escreverData(agora, 'dataEHora')],
						['Fechado por', f.porNome],
						['Motivo', f.motivo || '—'],
					],
				},
				nomesPara(guild, mensagens),
			);
		}

		// Registra o fechamento antes de qualquer envio (se o bot cair no meio, o ticket não volta), em cima
		// do que está salvo agora: ler a conversa demora, e outros tickets podem ter mudado enquanto isso
		mudarTickets(guild.id, (x) => {
			const callId = x.abertos[canalId]?.callId ?? t.callId;
			delete x.abertos[canalId];
			x.fechados.push(fechado);
			x.config.estatisticas.fechados++;
			if (fechado.assumidoPor) {
				const e = (x.config.equipe[fechado.assumidoPor] ??= { atendidos: 0, notas: 0, somaNotas: 0 });
				e.atendidos++;
			}
			const canais = [...(canal ? [canalId] : []), ...(callId ? [callId] : [])];
			if (canais.length) x.apagar.push({ numero: t.numero, canais, em: apagaEm });
		});

		const info: InfoDoFechamento = {
			servidor: guild.name,
			opcao: fechado.opcao,
			nomeDoAtendente: atendente?.displayName ?? null,
			nomeDeQuemFechou: f.porNome,
			mensagens: mensagens.length,
			ia: situacaoDaIa(t, iaDisponivel(guild.id)),
			arquivo: arquivo ? nomeDoArquivo : null,
		};
		const anexo = arquivo ? [{ attachment: arquivo, name: nomeDoArquivo }] : [];
		const envios: Promise<unknown>[] = [];
		if (dono && (d.config.transcriptNaDm || d.config.avaliar)) {
			envios.push(
				(async () => {
					// O resumo com o transcript, e o pedido de avaliação numa mensagem à parte
					if (d.config.transcriptNaDm) await dono.send({ ...dmDoFechamento(fechado, info), files: anexo });
					if (d.config.avaliar) await dono.send(pedidoDeAvaliacao(guild.id, fechado));
				})().catch(() => {}),
			);
		}
		if (registraEvento(guild, 'tickets.fechado')) {
			envios.push(
				mandarAoLog(guild, 'tickets.fechado', { ...registroDoFechamento(fechado, info), files: anexo })
					// Se foi o arquivo que não passou (grande demais), o registro vai sem ele
					.then((foi) => foi || !anexo.length || mandarAoLog(guild, 'tickets.fechado', registroDoFechamento(fechado, { ...info, arquivo: null }), { guardado: true })),
			);
		}
		await Promise.all(envios);

		// A IA estuda o atendimento da equipe (em segundo plano)
		const falas = falasDoTicket(guild, t, o, mensagens);
		if (falas.some((x) => x.quem === 'equipe')) aprender(guild.id, falas, 'ticket').catch((e) => console.warn('A IA não conseguiu estudar o ticket:', explicarErro(e)));

		setTimeout(() => void apagarCanaisFechados(guild).catch((e) => console.warn('Erro ao apagar os canais dos tickets fechados:', explicarErro(e))), Math.max(0, apagaEm - Date.now()) + 50).unref();
		return null;
	} finally {
		fechando.delete(canalId);
	}
}

/** Um canal que não consigo apagar por tanto tempo (sem permissão) sai da lista: a equipe apaga na mão. */
const DESISTIR_DE_APAGAR = 7 * 24 * 60 * 60_000;

/**
 * Apaga os canais (e as calls) dos tickets já fechados. O que o Discord recusar agora continua na
 * lista e o relógio tenta de novo; o que alguém já apagou sai dela.
 */
export async function apagarCanaisFechados(guild: Guild, agora = Date.now()): Promise<void> {
	for (const x of verTickets(guild.id)?.apagar ?? []) {
		if (x.em > agora) continue;
		const sumiram: string[] = [];
		for (const id of x.canais) {
			try {
				await (await buscarCanal(guild, id))?.delete(`Ticket #${numeroDoTicket(x.numero)} fechado`);
				sumiram.push(id);
			} catch (e) {
				if (e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownChannel) sumiram.push(id);
				else console.warn(`Não consegui apagar o canal do ticket #${numeroDoTicket(x.numero)}: ${explicarErro(e)}. Tento de novo.`);
			}
		}
		mudarTickets(guild.id, (d) => {
			const y = d.apagar.find((z) => z.numero === x.numero);
			if (y) y.canais = y.canais.filter((id) => !sumiram.includes(id));
			d.apagar = d.apagar.filter((z) => z.canais.length && agora - z.em < DESISTIR_DE_APAGAR);
		});
	}
}

/** Sem ninguém ter assumido: quem da equipe mais escreveu no ticket. */
function quemMaisAtendeu(guild: Guild, t: Ticket, o: OpcaoDeTicket | undefined, mensagens: Message[]): string | null {
	const contagem = new Map<string, number>();
	const clientes = new Set([t.donoId, ...t.adicionados]);
	for (const m of mensagens) {
		if (m.author.bot || clientes.has(m.author.id) || !m.member || !ehDaEquipe(m.member, o)) continue;
		contagem.set(m.author.id, (contagem.get(m.author.id) ?? 0) + 1);
	}
	return [...contagem].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// ---------- Avaliação ----------

export type ResultadoDaNota = { fechado: TicketFechado } | { erro: string };

/** O cliente dá a nota (1 a 5) na DM. */
export function registrarNota(guildId: string, numero: number, userId: string, nota: number, agora = Date.now()): ResultadoDaNota {
	const d = lerTickets(guildId);
	const f = d.fechados.find((x) => x.numero === numero);
	if (!f || f.donoId !== userId) return { erro: 'não achei esse atendimento' };
	if (f.nota !== null) return { erro: 'você já avaliou esse atendimento' };
	if (agora - f.fechadoEm > PRAZO_DA_AVALIACAO) return { erro: 'o prazo para avaliar esse atendimento acabou' };
	if (!Number.isInteger(nota) || nota < 1 || nota > 5) return { erro: 'nota inválida' };
	f.nota = nota;
	d.config.estatisticas.notas++;
	d.config.estatisticas.somaNotas += nota;
	if (f.assumidoPor) {
		const e = (d.config.equipe[f.assumidoPor] ??= { atendidos: 0, notas: 0, somaNotas: 0 });
		e.notas++;
		e.somaNotas += nota;
	}
	salvarTickets(guildId, d);
	return { fechado: f };
}

export function registrarComentario(guildId: string, numero: number, userId: string, comentario: string): ResultadoDaNota {
	const d = lerTickets(guildId);
	const f = d.fechados.find((x) => x.numero === numero);
	if (!f || f.donoId !== userId) return { erro: 'não achei esse atendimento' };
	if (f.nota === null) return { erro: 'dê a nota primeiro' };
	if (f.comentario) return { erro: 'você já deixou um comentário' };
	f.comentario = comentario.trim().slice(0, 1000);
	salvarTickets(guildId, d);
	return { fechado: f };
}

export function guardarAvaliacaoPostada(guildId: string, numero: number, canalId: string, mensagemId: string) {
	const d = lerTickets(guildId);
	const f = d.fechados.find((x) => x.numero === numero);
	if (!f) return;
	f.avaliacao = { canalId, mensagemId };
	salvarTickets(guildId, d);
}

// ---------- Backup ----------

/**
 * Depois de restaurar um backup: os tickets abertos cujo canal não existe mais saem da lista; os
 * de canal recriado (vazio) ganham de novo a mensagem com os botões, para a equipe poder fechar.
 * Devolve quantos foram refeitos.
 */
export async function refazerTicketsRestaurados(guild: Guild): Promise<number> {
	const d = verTickets(guild.id);
	if (!d) return 0;
	let refeitos = 0;
	for (const t of Object.values(d.abertos)) {
		const canal = canalDeTexto(guild, t.canalId);
		if (!canal) {
			const atual = lerTickets(guild.id);
			delete atual.abertos[t.canalId];
			salvarTickets(guild.id, atual);
			continue;
		}
		if (t.mensagemId && (await mensagemExiste(canal, t.mensagemId))) continue;
		const o = acharOpcao(acharPainel(d as DadosTickets, t.painelId), t.opcaoId) ?? { ...opcaoPadrao('Ticket'), boasVindas: 'Este ticket foi restaurado do backup.' };
		const embed = mostraEmbed(canal);
		const novo = { ...(t as Ticket), embed };
		const msg = await canal.send(mensagemDeAbertura(novo, o, await situacaoDoTicket(guild, novo, o, false))).catch(() => null);
		if (!msg) continue;
		mudarTicket(guild.id, t.canalId, (x) => {
			x.mensagemId = msg.id;
			x.embed = embed;
		});
		refeitos++;
	}
	return refeitos;
}

// ---------- Relógio: tickets parados e lembretes ----------

const A_CADA = 5 * 60_000;
let relogio: NodeJS.Timeout | undefined;
let cliente: Client<true> | undefined;

export function iniciarRelogioDosTickets(client: Client<true>) {
	pararRelogioDosTickets();
	cliente = client;
	limparTicketsSumidos(client);
	// Canais que ficaram para apagar quando o bot desligou
	for (const id of servidoresComTickets()) {
		const guild = servidorPronto(client, id);
		if (guild) void apagarCanaisFechados(guild).catch((e) => console.warn('Erro ao apagar os canais dos tickets fechados:', explicarErro(e)));
	}
	relogio = repetir('Tickets', () => conferirTickets(client).catch((e) => console.warn('Erro ao conferir os tickets:', explicarErro(e))), A_CADA);
}

export function pararRelogioDosTickets() {
	if (relogio) clearInterval(relogio);
	relogio = undefined;
}

/** Tickets cujo canal foi apagado com o bot desligado: saem da lista. */
export function limparTicketsSumidos(client: Client<true>) {
	for (const guildId of servidoresComTickets()) {
		// Com o servidor fora do ar no Discord, a lista de canais vem vazia: nada foi apagado de verdade
		const guild = servidorPronto(client, guildId);
		const d = verTickets(guildId);
		if (!guild?.channels.cache.size || !d) continue;
		const sumidos = Object.keys(d.abertos).filter((id) => !guild.channels.cache.has(id));
		if (!sumidos.length) continue;
		const atual = lerTickets(guildId);
		for (const id of sumidos) delete atual.abertos[id];
		salvarTickets(guildId, atual);
	}
}

/** Fecha os tickets em que o cliente sumiu (depois de avisar) e lembra a equipe dos esquecidos. */
export async function conferirTickets(client: Client<true> = cliente!, agora = Date.now()) {
	for (const guildId of servidoresComTickets()) {
		const guild = servidorPronto(client, guildId);
		const d = verTickets(guildId);
		if (!guild || !d) continue;
		// Um ticket com problema não impede os outros
		const tentar = (oQue: string, fazer: () => Promise<void>) =>
			fazer().catch((e) => console.warn(`Tickets de "${guild.name}": não consegui ${oQue}: ${explicarErro(e)}`));
		await tentar('apagar os canais dos tickets fechados', () => apagarCanaisFechados(guild, agora));
		for (const t of Object.values(d.abertos)) await tentar(`conferir o ticket #${t.numero}`, () => conferirTicket(guild, t as Ticket, agora));
	}
}

/** Fecha o ticket parado (avisando antes) e lembra a equipe do cliente que está esperando. */
async function conferirTicket(guild: Guild, t: Ticket, agora: number) {
	const d = lerTickets(guild.id);
	const { fecharInativo, lembrarEquipe, horario } = d.config;
	const canal = canalDeTexto(guild, t.canalId);
	if (!canal) return;
	// O cliente sumiu depois da última resposta (da equipe ou da IA)
	if (fecharInativo > 0 && t.ultimaDaEquipe > t.ultimaDoCliente) {
		const limite = fecharInativo * 3_600_000;
		const avisarEm = Math.max(limite - 3_600_000, limite / 2);
		const parado = agora - t.ultimaDaEquipe;
		if (parado >= limite && t.avisadoInativo) {
			const bot = guild.client.user;
			const problema = await fecharTicket(guild, t.canalId, { porId: bot.id, porNome: bot.username, motivo: `Sem resposta do cliente por ${fecharInativo} h` });
			if (problema) console.warn(`Tickets de "${guild.name}": não fechei o #${t.numero} agora: ${problema}.`);
			return;
		}
		if (parado >= avisarEm && !t.avisadoInativo) {
			// Com o bot fora do ar por muito tempo, o cliente ainda ganha o tempo entre o aviso e o fechamento
			const base = Math.max(t.ultimaDaEquipe, agora - avisarEm);
			mudarTicket(guild.id, t.canalId, (x) => {
				x.avisadoInativo = true;
				x.ultimaDaEquipe = base;
			});
			await canal
				.send(avisoNoTicket(`<@${t.donoId}> este ticket vai ser fechado <t:${Math.ceil((base + limite) / 1000)}:R> se não houver resposta. Se ainda precisa de ajuda, é só escrever aqui.`, { users: [t.donoId] }))
				.catch(() => {});
			return;
		}
	}
	// O cliente está esperando a equipe (e a IA não está atendendo)
	if (lembrarEquipe > 0 && !t.ia.ligada && t.ultimaDoCliente > t.ultimaDaEquipe && !t.lembrouEm && agora - t.ultimaDoCliente >= lembrarEquipe * 3_600_000) {
		if (horario.ligado && !dentroDoHorario(horario, agora)) return;
		const o = acharOpcao(acharPainel(d, t.painelId), t.opcaoId);
		const quem = t.assumidoPor ? { users: [t.assumidoPor] } : { roles: cargosQueAtendem(guild, o) };
		const marcacao = t.assumidoPor ? `<@${t.assumidoPor}>` : quem.roles!.map((id) => `<@&${id}>`).join(' ');
		mudarTicket(guild.id, t.canalId, (x) => {
			x.lembrouEm = agora;
		});
		await canal.send(avisoNoTicket(`${icone('relogio')} ${marcacao} o cliente está esperando uma resposta há ${lembrarEquipe} h.`, quem)).catch(() => {});
	}
}

/** O canal de um ticket foi apagado na mão: o ticket sai da lista (e a call some junto). */
export function aoApagarCanal(guild: Guild, canalId: string) {
	const d = verTickets(guild.id);
	if (!d) return;
	const t = d.abertos[canalId];
	if (t && !fechando.has(canalId)) {
		const atual = lerTickets(guild.id);
		delete atual.abertos[canalId];
		salvarTickets(guild.id, atual);
		const call = t.callId ? guild.channels.cache.get(t.callId) : undefined;
		void call?.delete('O canal do ticket foi apagado').catch(() => {});
		return;
	}
	// A call de algum ticket foi apagada
	const dono = Object.values(d.abertos).find((x) => x.callId === canalId);
	if (dono) mudarTicket(guild.id, dono.canalId, (x) => (x.callId = null));
}

/** Para os testes: esquece quem abriu agora há pouco. */
export function _esquecerAberturas() {
	ultimaAbertura.clear();
	abrindo.clear();
	fechando.clear();
}
