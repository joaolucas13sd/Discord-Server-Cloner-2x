import { randomBytes } from 'node:crypto';
import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	MessageFlags,
	ModalBuilder,
	PermissionFlagsBits,
	type Client,
	type Guild,
	type GuildMember,
	type ModalSubmitInteraction,
	type NewsChannel,
	type TextChannel,
} from 'discord.js';
import { FUSO, formatarHorario, hojeNoFuso, instanteLocal, lerHorario, nomeDoFuso, partesNoFuso, somarDias } from '../agendamentos/tempo';
import { lerModulo, salvarModulo, servidoresComModulo } from '../armazenamento';
import { icone } from '../emojis';
import { quemFez } from '../logs/autor';
import { registrarEvento } from '../logs/registrar';
import type { EstadoDoCanal, EstadoPermissao, RegraLock } from '../tipos';
import { NOME_DA_PERMISSAO, nomesFaltando } from '../util/canais';
import { apagarMensagem, esperaDaTentativa, falhaPassageira, insistir, servidorPronto } from '../util/discord';
import { Tentativas } from '../util/tentativas';
import { comTrava } from '../util/trava';
import {
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	linha,
	lista,
	marcado,
	mostrar,
	opcao,
	painel,
	rotulo,
	separador,
	texto,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ID_AUTO } from './ids';

/**
 * Lock-Unlock: fecho o canal para todo mundo (tiro "Enviar mensagens" de @everyone) num horário
 * e abro em outro, todos os dias. Ao abrir, a permissão volta exatamente como estava antes.
 */

const MODULO = 'lock';
export const LIMITE_LOCKS = 10;

const ID = {
	inicio: 'lock:inicio',
	nova: 'lock:nova',
	escolher: 'lock:escolher',
	/** + ":<id>" */
	ver: 'lock:ver',
	editar: 'lock:editar',
	alternar: 'lock:alternar',
	fechar: 'lock:fechar',
	abrir: 'lock:abrir',
	apagar: 'lock:apagar',
} as const;
const MODAL = { nova: 'lock:m:nova', editar: 'lock:m:editar' } as const;

interface DadosLock {
	regras: RegraLock[];
}
const ler = (guildId: string) => lerModulo<DadosLock>(guildId, MODULO, () => ({ regras: [] }));
/** Os horários de abrir e fechar de um servidor (uma cópia). */
export const regrasDoLock = (guildId: string) => ler(guildId).regras;
const salvar = (guildId: string, d: DadosLock) => salvarModulo(guildId, MODULO, d);

/** Muda uma regra e salva. Devolve a regra atualizada (ou undefined se ela foi apagada). */
function mudarRegra(guildId: string, id: string, mudar: (r: RegraLock) => void): RegraLock | undefined {
	const d = ler(guildId);
	const r = d.regras.find((x) => x.id === id);
	if (!r) return undefined;
	mudar(r);
	salvar(guildId, d);
	return r;
}

// ---------- Horários ----------

/** O minuto está no intervalo [inicio, fim)? O intervalo pode passar da meia-noite (22:00 → 11:00). */
const dentro = (minuto: number, inicio: number, fim: number) => (inicio < fim ? minuto >= inicio && minuto < fim : minuto >= inicio || minuto < fim);

function minutoAgora(agora: number) {
	const p = partesNoFuso(agora, FUSO);
	return p.hora * 60 + p.minuto;
}

/** Como o canal deve estar agora, pelo horário (ou pelo que foi feito à mão). */
export function estadoDesejado(r: RegraLock, agora: number): EstadoDoCanal {
	if (r.manual && agora < r.manual.ate) return r.manual.estado;
	return dentro(minutoAgora(agora), r.fecha, r.abre) ? 'fechado' : 'aberto';
}

