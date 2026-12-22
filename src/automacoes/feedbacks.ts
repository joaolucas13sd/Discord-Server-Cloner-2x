import {
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	MessageFlags,
	ModalBuilder,
	Routes,
	SectionBuilder,
	ThumbnailBuilder,
	UserSelectMenuBuilder,
	escapeMarkdown,
	type ButtonInteraction,
	type Client,
	type Guild,
	type Message,
	type ModalSubmitInteraction,
	type User,
} from 'discord.js';
import { lerModulo, salvarModulo, verModulo } from '../armazenamento';
import { emojiDoBotao, icone, recarregarEmojisDoApp } from '../emojis';
import { estado, portalDoBot } from '../estado';
import { COR_DO_LOG, escrito, registrarEvento, verMensagem } from '../logs/registrar';
import { cargosDeAdmin, ehAdminDoBot } from '../permissoes';
import type { AlertaFeedback, ConfigFeedbacks } from '../tipos';
import { NOME_DA_PERMISSAO, nomesFaltando, permissoesFaltando } from '../util/canais';
import { apagarMensagem, insistir } from '../util/discord';
import { buscarMembro, buscarUsuario } from '../util/membros';
import {
	botao,
	campo,
	container,
	linha,
	mostrar,
	painel,
	rotulo,
	secao,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { explicarErro, lerEmoji } from '../util/validacao';
import { analisarFeedback, type AnaliseFeedback } from './feedbacks-analise';
import { ID_AUTO } from './ids';

export { analisarFeedback } from './feedbacks-analise';

/**
 * Monitorar feedbacks: reajo a todo feedback com os emojis escolhidos e, quando um parece negativo,
 * aviso na DM dos administradores ("Possível Avaliação Negativa"), com botões para apagar.
 */

const MODULO = 'feedbacks';
/** Alertas enviados, para atualizar a DM de todo mundo quando alguém decidir. */
const MODULO_ALERTAS = 'feedbacks_alertas';
const MAX_ALERTAS = 100;
const MAX_CANAIS = 5;
const MAX_EMOJIS = 5;
const MAX_DESTINATARIOS = 10;
const TIPOS_FEEDBACK = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum] as const;
const COR_ALERTA = 0xff4500;

const ID = {
	inicio: 'fb:inicio',
	alternar: 'fb:alternar',
	canais: 'fb:canais',
	emojis: 'fb:emojis',
	alertas: 'fb:alertas',
	destinatarios: 'fb:destinatarios',
	testar: 'fb:testar',
} as const;
const MODAL = { canais: 'fb:m:canais', emojis: 'fb:m:emojis', destinatarios: 'fb:m:destinatarios' } as const;
/**
 * Botões da DM: + ":<servidor>:<canal>:<mensagem>" (ou ":<servidor>:teste:<canal>" no alerta de
 * teste). Funcionam fora do servidor.
 */
export const ID_FEEDBACK_DM = { apagar: 'fbdm:apagar', manter: 'fbdm:manter' } as const;

const padrao = (): ConfigFeedbacks => ({ ativo: false, canais: [], emojis: [':coracao:', ':estrela:'], alertarNegativos: true, destinatarios: [] });
const ler = (guildId: string) => lerModulo(guildId, MODULO, padrao);
export const lerFeedbacks = ler;
const salvar = (guildId: string, c: ConfigFeedbacks) => salvarModulo(guildId, MODULO, c);

// ---------- Mensagens nos canais de feedback ----------

/** Feedback = qualquer mensagem num canal de texto escolhido, ou a primeira mensagem de cada post de um fórum escolhido. */
function ehFeedback(m: Message<true>, canais: readonly string[]): boolean {
	if (canais.includes(m.channelId)) return true;
	return m.channel.isThread() && !!m.channel.parentId && canais.includes(m.channel.parentId) && m.id === m.channelId;
}

const avisados = new Set<string>();
function avisarUmaVez(chave: string, mensagem: string) {
	if (avisados.has(chave)) return;
	avisados.add(chave);
	console.warn(mensagem);
}

