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
import { SITUACOES, TIPOS_DE_CHAVE, adiarCartao, chaveConfere, chaveDo, emAberto, mostrei, numeroDo, paraMostrar, passosDo, perderMensagens, registrarSaque, semMensagem, valorDo, verSaque, type PassoDoSaque, type Saque } from './saques';

/**
 * O canal privado dos saques: uma mensagem para cada um, que muda junto com ele, com os botões da equipe. É o único lugar
 * em que a chave Pix aparece inteira, e só enquanto o saque está aberto.
 */

const P = PermissionFlagsBits;
export const CANAL_DOS_SAQUES: CanalAutomatico = { nome: 'saques-afiliados', emoji: '💸', quemVe: 'administradores', funcao: 'saques' };

// ---------- A mensagem ----------

const quando = (em: number) => `<t:${segundos(em)}:f>`;
const quem = (p: Pick<PassoDoSaque, 'por' | 'porNome'>) => (p.por ? `<@${p.por}>` : `a equipe, no painel do site${p.porNome ? ` (${escrito(p.porNome, 80)})` : ''}`);
const FEITO: Record<string, string> = { aprovado: '🟢 **Aprovado por:**', pago: '💸 **Pagamento registrado por:**', rejeitado: '🔴 **Rejeitado por:**', cancelado: '⚫ **Cancelado:**' };

const linhaDoId = (id: string) => `🆔 **ID do saque:** ${numeroDo(id)}`;

function linhasDaChave(s: Saque): string[] {
	const tipo = `🏦 **Tipo de chave:** ${s.chaveTipo ? TIPOS_DE_CHAVE[s.chaveTipo][0] : 'não informado'}`;
	if (!emAberto(s.situacao)) return [tipo, `🔑 **Chave Pix:** ${s.chaveCurta ? `${s.chaveCurta} (escondida: o saque terminou)` : 'não informada'}`];
	const chave = chaveDo(s);
	if (!chave) return [tipo, `🔑 **Chave Pix:** ${s.chave ? 'não consegui abrir a chave guardada. Veja no painel do site' : 'o site não mandou. Veja no painel do site'}`];
	return [tipo, `🔑 **Chave Pix:** ${emCodigo(chave, 140)}`, ...(chaveConfere(s.chaveTipo, chave) ? [] : [`-# ${icone('aviso')} Esta chave não parece ser do tipo informado. Confirme com o afiliado antes de pagar.`])];
}

export function cartaoDoSaque(s: Saque) {
	const { emoji, nome, titulo } = SITUACOES[s.situacao];
	const afiliado = [s.pessoa ? `<@${s.pessoa}>` : null, s.nome && escrito(s.nome, 80)].filter(Boolean).join(' · ') || emCodigo(s.afiliado, 60);
	const passos = passosDo(s).filter((p) => p.tipo === 'situacao' && p.situacao);
	const andamento = passos.flatMap((p) => [`${FEITO[p.situacao!]} ${p.situacao === 'cancelado' && !p.por ? 'no site' : quem(p)} · ${quando(p.em)}`, ...(p.texto ? [`📝 **Motivo:** ${escrito(p.texto, 500)}`] : [])]);
	const travado = !!s.quer;
	const cor = s.situacao === 'pago' ? COR_DO_LOG.bom : s.situacao === 'rejeitado' || s.situacao === 'cancelado' ? COR_DO_LOG.ruim : undefined;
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
							...linhasDaChave(s),
							`📅 **Solicitado em:** ${quando(s.pedido)}`,
						].join('\n'),
					),
					separador(),
					texto(
						[
							`${emoji} **Status:** ${nome}.`,
							...caber(andamento, 1600),
							...(s.situacao === 'rejeitado' ? [s.devolvido === s.valor ? `↩️ **Saldo:** ${valorDo(s)} de volta para o afiliado, confirmado pelo site` : `${icone('aviso')} **Saldo:** o site não confirmou a devolução. Confira no painel do site.`] : []),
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
							botao(`${ID_SAQ.aprovar}:${s.id}`, 'APROVAR SAQUE', { estilo: ButtonStyle.Success, emoji: '🟢', desativado: travado || s.situacao !== 'aguardando' }),
							botao(`${ID_SAQ.pagar}:${s.id}`, 'PAGAMENTO REALIZADO', { estilo: ButtonStyle.Primary, emoji: '💸', desativado: travado || s.situacao !== 'aprovado' }),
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
		const aberto = emAberto(s.situacao);
		const editavel = !!s.mensagem && (s.canal === canal.id || !aberto);
		try {
			// Um canal que outras pessoas passaram a ver não recebe nada novo, mas a chave que está nele precisa poder sumir
			if (impede(guild, canal) && !(editavel && !aberto)) return;
			if (s.mensagem && s.canal !== canal.id && aberto) {
				// O canal agora é outro: a mensagem antiga tem a chave, e não pode ficar para trás
				await apagarMensagem(guild.client, s.canal!, s.mensagem);
				semMensagem(s);
				s = verSaque(guild.id, id)!;
			}
			const cartao = { ...cartaoDoSaque(s), allowedMentions: { parse: [] } };
			const onde = s.mensagem ? canalDeTexto(guild, s.canal) : canal;
			// O canal da mensagem de um saque que já terminou foi apagado: não sobrou nada para mudar
			if (!onde) return mostrei(s, canal.id, null);
			// A que mandei, mas não deu tempo de guardar qual era. A linha do ID aparece em todas, aberto ou não, e um registro no mesmo canal não a tem
			const mensagem = s.mensagem ?? (await acharNoCanal(onde, linhaDoId(s.id), s.recebido));
			if (mensagem) {
				try {
					await onde.messages.edit(mensagem, cartao);
					return mostrei(s, onde.id, mensagem);
				} catch (e) {
					if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage)) throw e;
					// Apagaram a mensagem: um saque aberto ganha outra; um que terminou, não
					if (!aberto) return mostrei(s, onde.id, null);
				}
			}
			const nova = await mandar(onde, cartao, { codigo: codigoDe('saque', guild.id, id, onde.id, mensagem) });
			mostrei(s, onde.id, nova.id);
		} catch (e) {
			adiarCartao(s, Date.now() + esperaDaTentativa(s.cartaoVezes + 1));
			if (!s.cartaoVezes) registrarSaque(guild, 'saque_falha', s, { cor: COR_DO_LOG.ruim, linhas: [['O que houve', `não consegui atualizar a mensagem do saque: ${explicarErro(e)}`], ['Tento de novo', 'sozinho, daqui a pouco']] });
		}
	});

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
