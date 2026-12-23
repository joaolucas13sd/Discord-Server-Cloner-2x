import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	Events,
	GatewayOpcodes,
	Status,
	type ButtonBuilder,
	type Client,
	type Guild,
	type VoiceBasedChannel,
	type VoiceState,
} from 'discord.js';
import { lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { registrarEvento } from '../logs/registrar';
import type { ConfigCall } from '../tipos';
import { nomesFaltando } from '../util/canais';
import { servidorPronto } from '../util/discord';
import { botao, container, linha, mostrar, painel, secao, separador, texto, trecho, type Componente, type ItemDoContainer, type Painel } from '../util/ui';

/**
 * Call: o bot entra numa call do servidor e fica lá, 24 horas. É só presença: ele não toca nem
 * ouve nada, então basta avisar o Discord (sem conexão de áudio e sem bibliotecas de voz).
 * Se alguém desconectar o bot, ele volta sozinho; se moverem para outra call, ele fica na nova.
 */

export const MODULO_CALL = 'call';
/** Espera antes de voltar para a call depois de ser desconectado. */
const ESPERA_VOLTAR = 5_000;
/** Se for tirado da call mais que MAX_VOLTAS vezes nesse tempo, para de voltar sozinho. */
const JANELA_VOLTAS = 5 * 60_000;
const MAX_VOLTAS = 5;
/** Quanto espero o Discord confirmar que entrei (ou saí). */
const ESPERA_CONFIRMAR = 8_000;

export const ID_CALL = {
	inicio: 'cust:call',
	canal: 'cust:call:canal',
	entrar: 'cust:call:entrar',
	sair: 'cust:call:sair',
	microfone: 'cust:call:mic',
	fone: 'cust:call:fone',
} as const;

export const padraoCall = (): ConfigCall => ({ ativo: false, canalId: null, mutado: true, surdo: true, ultimoErro: null });
export const lerCall = (guildId: string) => lerModulo(guildId, MODULO_CALL, padraoCall);
export const salvarCall = (guildId: string, c: ConfigCall) => salvarModulo(guildId, MODULO_CALL, c);

/** A call do servidor, se ainda existir. */
export function canalDeVoz(guild: Guild, id: string | null): VoiceBasedChannel | undefined {
	if (!id) return undefined;
	const canal = guild.channels.cache.get(id);
	return canal?.isVoiceBased() ? canal : undefined;
}

/** Em que call eu estou agora (pelo que o Discord avisou). */
export const callAtual = (guild: Guild): string | null => guild.voiceStates.cache.get(guild.client.user.id)?.channelId ?? null;

/** O que me impede de entrar nessa call (vazio = posso). */
export function problemasDaCall(guild: Guild, canal: VoiceBasedChannel): string[] {
	if (!guild.members.me) return ['me achar no servidor (tente de novo em instantes)'];
	const sem = nomesFaltando(guild, canal, ['ViewChannel', 'Connect']);
	return sem.length ? [`me dar permissão em ${canal}: ${sem.join(', ')}`] : [];
}

/** Avisa o Discord em que call eu estou (null = em nenhuma). Devolve false se a conexão com o Discord não está pronta. */
function avisarDiscord(guild: Guild, canalId: string | null, c: Pick<ConfigCall, 'mutado' | 'surdo'>): boolean {
	const shard = guild.shard;
	if (!shard || shard.status !== Status.Ready) return false;
	shard.send({ op: GatewayOpcodes.VoiceStateUpdate, d: { guild_id: guild.id, channel_id: canalId, self_mute: c.mutado, self_deaf: c.surdo } });
	return true;
}

/** Espera o Discord confirmar que estou nessa call (ou fora, com null). */
function esperarCall(guild: Guild, canalId: string | null, c: Pick<ConfigCall, 'mutado' | 'surdo'>, ms = ESPERA_CONFIRMAR): Promise<boolean> {
	const pronto = () => {
		const v = guild.voiceStates.cache.get(guild.client.user.id);
		return (v?.channelId ?? null) === canalId && (canalId === null || (v?.selfMute === c.mutado && v?.selfDeaf === c.surdo));
	};
	if (pronto()) return Promise.resolve(true);
	return new Promise((resolve) => {
		const terminar = (r: boolean) => {
			clearTimeout(limite);
			guild.client.off(Events.VoiceStateUpdate, ouvir);
			resolve(r);
		};
		const ouvir = (_antigo: VoiceState, novo: VoiceState) => {
			if (novo.guild.id === guild.id && novo.id === guild.client.user.id && pronto()) terminar(true);
		};
		const limite = setTimeout(() => terminar(pronto()), ms);
		guild.client.on(Events.VoiceStateUpdate, ouvir);
	});
}

function guardarErro(guildId: string, motivo: string | null, mudar?: (c: ConfigCall) => void) {
	const c = lerCall(guildId);
	c.ultimoErro = motivo ? { em: Date.now(), motivo } : null;
	mudar?.(c);
	salvarCall(guildId, c);
}

/** Entra (ou volta) na call escolhida. */
export async function entrarNaCall(guild: Guild): Promise<{ ok: true; canal: VoiceBasedChannel } | { erro: string }> {
	const c = lerCall(guild.id);
	const canal = canalDeVoz(guild, c.canalId);
	const falhar = (erro: string) => {
		guardarErro(guild.id, erro);
		return { erro };
	};
	if (!canal) return falhar(c.canalId ? 'a call escolhida não existe mais' : 'escolha a call primeiro');
	const problemas = problemasDaCall(guild, canal);
	if (problemas.length) return falhar(problemas.join(' · '));
	if (!avisarDiscord(guild, canal.id, c)) return falhar('estou reconectando ao Discord: tente de novo em alguns segundos');
	if (!(await esperarCall(guild, canal.id, c))) return falhar('o Discord não confirmou a entrada (a call pode estar cheia)');
	guardarErro(guild.id, null);
	return { ok: true, canal };
}

export async function sairDaCall(guild: Guild): Promise<boolean> {
	const c = lerCall(guild.id);
	if (callAtual(guild) === null) return true;
	if (!avisarDiscord(guild, null, c)) return false;
	return esperarCall(guild, null, c, 5_000);
}

// ---------- Ficar na call ----------

const voltas = new Map<string, number[]>();
const agendadas = new Map<string, NodeJS.Timeout>();

/**
 * Volta para a call daqui a pouco. `contar`: conta para o limite de voltas (quem insiste em tirar
 * o bot); a call de ausentes não conta, porque é o próprio Discord que move quem fica parado.
 */
function agendarVolta(guild: Guild, contar = true) {
	if (agendadas.has(guild.id)) return;
	if (contar) {
		const agora = Date.now();
		const recentes = (voltas.get(guild.id) ?? []).filter((t) => agora - t < JANELA_VOLTAS);
		if (recentes.length >= MAX_VOLTAS) {
			voltas.delete(guild.id);
			guardarErro(guild.id, 'fui tirado da call várias vezes seguidas, então parei de voltar sozinho', (c) => (c.ativo = false));
			console.warn(`Call em "${guild.name}": fui tirado ${MAX_VOLTAS} vezes em poucos minutos; parei de voltar.`);
			return;
		}
		voltas.set(guild.id, [...recentes, agora]);
	}
	agendadas.set(guild.id, setTimeout(() => voltar(guild), ESPERA_VOLTAR));
}

function voltar(guild: Guild) {
	agendadas.delete(guild.id);
	const c = lerCall(guild.id);
	if (!c.ativo || callAtual(guild) === c.canalId) return;
	// Sem conexão com o Discord agora: tento de novo daqui a pouco
	if (guild.shard?.status !== Status.Ready) {
		agendadas.set(guild.id, setTimeout(() => voltar(guild), ESPERA_VOLTAR));
		return;
	}
	void entrarNaCall(guild).then((r) => {
		if ('erro' in r) console.warn(`Call em "${guild.name}": não consegui voltar (${r.erro}).`);
	});
}

/**
 * Quando muda o meu estado de voz: se me desconectaram (ou o Discord me mandou para a call de
 * ausentes), volto para a call escolhida; se alguém me moveu para outra call, fico nela.
 */
export function aoMudarVoz(_antigo: VoiceState, novo: VoiceState) {
	if (novo.id !== novo.client.user.id) return;
	const c = verModulo<ConfigCall>(novo.guild.id, MODULO_CALL);
	if (!c?.ativo || !c.canalId || novo.channelId === c.canalId) return;
	const ausentes = novo.channelId !== null && novo.channelId === novo.guild.afkChannelId;
	if (novo.channelId && !ausentes) {
		salvarCall(novo.guild.id, { ...lerCall(novo.guild.id), canalId: novo.channelId });
		return;
	}
	agendarVolta(novo.guild, !ausentes);
}

/** Entra nas calls escolhidas: ao ligar o bot e quando a conexão com o Discord recomeça do zero. */
export async function entrarNasCalls(client: Client<true>, shardId?: number) {
	for (const guildId of servidoresComModulo(MODULO_CALL)) {
		// Servidor fora do ar (instabilidade do Discord): sem os canais, pareceria que a call sumiu
		const guild = servidorPronto(client, guildId);
		if (!guild || (shardId !== undefined && guild.shardId !== shardId) || !lerCall(guildId).ativo) continue;
		const r = await entrarNaCall(guild);
		if ('erro' in r) console.warn(`Call em "${guild.name}": não consegui entrar (${r.erro}).`);
		else console.log(`🔊 Conectado na call #${r.canal.name} em "${guild.name}".`);
	}
}

export function pararCall() {
	for (const t of agendadas.values()) clearTimeout(t);
	agendadas.clear();
	voltas.clear();
}

// ---------- Painel ----------

export function painelCall(guild: Guild, aviso?: string): Painel {
	const c = lerCall(guild.id);
	const atual = callAtual(guild);
	const canal = canalDeVoz(guild, c.canalId);
	const topo = [`## ${icone('call')} Call do bot`, '-# Deixe o bot conectado numa call do servidor, 24 horas. Ele só fica lá: não toca nem ouve nada.'];
	if (aviso) topo.push(aviso);

	let status: string;
	let acao: ButtonBuilder;
	const extras: ButtonBuilder[] = [];
	if (c.ativo && atual) {
		status = `${icone('cor_verde')} **Conectado** em <#${atual}>`;
		acao = botao(ID_CALL.sair, 'Sair da call', { estilo: ButtonStyle.Danger, emoji: icone('saida') });
	} else if (c.ativo) {
		// Deveria estar na call, mas não está (voltando, ou algo impediu)
		status = canal
			? `${icone('cor_amarelo')} **Entrando** em <#${canal.id}>`
			: `${icone('cor_amarelo')} **Sem call:** a call escolhida não existe mais.\n-# Escolha outra abaixo e eu entro nela.`;
		acao = botao(ID_CALL.entrar, 'Tentar de novo', { emoji: icone('repetir'), desativado: !canal });
		extras.push(botao(ID_CALL.sair, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') }));
	} else if (atual) {
		status = `${icone('cor_amarelo')} **Na call** <#${atual}>\n-# Mas não estou configurado para ficar: se me tirarem, não volto.`;
		acao = botao(ID_CALL.sair, 'Sair da call', { estilo: ButtonStyle.Danger, emoji: icone('saida') });
	} else {
		status = `${icone('cor_vermelho')} **Fora da call**\n-# ${canal ? 'Toque em **Entrar na call**.' : 'Escolha a call abaixo.'}`;
		acao = botao(ID_CALL.entrar, 'Entrar na call', { estilo: ButtonStyle.Success, emoji: icone('call'), desativado: !canal });
	}
	if (c.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${Math.floor(c.ultimoErro.em / 1000)}:R>: ${trecho(c.ultimoErro.motivo, 160)}`;

	const menu = new ChannelSelectMenuBuilder()
		.setCustomId(ID_CALL.canal)
		.setChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
		.setPlaceholder('Escolha a call');
	if (canal) menu.setDefaultChannels(canal.id);
	const problemas = canal ? problemasDaCall(guild, canal) : [];

	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(status, acao),
		separador(),
		texto(`${icone('call')} **Call**`),
		linha(menu),
		secao(
			`${icone(c.mutado ? 'microfone_off' : 'microfone')} **Microfone:** ${c.mutado ? 'desligado' : 'ligado'}\n-# Só a aparência: o bot não fala na call.`,
			botao(ID_CALL.microfone, c.mutado ? 'Ligar' : 'Desligar', { emoji: icone(c.mutado ? 'microfone' : 'microfone_off') }),
		),
		secao(
			`${icone(c.surdo ? 'fone_off' : 'suporte')} **Áudio:** ${c.surdo ? 'desligado' : 'ligado'}\n-# Só a aparência: o bot não ouve nem grava a call.`,
			botao(ID_CALL.fone, c.surdo ? 'Ligar' : 'Desligar', { emoji: icone(c.surdo ? 'suporte' : 'fone_off') }),
		),
		separador(),
		texto(
			[
				'-# Se alguém me desconectar, eu volto sozinho em alguns segundos. Se me moverem para outra call, eu fico nela.',
				...problemas.map((p) => `-# ${icone('aviso')} Para entrar falta: ${p}`),
			].join('\n'),
		),
	];
	return painel(container(itens), linha(botao('cust:inicio', 'Voltar', { emoji: icone('voltar') }), ...extras));
}

/** Guarda a call onde eu fico (e mudo para ela na hora, se já estou em uma). */
export async function definirCall(guild: Guild, id: string | null): Promise<string> {
	const c = lerCall(guild.id);
	c.canalId = id;
	c.ultimoErro = null;
	salvarCall(guild.id, c);
	if (!id) return `${icone('info')} Nenhuma call escolhida.`;
	if (!c.ativo) return `${icone('sucesso')} Call escolhida. Para eu entrar, toque em **Entrar na call** em Customizar → Call.`;
	const r = await entrarNaCall(guild);
	return 'erro' in r ? `${icone('aviso')} Não consegui mudar de call: ${r.erro}.` : `${icone('call')} Mudei para ${r.canal}.`;
}

/** Botões e menus da call ("cust:call..."). */
export async function tratarCall(i: Componente) {
	const c = lerCall(i.guildId);
	switch (i.customId) {
		case ID_CALL.inicio:
			return mostrar(i, painelCall(i.guild));

		case ID_CALL.canal: {
			if (!i.isChannelSelectMenu()) return;
			const novo = i.values[0] ?? null;
			if (novo === c.canalId) return mostrar(i, painelCall(i.guild));
			await i.deferUpdate();
			return mostrar(i, painelCall(i.guild, await definirCall(i.guild, novo)));
		}

		case ID_CALL.entrar: {
			c.ativo = true;
			salvarCall(i.guildId, c);
			await i.deferUpdate();
			const r = await entrarNaCall(i.guild);
			if ('erro' in r) {
				guardarErro(i.guildId, r.erro, (x) => (x.ativo = false));
				return mostrar(i, painelCall(i.guild, `${icone('aviso')} Não consegui entrar: ${r.erro}.`));
			}
			void registrarEvento(i.guild, 'call.entrou', { titulo: 'Entrei na call', por: i.user.id, linhas: [['Call', `${r.canal}`]] });
			console.log(`🔊 Conectado na call #${r.canal.name} em "${i.guild.name}" (por ${i.user.tag}).`);
			return mostrar(i, painelCall(i.guild, `${icone('sucesso')} Entrei em ${r.canal}. Vou ficar lá, mesmo depois de reiniciar.`));
		}

		case ID_CALL.sair: {
			c.ativo = false;
			c.ultimoErro = null;
			salvarCall(i.guildId, c);
			if (callAtual(i.guild) === null) return mostrar(i, painelCall(i.guild, `${icone('ligar')} Desligado: não vou mais entrar na call.`));
			await i.deferUpdate();
			const saiu = await sairDaCall(i.guild);
			void registrarEvento(i.guild, 'call.entrou', { titulo: 'Saí da call', por: i.user.id });
			return mostrar(i, painelCall(i.guild, saiu ? `${icone('saida')} Saí da call.` : `${icone('aviso')} Pedi para sair, mas o Discord ainda não confirmou.`));
		}

		case ID_CALL.microfone:
		case ID_CALL.fone: {
			if (i.customId === ID_CALL.microfone) c.mutado = !c.mutado;
			else c.surdo = !c.surdo;
			salvarCall(i.guildId, c);
			if (!c.ativo || !callAtual(i.guild)) return mostrar(i, painelCall(i.guild));
			await i.deferUpdate();
			const r = await entrarNaCall(i.guild);
			return mostrar(i, painelCall(i.guild, 'erro' in r ? `${icone('aviso')} ${r.erro}.` : undefined));
		}
	}
}
