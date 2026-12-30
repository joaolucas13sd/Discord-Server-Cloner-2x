import { ButtonStyle, DiscordAPIError, MessageFlags, PermissionFlagsBits, RESTJSONErrorCodes, type Guild, type NewsChannel, type TextChannel } from 'discord.js';
import { icone } from '../emojis';
import { audienciaDe } from '../kiro/niveis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { canalQueServe, criarCanal } from '../painel/canais-automaticos';
import { cargosDaFuncao, podeUsar } from '../permissoes';
import type { CanalAutomatico } from '../registro/registro';
import { acertarCargos } from '../util/canal-privado';
import { acharNoCanal, apagarMensagem, codigoDe, esperaDaTentativa, mandar } from '../util/discord';
import { bom, caber, ruim, segundos } from '../util/texto';
import { comTrava } from '../util/trava';
import { botao, canalDeTexto, container, emCodigo, linha, separador, texto, type Interacao } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { problema } from './banco';
import { lerConfig, mudarConfig } from './dados';
import { ID_SAQ } from './ids';
import { chaveDoSaque } from './saques-site';
import { SITUACOES, TIPOS_DE_CHAVE, adiarCartao, chaveConfere, emAberto, mostrei, mostreiSemChave, numeroDo, paraMostrar, passosDo, perderMensagens, registrarSaque, semMensagem, valorDo, verSaque, type PassoDoSaque, type Saque, type SituacaoDoSaque } from './saques';

/**
 * O canal privado dos saques: uma mensagem para cada um, que muda junto com ele, com os botões da equipe. É o único lugar
 * em que a chave Pix aparece inteira, e só enquanto o saque está aberto.
 */

const P = PermissionFlagsBits;
export const CANAL_DOS_SAQUES: CanalAutomatico = { nome: 'saques-afiliados', emoji: '💸', quemVe: 'administradores', funcao: 'saques' };

// ---------- A mensagem ----------

const quando = (em: number) => `<t:${segundos(em)}:f>`;
const quem = (p: PassoDoSaque) => (p.por ? `<@${p.por}>` : 'a equipe, no painel do site');
const FEITO: Partial<Record<SituacaoDoSaque, string>> = { aprovado: '🟢 **Aprovado por:**', pago: '💸 **Pagamento registrado por:**', rejeitado: '🔴 **Rejeitado por:**' };

const linhaDoId = (id: string) => `🆔 **ID do saque:** ${numeroDo(id)}`;

/** `chave`: null = o site não mandou uma que sirva; undefined = não consegui perguntar. */
function linhasDaChave(s: Saque, chave: string | null | undefined): string[] {
	const tipo = `🏦 **Tipo de chave:** ${s.chaveTipo ? TIPOS_DE_CHAVE[s.chaveTipo][0] : 'não informado'}`;
	if (!emAberto(s.situacao)) return [tipo, `🔑 **Chave Pix:** ${s.chaveCurta ? `${emCodigo(s.chaveCurta, 140)} (escondida: o saque terminou)` : 'não informada'}`];
	if (!chave) return [tipo, `🔑 **Chave Pix:** ${chave === null ? 'o site não mandou uma que eu possa mostrar. Veja no painel do site' : 'o site não respondeu agora. Tento de novo sozinho'}`];
	return [tipo, `🔑 **Chave Pix:** ${emCodigo(chave, 140)}`, ...(chaveConfere(s.chaveTipo, chave) ? [] : [`-# ${icone('aviso')} Esta chave não parece ser do tipo informado. Confirme com o afiliado antes de pagar.`])];
}

