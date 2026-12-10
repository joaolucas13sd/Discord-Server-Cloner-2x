import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	MessageFlags,
	ModalBuilder,
	PermissionFlagsBits,
	SectionBuilder,
	ThumbnailBuilder,
	escapeMarkdown,
	type ButtonInteraction,
	type Guild,
	type Message,
	type ModalSubmitInteraction,
} from 'discord.js';
import { lerModulo, obterConfig, salvarModulo, verModulo } from '../armazenamento';
import { emojiDoBotao, icone, recarregarEmojisDoApp } from '../emojis';
import { estado } from '../estado';
import { ehAdminDoBot } from '../permissoes';
import type { ConfigFeedbacks } from '../tipos';
import { apagarMensagem } from '../util/discord';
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
import { ID_AUTO } from './ids';

/**
 * Monitorar feedbacks: reajo a todo feedback com os emojis escolhidos e, quando um parece negativo,
 * pergunto na DM dos administradores se devo apagar.
 */

const MODULO = 'feedbacks';
const MAX_CANAIS = 5;
const MAX_EMOJIS = 5;
const TIPOS_FEEDBACK = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum] as const;

const ID = {
	inicio: 'fb:inicio',
	alternar: 'fb:alternar',
	canais: 'fb:canais',
	emojis: 'fb:emojis',
	alertas: 'fb:alertas',
} as const;
const MODAL = { canais: 'fb:m:canais', emojis: 'fb:m:emojis' } as const;
/** Botões da DM dos administradores: + ":<servidor>:<canal>:<mensagem>". Funcionam fora do servidor. */
export const ID_FEEDBACK_DM = { apagar: 'fbdm:apagar', manter: 'fbdm:manter' } as const;

const padrao = (): ConfigFeedbacks => ({ ativo: false, canais: [], emojis: [':coracao:', ':estrela:'], alertarNegativos: true });
const ler = (guildId: string) => lerModulo(guildId, MODULO, padrao);
const salvar = (guildId: string, c: ConfigFeedbacks) => salvarModulo(guildId, MODULO, c);

// ---------- Análise do texto ----------

const normalizar = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Frases que parecem negativas, mas não são ("não demorou", "nada ruim"...). */
const NEUTRAS = [
	/\bnao (e|eh|foi|era|achei|ficou|esta|ta) (nada )?(ruim|pessim\w*|demorad\w*|lent\w*|golpe|fake|car\w*|dificil)\b/g,
	/\bnada (ruim|demorad\w*|de errado|a reclamar)\b/g,
	/\b(sem|nenhum|nenhuma|zero) (problemas?|defeitos?|reclamac\w*|demora|atraso)\b/g,
	/\bnao (demorou|demora|travou|trava|atrasou|deu problema)\b/g,
	/\bnao tenho (do que|nada a|nada pra|nada para) reclamar\b/g,
	/\bnunca (tive|deu|teve) problema\w*\b/g,
];

const NEGATIVAS: [RegExp, number][] = [
	[/\bnao (recomendo|indico|comprem|compre|confiem|confio|voltarei|volto|gostei|curti)\b/g, 3],
	[/\b(golpe\w*|golpista\w*|scam|fraude\w*|estelionat\w*|ladra\w*|roub\w*|engan\w*|mentir\w*|falsificad\w*)\b/g, 3],
	[/\b(pessim\w*|horrivel|horriveis|horroros\w*|lixo|porcaria|merda|bosta|nojent\w*|odiei|detestei|ridicul\w*|vergonh\w*|decepc\w*|decepcion\w*|arrepend\w*|ruim|ruins|pior|piores)\b/g, 2],
	[/\b(nao|nunca) (chegou|recebi|entregaram|entregou|funciona\w*|resolve\w*|resolveram|responde\w*|respondeu|atende\w*|atendeu)\b/g, 2],
	[/\b(reembolso|estorno|procon|reclame aqui|chargeback|devolucao)\b/g, 2],
	[/\bnunca mais\b/g, 2],
	[/\b(demorou|demora|demorando|atrasou) (muito|demais|horas|dias|semanas)\b/g, 2],
	[/(?:^|\s)(?:nota\s*)?[0-4]\s*\/\s*10\b/g, 3],
	[/(?:^|\s)(?:nota\s*)?[0-2]\s*\/\s*5\b/g, 3],
	[/\bnota\s*[0-4]\b/g, 3],
	[/\b(0|zero|1|uma|2|duas) estrelas?\b/g, 3],
	[/\b(fraco|fraca|lento|lenta|caro|cara|demorad\w*|atrasad\w*|descaso|desrespeit\w*|furada|bugad\w*|travand\w*|quebrad\w*|defeito\w*|problema\w*|reclama\w*)\b/g, 1],
];