/** O próximo instante (ms) em que o horário manda fechar ou abrir. */
export function proximaMudanca(r: Pick<RegraLock, 'fecha' | 'abre'>, agora: number): { em: number; estado: EstadoDoCanal } {
	const hoje = hojeNoFuso(agora, FUSO);
	let melhor: { em: number; estado: EstadoDoCanal } | undefined;
	for (let d = 0; d <= 2 && !melhor; d++) {
		const dia = somarDias(hoje, d);
		for (const [minutos, estado] of [
			[r.fecha, 'fechado'],
			[r.abre, 'aberto'],
		] as const) {
			const em = instanteLocal(dia, minutos, FUSO);
			if (em > agora && (!melhor || em < melhor.em)) melhor = { em, estado };
		}
	}
	return melhor ?? { em: agora + 86_400_000, estado: 'aberto' };
}

// ---------- Fechar e abrir ----------

type Canal = TextChannel | NewsChannel;

/**
 * Posso mexer nessa permissão do canal? O Discord só deixa o bot dar ou tirar o que ele mesmo tem
 * no servidor ou na categoria (ou se "Gerenciar permissões" foi dada a ele direto no canal). O que
 * vale no canal não serve de base: quando EU fecho, perco "Enviar mensagens" ali, e ainda assim
 * preciso conseguir abrir de novo.
 */
function possoMexerNa(canal: Canal, eu: GuildMember, permissao: bigint): boolean {
	if (eu.permissions.has(permissao) || canal.parent?.permissionsFor(eu).has(permissao) || canal.permissionsFor(eu).has(permissao)) return true;
	return [eu.id, ...eu.roles.cache.keys()].some((id) => canal.permissionOverwrites.cache.get(id)?.allow.has(PermissionFlagsBits.ManageRoles));
}

/** O que me falta para fechar e abrir o canal (vazio = consigo). */
function faltaNoCanal(guild: Guild, canal: Canal | undefined): string[] {
	if (!canal) return ['o canal não existe mais'];
	const eu = guild.members.me;
	if (!eu) return [];
	const falta: string[] = [];
	const noCanal = nomesFaltando(guild, canal, ['ViewChannel', 'ManageRoles']);
	if (noCanal.length) falta.push(`me dar a permissão ${noCanal.join(', ')} em ${canal}`);
	const noServidor = (['SendMessages', 'SendMessagesInThreads'] as const).filter((p) => !possoMexerNa(canal, eu, PermissionFlagsBits[p]));
	if (noServidor.length) falta.push(`me dar a permissão ${noServidor.map((p) => NOME_DA_PERMISSAO[p]).join(', ')} no servidor`);
	return falta;
}

/** Para os testes. */
export const _faltaNoCanal = faltaNoCanal;

async function avisar(canal: Canal, r: RegraLock, estado: EstadoDoCanal): Promise<string | null> {
	if (r.ultimoAvisoId) await apagarMensagem(canal.client, canal.id, r.ultimoAvisoId).catch(() => {});
	const linhas =
		estado === 'fechado'
			? [`### ${icone('cadeado')} Canal fechado`, `Este canal fica fechado até as **${formatarHorario(r.abre)}**.`]
			: [`### ${icone('cadeado_aberto')} Canal aberto`, `O canal está aberto de novo! Ele fecha às **${formatarHorario(r.fecha)}**.`];
	linhas.push(`-# Horário automático · ${nomeDoFuso(FUSO)}`);
	try {
		const msg = await canal.send({
			components: [container([texto(linhas.join('\n'))], estado === 'fechado' ? 0xed4245 : 0x57f287)],
			flags: MessageFlags.IsComponentsV2,
			allowedMentions: { parse: [] },
		});
		return msg.id;
	} catch {
		return null;
	}
}

const estadoDaPermissao = (allow: boolean, deny: boolean): EstadoPermissao => (deny ? 'negado' : allow ? 'permitido' : 'neutro');
const valorDaPermissao = (e: EstadoPermissao | undefined) => (e === 'permitido' ? true : e === 'negado' ? false : null);