function cartaoDoSaque(s: Saque, chave: string | null | undefined) {
	const { emoji, nome, titulo } = SITUACOES[s.situacao];
	const afiliado = [s.pessoa ? `<@${s.pessoa}>` : null, s.nome && escrito(s.nome, 80)].filter(Boolean).join(' · ') || emCodigo(s.afiliado, 60);
	const passos = passosDo(s).filter((p) => p.tipo === 'situacao' && p.situacao);
	const andamento = passos.flatMap((p) => [`${FEITO[p.situacao!]} ${quem(p)} · ${quando(p.em)}`, ...(p.texto ? [`📝 **Motivo:** ${escrito(p.texto, 500)}`] : [])]);
	const travado = !!s.quer;
	const cor = s.situacao === 'pago' ? COR_DO_LOG.bom : s.situacao === 'rejeitado' ? COR_DO_LOG.ruim : undefined;
	return {
		components: [
			container(
				[
					texto(`### 💸 ${titulo}`),
					separador(),
					texto(
						[
							`👤 **Afiliado:** ${afiliado}`,
							`💬 **Discord ID:** ${s.pessoa ? emCodigo(s.pessoa, 20) : 'não conectou no site'}`,
							linhaDoId(s.id),
							`💰 **Valor solicitado:** ${valorDo(s)}`,
							...linhasDaChave(s, chave),
							`📅 **Solicitado em:** ${quando(s.pedido)}`,
						].join('\n'),
					),
					separador(),
					texto(
						[
							`${emoji} **Status:** ${nome}.`,
							...caber(andamento, 1600),
							...(s.quer ? [`⏳ <@${s.querPor}> marcou **${SITUACOES[s.quer].nome}** ${quando(s.querEm!)}. Só vale quando o site confirmar: tento sozinho até dar certo.${s.quer === 'pago' ? ' **Não pague de novo.**' : ''}`] : []),
							...(s.recusa ? [`${icone('aviso')} ${s.recusa}`] : []),
						].join('\n'),
					),
				],
				cor,
			),
			...(emAberto(s.situacao)
				? [
						linha(
							s.situacao === 'aguardando'
								? botao(`${ID_SAQ.aprovar}:${s.id}`, 'APROVAR SAQUE', { estilo: ButtonStyle.Success, emoji: '🟢', desativado: travado })
								: botao(`${ID_SAQ.pagar}:${s.id}`, 'PAGAMENTO REALIZADO', { estilo: ButtonStyle.Primary, emoji: '💸', desativado: travado }),
							botao(`${ID_SAQ.rejeitar}:${s.id}`, 'REJEITAR SAQUE', { estilo: ButtonStyle.Danger, emoji: '🔴', desativado: travado }),
						),
					]
				: []),
		],
		flags: MessageFlags.IsComponentsV2 as const,
	};
}

// ---------- O canal ----------

/** Os cargos liberados para os saques. O @everyone nunca vale. */
const quemCuida = (guild: Guild) => cargosDaFuncao(guild.id, 'saques').filter((id) => id !== guild.id && guild.roles.cache.has(id));

export const canalDosSaques = (guild: Guild) => canalDeTexto(guild, lerConfig(guild.id).saquesCanal);

/** Só a administração e quem cuida dos saques podem ver o canal: nem outro cargo, nem alguém convidado pelo nome. */
const soQuemCuida = (guild: Guild, canal: TextChannel | NewsChannel) =>
	audienciaDe(canal, quemCuida(guild), (id) => {
		const m = guild.members.cache.get(id);
		return !!m && podeUsar(m, 'saques');
	}) <= 2;

/** Por que não posso usar este canal (null = posso). */
function impede(guild: Guild, canal: TextChannel | NewsChannel): string | null {
	if (!soQuemCuida(guild, canal)) return 'outras pessoas veem esse canal, e as mensagens têm a chave Pix dos afiliados: deixe só os administradores e quem cuida dos saques';
	const eu = canal.permissionsFor(guild.members.me!);
	return eu?.has(P.ViewChannel) && eu.has(P.SendMessages) && eu.has(P.ReadMessageHistory) ? null : 'preciso de Ver canal, Enviar mensagens e Ler histórico nele';
}

export function problemaDoCanalDosSaques(guild: Guild): string | null {
	const canal = canalDosSaques(guild);
	if (!canal) return lerConfig(guild.id).saquesCanal ? 'o canal dos saques foi apagado: escolha outro' : 'nenhum canal escolhido para os saques';
	const motivo = impede(guild, canal);
	return motivo && `não posto os saques em <#${canal.id}>: ${motivo}`;
}

/** Escolhe o canal (null = nenhum), por aqui ou por Configurações → Canais. Os saques em aberto mudam para ele na próxima volta do relógio. */
export function definirCanalDosSaques(guild: Guild, id: string | null): string {
	const canal = canalDeTexto(guild, id);
	if (id && !canal) return ruim('não mudei: esse canal não existe mais ou não é de texto');
	if (lerConfig(guild.id).saquesCanal !== id) mudarConfig(guild.id, (c) => Object.assign(c, { saquesCanal: id, saquesCargos: [] }));
	const motivo = canal && impede(guild, canal);
	if (motivo) return ruim(`escolhi <#${id}>, mas não vou postar ali ainda: ${motivo}`);
	return canal ? bom(`Cada saque ganha uma mensagem em <#${canal.id}>.`) : ruim('sem canal, os saques ficam guardados e não aparecem para ninguém');
}

/** Usa o canal que já tem esse nome, se só essas pessoas veem, ou cria um. */
export async function prepararCanalDosSaques(i: Interacao): Promise<string> {
	const { guild } = i;
	const jaTem = canalDeTexto(guild, canalQueServe(guild, CANAL_DOS_SAQUES)?.id ?? null);
	if (jaTem && soQuemCuida(guild, jaTem)) return definirCanalDosSaques(guild, jaTem.id);
	const novo = await criarCanal(CANAL_DOS_SAQUES, i.member, i.memberPermissions);
	const aviso = definirCanalDosSaques(guild, novo.id);
	// Os cargos da função já entraram na criação: anoto como meus, para sair quem perder a função
	mudarConfig(guild.id, (c) => void (c.saquesCargos = quemCuida(guild)));
	return aviso;
}