const POSITIVAS: [RegExp, number][] = [
	[/\b(otim\w*|excelente\w*|perfeit\w*|maravilh\w*|incrive\w*|sensaciona\w*|espetacula\w*|impecave\w*|top|show|amei|adorei|recomendo|indico|confiave\w*|satisfeit\w*|parabens|agradec\w*|obrigad\w*|rapid\w*|eficiente\w*|atencios\w*|honest\w*)\b/g, 2],
	[/\b(muito|super|bem|mt) (bom|boa|rapido|rapida|atencioso|atenciosa|facil|legal)\b/g, 2],
	[/\b(bom|boa|gostei|legal|tranquilo|certinho|chegou|funcionou|recebi)\b/g, 1],
	[/(?:^|\s)(?:nota\s*)?(10|[7-9])\s*\/\s*10\b/g, 3],
	[/(?:^|\s)(?:nota\s*)?[45]\s*\/\s*5\b/g, 3],
	[/\bnota\s*(10|[7-9])\b/g, 3],
	[/\b(4|quatro|5|cinco) estrelas\b/g, 3],
];

const EMOJIS_NEGATIVOS = /😡|🤬|😠|👎|💩|😤|😞|😒|🙄|😢|😭|🤮|🤡|😑|😖|😩|💔/gu;
const EMOJIS_POSITIVOS = /❤|😍|🥰|👍|🔥|😁|😊|🤩|💯|🙏|👏|💖|💜|💙|💚|😎|✅|🥳|😄|😃/gu;

/** Dá pontos para o que parece negativo e para o que parece positivo. Negativo = mais pontos negativos (e pelo menos 2). */
export function analisarFeedback(original: string): { negativo: boolean; motivos: string[] } {
	let t = normalizar(original);
	for (const r of NEUTRAS) t = t.replace(r, ' ');
	let negativos = 0;
	let positivos = 0;
	const motivos: string[] = [];
	for (const [r, peso] of NEGATIVAS) {
		const achados = t.match(r);
		if (!achados) continue;
		negativos += peso * Math.min(achados.length, 2);
		motivos.push(...achados.slice(0, 2).map((a) => a.trim()));
		// Tira o trecho para "não recomendo" não contar também como "recomendo"
		t = t.replace(r, ' ');
	}
	for (const [r, peso] of POSITIVAS) positivos += peso * Math.min(t.match(r)?.length ?? 0, 2);
	const estrelas = original.match(/⭐|★|🌟/gu)?.length ?? 0;
	if (estrelas >= 1 && estrelas <= 2) {
		negativos += 3;
		motivos.push(`${estrelas} ${estrelas === 1 ? 'estrela' : 'estrelas'}`);
	} else if (estrelas >= 4) positivos += 3;
	negativos += Math.min(original.match(EMOJIS_NEGATIVOS)?.length ?? 0, 3);
	positivos += Math.min(original.match(EMOJIS_POSITIVOS)?.length ?? 0, 3);
	return { negativo: negativos >= 2 && negativos > positivos, motivos: [...new Set(motivos)].slice(0, 4) };
}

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

	if (!c.alertarNegativos || !estado.intentConteudo || !m.content.trim()) return;
	const analise = analisarFeedback(m.content);
	if (!analise.negativo) return;
	console.log(`Feedback negativo de ${m.author.tag} em "${m.guild.name}" (${analise.motivos.join(', ')}). Avisando os administradores.`);
	await alertarAdministradores(m, analise.motivos);
}

/** Quem recebe os alertas: quem tem o Cargo de Administrador (até 10), ou o dono do servidor. */
const destinatarios = new Map<string, { em: number; ids: string[] }>();
const VALIDADE_DESTINATARIOS = 10 * 60_000;
const MAX_DESTINATARIOS = 10;