interface Falha {
	motivo: string;
	/** falta: o canal ou uma permissão; recusou: o Discord disse não; fora: ele não respondeu (tentar de novo pode dar certo). */
	tipo: 'falta' | 'recusou' | 'fora';
}

/** Uma mudança por vez em cada horário: o clique e o relógio nunca mexem juntos no mesmo canal. */
const naVez = <T>(regraId: string, fazer: () => Promise<T>) => comTrava(`lock:${regraId}`, fazer);
const acharRegra = (guildId: string, id: string) => ler(guildId).regras.find((x) => x.id === id);

/** Fecha ou abre o canal agora e guarda como ficou. Devolve o que deu errado, ou null. Sempre dentro de naVez. */
async function aplicar(guild: Guild, r: RegraLock, novo: EstadoDoCanal, motivo: string, vezes?: number): Promise<Falha | null> {
	const canal = canalDeTexto(guild, r.canalId);
	const falta = faltaNoCanal(guild, canal);
	if (!canal || falta.length) return { motivo: falta.join(' · '), tipo: 'falta' };
	const everyone = guild.roles.everyone;
	const mudarPermissoes = (enviar: boolean | null, topicos: boolean | null) =>
		insistir(() => canal.permissionOverwrites.edit(everyone, { SendMessages: enviar, SendMessagesInThreads: topicos }, { reason: `Lock-Unlock: ${motivo}` }), vezes);
	let aviso: string | null = null;
	try {
		if (novo === 'fechado') {
			const atual = canal.permissionOverwrites.cache.get(everyone.id);
			const enviar = PermissionFlagsBits.SendMessages;
			const topicos = PermissionFlagsBits.SendMessagesInThreads;
			// Guarda como estava só quando eu mesmo não tinha fechado (senão guardaria o meu próprio bloqueio)
			const anterior =
				r.estado === 'aberto' || !r.anterior
					? {
							enviar: estadoDaPermissao(!!atual?.allow.has(enviar), !!atual?.deny.has(enviar)),
							topicos: estadoDaPermissao(!!atual?.allow.has(topicos), !!atual?.deny.has(topicos)),
						}
					: r.anterior;
			// O aviso sai antes: depois de fechar, nem eu consigo enviar (a não ser que meu cargo tenha permissão no canal)
			if (r.avisar) aviso = await avisar(canal, r, 'fechado');
			await mudarPermissoes(false, false);
			mudarRegra(guild.id, r.id, (x) => {
				x.estado = 'fechado';
				x.anterior = anterior;
				x.ultimoErro = null;
				if (r.avisar) x.ultimoAvisoId = aviso;
			});
		} else {
			await mudarPermissoes(valorDaPermissao(r.anterior?.enviar), valorDaPermissao(r.anterior?.topicos));
			const reaberto = r.avisar ? await avisar(canal, r, 'aberto') : null;
			mudarRegra(guild.id, r.id, (x) => {
				x.estado = 'aberto';
				x.anterior = null;
				x.ultimoErro = null;
				if (r.avisar) x.ultimoAvisoId = reaberto;
			});
		}
		void registrarEvento(guild, `lock.${novo}`, { por: quemFez(), linhas: [['Canal', `${canal}`], ['Motivo', motivo]] });
		return null;
	} catch (e) {
		// O canal não fechou: o aviso de "fechado" não pode ficar lá
		if (aviso) {
			await apagarMensagem(canal.client, canal.id, aviso).catch(() => {});
			mudarRegra(guild.id, r.id, (x) => void (x.ultimoAvisoId = null));
		}
		return { motivo: explicarErro(e), tipo: falhaPassageira(e) ? 'fora' : 'recusou' };
	}
}

// ---------- Relógio ----------

let relogio: NodeJS.Timeout | undefined;
let cliente: Client<true> | undefined;
/** Horários que o relógio está conferindo agora: o próximo minuto não entra na fila atrás deles. */
const conferindo = new Set<string>();