// ---------- Mandar e editar ----------

/** Deixa a mensagem do saque igual a ele. Repetir não faz nada de novo, e cada saque tem uma só. */
export const mostrarSaque = (guild: Guild, id: string): Promise<void> =>
	comTrava(`saque-canal:${guild.id}:${id}`, async () => {
		const canal = canalDosSaques(guild);
		let s = canal ? verSaque(guild.id, id) : null;
		if (!canal || !s) return;
		try {
			// A chave não fica guardada. Perguntar ao site também me conta se ele mudou de situação
			const chave = emAberto(s.situacao) ? await chaveDoSaque(guild, s) : null;
			s = verSaque(guild.id, id)!;
			await postar(guild, canal, s, chave);
		} catch (e) {
			adiarCartao(s, Date.now() + esperaDaTentativa(s.cartaoVezes + 1));
			if (!s.cartaoVezes) registrarSaque(guild, 'saque_falha', s, { cor: COR_DO_LOG.ruim, linhas: [['O que houve', `não consegui atualizar a mensagem do saque: ${explicarErro(e)}`], ['Tento de novo', 'sozinho, daqui a pouco']] });
		}
	});

async function postar(guild: Guild, canal: TextChannel | NewsChannel, s: Saque, chave: string | null | undefined): Promise<void> {
	const aberto = emAberto(s.situacao);
	// Um canal que outras pessoas passaram a ver não recebe nada novo, mas a chave que está nele precisa poder sumir
	if (impede(guild, canal) && !(s.mensagem && !aberto)) return;
	let conhecida = s.mensagem;
	if (conhecida && s.canal !== canal.id && aberto) {
		// O canal agora é outro: a mensagem antiga tem a chave, e não pode ficar para trás
		await apagarMensagem(guild.client, s.canal!, conhecida);
		semMensagem(s);
		conhecida = null;
	}
	const onde = conhecida ? canalDeTexto(guild, s.canal) : canal;
	// O canal da mensagem de um saque que já terminou foi apagado: não sobrou nada para mudar
	if (!onde) return mostrei(s, canal.id, null);
	const cartao = { ...cartaoDoSaque(s, chave), allowedMentions: { parse: [] } };
	const saiu = (mensagem: string) => (chave === undefined ? mostreiSemChave(s, onde.id, mensagem, Date.now() + esperaDaTentativa(s.cartaoVezes + 1)) : mostrei(s, onde.id, mensagem));
	// A que mandei, mas não deu tempo de guardar qual era. A linha do ID aparece em todas, aberto ou não, e um registro no mesmo canal não a tem
	const mensagem = conhecida ?? (await acharNoCanal(onde, linhaDoId(s.id), s.recebido));
	if (mensagem) {
		try {
			await onde.messages.edit(mensagem, cartao);
			return saiu(mensagem);
		} catch (e) {
			if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage)) throw e;
			// Apagaram a mensagem: um saque aberto ganha outra; um que terminou, não
			if (!aberto) return mostrei(s, onde.id, null);
		}
	}
	saiu((await mandar(onde, cartao, { codigo: codigoDe('saque', guild.id, s.id, onde.id, mensagem) })).id);
}

/** Apagaram a mensagem de um saque em aberto: mando de novo. */
export async function aoApagarSaques(guild: Guild, canalId: string, mensagens: readonly string[]): Promise<void> {
	if (lerConfig(guild.id).saquesCanal === canalId && !problema() && perderMensagens(guild.id, mensagens)) await rodadaDoCanal(guild);
}

/** O relógio: quem vê o canal, os saques que faltam nele e os que mudaram. */
export async function rodadaDoCanal(guild: Guild): Promise<void> {
	const canal = canalDosSaques(guild);
	if (!canal) return;
	try {
		const meus = await acertarCargos(canal, quemCuida(guild), lerConfig(guild.id).saquesCargos, [P.ViewChannel, P.ReadMessageHistory], 'Saques dos afiliados');
		if (meus) mudarConfig(guild.id, (c) => void (c.saquesCargos = meus));
	} catch (e) {
		// Sem Gerenciar canais: quem já vê o canal continua atendido
		console.warn(`💸 Saques dos afiliados: não consegui mudar quem vê o canal: ${explicarErro(e)}`);
	}
	for (const { id } of paraMostrar(guild.id, canal.id)) await mostrarSaque(guild, id);
}