async function quemRecebe(guild: Guild): Promise<string[]> {
	const guardado = destinatarios.get(guild.id);
	if (guardado && Date.now() - guardado.em < VALIDADE_DESTINATARIOS) return guardado.ids;
	let ids: string[] = [];
	const cargo = obterConfig(guild.id).cargoAdmin;
	const role = cargo ? guild.roles.cache.get(cargo) : undefined;
	if (role) {
		// Buscar todos os membros pesa em servidores enormes: aí uso só quem já está na memória
		const membros = estado.intentMembros && guild.memberCount <= 10_000 ? await guild.members.fetch().catch(() => null) : null;
		const comCargo = membros ? membros.filter((m) => m.roles.cache.has(role.id)) : role.members;
		ids = [...comCargo.filter((m) => !m.user.bot).keys()].slice(0, MAX_DESTINATARIOS);
	}
	if (!ids.length) ids = [guild.ownerId];
	destinatarios.set(guild.id, { em: Date.now(), ids });
	return ids;
}

function alerta(m: Message<true>, motivos: string[]) {
	const conteudo = m.content.length > 1500 ? `${m.content.slice(0, 1499)}…` : m.content;
	const citacao = conteudo
		.split('\n')
		.map((l) => `> ${l}`)
		.join('\n');
	const topo = [`## ${icone('aviso')} Feedback negativo`, `Um feedback em **${escapeMarkdown(m.guild.name)}** parece negativo. Quer que eu apague?`].join('\n');
	const icon = m.guild.iconURL({ size: 256 });
	const sufixo = `${m.guildId}:${m.channelId}:${m.id}`;
	return {
		components: [
			container(
				[
					icon ? new SectionBuilder().addTextDisplayComponents(texto(topo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)) : texto(topo),
					separador(),
					texto(citacao),
					texto(
						`-# por ${m.author} (\`${m.author.username}\`) em <#${m.channelId}> · <t:${Math.floor(m.createdTimestamp / 1000)}:R> · [Ver mensagem](${m.url})${
							motivos.length ? `\n-# Parece negativo por: ${motivos.map((x) => `“${trecho(x, 30)}”`).join(', ')}` : ''
						}`,
					),
					separador(),
					linha(
						botao(`${ID_FEEDBACK_DM.apagar}:${sufixo}`, 'Apagar feedback', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
						botao(`${ID_FEEDBACK_DM.manter}:${sufixo}`, 'Manter', { emoji: icone('check') }),
					),
				],
				0xed4245,
			),
		],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

async function alertarAdministradores(m: Message<true>, motivos: string[]) {
	const mensagem = alerta(m, motivos);
	let enviados = 0;
	for (const id of await quemRecebe(m.guild)) {
		const usuario = await m.client.users.fetch(id).catch(() => null);
		if (await usuario?.send(mensagem).then(() => true, () => false)) enviados++;
	}
	if (!enviados) avisarUmaVez(`${m.guildId}:dm`, `Não consegui avisar nenhum administrador de "${m.guild.name}" sobre um feedback negativo (DMs fechadas?).`);
}

/** Botões "Apagar feedback" e "Manter" da DM. Quem clica precisa continuar sendo administrador do servidor. */
export async function tratarBotaoDm(i: ButtonInteraction): Promise<boolean> {
	if (!i.customId.startsWith('fbdm:')) return false;
	const [, acao, guildId, canalId, mensagemId] = i.customId.split(':');
	const resultado = (linhas: string[], cor: number | null) =>
		i.update({ components: [container([texto(linhas.join('\n'))], cor)], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
	const guild = i.client.guilds.cache.get(guildId);
	if (!guild) {
		await resultado([`${icone('aviso')} Não estou mais nesse servidor.`], null);
		return true;
	}
	const membro = await guild.members.fetch(i.user.id).catch(() => null);
	if (!membro || !ehAdminDoBot(membro)) {
		await i.reply({ content: `${icone('cadeado')} Só administradores de **${escapeMarkdown(guild.name)}** podem decidir.`, flags: MessageFlags.Ephemeral });
		return true;
	}
	const quando = `<t:${Math.floor(Date.now() / 1000)}:R>`;
	if (acao === 'manter') {
		await resultado([`### ${icone('check')} Feedback mantido`, `-# em **${escapeMarkdown(guild.name)}** · por você ${quando} · [Ver mensagem](https://discord.com/channels/${guildId}/${canalId}/${mensagemId})`], 0x57f287);
		return true;
	}
	try {
		await apagarMensagem(i.client, canalId, mensagemId);
		console.log(`Feedback ${mensagemId} apagado por ${i.user.tag} em "${guild.name}".`);
		await resultado([`### ${icone('lixeira')} Feedback apagado`, `-# em **${escapeMarkdown(guild.name)}** · por você ${quando}`], 0x80848e);
	} catch (e) {
		await i.reply({ content: `${icone('aviso')} Não consegui apagar: ${explicarErro(e)}.`, flags: MessageFlags.Ephemeral });
	}
	return true;
}

// ---------- Painel ----------

function faltaNosCanais(guild: Guild, c: ConfigFeedbacks): string[] {
	const eu = guild.members.me;
	if (!eu) return [];
	const falta: string[] = [];
	for (const id of c.canais) {
		const canal = guild.channels.cache.get(id);
		if (!canal) {
			falta.push('um dos canais foi apagado');
			continue;
		}
		const p = canal.permissionsFor(eu);
		const sem = [
			!p.has(PermissionFlagsBits.ViewChannel) && 'Ver canal',
			!p.has(PermissionFlagsBits.AddReactions) && 'Adicionar reações',
			!p.has(PermissionFlagsBits.ReadMessageHistory) && 'Ler histórico',
			c.alertarNegativos && !p.has(PermissionFlagsBits.ManageMessages) && 'Gerenciar mensagens (para apagar)',
		].filter(Boolean);
		if (sem.length) falta.push(`em ${canal}: ${sem.join(', ')}`);
	}
	return falta;
}

const mostrarEmojis = (c: ConfigFeedbacks, guild: Guild) => c.emojis.map((e) => emojiDoBotao(e, guild) ?? '❔').join(' ') || 'nenhum';

export function painelFeedbacks(guild: Guild, aviso?: string): Painel {
	const c = ler(guild.id);
	const topo = [`## ${icone('feedback')} Monitorar feedbacks`, '-# Reajo a todo feedback e aviso os administradores na DM quando um parece negativo.'];
	if (aviso) topo.push(aviso);
	const cargo = obterConfig(guild.id).cargoAdmin;
	const quem = cargo && guild.roles.cache.has(cargo) ? `quem tem o cargo <@&${cargo}>` : 'o dono do servidor (escolha um Cargo de Administrador em Configurações)';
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
			`**Alertar feedbacks negativos**\n-# ${c.alertarNegativos ? `Sim: pergunto na DM de ${quem} se devo apagar.` : 'Não'}`,
			botao(ID.alertas, c.alertarNegativos ? 'Desligar alertas' : 'Ligar alertas', { emoji: icone(c.alertarNegativos ? 'sem_sino' : 'sino') }),
		),
	];
	const alertas = faltaNosCanais(guild, c).map((f) => `${icone('aviso')} Falta permissão ${f}`);
	if (c.alertarNegativos && !estado.intentConteudo) {
		alertas.push(`${icone('aviso')} Para eu ler o texto dos feedbacks, ative **Message Content Intent** no Developer Portal (seu aplicativo → Bot) e me reinicie. Sem ela, só as reações funcionam.`);
	}
	if (alertas.length) itens.push(separador(), texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(container(itens), linha(botao(ID_AUTO.inicio, 'Voltar', { emoji: icone('voltar') })));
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
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const c = ler(i.guildId);
	if (i.customId === MODAL.canais) {
		c.canais = [...(i.fields.getSelectedChannels('canais', false, TIPOS_FEEDBACK)?.keys() ?? [])];
		if (!c.canais.length) c.ativo = false;
		salvar(i.guildId, c);
		return mostrar(i, painelFeedbacks(i.guild, c.canais.length ? undefined : `${icone('info')} Sem canais, o monitor fica desligado.`));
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
		c.emojis = emojis;
		salvar(i.guildId, c);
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