/** Deixa o canal como o horário manda (e guarda o erro, se não der). */
const conferir = (guild: Guild, id: string, agora = Date.now()) =>
	naVez(id, async () => {
		let r = acharRegra(guild.id, id);
		if (r?.manual && agora >= r.manual.ate) r = mudarRegra(guild.id, id, (x) => (x.manual = null));
		if (!r) return;
		const alvo: EstadoDoCanal = r.ativo ? estadoDesejado(r, agora) : 'aberto';
		if (alvo === r.estado) return;
		const falha = await aplicar(guild, r, alvo, alvo === 'fechado' ? 'horário de fechar' : 'horário de abrir');
		if (!falha) return;
		if (r.ultimoErro?.motivo !== falha.motivo) console.warn(`Lock-Unlock: não consegui ${alvo === 'fechado' ? 'fechar' : 'abrir'} um canal em "${guild.name}": ${falha.motivo.replaceAll('**', '')}`);
		// Uma permissão que falta não gasta pedidos: confiro todo minuto, e o canal muda assim que alguém resolver
		const vezes = falha.tipo === 'falta' ? undefined : (r.ultimoErro?.vezes ?? 0) + 1;
		mudarRegra(guild.id, id, (x) => (x.ultimoErro = { em: agora, motivo: falha.motivo, ...(vezes ? { vezes } : {}) }));
	});

function verificarTudo(agora = Date.now()) {
	for (const guildId of servidoresComModulo(MODULO)) {
		const guild = servidorPronto(cliente, guildId);
		if (!guild) continue;
		for (const r of ler(guildId).regras) {
			// Quando o Discord falha, as tentativas vão se espaçando (até 30 minutos)
			if (conferindo.has(r.id) || (r.ultimoErro?.vezes && agora < r.ultimoErro.em + esperaDaTentativa(r.ultimoErro.vezes) - 5_000)) continue;
			conferindo.add(r.id);
			conferir(guild, r.id, agora)
				.catch((e) => console.warn(`Lock-Unlock: erro em "${guild.name}": ${explicarErro(e)}`))
				.finally(() => conferindo.delete(r.id));
		}
	}
}
/** Para os testes. */
export const _verificarLock = verificarTudo;

/** Liga o relógio do Lock-Unlock: confere os canais no começo de cada minuto. */
export function iniciarLock(client: Client<true>) {
	cliente = client;
	clearTimeout(relogio);
	const tique = () => {
		verificarTudo();
		relogio = setTimeout(tique, 60_000 - (Date.now() % 60_000) + 500);
	};
	tique();
}

export function pararLock() {
	clearTimeout(relogio);
	cliente = undefined;
}

// ---------- Painéis ----------

const segundos = (ms: number) => Math.floor(ms / 1000);

function descreverEstado(r: RegraLock): string {
	return r.estado === 'fechado' ? `${icone('cadeado')} fechado agora` : `${icone('cadeado_aberto')} aberto agora`;
}