export async function aoMensagemFeedback(m: Message) {
	if (!m.inGuild() || m.author.bot || m.webhookId || m.system) return;
	const c = verModulo<ConfigFeedbacks>(m.guildId, MODULO);
	if (!c?.ativo || !ehFeedback(m, c.canais)) return;

	for (const e of c.emojis) {
		const emoji = emojiDoBotao(e, m.guild);
		if (!emoji) continue;
		await m.react(emoji).catch((erro) => avisarUmaVez(`${m.guildId}:${e}`, `Não consegui reagir com ${e} em "${m.guild.name}": ${explicarErro(erro)}`));
	}

	if (!estado.intentConteudo || !m.content.trim()) return;
	const analise = analisarFeedback(m.content);
	if (!analise.negativo) return;
	void registrarEvento(m.guild, 'feedbacks.negativo', { cor: COR_DO_LOG.ruim, pessoa: m.author, linhas: [['Onde', `<#${m.channelId}> · ${verMensagem(m.guildId, m.channelId, m.id)}`], ['Texto', escrito(m.content)]] });
	if (!c.alertarNegativos) return;
	console.log(`Feedback negativo de ${m.author.tag} em "${m.guild.name}" (${analise.motivos.join(', ')}). Avisando na DM.`);
	await alertarAdministradores(m, c, analise);
}

// ---------- Alerta na DM ----------

/** Quem recebe por padrão: o dono do servidor e quem tem o Cargo de Administrador (até 10 pessoas). */
const destinatariosPadrao = new Map<string, { em: number; ids: string[] }>();
const VALIDADE_DESTINATARIOS = 10 * 60_000;

async function quemRecebe(guild: Guild, c: Readonly<ConfigFeedbacks>): Promise<string[]> {
	if (c.destinatarios?.length) return c.destinatarios.slice(0, MAX_DESTINATARIOS);
	const guardado = destinatariosPadrao.get(guild.id);
	if (guardado && Date.now() - guardado.em < VALIDADE_DESTINATARIOS) return guardado.ids;
	const ids = new Set([guild.ownerId]);
	const roles = cargosDeAdmin(guild.id)
		.map((id) => guild.roles.cache.get(id))
		.filter((r): r is NonNullable<typeof r> => !!r);
	if (roles.length) {
		// Buscar todos os membros pesa em servidores enormes: aí uso só quem já está na memória
		const membros = estado.intentMembros && guild.memberCount <= 10_000 ? await guild.members.fetch().catch(() => null) : null;
		for (const role of roles) {
			const comCargo = membros ? membros.filter((m) => m.roles.cache.has(role.id)) : role.members;
			for (const id of comCargo.filter((m) => !m.user.bot).keys()) ids.add(id);
		}
	}
	const lista = [...ids].slice(0, MAX_DESTINATARIOS);
	destinatariosPadrao.set(guild.id, { em: Date.now(), ids: lista });
	return lista;
}

type Alertas = Record<string, AlertaFeedback>;
const lerAlertas = (guildId: string) => lerModulo<Alertas>(guildId, MODULO_ALERTAS, () => ({}));

/** Guarda o alerta (os 100 mais recentes de cada servidor). */
function guardarAlerta(guildId: string, a: AlertaFeedback) {
	const todos = lerAlertas(guildId);
	todos[a.mensagem] = a;
	const ids = Object.keys(todos).sort((x, y) => todos[x].detectadoEm - todos[y].detectadoEm);
	for (const id of ids.slice(0, Math.max(0, ids.length - MAX_ALERTAS))) delete todos[id];
	salvarModulo(guildId, MODULO_ALERTAS, todos);
}

