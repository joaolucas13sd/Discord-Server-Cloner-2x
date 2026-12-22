import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	GuildFeature,
	MessageFlags,
	ModalBuilder,
	PermissionFlagsBits,
	SectionBuilder,
	ThumbnailBuilder,
	escapeMarkdown,
	type Client,
	type Guild,
	type GuildMember,
	type Invite,
	type ModalSubmitInteraction,
	type PartialGuildMember,
} from 'discord.js';
import { blocosDeTexto } from '../anuncio/mensagem';
import { lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone, trocarAtalhos } from '../emojis';
import { estado } from '../estado';
import type { ConfigConvites, DadosConvites, RecompensaConvite } from '../tipos';
import { avisoDoCanal } from '../util/canais';
import { mandar } from '../util/discord';
import {
	maiuscula,
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	lerInteiro,
	linha,
	lista,
	marcado,
	mostrar,
	opcao,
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
import { explicarErro } from '../util/validacao';
import { ID_AUTO } from './ids';

/**
 * Invite Tracker: comparo quantas vezes cada convite foi usado antes e depois de alguém entrar
 * para descobrir quem convidou. Quem sai depois é descontado de quem convidou.
 */

const MODULO = 'convites';
const DADOS = 'convites_dados';
const MAX_RECOMPENSAS = 10;

const ID = {
	inicio: 'conv:inicio',
	alternar: 'conv:alternar',
	canal: 'conv:canal',
	mensagens: 'conv:mensagens',
	recompensas: 'conv:recompensas',
	nova: 'conv:nova',
	/** Menu de recompensas. */
	recompensa: 'conv:recompensa',
} as const;
const MODAL = { canal: 'conv:m:canal', mensagens: 'conv:m:mensagens', recompensa: 'conv:m:recompensa' } as const;

const padrao = (): ConfigConvites => ({
	ativo: false,
	canalId: null,
	mensagem: ':convite: {convidou} convidou {membro} e agora tem **{convites_texto}**.',
	mensagemDesconhecido: ':convite: {membro} entrou no servidor, mas não consegui descobrir quem convidou.',
	mensagemVanity: ':convite: {membro} entrou pelo link personalizado do servidor.',
	recompensas: [],
});
const ler = (guildId: string) => lerModulo(guildId, MODULO, padrao);
export const lerConvites = ler;
const salvar = (guildId: string, c: ConfigConvites) => salvarModulo(guildId, MODULO, c);
const lerDados = (guildId: string) => lerModulo<DadosConvites>(guildId, DADOS, () => ({ contagem: {}, convidadoPor: {} }));
const salvarDados = (guildId: string, d: DadosConvites) => salvarModulo(guildId, DADOS, d, { logo: false });

const textoConvites = (n: number) => `${n.toLocaleString('pt-BR')} ${Math.abs(n) === 1 ? 'convite' : 'convites'}`;

// ---------- Convites do servidor (na memória) ----------

interface InfoConvite {
	usos: number;
	max: number;
	quem: string | null;
}
const usos = new Map<string, Map<string, InfoConvite>>();
const usosVanity = new Map<string, number>();

const podeVerConvites = (guild: Guild) => !!guild.members.me?.permissions.has(PermissionFlagsBits.ManageGuild);
const temVanity = (guild: Guild) => guild.features.includes(GuildFeature.VanityURL);

async function buscarConvites(guild: Guild): Promise<Map<string, InfoConvite> | null> {
	if (!podeVerConvites(guild)) return null;
	const lista = await guild.invites.fetch({ cache: false }).catch(() => null);
	return lista && new Map(lista.map((c) => [c.code, { usos: c.uses ?? 0, max: c.maxUses ?? 0, quem: c.inviterId }]));
}

/** Guarda quantas vezes cada convite foi usado (para comparar quando alguém entrar). */
export async function carregarConvites(guild: Guild): Promise<boolean> {
	const lista = await buscarConvites(guild);
	if (!lista) return false;
	usos.set(guild.id, lista);
	if (temVanity(guild)) {
		const v = await guild.fetchVanityData().catch(() => null);
		if (v) usosVanity.set(guild.id, v.uses);
	}
	return true;
}

export async function carregarConvitesDeTodos(client: Client<true>) {
	for (const id of servidoresComModulo(MODULO)) {
		const guild = client.guilds.cache.get(id);
		if (guild && verModulo<ConfigConvites>(id, MODULO)?.ativo) await carregarConvites(guild);
	}
}

export function aoCriarConvite(convite: Invite) {
	if (!convite.guild) return;
	usos.get(convite.guild.id)?.set(convite.code, { usos: convite.uses ?? 0, max: convite.maxUses ?? 0, quem: convite.inviterId });
}

/** Uma entrada ou saída por vez em cada servidor: assim as comparações não se misturam. */
const filas = new Map<string, Promise<void>>();
function naFila(guildId: string, tarefa: () => Promise<void>) {
	const proxima = (filas.get(guildId) ?? Promise.resolve()).then(tarefa).catch((e) => console.warn('Erro no Invite Tracker:', e instanceof Error ? e.message : e));
	filas.set(guildId, proxima);
	return proxima;
}

// ---------- Entradas e saídas ----------

const avisados = new Set<string>();
function avisarUmaVez(chave: string, mensagem: string) {
	if (avisados.has(chave)) return;
	avisados.add(chave);
	console.warn(mensagem);
}

function preencher(modelo: string, valores: Record<string, string>, guild: Guild): string {
	const comIcones = trocarAtalhos(modelo, guild);
	const preenchida = comIcones.replace(/\{(\w+)\}/g, (original, chave: string) => valores[chave.toLowerCase()] ?? original);
	return preenchida.length <= 2000 ? preenchida : preenchida.slice(0, 1999) + '…';
}

export function registrarEntradaConvite(member: GuildMember) {
	if (member.user.bot || !verModulo<ConfigConvites>(member.guild.id, MODULO)?.ativo) return Promise.resolve();
	return naFila(member.guild.id, () => processarEntrada(member));
}

async function processarEntrada(member: GuildMember) {
	const guild = member.guild;
	const c = ler(guild.id);
	const antes = usos.get(guild.id);
	const depois = await buscarConvites(guild);
	let usado: { codigo: string; quem: string | null } | null = null;
	if (depois) {
		if (antes) {
			const aumentaram = [...depois].filter(([codigo, d]) => d.usos > (antes.get(codigo)?.usos ?? 0));
			if (aumentaram.length === 1) usado = { codigo: aumentaram[0][0], quem: aumentaram[0][1].quem };
			else if (!aumentaram.length) {
				// Convite com limite de usos: o Discord apaga quando ele chega no limite
				const sumiram = [...antes].filter(([codigo, a]) => !depois.has(codigo) && a.max > 0 && a.usos + 1 >= a.max);
				if (sumiram.length === 1) usado = { codigo: sumiram[0][0], quem: sumiram[0][1].quem };
			}
		}
		usos.set(guild.id, depois);
	} else if (!podeVerConvites(guild)) {
		avisarUmaVez(`${guild.id}:permissao`, `Invite Tracker: preciso da permissão "Gerenciar servidor" em "${guild.name}" para ver os convites.`);
	}
	let pelaVanity = false;
	if (!usado && temVanity(guild)) {
		const v = await guild.fetchVanityData().catch(() => null);
		if (v) {
			const anterior = usosVanity.get(guild.id);
			pelaVanity = anterior !== undefined && v.uses > anterior;
			usosVanity.set(guild.id, v.uses);
		}
	}

	const quem = usado?.quem && usado.quem !== member.id ? usado.quem : null;
	const dados = lerDados(guild.id);
	let total = 0;
	if (quem) {
		const cont = (dados.contagem[quem] ??= { entradas: 0, saidas: 0 });
		// Voltou pelo convite da mesma pessoa: desfaz a saída em vez de contar outra entrada
		if (dados.convidadoPor[member.id] === quem && cont.saidas > 0) cont.saidas--;
		else cont.entradas++;
		dados.convidadoPor[member.id] = quem;
		total = cont.entradas - cont.saidas;
	} else delete dados.convidadoPor[member.id];
	delete dados.fora?.[member.id];
	salvarDados(guild.id, dados);

	const canal = canalDeTexto(guild, c.canalId);
	if (canal) {
		const nome = quem ? ((await guild.client.users.fetch(quem).catch(() => null))?.username ?? 'alguém') : 'alguém';
		const valores: Record<string, string> = {
			membro: member.toString(),
			membro_nome: escapeMarkdown(member.displayName),
			convidou: quem ? `<@${quem}>` : 'alguém',
			convidou_nome: escapeMarkdown(nome),
			convites: total.toLocaleString('pt-BR'),
			convites_texto: textoConvites(total),
			codigo: usado?.codigo ?? (pelaVanity ? (guild.vanityURLCode ?? 'link personalizado') : 'desconhecido'),
			servidor: escapeMarkdown(guild.name),
			contagem: guild.memberCount.toLocaleString('pt-BR'),
		};
		const modelo = quem ? c.mensagem : pelaVanity ? c.mensagemVanity : c.mensagemDesconhecido;
		await mandar(canal, { content: preencher(modelo, valores, guild), allowedMentions: { parse: [] } }).catch((e) =>
			avisarUmaVez(`${guild.id}:canal`, `Invite Tracker: não consegui avisar em #${canal.name} ("${guild.name}"): ${explicarErro(e)}`),
		);
	}
	if (quem) await entregarRecompensas(guild, quem, total, c);
}

export function registrarSaidaConvite(member: GuildMember | PartialGuildMember) {
	const guildId = member.guild.id;
	if (!verModulo<DadosConvites>(guildId, DADOS)?.convidadoPor[member.id]) return Promise.resolve();
	return naFila(guildId, async () => {
		const dados = lerDados(guildId);
		const quem = dados.convidadoPor[member.id];
		const cont = quem ? dados.contagem[quem] : undefined;
		// Já descontada: a pessoa voltou com o Invite Tracker desligado e saiu de novo
		if (!cont || dados.fora?.[member.id]) return;
		cont.saidas++;
		(dados.fora ??= {})[member.id] = true;
		salvarDados(guildId, dados);
	});
}

function mensagemDaRecompensa(guild: Guild, r: RecompensaConvite, total: number) {
	const topo = [`## ${icone('presente')} Recompensa desbloqueada!`, `Você chegou a **${textoConvites(total)}** em **${escapeMarkdown(guild.name)}**.`].join('\n');
	const icon = guild.iconURL({ size: 256 });
	const itens: ItemDoContainer[] = [
		icon ? new SectionBuilder().addTextDisplayComponents(texto(topo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)) : texto(topo),
		separador(),
	];
	blocosDeTexto(trocarAtalhos(r.mensagem, guild)).forEach((b, n) => {
		if (n) itens.push(separador());
		itens.push(texto(b));
	});
	itens.push(separador(), texto(`-# ${icone('convite')} Recompensa por convites de **${escapeMarkdown(guild.name)}**`));
	return { components: [container(itens, 0xf5a623)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

/** Manda na DM as recompensas que a pessoa alcançou e ainda não recebeu (cada uma uma vez só). */
async function entregarRecompensas(guild: Guild, quem: string, total: number, c: ConfigConvites) {
	const ja = lerDados(guild.id).contagem[quem]?.recompensas ?? [];
	const pendentes = c.recompensas.filter((r) => total >= r.convites && !ja.includes(r.convites)).sort((a, b) => a.convites - b.convites);
	if (!pendentes.length) return;
	const usuario = await guild.client.users.fetch(quem).catch(() => null);
	if (!usuario) return;
	const entregues: number[] = [];
	for (const r of pendentes) {
		// DM fechada: tenta de novo na próxima vez que a pessoa ganhar um convite
		if (!(await usuario.send(mensagemDaRecompensa(guild, r, total)).then(() => true, () => false))) break;
		entregues.push(r.convites);
		console.log(`Recompensa de ${r.convites} convites entregue a ${usuario.tag} em "${guild.name}".`);
	}
	if (!entregues.length) return;
	const dados = lerDados(guild.id);
	const cont = (dados.contagem[quem] ??= { entradas: 0, saidas: 0 });
	cont.recompensas = [...new Set([...(cont.recompensas ?? []), ...entregues])];
	salvarDados(guild.id, dados);
}

// ---------- Painéis ----------

function ranking(guildId: string, quantos = 5): string[] {
	const { contagem } = lerDados(guildId);
	return Object.entries(contagem)
		.map(([id, c]) => ({ id, total: c.entradas - c.saidas, saidas: c.saidas }))
		.filter((x) => x.total > 0)
		.sort((a, b) => b.total - a.total)
		.slice(0, quantos)
		.map((x, n) => `\`${n + 1}.\` <@${x.id}> · **${textoConvites(x.total)}**${x.saidas ? ` · ${x.saidas} saíram` : ''}`);
}

function exemplo(c: ConfigConvites, member: GuildMember): string {
	const valores: Record<string, string> = {
		membro: '@Novo membro',
		membro_nome: 'Novo membro',
		convidou: member.toString(),
		convidou_nome: escapeMarkdown(member.user.username),
		convites: '3',
		convites_texto: textoConvites(3),
		codigo: 'abc123',
		servidor: escapeMarkdown(member.guild.name),
		contagem: member.guild.memberCount.toLocaleString('pt-BR'),
	};
	return preencher(c.mensagem, valores, member.guild)
		.split('\n')
		.map((l) => `> ${l}`)
		.join('\n');
}

function faltas(guild: Guild, c: ConfigConvites): string[] {
	const alertas = faltasDosConvites(guild).map((f) => `${icone('aviso')} ${maiuscula(f)}.`);
	const canal = avisoDoCanal(guild, c.canalId);
	if (canal) alertas.push(canal);
	return alertas;
}

export function painelConvites(guild: Guild, member: GuildMember, aviso?: string): Painel {
	const c = ler(guild.id);
	const topo = [`## ${icone('convite')} Invite Tracker`, '-# Descubro quem convidou cada pessoa que entra e aviso no canal.'];
	if (aviso) topo.push(aviso);
	const canal = canalDeTexto(guild, c.canalId);
	const top = ranking(guild.id);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			`**Status**\n-# ${c.ativo ? `${icone('cor_verde')} Ligado` : `${icone('cor_vermelho')} Desligado`}`,
			c.ativo
				? botao(ID.alternar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('pausar') })
				: botao(ID.alternar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('play'), desativado: !canal }),
		),
		secao(`**Canal**\n-# ${canal ? `${canal}` : c.canalId ? 'o canal foi apagado' : 'nenhum — escolha antes de ligar'}`, botao(ID.canal, 'Canal', { emoji: icone('canal') })),
		texto(`**Mensagem**\n${exemplo(c, member)}`),
		linha(
			botao(ID.mensagens, 'Personalizar mensagens', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			botao(ID.recompensas, `Recompensas (${c.recompensas.length})`, { emoji: icone('presente') }),
		),
		separador(),
		texto(`${icone('medalha')} **Quem mais convidou**\n${top.length ? top.join('\n') : '-# Ninguém ainda.'}`),
	];
	const alertas = faltas(guild, c);
	if (alertas.length) itens.push(texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(container(itens), linha(botao(ID_AUTO.inicio, 'Voltar', { emoji: icone('voltar') })));
}

function painelRecompensas(guild: Guild, aviso?: string): Painel {
	const c = ler(guild.id);
	const recompensas = [...c.recompensas].sort((a, b) => a.convites - b.convites);
	const topo = [`## ${icone('presente')} Recompensas por convites`, '-# Quando alguém chega na quantidade de convites, eu mando a mensagem na DM da pessoa (uma vez só).'];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (!recompensas.length) itens.push(texto('**Nenhuma recompensa ainda**\n-# Toque em **Nova recompensa** para criar a primeira.'));
	else {
		itens.push(
			texto(recompensas.map((r) => `${icone('presente')} **${textoConvites(r.convites)}**\n-# ${trecho(r.mensagem, 90)}`).join('\n')),
			linha(
				lista(ID.recompensa, ...recompensas.map((r) => opcao(String(r.convites), textoConvites(r.convites), { emoji: icone('presente'), descricao: r.mensagem }))).setPlaceholder(
					'Escolha uma recompensa para editar ou remover…',
				),
			),
		);
	}
	itens.push(separador(), linha(botao(ID.nova, 'Nova recompensa', { estilo: ButtonStyle.Primary, emoji: icone('mais'), desativado: recompensas.length >= MAX_RECOMPENSAS })));
	itens.push(texto(`-# ${recompensas.length}/${MAX_RECOMPENSAS} recompensas · convites = quem entrou menos quem saiu`));
	return painel(container(itens), linha(botao(ID.inicio, 'Voltar', { emoji: icone('voltar') })));
}

function modalCanal(guild: Guild, c: ConfigConvites) {
	const menu = new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal').setRequired(true);
	if (canalDeTexto(guild, c.canalId)) menu.setDefaultChannels(c.canalId!);
	return new ModalBuilder()
		.setCustomId(MODAL.canal)
		.setTitle('Canal do Invite Tracker')
		.addLabelComponents(rotulo('Canal', 'Onde eu aviso quem convidou quem entrou.').setChannelSelectMenuComponent(menu));
}

function modalMensagens(c: ConfigConvites) {
	return new ModalBuilder()
		.setCustomId(MODAL.mensagens)
		.setTitle('Mensagens do Invite Tracker')
		.addTextDisplayComponents(
			texto(
				'`{convidou}` quem convidou · `{convidou_nome}` nome de quem convidou\n`{membro}` quem entrou · `{membro_nome}` nome de quem entrou\n`{convites}` número de convites · `{convites_texto}` “3 convites”\n`{codigo}` código do convite · `{servidor}` · `{contagem}` total de membros\n-# Ícones também funcionam, como `:convite:`.',
			),
		)
		.addLabelComponents(
			rotulo('Quando eu descubro quem convidou').setTextInputComponent(campo('mensagem', { longo: true, max: 1000, obrigatorio: true, valor: c.mensagem })),
			rotulo('Quando não descubro quem convidou').setTextInputComponent(campo('desconhecido', { longo: true, max: 1000, obrigatorio: true, valor: c.mensagemDesconhecido })),
			rotulo('Quando entra pelo link personalizado').setTextInputComponent(campo('vanity', { longo: true, max: 1000, obrigatorio: true, valor: c.mensagemVanity })),
		);
}

function modalRecompensa(r?: RecompensaConvite, valores?: { convites: string; mensagem: string }) {
	const modal = new ModalBuilder()
		.setCustomId(r ? `${MODAL.recompensa}:${r.convites}` : MODAL.recompensa)
		.setTitle(r ? 'Editar recompensa' : 'Nova recompensa')
		.addLabelComponents(
			rotulo('Convites necessários', 'Quantos convites a pessoa precisa ter (quem entrou menos quem saiu).').setTextInputComponent(
				campo('convites', { dica: 'Ex: 5', max: 6, obrigatorio: true, valor: valores?.convites ?? (r ? String(r.convites) : undefined) }),
			),
			rotulo('Mensagem na DM', 'Até 2.000 caracteres. Aceita links, ícones e --- para dividir.').setTextInputComponent(
				campo('mensagem', { longo: true, max: 2000, obrigatorio: true, dica: 'Ex: Parabéns! Abra um ticket para resgatar seu prêmio.', valor: valores?.mensagem ?? r?.mensagem }),
			),
		);
	if (r) modal.addLabelComponents(rotulo('Remover esta recompensa').setCheckboxComponent(new CheckboxBuilder().setCustomId('remover')));
	return modal;
}

// ---------- Interações ----------

const tentativas = new Map<string, { convites: string; mensagem: string }>();

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('conv:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

async function tratarPainel(i: Componente) {
	const c = ler(i.guildId);
	switch (i.customId) {
		case ID.inicio:
			return mostrar(i, painelConvites(i.guild, i.member));
		case ID.alternar: {
			if (!c.ativo && !canalDeTexto(i.guild, c.canalId)) return mostrar(i, painelConvites(i.guild, i.member));
			c.ativo = !c.ativo;
			salvar(i.guildId, c);
			await i.deferUpdate();
			if (c.ativo) await carregarConvites(i.guild);
			return mostrar(i, painelConvites(i.guild, i.member, c.ativo ? `${icone('cor_verde')} Invite Tracker ligado.` : `${icone('cor_vermelho')} Invite Tracker desligado. A contagem continua salva.`));
		}
		case ID.canal:
			if (!i.isButton()) return;
			return i.showModal(modalCanal(i.guild, c));
		case ID.mensagens:
			if (!i.isButton()) return;
			return i.showModal(modalMensagens(c));
		case ID.recompensas:
			return mostrar(i, painelRecompensas(i.guild));
		case ID.nova: {
			if (!i.isButton()) return;
			const chave = `${i.guildId}:${i.user.id}:nova`;
			const t = tentativas.get(chave);
			tentativas.delete(chave);
			return i.showModal(modalRecompensa(undefined, t));
		}
		case ID.recompensa: {
			if (!i.isStringSelectMenu()) return;
			const r = c.recompensas.find((x) => String(x.convites) === i.values[0]);
			if (!r) return mostrar(i, painelRecompensas(i.guild, `${icone('aviso')} Essa recompensa não existe mais.`));
			return i.showModal(modalRecompensa(r));
		}
	}
}

/** Guarda o canal do Invite Tracker. Sem canal ele não funciona: fica desligado. */
export function definirCanalDosConvites(guild: Guild, id: string | null): string {
	const c = ler(guild.id);
	c.canalId = id;
	if (!id) c.ativo = false;
	salvar(guild.id, c);
	return id ? `${icone('canal')} Canal salvo.` : `${icone('info')} Sem canal, o Invite Tracker fica desligado.`;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const c = ler(i.guildId);
	if (i.customId === MODAL.canal) {
		const id = i.fields.getSelectedChannels('canal', true, TIPOS_DE_CANAL).first()?.id ?? c.canalId;
		return mostrar(i, painelConvites(i.guild, i.member, definirCanalDosConvites(i.guild, id)));
	}
	if (i.customId === MODAL.mensagens) {
		c.mensagem = i.fields.getTextInputValue('mensagem').trim() || padrao().mensagem;
		c.mensagemDesconhecido = i.fields.getTextInputValue('desconhecido').trim() || padrao().mensagemDesconhecido;
		c.mensagemVanity = i.fields.getTextInputValue('vanity').trim() || padrao().mensagemVanity;
		salvar(i.guildId, c);
		return mostrar(i, painelConvites(i.guild, i.member, `${icone('editar')} Mensagens salvas.`));
	}
	if (i.customId.startsWith(MODAL.recompensa)) {
		const original = i.customId.split(':')[3];
		const atual = original !== undefined ? c.recompensas.find((r) => String(r.convites) === original) : undefined;
		if (original !== undefined && !atual) return mostrar(i, painelRecompensas(i.guild, `${icone('aviso')} Essa recompensa não existe mais.`));
		if (atual && marcado(i, 'remover')) {
			c.recompensas = c.recompensas.filter((r) => r !== atual);
			salvar(i.guildId, c);
			return mostrar(i, painelRecompensas(i.guild, `${icone('lixeira')} Recompensa removida.`));
		}
		const valores = { convites: i.fields.getTextInputValue('convites').trim(), mensagem: i.fields.getTextInputValue('mensagem').trim() };
		const convites = lerInteiro(valores.convites, 1, 100_000);
		let erro: string | undefined;
		if (convites === null) erro = 'a quantidade de convites precisa ser um número de 1 a 100.000';
		else if (!valores.mensagem) erro = 'escreva a mensagem';
		else if (c.recompensas.some((r) => r.convites === convites && r !== atual)) erro = `já existe uma recompensa de ${textoConvites(convites)}`;
		else if (!atual && c.recompensas.length >= MAX_RECOMPENSAS) erro = `o limite é de ${MAX_RECOMPENSAS} recompensas`;
		if (erro) {
			if (!atual) tentativas.set(`${i.guildId}:${i.user.id}:nova`, valores);
			return mostrar(i, painelRecompensas(i.guild, `${icone('aviso')} Não salvei: ${erro}.${atual ? '' : ' Toque em **Nova recompensa** de novo: o que você escreveu foi guardado.'}`));
		}
		if (atual) Object.assign(atual, { convites: convites!, mensagem: valores.mensagem });
		else c.recompensas.push({ convites: convites!, mensagem: valores.mensagem });
		salvar(i.guildId, c);
		return mostrar(i, painelRecompensas(i.guild, `${icone('presente')} Recompensa de ${textoConvites(convites!)} salva.`));
	}
}

/** Resumo para o menu de automações. */
export function resumoConvites(guildId: string): string {
	const c = ler(guildId);
	return c.ativo && c.canalId ? `ligado em <#${c.canalId}> · ${c.recompensas.length} recompensa(s)` : 'desligado';
}

/** O que falta para o Invite Tracker funcionar, além do canal (para o Diagnóstico). */
export function faltasDosConvites(guild: Guild): string[] {
	const falta: string[] = [];
	if (!podeVerConvites(guild)) falta.push('preciso da permissão **Gerenciar servidor** para ver quem criou cada convite');
	if (!estado.intentMembros) falta.push('para eu perceber quem entra, ative **Server Members Intent** no Developer Portal (seu aplicativo → Bot) e me reinicie');
	return falta;
}