export function painelLock(guild: Guild, aviso?: string): Painel {
	const { regras } = ler(guild.id);
	const topo = [
		`## ${icone('cadeado')} Lock-Unlock`,
		`-# Fecho o canal para todo mundo num horário e abro em outro, todos os dias · ${nomeDoFuso(FUSO)}`,
	];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (!regras.length) {
		itens.push(texto('**Nenhum canal com horário ainda**\n-# Toque em **Novo horário**, escolha o canal e quando ele fecha e abre (ex.: fecha às 22:00 e abre às 11:00).'));
	} else {
		const linhas = regras.map((r) => {
			const status = r.ativo ? (r.ultimoErro ? icone('aviso') : icone('cor_verde')) : icone('cor_cinza');
			const extra = !r.ativo ? 'pausado' : r.manual ? `${r.manual.estado === 'fechado' ? 'fechado' : 'aberto'} à mão até <t:${segundos(r.manual.ate)}:t>` : descreverEstado(r);
			return `${status} <#${r.canalId}> · fecha **${formatarHorario(r.fecha)}** · abre **${formatarHorario(r.abre)}**\n-# ${extra}${r.ultimoErro ? ` · ${icone('aviso')} ${r.ultimoErro.motivo}` : ''}`;
		});
		itens.push(
			texto(linhas.join('\n')),
			linha(
				lista(
					ID.escolher,
					...regras.map((r) =>
						opcao(r.id, `#${guild.channels.cache.get(r.canalId)?.name ?? 'canal apagado'}`, {
							emoji: icone(r.estado === 'fechado' ? 'cadeado' : 'cadeado_aberto'),
							descricao: `Fecha ${formatarHorario(r.fecha)} · abre ${formatarHorario(r.abre)}${r.ativo ? '' : ' · pausado'}`,
						}),
					),
				).setPlaceholder('Escolha um canal para editar, pausar ou apagar…'),
			),
		);
	}
	itens.push(
		separador(),
		linha(botao(ID.nova, 'Novo horário', { estilo: ButtonStyle.Primary, emoji: icone('mais'), desativado: regras.length >= LIMITE_LOCKS })),
		texto(`-# ${regras.length}/${LIMITE_LOCKS} canais com horário`),
	);
	return painel(container(itens), linha(botao(ID_AUTO.inicio, 'Voltar', { emoji: icone('voltar') })));
}