const link = (guildId: string, canalId: string, mensagemId?: string) => `https://discord.com/channels/${guildId}/${canalId}${mensagemId ? `/${mensagemId}` : ''}`;
/** Valor dentro de `código` (sem crases, que quebrariam a formatação). */
const codigo = (valor: string) => `\`${valor.replace(/`/g, 'ˋ').replace(/\s+/g, ' ').trim() || '-'}\``;
/** O feedback num bloco de código, com os emojis do servidor como :nome:. */
function blocoDeCodigo(conteudo: string): string {
	const limpo = conteudo.replace(/<a?:(\w{1,32}):\d{17,20}>/g, ':$1:').replace(/```/g, '`​`​`');
	return `\`\`\`\n${limpo}\n\`\`\``;
}
const MAX_CONTEUDO = 1500;

function novoAlerta(autor: User, canal: string, mensagem: string, conteudo: string, enviadaEm: number, analise: AnaliseFeedback): AlertaFeedback {
	return {
		canal,
		mensagem,
		autor: { id: autor.id, tag: autor.tag, avatar: autor.displayAvatarURL({ size: 256 }) },
		conteudo: conteudo.length > MAX_CONTEUDO ? `${conteudo.slice(0, MAX_CONTEUDO - 1)}…` : conteudo,
		enviadaEm,
		detectadoEm: Date.now(),
		analise: { avaliacao: analise.avaliacao, espera: analise.espera, palavras: analise.motivos, categorias: analise.categorias },
		copias: [],
	};
}

const EXEMPLO_DE_TESTE = 'Demorou 2 dias pra entregar e o suporte não respondeu. Péssimo, não recomendo! 0/10';

function alertaDeTeste(autor: User, canal: string, status?: AlertaFeedback['status']): AlertaFeedback {
	return { ...novoAlerta(autor, canal, '0', EXEMPLO_DE_TESTE, Date.now(), analisarFeedback(EXEMPLO_DE_TESTE)), status };
}

/** "Possível Avaliação Negativa": o alerta que vai na DM, no estilo do monitor de avaliações. */
export function cartaoDoAlerta(a: AlertaFeedback, guildId: string, servidor: string, { teste = false } = {}) {
	const apagada = a.status?.acao === 'apagada';
	const topo = [
		`**${icone('feedback_negativo')} Possível Avaliação Negativa${teste ? ' (teste)' : ''}**`,
		`${icone('aviso')} Uma avaliação potencialmente negativa foi detectada no canal monitorado <#${a.canal}> de **${escapeMarkdown(servidor)}**.`,
	].join('\n');
	const { avaliacao, espera, palavras, categorias } = a.analise;
	const itens: ItemDoContainer[] = [
		a.autor.avatar ? new SectionBuilder().addTextDisplayComponents(texto(topo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(a.autor.avatar)) : texto(topo),
		texto([`${icone('usuarios')} **• Informações do Autor**`, `**Tag:** ${codigo(a.autor.tag)}`, `**ID:** ${codigo(a.autor.id)}`, `**Perfil:** <@${a.autor.id}>`].join('\n')),
		texto(`${icone('regras')} **• Conteúdo da Mensagem**\n${blocoDeCodigo(a.conteudo)}`),
		texto(`${icone('trofeu')} **• Avaliação**\n${codigo(avaliacao ?? 'Não especificada')}`),
		texto(`${icone('agendar')} **• Tempo de Espera**\n${codigo(espera ?? 'Não mencionado')}`),
		texto(`${icone('importante')} **• Palavras-chave Detectadas**\n${codigo(palavras.length ? palavras.join(', ') : 'Nenhuma')}`),
		texto(`${icone('ticket')} **• Categorias Detectadas**\n${codigo(categorias.length ? categorias.join(', ') : 'Nenhuma categoria específica detectada')}`),
	];
	if (a.status) {
		const como = apagada ? '**apagada**' : 'marcada como **não negativa**';
		const linhas = [`${icone('diamante')} **Status da Mensagem**`, `Mensagem ${como} por: <@${a.status.por}>`, `Data: <t:${Math.floor(a.status.em / 1000)}:R>`];
		if (teste) linhas.push('-# Isso foi só um teste: nenhuma mensagem foi apagada.');
		itens.push(texto(linhas.join('\n')));
	}
	const s = Math.floor(a.detectadoEm / 1000);
	itens.push(texto(`-# ${icone('feedback')} Sistema de Monitoramento de Avaliações • Use os botões abaixo para agir | <t:${s}:d> <t:${s}:t>`));
	const sufixo = teste ? `${guildId}:teste:${a.canal}` : `${guildId}:${a.canal}:${a.mensagem}`;
	return {
		components: [
			container(itens, COR_ALERTA),
			linha(
				botao(`${ID_FEEDBACK_DM.apagar}:${sufixo}`, 'Apagar Mensagem', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: apagada }),
				botao(`${ID_FEEDBACK_DM.manter}:${sufixo}`, 'Não é Negativa', { estilo: ButtonStyle.Success, emoji: icone('check'), desativado: !!a.status }),
				new ButtonBuilder()
					.setStyle(ButtonStyle.Link)
					.setLabel('Ir para o Canal')
					.setURL(apagada || teste ? link(guildId, a.canal) : link(guildId, a.canal, a.mensagem)),
			),
		],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}
type Cartao = ReturnType<typeof cartaoDoAlerta>;

async function alertarAdministradores(m: Message<true>, c: Readonly<ConfigFeedbacks>, analise: AnaliseFeedback) {
	const a = novoAlerta(m.author, m.channelId, m.id, m.content, m.createdTimestamp, analise);
	const cartao = cartaoDoAlerta(a, m.guildId, m.guild.name);
	for (const id of await quemRecebe(m.guild, c)) {
		const enviada = await insistir(async () => (await buscarUsuario(m.client, id))?.send(cartao)).catch(() => null);
		if (enviada) a.copias.push([enviada.channelId, enviada.id]);
	}
	if (!a.copias.length) {
		avisarUmaVez(`${m.guildId}:dm`, `Não consegui avisar ninguém de "${m.guild.name}" sobre um feedback negativo (DMs fechadas?).`);
		return;
	}
	guardarAlerta(m.guildId, a);
}

/** Atualiza o alerta na DM das outras pessoas que o receberam. */
async function atualizarCopias(client: Client, a: AlertaFeedback, cartao: Cartao, exceto: string) {
	const body = { components: cartao.components.map((c) => c.toJSON()), flags: cartao.flags, allowed_mentions: { parse: [] } };
	for (const [canal, mensagem] of a.copias) {
		if (mensagem !== exceto) await client.rest.patch(Routes.channelMessage(canal, mensagem), { body }).catch(() => {});
	}
}

/**
 * Botões "Apagar Mensagem" e "Não é Negativa" da DM. Decide quem é administrador do servidor ou
 * foi escolhido para receber os alertas.
 */
export async function tratarBotaoDm(i: ButtonInteraction): Promise<boolean> {
	if (!i.customId.startsWith('fbdm:')) return false;
	const [, acao, guildId, canalId, mensagemId] = i.customId.split(':');
	if (acao !== 'apagar' && acao !== 'manter') return true;
	const status = (): NonNullable<AlertaFeedback['status']> => ({ acao: acao === 'apagar' ? 'apagada' : 'mantida', por: i.user.id, em: Date.now() });
	const guild = i.client.guilds.cache.get(guildId);
	if (!guild) {
		await i.update({ components: [container([texto(`${icone('aviso')} Não estou mais nesse servidor.`)])], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
		return true;
	}
	if (canalId === 'teste') {
		await i.update(cartaoDoAlerta(alertaDeTeste(i.user, mensagemId, status()), guildId, guild.name, { teste: true }));
		return true;
	}
	const c = verModulo<ConfigFeedbacks>(guildId, MODULO);
	const membro = await buscarMembro(guild, i.user.id).catch(() => undefined);
	if (!(membro && ehAdminDoBot(membro)) && !c?.destinatarios?.includes(i.user.id)) {
		if (membro === undefined) {
			await i.reply({ content: `${icone('aviso')} O Discord não respondeu agora. Tente de novo.`, flags: MessageFlags.Ephemeral });
			return true;
		}
		await i.reply({ content: `${icone('cadeado')} Só administradores de **${escapeMarkdown(guild.name)}** podem decidir.`, flags: MessageFlags.Ephemeral });
		return true;
	}
	const a = lerAlertas(guildId)[mensagemId];
	if (!a) return decidirAlertaAntigo(i, acao, guild, canalId, mensagemId);
	if (acao === 'manter' && a.status?.acao === 'apagada') {
		await i.update(cartaoDoAlerta(a, guildId, guild.name));
		await i.followUp({ content: `${icone('info')} Essa mensagem já foi apagada por <@${a.status.por}>.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
		return true;
	}
	await i.deferUpdate();
	if (acao === 'apagar') {
		try {
			await apagarMensagem(i.client, canalId, mensagemId);
		} catch (e) {
			await i.followUp({ content: `${icone('aviso')} Não consegui apagar: ${explicarErro(e)}.`, flags: MessageFlags.Ephemeral });
			return true;
		}
		console.log(`Feedback ${mensagemId} apagado por ${i.user.tag} em "${guild.name}".`);
	}
	a.status = status();
	guardarAlerta(guildId, a);
	const cartao = cartaoDoAlerta(a, guildId, guild.name);
	await i.editReply(cartao);
	await atualizarCopias(i.client, a, cartao, i.message.id);
	return true;
}

/** Alertas de antes desta versão (ou já esquecidos): só o alerta clicado muda. */
async function decidirAlertaAntigo(i: ButtonInteraction, acao: 'apagar' | 'manter', guild: Guild, canalId: string, mensagemId: string) {
	const resultado = (linhas: string[], cor: number) =>
		i.update({ components: [container([texto(linhas.join('\n'))], cor)], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
	const quando = `<t:${Math.floor(Date.now() / 1000)}:R>`;
	if (acao === 'manter') {
		await resultado([`### ${icone('check')} Mensagem marcada como não negativa`, `-# em **${escapeMarkdown(guild.name)}** · por você ${quando} · [Ver mensagem](${link(guild.id, canalId, mensagemId)})`], 0x57f287);
		return true;
	}
	try {
		await apagarMensagem(i.client, canalId, mensagemId);
		console.log(`Feedback ${mensagemId} apagado por ${i.user.tag} em "${guild.name}".`);
		await resultado([`### ${icone('lixeira')} Mensagem apagada`, `-# em **${escapeMarkdown(guild.name)}** · por você ${quando}`], 0x80848e);
	} catch (e) {
		await i.reply({ content: `${icone('aviso')} Não consegui apagar: ${explicarErro(e)}.`, flags: MessageFlags.Ephemeral });
	}
	return true;
}

/** Manda um alerta de exemplo na DM de quem pediu, para ver como fica e conferir se a DM está aberta. */
async function enviarTeste(i: Componente, c: ConfigFeedbacks): Promise<boolean> {
	const canal = c.canais.find((id) => i.guild.channels.cache.has(id)) ?? i.channelId;
	return i.user.send(cartaoDoAlerta(alertaDeTeste(i.user, canal), i.guildId, i.guild.name, { teste: true })).then(
		() => true,
		() => false,
	);
}

// ---------- Painel ----------

function faltaNosCanais(guild: Guild, c: ConfigFeedbacks): string[] {
	const falta: string[] = [];
	for (const id of c.canais) {
		const canal = guild.channels.cache.get(id);
		if (!canal) {
			falta.push('um dos canais foi apagado');
			continue;
		}
		const sem = nomesFaltando(guild, canal, ['ViewChannel', 'AddReactions', 'ReadMessageHistory']);
		if (c.alertarNegativos && permissoesFaltando(guild, canal, ['ManageMessages']).length) sem.push(`${NOME_DA_PERMISSAO.ManageMessages} (para apagar)`);
		if (sem.length) falta.push(`em ${canal}: ${sem.join(', ')}`);
	}
	return falta;
}

const mostrarEmojis = (c: ConfigFeedbacks, guild: Guild) => c.emojis.map((e) => emojiDoBotao(e, guild) ?? '❔').join(' ') || 'nenhum';

/** Quem recebe os alertas, para mostrar no painel. */
function mostrarDestinatarios(guild: Guild, c: ConfigFeedbacks): string {
	if (c.destinatarios.length) return c.destinatarios.map((id) => `<@${id}>`).join(', ');
	const cargos = cargosDeAdmin(guild.id).filter((id) => guild.roles.cache.has(id));
	return cargos.length ? `o dono do servidor e quem tem ${cargos.length > 1 ? 'os cargos' : 'o cargo'} ${cargos.map((id) => `<@&${id}>`).join(' e ')}` : 'o dono do servidor';
}

export function painelFeedbacks(guild: Guild, aviso?: string): Painel {
	const c = ler(guild.id);
	const topo = [`## ${icone('feedback')} Monitorar feedbacks`, '-# Reajo a todo feedback e, quando um parece negativo, aviso na DM com botões para apagar.'];
	if (aviso) topo.push(aviso);
	const pronto = c.canais.length > 0;
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			`**Status**\n-# ${c.ativo ? `${icone('cor_verde')} Ligado` : `${icone('cor_vermelho')} Desligado`}`,
			c.ativo
				? botao(ID.alternar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('pausar') })
				: botao(ID.alternar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('play'), desativado: !pronto }),
		),
		secao(`**Canais de feedback**\n-# ${c.canais.length ? c.canais.map((id) => `<#${id}>`).join(', ') : 'nenhum — escolha antes de ligar'}`, botao(ID.canais, 'Canais', { emoji: icone('canal') })),
		secao(`**Reações automáticas**\n-# ${mostrarEmojis(c, guild)}`, botao(ID.emojis, 'Emojis', { emoji: icone('emoji') })),
		secao(
			`**Alertar feedbacks negativos**\n-# ${c.alertarNegativos ? 'Sim: mando a "Possível Avaliação Negativa" na DM, com botões para apagar.' : 'Não'}`,
			botao(ID.alertas, c.alertarNegativos ? 'Desligar alertas' : 'Ligar alertas', { emoji: icone(c.alertarNegativos ? 'sem_sino' : 'sino') }),
		),
		secao(`**Quem recebe os alertas**\n-# ${mostrarDestinatarios(guild, c)}`, botao(ID.destinatarios, 'Destinatários', { emoji: icone('usuarios') })),
	];
	const alertas = faltaNosCanais(guild, c).map((f) => `${icone('aviso')} Falta permissão ${f}`);
	if (c.alertarNegativos && !estado.intentConteudo) {
		alertas.push(
			`${icone('aviso')} Hoje eu **não consigo ler o texto** dos feedbacks: ative **Message Content Intent** no [Developer Portal](${portalDoBot(guild.client.user.id)}) → Bot → Save Changes e me reinicie. Sem ela, só as reações funcionam.`,
		);
	}
	if (alertas.length) itens.push(separador(), texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(
		container(itens),
		linha(botao(ID_AUTO.inicio, 'Voltar', { emoji: icone('voltar') }), botao(ID.testar, 'Testar alerta', { emoji: icone('teste') })),
	);
}

function modalDestinatarios(c: ConfigFeedbacks) {
	const menu = new UserSelectMenuBuilder()
		.setCustomId('pessoas')
		.setMinValues(0)
		.setMaxValues(MAX_DESTINATARIOS)
		.setRequired(false)
		.setPlaceholder('Escolha quem recebe os alertas');
	if (c.destinatarios.length) menu.setDefaultUsers(c.destinatarios);
	return new ModalBuilder()
		.setCustomId(MODAL.destinatarios)
		.setTitle('Quem recebe os alertas')
		.addTextDisplayComponents(
			texto('Mando a "Possível Avaliação Negativa" na DM dessas pessoas, e elas podem apagar o feedback pelos botões.\n-# Deixe vazio para mandar ao dono do servidor e a quem tem o Cargo de Administrador.'),
		)
		.addLabelComponents(rotulo('Pessoas', `Até ${MAX_DESTINATARIOS}.`).setUserSelectMenuComponent(menu));
}

function modalCanais(guild: Guild, c: ConfigFeedbacks) {
	const menu = new ChannelSelectMenuBuilder()
		.setCustomId('canais')
		.setChannelTypes(...TIPOS_FEEDBACK)
		.setMinValues(0)
		.setMaxValues(MAX_CANAIS)
		.setRequired(false)
		.setPlaceholder('Escolha os canais de feedback');
	const existentes = c.canais.filter((id) => guild.channels.cache.has(id));
	if (existentes.length) menu.setDefaultChannels(existentes);
	return new ModalBuilder()
		.setCustomId(MODAL.canais)
		.setTitle('Canais de feedback')
		.addTextDisplayComponents(texto('Em canais de texto, toda mensagem conta como feedback. Em fóruns, a primeira mensagem de cada post.'))
		.addLabelComponents(rotulo('Canais', `Até ${MAX_CANAIS}. Deixe vazio para não monitorar nenhum.`).setChannelSelectMenuComponent(menu));
}

function modalEmojis(c: ConfigFeedbacks) {
	return new ModalBuilder()
		.setCustomId(MODAL.emojis)
		.setTitle('Reações automáticas')
		.addTextDisplayComponents(
			texto(`Coloco essas reações em todo feedback, na ordem. Até ${MAX_EMOJIS}, separados por espaço.\n-# Use ícones do bot pelo nome (\`:coracao:\`, \`:estrela:\`, \`:fogo:\`), emojis do servidor pelo nome ou emojis do teclado.`),
		)
		.addLabelComponents(
			rotulo('Emojis').setTextInputComponent(campo('emojis', { dica: ':coracao: :estrela:', max: 300, valor: c.emojis.join(' ') })),
		);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('fb:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

async function tratarPainel(i: Componente) {
	const c = ler(i.guildId);
	switch (i.customId) {
		case ID.inicio:
			return mostrar(i, painelFeedbacks(i.guild));
		case ID.alternar:
			if (!c.ativo && !c.canais.length) return mostrar(i, painelFeedbacks(i.guild));
			c.ativo = !c.ativo;
			salvar(i.guildId, c);
			return mostrar(i, painelFeedbacks(i.guild, c.ativo ? `${icone('cor_verde')} Monitor de feedbacks ligado.` : `${icone('cor_vermelho')} Monitor de feedbacks desligado.`));
		case ID.alertas:
			c.alertarNegativos = !c.alertarNegativos;
			salvar(i.guildId, c);
			return mostrar(i, painelFeedbacks(i.guild));
		case ID.canais:
			if (!i.isButton()) return;
			return i.showModal(modalCanais(i.guild, c));
		case ID.emojis:
			if (!i.isButton()) return;
			return i.showModal(modalEmojis(c));
		case ID.destinatarios:
			if (!i.isButton()) return;
			return i.showModal(modalDestinatarios(c));
		case ID.testar: {
			await i.deferUpdate();
			const foi = await enviarTeste(i, c);
			return mostrar(
				i,
				painelFeedbacks(
					i.guild,
					foi
						? `${icone('email')} Mandei um alerta de teste na sua DM. Os botões dele não apagam nada.`
						: `${icone('aviso')} Não consegui te mandar DM. Libere as mensagens diretas deste servidor (toque no nome do servidor → Configurações de privacidade → Mensagens diretas) e tente de novo.`,
				),
			);
		}
	}
}

/** Guarda os canais que o monitor de feedbacks olha. Sem nenhum, ele fica desligado. */
export function definirCanaisDosFeedbacks(guild: Guild, ids: string[]): string {
	const c = ler(guild.id);
	c.canais = ids;
	if (!ids.length) c.ativo = false;
	salvar(guild.id, c);
	return ids.length ? `${icone('canal')} Canais salvos.` : `${icone('info')} Sem canais, o monitor fica desligado.`;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const c = ler(i.guildId);
	if (i.customId === MODAL.canais) {
		return mostrar(i, painelFeedbacks(i.guild, definirCanaisDosFeedbacks(i.guild, [...(i.fields.getSelectedChannels('canais', false, TIPOS_FEEDBACK)?.keys() ?? [])])));
	}
	if (i.customId === MODAL.destinatarios) {
		const pessoas = i.fields.getSelectedUsers('pessoas', false);
		c.destinatarios = [...(pessoas?.filter((u) => !u.bot).keys() ?? [])].slice(0, MAX_DESTINATARIOS);
		salvar(i.guildId, c);
		destinatariosPadrao.delete(i.guildId);
		const ignorados = (pessoas?.size ?? 0) - c.destinatarios.length;
		return mostrar(
			i,
			painelFeedbacks(i.guild, `${icone('usuarios')} ${c.destinatarios.length ? 'Destinatários salvos.' : 'Volto a mandar para o dono e o Cargo de Administrador.'}${ignorados > 0 ? ' Bots não recebem alertas.' : ''}`),
		);
	}
	if (i.customId === MODAL.emojis) {
		await i.deferUpdate();
		const partes = i.fields.getTextInputValue('emojis').split(/[\s,]+/).filter(Boolean);
		const emojis: string[] = [];
		const erros: string[] = [];
		for (const parte of partes.slice(0, MAX_EMOJIS)) {
			let lido = lerEmoji(parte, i.guild);
			if ('naoAchou' in lido) {
				await recarregarEmojisDoApp().catch(() => {});
				lido = lerEmoji(parte, i.guild);
			}
			if ('erro' in lido) erros.push(`${trecho(parte, 20)} (${lido.erro})`);
			else if (!emojis.includes(lido.emoji)) emojis.push(lido.emoji);
		}
		// Relido agora: procurar os emojis no Discord demora, e outra configuração pode ter mudado
		const atual = ler(i.guildId);
		atual.emojis = emojis;
		salvar(i.guildId, atual);
		const aviso = [
			partes.length > MAX_EMOJIS ? `${icone('info')} Usei só os ${MAX_EMOJIS} primeiros.` : '',
			erros.length ? `${icone('aviso')} Ignorei: ${erros.join('; ')}.` : '',
		]
			.filter(Boolean)
			.join(' ');
		return mostrar(i, painelFeedbacks(i.guild, aviso || `${icone('emoji')} Reações salvas.`));
	}
}

/** Resumo para o menu de automações. */
export function resumoFeedbacks(guildId: string): string {
	const c = ler(guildId);
	if (!c.ativo) return 'desligado';
	return `ligado em ${c.canais.map((id) => `<#${id}>`).join(', ')}`;
}