function painelRegra(guild: Guild, r: RegraLock, aviso?: string): Painel {
	const canal = canalDeTexto(guild, r.canalId);
	const topo = [`## ${icone('cadeado')} ${canal ? `#${canal.name}` : 'Canal apagado'}`, `-# ${r.ativo ? 'Ativo' : 'Pausado'} · ${descreverEstado(r)}`];
	if (aviso) topo.push(aviso);
	const agora = Date.now();
	const linhas = [
		`${icone('relogio')} **Horário:** fecha às **${formatarHorario(r.fecha)}** e abre às **${formatarHorario(r.abre)}**, todos os dias (${nomeDoFuso(FUSO)})`,
		`${icone('sino')} **Aviso no canal:** ${r.avisar ? 'sim, quando fecha e quando abre' : 'não'}`,
	];
	if (r.manual && agora < r.manual.ate) {
		linhas.push(`${icone('info')} **${r.manual.estado === 'fechado' ? 'Fechado' : 'Aberto'} à mão** até <t:${segundos(r.manual.ate)}:f>; depois volta ao horário.`);
	} else if (r.ativo) {
		const p = proximaMudanca(r, agora);
		linhas.push(`${icone('ampulheta')} **Próxima mudança:** ${p.estado === 'fechado' ? 'fecha' : 'abre'} <t:${segundos(p.em)}:R>`);
	}
	const falta = faltaNoCanal(guild, canal);
	if (falta.length) linhas.push(`-# ${icone('aviso')} Para funcionar falta: ${falta.join(' · ')}`);
	else if (r.ultimoErro) linhas.push(`-# ${icone('aviso')} <t:${segundos(r.ultimoErro.em)}:R>: ${r.ultimoErro.motivo}`);
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			texto(linhas.join('\n')),
			separador(),
			linha(
				botao(`${ID.editar}:${r.id}`, 'Editar', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
				r.ativo ? botao(`${ID.alternar}:${r.id}`, 'Pausar', { emoji: icone('pausar') }) : botao(`${ID.alternar}:${r.id}`, 'Ativar', { estilo: ButtonStyle.Success, emoji: icone('play') }),
				r.estado === 'fechado'
					? botao(`${ID.abrir}:${r.id}`, 'Abrir agora', { emoji: icone('cadeado_aberto') })
					: botao(`${ID.fechar}:${r.id}`, 'Fechar agora', { emoji: icone('cadeado') }),
				botao(`${ID.apagar}:${r.id}`, 'Apagar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
			),
			texto('-# **Fechar/Abrir agora** vale até a próxima mudança do horário. Ao abrir, a permissão de @everyone volta como estava antes.'),
		]),
		linha(botao(ID.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

function modalRegra(guild: Guild, r?: RegraLock, valores?: { fecha: string; abre: string }) {
	const canais = new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal').setRequired(true);
	if (r && canalDeTexto(guild, r.canalId)) canais.setDefaultChannels(r.canalId);
	return new ModalBuilder()
		.setCustomId(r ? `${MODAL.editar}:${r.id}` : MODAL.nova)
		.setTitle(r ? 'Editar horário' : 'Novo horário')
		.addTextDisplayComponents(texto(`Todo dia eu fecho o canal no primeiro horário e abro no segundo (${nomeDoFuso(FUSO)}).`))
		.addLabelComponents(
			rotulo('Canal').setChannelSelectMenuComponent(canais),
			rotulo('Fecha às', 'Ex: 22:00').setTextInputComponent(campo('fecha', { dica: '22:00', max: 5, obrigatorio: true, valor: valores?.fecha ?? (r ? formatarHorario(r.fecha) : undefined) })),
			rotulo('Abre às', 'Ex: 11:00').setTextInputComponent(campo('abre', { dica: '11:00', max: 5, obrigatorio: true, valor: valores?.abre ?? (r ? formatarHorario(r.abre) : undefined) })),
			rotulo('Avisar no canal', 'Mando uma mensagem quando o canal fecha e quando abre.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('avisar').setDefault(r?.avisar ?? true),
			),
		);
}

// ---------- Interações ----------

const tentativas = new Tentativas<{ fecha: string; abre: string }>();

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('lock:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

async function tratarPainel(i: Componente) {
	if (i.customId === ID.inicio) return mostrar(i, painelLock(i.guild));
	if (i.customId === ID.nova && i.isButton()) {
		if (ler(i.guildId).regras.length >= LIMITE_LOCKS) return mostrar(i, painelLock(i.guild));
		return i.showModal(modalRegra(i.guild, undefined, tentativas.pegar(i, 'nova')));
	}
	const id = i.isStringSelectMenu() && i.customId === ID.escolher ? i.values[0] : i.customId.split(':')[2];
	const sumiu = `${icone('aviso')} Esse horário não existe mais.`;
	const r = ler(i.guildId).regras.find((x) => x.id === id);
	if (!r) return mostrar(i, painelLock(i.guild, sumiu));
	const acao = i.customId === ID.escolher ? ID.ver : `lock:${i.customId.split(':')[1]}`;

	switch (acao) {
		case ID.ver:
			return mostrar(i, painelRegra(i.guild, r));
		case ID.editar:
			if (!i.isButton()) return;
			return i.showModal(modalRegra(i.guild, r, tentativas.pegar(i, r.id)));
		case ID.alternar: {
			await i.deferUpdate();
			const atual = mudarRegra(i.guildId, r.id, (x) => {
				x.ativo = !x.ativo;
				x.manual = null;
			});
			if (!atual) return mostrar(i, painelLock(i.guild, sumiu));
			await conferir(i.guild, r.id);
			const depois = acharRegra(i.guildId, r.id) ?? atual;
			return mostrar(i, painelRegra(i.guild, depois, atual.ativo ? `${icone('play')} Horário ativado.` : `${icone('pausar')} Horário pausado. O canal fica aberto até você ativar de novo.`));
		}
		case ID.fechar:
		case ID.abrir: {
			await i.deferUpdate();
			const estado: EstadoDoCanal = acao === ID.fechar ? 'fechado' : 'aberto';
			const falha = await naVez(r.id, async () => {
				const atual = acharRegra(i.guildId, r.id);
				const falha = atual && (await aplicar(i.guild, atual, estado, `${estado === 'fechado' ? 'fechado' : 'aberto'} por ${i.user.tag}`, 1));
				if (falha === null) {
					mudarRegra(i.guildId, r.id, (x) => {
						// Até a próxima mudança do horário, o canal fica como a pessoa deixou
						x.manual = x.ativo ? { estado, ate: proximaMudanca(x, Date.now()).em } : null;
					});
				}
				return falha;
			});
			const depois = acharRegra(i.guildId, r.id);
			if (!depois) return mostrar(i, painelLock(i.guild, sumiu));
			return mostrar(
				i,
				painelRegra(
					i.guild,
					depois,
					falha ? `${icone('aviso')} Não consegui: ${falha.motivo}.` : estado === 'fechado' ? `${icone('cadeado')} Canal fechado.` : `${icone('cadeado_aberto')} Canal aberto.`,
				),
			);
		}
		case ID.apagar: {
			await i.deferUpdate();
			const falha = await naVez(r.id, async () => {
				// Se eu tinha fechado o canal, abro antes de esquecer o horário
				const atual = acharRegra(i.guildId, r.id);
				const falha = atual?.estado === 'fechado' ? await aplicar(i.guild, atual, 'aberto', `horário apagado por ${i.user.tag}`, 1) : null;
				// Com o Discord fora do ar, o canal ficaria fechado para sempre, sem ninguém para abrir
				if (falha?.tipo === 'fora') return falha;
				const d = ler(i.guildId);
				d.regras = d.regras.filter((x) => x.id !== r.id);
				salvar(i.guildId, d);
				return falha;
			});
			if (falha?.tipo === 'fora') return mostrar(i, painelRegra(i.guild, acharRegra(i.guildId, r.id) ?? r, `${icone('aviso')} Não apaguei: o canal está fechado e não consegui abrir (${falha.motivo}). Tente de novo daqui a pouco.`));
			return mostrar(
				i,
				painelLock(i.guild, falha ? `${icone('aviso')} Horário apagado, mas não consegui abrir o canal: ${falha.motivo}.` : `${icone('lixeira')} Horário apagado.`),
			);
		}
	}
}

/** Passa um horário para outro canal. Se o de antes estava fechado, abro ele primeiro. Devolve o que deu errado, ou null. */
const trocarCanal = (guild: Guild, id: string, canalId: string): Promise<Falha | null> =>
	naVez(id, async () => {
		const regra = acharRegra(guild.id, id);
		const falha = regra?.estado === 'fechado' ? await aplicar(guild, regra, 'aberto', 'o horário mudou de canal', 1) : null;
		if (falha?.tipo === 'fora') return falha;
		mudarRegra(guild.id, id, (x) => Object.assign(x, { canalId, estado: 'aberto', anterior: null, ultimoAvisoId: null, manual: null, ultimoErro: null }));
		return null;
	});

/** Muda só o canal de um horário (Configurações → Canais). */
export async function definirCanalDoLock(guild: Guild, regraId: string, canalId: string): Promise<string> {
	const { regras } = ler(guild.id);
	const atual = regras.find((x) => x.id === regraId);
	if (!atual) return `${icone('aviso')} Esse horário não existe mais.`;
	if (regras.some((x) => x.canalId === canalId && x.id !== regraId)) return `${icone('aviso')} <#${canalId}> já tem um horário: edite o que já existe.`;
	const falha = await trocarCanal(guild, regraId, canalId);
	if (falha) return `${icone('aviso')} Não mudei: não consegui abrir <#${atual.canalId}> (${falha.motivo}). Tente de novo daqui a pouco.`;
	await conferir(guild, regraId);
	const erro = acharRegra(guild.id, regraId)?.ultimoErro?.motivo;
	return erro ? `${icone('aviso')} Canal salvo, mas não consegui aplicar o horário: ${erro}.` : `${icone('sucesso')} O horário vale agora para <#${canalId}>.`;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const editando = i.customId.startsWith(`${MODAL.editar}:`);
	const id = editando ? i.customId.split(':')[3] : undefined;
	const canal = i.fields.getSelectedChannels('canal', true, TIPOS_DE_CANAL).first();
	const valores = { fecha: i.fields.getTextInputValue('fecha').trim(), abre: i.fields.getTextInputValue('abre').trim() };
	const fecha = lerHorario(valores.fecha);
	const abre = lerHorario(valores.abre);
	const avisarNoCanal = marcado(i, 'avisar');
	const d = ler(i.guildId);
	const atual = id ? d.regras.find((x) => x.id === id) : undefined;
	if (id && !atual) return mostrar(i, painelLock(i.guild, `${icone('aviso')} Esse horário não existe mais.`));

	let erro: string | undefined;
	if (!canal) erro = 'escolha o canal';
	else if (fecha === null || abre === null) erro = 'use horários como 22:00 e 11:00';
	else if (fecha === abre) erro = 'o horário de fechar e o de abrir precisam ser diferentes';
	else if (d.regras.some((x) => x.canalId === canal.id && x.id !== id)) erro = `${canal} já tem um horário; edite o que já existe`;
	if (erro) {
		tentativas.guardar(i, id ?? 'nova', valores);
		const aviso = `${icone('aviso')} Não salvei: ${erro}. Toque no botão de novo: o que você escreveu foi guardado.`;
		return mostrar(i, atual ? painelRegra(i.guild, atual, aviso) : painelLock(i.guild, aviso));
	}

	await i.deferUpdate();
	let regra: RegraLock;
	if (atual) {
		if (atual.canalId !== canal!.id) {
			const falha = await trocarCanal(i.guild, atual.id, canal!.id);
			if (falha) return mostrar(i, painelRegra(i.guild, atual, `${icone('aviso')} Não salvei: não consegui abrir <#${atual.canalId}> (${falha.motivo}). Tente de novo daqui a pouco.`));
		}
		const mudou = mudarRegra(i.guildId, atual.id, (x) => Object.assign(x, { fecha: fecha!, abre: abre!, avisar: avisarNoCanal, manual: null, ultimoErro: null }));
		if (!mudou) return mostrar(i, painelLock(i.guild, `${icone('aviso')} Esse horário não existe mais.`));
		regra = mudou;
	} else {
		// Lido de novo: outra pessoa pode ter criado um horário agora há pouco
		const agora = ler(i.guildId);
		if (agora.regras.length >= LIMITE_LOCKS) return mostrar(i, painelLock(i.guild));
		let novoId: string;
		do novoId = randomBytes(4).toString('hex');
		while (agora.regras.some((x) => x.id === novoId));
		regra = {
			id: novoId,
			canalId: canal!.id,
			fecha: fecha!,
			abre: abre!,
			ativo: true,
			avisar: avisarNoCanal,
			estado: 'aberto',
			anterior: null,
			manual: null,
			ultimoAvisoId: null,
			ultimoErro: null,
		};
		agora.regras.push(regra);
		salvar(i.guildId, agora);
	}
	// Já deixa o canal como o horário manda (ex.: criou às 23:00 um horário que fecha às 22:00)
	await conferir(i.guild, regra.id);
	const depois = acharRegra(i.guildId, regra.id) ?? regra;
	return mostrar(i, painelRegra(i.guild, depois, `${icone('sucesso')} Horário salvo: fecha às ${formatarHorario(fecha!)} e abre às ${formatarHorario(abre!)}.`));
}

/** Resumo para o menu de automações. */
export function resumoLock(guildId: string): string {
	const { regras } = ler(guildId);
	const ativas = regras.filter((r) => r.ativo).length;
	if (!regras.length) return 'nenhum canal com horário';
	const fechados = regras.filter((r) => r.estado === 'fechado').length;
	return `${ativas} ${ativas === 1 ? 'canal' : 'canais'} com horário${fechados ? ` · ${fechados} fechado${fechados === 1 ? '' : 's'} agora` : ''}`;
}
