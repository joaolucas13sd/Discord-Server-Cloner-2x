import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	DiscordAPIError,
	ModalBuilder,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	RoleSelectMenuBuilder,
	type Guild,
	type GuildMember,
	type Message,
	type ModalSubmitInteraction,
} from 'discord.js';
import { lerModulo, salvarModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { estado } from '../estado';
import { filaDoCanal } from '../filas/dados';
import { podeEntregar } from '../filas/equipe';
import { ehAdminDoBot } from '../permissoes';
import type { ConfigModeracao, Punicao, TipoPunicao } from '../tipos';
import { apagarMensagem, insistir } from '../util/discord';
import {
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	lerInteiro,
	linha,
	lista,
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
import { ID_PROTECAO } from './ids';
import { MAX_MINUTOS_CASTIGO, NOMES_PUNICAO, descreverPunicao, ehStaff, linhaDoLog, punir, quem, registrar } from './punicao';

/** Moderação: self-bot (imagens e links em vários canais), anti-invite e canal armadilha. */

const MODULO = 'moderacao';
type Modulo = 'selfbot' | 'convites' | 'armadilha';
const MODULOS: Modulo[] = ['selfbot', 'convites', 'armadilha'];
const MAX_CANAIS_ARMADILHA = 5;
const MAX_WHITELIST = 10;

const ID = {
	inicio: 'mod:inicio',
	escolher: 'mod:escolher',
	logs: 'mod:logs',
	/** + ":<módulo>" */
	ver: 'mod:ver',
	alternar: 'mod:alternar',
	punicao: 'mod:punicao',
	limite: 'mod:limite',
	whitelist: 'mod:whitelist',
	canais: 'mod:canais',
} as const;
const MODAL = { logs: 'mod:m:logs', punicao: 'mod:m:punicao', limite: 'mod:m:limite', whitelist: 'mod:m:whitelist', canais: 'mod:m:canais' } as const;

export const padraoModeracao = (): ConfigModeracao => ({
	canalLogs: null,
	selfbot: { ativo: false, limite: 4, limiteSuspeito: 3, segundos: 12, punicao: { tipo: 'castigo', minutos: 60 } },
	convites: { ativo: false, whitelist: [], punicao: { tipo: 'apagar', minutos: 10 } },
	armadilha: { ativo: false, canais: [], punicao: { tipo: 'castigo', minutos: 60 } },
});
export const lerModeracao = (guildId: string) => lerModulo(guildId, MODULO, padraoModeracao);
const salvar = (guildId: string, c: ConfigModeracao) => salvarModulo(guildId, MODULO, c);

const INFO: Record<Modulo, { nome: string; icone: () => string }> = {
	selfbot: { nome: 'Self-bot imagem + link', icone: () => icone('selfbot') },
	convites: { nome: 'Anti-invite Discord', icone: () => icone('sem_link') },
	armadilha: { nome: 'Canal armadilha', icone: () => icone('armadilha') },
};

// ---------- Mensagens ----------

interface Registro {
	em: number;
	canal: string;
	mensagem: string;
	unidades: number;
	suspeito: boolean;
}
const janelas = new Map<string, Registro[]>();
const IMAGEM = /\.(png|jpe?g|gif|webp|bmp|heic|avif)$/i;
const LINK = /https?:\/\/\S+/i;
/** promos.discord.gg é um presente de Nitro, e não um convite. */
const CONVITE = /(?:https?:\/\/)?(?:www\.)?(?:discord(?:app)?\.com\/invite|(?<!promos\.)discord\.gg|dsc\.gg)\/([\w-]{2,32})/gi;

/** A equipe, e quem entrega os pedidos de uma fila nos canais dela: mandar vários links seguidos ali é o trabalho. */
function liberado(m: Message<true>, membro: GuildMember): boolean {
	const fila = filaDoCanal(m.guildId, m.channelId);
	return ehStaff(membro) || (!!fila && podeEntregar(fila, membro));
}

/** Confere uma mensagem nova. Devolve true se ela foi apagada (aí as outras funções a ignoram). */
export async function aoMensagemModeracao(m: Message): Promise<boolean> {
	if (!m.inGuild() || m.author.bot || m.webhookId || m.system) return false;
	const c = verModulo<ConfigModeracao>(m.guildId, MODULO);
	if (!c) return false;
	const naArmadilha = c.armadilha.ativo && c.armadilha.canais.includes(m.channelId);
	if (!naArmadilha && !c.selfbot.ativo && !c.convites.ativo) return false;
	const membro = m.member ?? (await m.guild.members.fetch(m.author.id).catch(() => null));
	if (!membro) return false;

	if (naArmadilha) {
		if (ehAdminDoBot(membro)) return false;
		await armadilha(m, membro, c);
		return true;
	}
	if (liberado(m, membro)) return false;
	if (await tinhaConvite(m, membro, c)) return true;
	return c.selfbot.ativo ? selfbot(m, membro, c) : false;
}

/** Uma mensagem editada: o convite pode ter entrado depois de ela passar pela primeira conferência. */
export async function aoEditarMensagem(m: Message): Promise<void> {
	if (!m.inGuild() || m.author.bot || m.webhookId || m.system) return;
	const c = verModulo<ConfigModeracao>(m.guildId, MODULO);
	// Só a mensagem que tem um convite interessa: as outras nem perguntam quem é a pessoa
	if (!c?.convites.ativo || !codigosDosConvites(m.content).size) return;
	const membro = m.member ?? (await m.guild.members.fetch(m.author.id).catch(() => null));
	if (membro && !liberado(m, membro)) await tinhaConvite(m, membro, c);
}

/** Tinha um convite de outro servidor? Então a mensagem foi apagada e a pessoa, punida. */
async function tinhaConvite(m: Message<true>, membro: GuildMember, c: Readonly<ConfigModeracao>): Promise<boolean> {
	if (!c.convites.ativo || membro.roles.cache.hasAny(...c.convites.whitelist)) return false;
	const fora = await convitesDeFora(m);
	if (fora.length) await antiConvite(m, membro, c, fora);
	return fora.length > 0;
}

async function armadilha(m: Message<true>, membro: GuildMember, c: Readonly<ConfigModeracao>) {
	await apagarMensagem(m.client, m.channelId, m.id).catch(() => {});
	const resultado = await punir(membro, c.armadilha.punicao, 'Moderação: mandou mensagem no canal armadilha');
	console.log(`Canal armadilha: ${m.author.tag} em "${m.guild.name}" → ${resultado}.`);
	await registrar(m.guild, 'moderacao.armadilha', {
		titulo: `${icone('armadilha')} Canal armadilha`,
		cor: 0xed4245,
		usuario: m.author,
		linhas: [
			linhaDoLog('Membro', quem(m.author)),
			linhaDoLog('Canal', `<#${m.channelId}>`),
			linhaDoLog('Mensagem', m.content ? `“${trecho(m.content, 200)}”` : m.attachments.size ? `${m.attachments.size} anexo(s)` : '(sem texto)'),
			linhaDoLog('Punição', resultado),
		],
	});
}

/** De que servidor é cada convite (null = ele não existe mais), para não perguntar ao Discord toda hora. */
const resolvidos = new Map<string, { guildId: string | null; em: number }>();

/** O servidor do convite, null se ele não existe, ou undefined se o Discord não respondeu. */
async function servidorDoConvite(m: Message<true>, codigo: string): Promise<string | null | undefined> {
	const guardado = resolvidos.get(codigo);
	if (guardado && Date.now() - guardado.em < 3_600_000) return guardado.guildId;
	let guildId: string | null;
	try {
		guildId = (await insistir(() => m.client.fetchInvite(codigo), 2)).guild?.id ?? null;
	} catch (e) {
		if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownInvite)) {
			console.warn(`Anti-invite: não consegui conferir um convite em "${m.guild.name}": ${explicarErro(e)}`);
			return undefined;
		}
		guildId = null;
	}
	if (resolvidos.size > 1000) resolvidos.clear();
	resolvidos.set(codigo, { guildId, em: Date.now() });
	return guildId;
}

const codigosDosConvites = (texto: string) => new Set([...texto.matchAll(CONVITE)].map((x) => x[1]));

/** Os convites da mensagem que levam para outro servidor (os do próprio servidor podem). */
async function convitesDeFora(m: Message<true>): Promise<string[]> {
	const fora: string[] = [];
	for (const codigo of codigosDosConvites(m.content)) {
		if (codigo === m.guild.vanityURLCode || m.guild.invites.cache.has(codigo)) continue;
		const servidor = await servidorDoConvite(m, codigo);
		// Sem saber de onde é o convite, não puno: ele pode ser deste servidor
		if (servidor !== undefined && servidor !== m.guildId) fora.push(codigo);
	}
	return fora;
}

async function antiConvite(m: Message<true>, membro: GuildMember, c: Readonly<ConfigModeracao>, codigos: string[]) {
	await apagarMensagem(m.client, m.channelId, m.id).catch(() => {});
	const resultado = await punir(membro, c.convites.punicao, 'Moderação: convite de outro servidor');
	// Aviso rápido no canal (some sozinho)
	m.channel
		.send({ content: `${icone('sem_link')} ${m.author}, convites de outros servidores não são permitidos aqui.`, allowedMentions: { users: [m.author.id] } })
		.then((aviso) => setTimeout(() => void aviso.delete().catch(() => {}), 6000))
		.catch(() => {});
	await registrar(m.guild, 'moderacao.convite', {
		titulo: `${icone('sem_link')} Anti-invite`,
		cor: 0xe67e22,
		usuario: m.author,
		linhas: [
			linhaDoLog('Membro', quem(m.author)),
			linhaDoLog('Canal', `<#${m.channelId}>`),
			linhaDoLog('Convite', codigos.map((x) => `\`${x}\``).join(', ')),
			linhaDoLog('Punição', resultado),
		],
	});
}

async function selfbot(m: Message<true>, membro: GuildMember, c: Readonly<ConfigModeracao>): Promise<boolean> {
	const imagens = m.attachments.filter((a) => a.contentType?.startsWith('image/') || IMAGEM.test(a.name));
	const temLink = LINK.test(m.content);
	if (!imagens.size && !temLink) return false;
	const agora = Date.now();
	const janela = c.selfbot.segundos * 1000;
	if (janelas.size > 2000) for (const [k, v] of janelas) if (agora - (v.at(-1)?.em ?? 0) > janela) janelas.delete(k);

	const chave = `${m.guildId}:${m.author.id}`;
	const lista = (janelas.get(chave) ?? []).filter((r) => agora - r.em <= janela);
	lista.push({ em: agora, canal: m.channelId, mensagem: m.id, unidades: imagens.size || 1, suspeito: imagens.some((a) => /^(img_|untitled)/i.test(a.name)) });
	janelas.set(chave, lista);

	const total = lista.reduce((n, r) => n + r.unidades, 0);
	const limite = lista.some((r) => r.suspeito) ? c.selfbot.limiteSuspeito : c.selfbot.limite;
	const canais = new Set(lista.map((r) => r.canal));
	if (total < limite || canais.size < 2) return false;
	janelas.delete(chave);

	await Promise.allSettled(lista.map((r) => apagarMensagem(m.client, r.canal, r.mensagem)));
	const resultado = await punir(membro, c.selfbot.punicao, 'Moderação: self-bot (imagens/links em vários canais)');
	console.log(`Self-bot: ${m.author.tag} em "${m.guild.name}" (${total} imagens/links em ${canais.size} canais) → ${resultado}.`);
	await registrar(m.guild, 'moderacao.selfbot', {
		titulo: `${icone('selfbot')} Self-bot imagem + link`,
		cor: 0xed4245,
		usuario: m.author,
		linhas: [
			linhaDoLog('Membro', quem(m.author)),
			linhaDoLog('O que fez', `${total} imagens/links em ${canais.size} canais em menos de ${c.selfbot.segundos}s`),
			linhaDoLog('Canais', [...canais].map((id) => `<#${id}>`).join(', ')),
			linhaDoLog('Punição', `${resultado} · ${lista.length} mensagem(ns) apagada(s)`),
		],
	});
	return true;
}

// ---------- Painéis ----------

const status = (ativo: boolean) => (ativo ? `${icone('cor_verde')} Ativado` : `${icone('cor_vermelho')} Desativado`);

function descricao(guild: Guild, c: ConfigModeracao, modulo: Modulo): string {
	switch (modulo) {
		case 'selfbot':
			return `${c.selfbot.limite} imagens ou links em 2+ canais em ${c.selfbot.segundos}s (${c.selfbot.limiteSuspeito} se o arquivo começar com IMG_ ou Untitled) · punição: ${descreverPunicao(c.selfbot.punicao)}`;
		case 'convites':
			return `Apaga convites de outros servidores · liberado para administradores${c.convites.whitelist.length ? ` e ${c.convites.whitelist.length} cargo(s)` : ''} · punição: ${descreverPunicao(c.convites.punicao)}`;
		case 'armadilha':
			return c.armadilha.canais.length
				? `Quem mandar algo em ${c.armadilha.canais.map((id) => `<#${id}>`).join(', ')} é punido: ${descreverPunicao(c.armadilha.punicao)} · administradores nunca são punidos`
				: 'Nenhum canal escolhido ainda';
	}
}

/** Permissões que me faltam no servidor para as punições escolhidas. */
function faltas(guild: Guild, c: ConfigModeracao): string[] {
	const eu = guild.members.me;
	if (!eu) return [];
	const precisa = new Map<bigint, string>([[PermissionFlagsBits.ManageMessages, 'Gerenciar mensagens']]);
	for (const m of MODULOS) {
		if (!c[m].ativo) continue;
		const tipo = c[m].punicao.tipo;
		if (tipo === 'castigo') precisa.set(PermissionFlagsBits.ModerateMembers, 'Castigar membros');
		if (tipo === 'expulsar') precisa.set(PermissionFlagsBits.KickMembers, 'Expulsar membros');
		if (tipo === 'banir') precisa.set(PermissionFlagsBits.BanMembers, 'Banir membros');
	}
	const falta = [...precisa].filter(([bit]) => !eu.permissions.has(bit)).map(([, nome]) => nome);
	const alertas = falta.length ? [`${icone('aviso')} Me falta a permissão: ${falta.join(', ')}.`] : [];
	if (!estado.intentConteudo && (c.selfbot.ativo || c.convites.ativo)) {
		alertas.push(`${icone('aviso')} O self-bot e o anti-invite precisam da **Message Content Intent** (Developer Portal → seu aplicativo → Bot). Ative e me reinicie.`);
	}
	return alertas;
}

export function painelModeracao(guild: Guild, aviso?: string): Painel {
	const c = lerModeracao(guild.id);
	const topo = [`## ${icone('moderacao')} Moderação`, '-# Módulos que agem sozinhos contra spam e golpes. Tudo fica registrado no canal de logs.'];
	if (aviso) topo.push(aviso);
	const logs = canalDeTexto(guild, c.canalLogs);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(`**Canal de logs da moderação**\n-# ${logs ? `${logs}` : c.canalLogs ? 'o canal foi apagado' : 'nenhum'}`, botao(ID.logs, 'Canal de logs', { emoji: icone('logs') })),
		separador(),
		texto(MODULOS.map((m) => `${INFO[m].icone()} **${INFO[m].nome}** · ${status(c[m].ativo)}\n-# ${descricao(guild, c, m)}`).join('\n')),
	];
	const alertas = faltas(guild, c);
	if (alertas.length) itens.push(texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(
		container(itens),
		linha(
			lista(
				ID.escolher,
				...MODULOS.map((m) => opcao(m, INFO[m].nome, { emoji: INFO[m].icone(), descricao: c[m].ativo ? 'Ativado' : 'Desativado' })),
			).setPlaceholder('Escolha um módulo para configurar'),
		),
		linha(botao(ID_PROTECAO.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

function painelModulo(guild: Guild, modulo: Modulo, aviso?: string): Painel {
	const c = lerModeracao(guild.id);
	const info = INFO[modulo];
	const explicacao: Record<Modulo, string> = {
		selfbot: 'Pega contas invadidas (self-bots) que espalham imagens e links de golpe em vários canais de uma vez.',
		convites: 'Apaga convites para outros servidores do Discord. Convites do próprio servidor continuam liberados.',
		armadilha: 'Um canal que ninguém deveria usar: só contas invadidas e bots de spam mandam mensagem lá.',
	};
	const topo = [`## ${info.icone()} ${info.nome}`, `-# ${explicacao[modulo]}`];
	if (aviso) topo.push(aviso);
	const logs = canalDeTexto(guild, c.canalLogs);
	const linhas = [`**Status:** ${status(c[modulo].ativo)}`];
	const extras: ReturnType<typeof botao>[] = [];
	switch (modulo) {
		case 'selfbot':
			linhas.push(
				`**Limite:** ${c.selfbot.limite} imagens ou links em 2+ canais em ${c.selfbot.segundos} segundos`,
				`**Com arquivos suspeitos:** ${c.selfbot.limiteSuspeito} (arquivos que começam com IMG_ ou Untitled)`,
				`**Punição:** ${descreverPunicao(c.selfbot.punicao)} · as mensagens são apagadas`,
			);
			extras.push(botao(ID.limite, 'Ajustar limite', { emoji: icone('limite') }));
			break;
		case 'convites':
			linhas.push(
				`**Liberado para:** dono, administradores, quem tem Gerenciar mensagens${c.convites.whitelist.length ? `, ${c.convites.whitelist.map((id) => `<@&${id}>`).join(', ')}` : ''}`,
				`**Punição:** ${descreverPunicao(c.convites.punicao)} · a mensagem é apagada`,
			);
			extras.push(botao(ID.whitelist, `Whitelist (${c.convites.whitelist.length})`, { emoji: icone('verificado') }));
			break;
		case 'armadilha':
			linhas.push(
				`**Canais armadilha:** ${c.armadilha.canais.length ? c.armadilha.canais.map((id) => `<#${id}>`).join(', ') : 'nenhum'}`,
				`**Punição:** ${descreverPunicao(c.armadilha.punicao)} · a mensagem é apagada`,
				'-# Dono, administradores e o Cargo de Administrador do bot nunca são punidos. Dica: escreva no canal um aviso para ninguém mandar nada lá.',
			);
			extras.push(botao(ID.canais, 'Canais', { emoji: icone('canal') }));
			break;
	}
	linhas.push(`**Logs:** ${logs ? `${logs}` : 'nenhum canal (escolha em Moderação → Canal de logs)'}`);
	const podeAtivar = modulo !== 'armadilha' || c.armadilha.canais.length > 0;
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			texto(linhas.join('\n')),
			separador(),
			linha(
				c[modulo].ativo
					? botao(`${ID.alternar}:${modulo}`, 'Desativar', { estilo: ButtonStyle.Danger, emoji: icone('pausar') })
					: botao(`${ID.alternar}:${modulo}`, 'Ativar', { estilo: ButtonStyle.Success, emoji: icone('play'), desativado: !podeAtivar }),
				...extras,
				botao(`${ID.punicao}:${modulo}`, 'Punição', { emoji: icone('moderacao') }),
			),
		]),
		linha(botao(ID.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

// ---------- Formulários ----------

function modalLogs(guild: Guild, c: ConfigModeracao) {
	const menu = new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal de logs').setRequired(false);
	if (canalDeTexto(guild, c.canalLogs)) menu.setDefaultChannels(c.canalLogs!);
	return new ModalBuilder()
		.setCustomId(MODAL.logs)
		.setTitle('Canal de logs da moderação')
		.addLabelComponents(rotulo('Canal', 'Onde eu registro tudo o que a moderação fizer. Vazio = sem logs.').setChannelSelectMenuComponent(menu));
}

function modalPunicao(modulo: Modulo, p: Punicao) {
	return new ModalBuilder()
		.setCustomId(`${MODAL.punicao}:${modulo}`)
		.setTitle(`Punição · ${INFO[modulo].nome}`.slice(0, 45))
		.addLabelComponents(
			rotulo('O que fazer com a pessoa').setStringSelectMenuComponent(
				lista('tipo', ...(Object.keys(NOMES_PUNICAO) as TipoPunicao[]).map((t) => opcao(t, NOMES_PUNICAO[t].nome, { descricao: NOMES_PUNICAO[t].descricao, padrao: t === p.tipo }))).setRequired(true),
			),
			rotulo('Minutos de castigo', `Só para o castigo. De 1 a ${MAX_MINUTOS_CASTIGO.toLocaleString('pt-BR')} (28 dias).`).setTextInputComponent(
				campo('minutos', { dica: '60', max: 5, valor: String(p.minutos) }),
			),
		);
}

function modalLimite(c: ConfigModeracao) {
	return new ModalBuilder()
		.setCustomId(MODAL.limite)
		.setTitle('Limite do self-bot')
		.addTextDisplayComponents(texto('Puno quem mandar essa quantidade de imagens ou links em 2 ou mais canais dentro do tempo escolhido.'))
		.addLabelComponents(
			rotulo('Imagens ou links', 'De 2 a 20.').setTextInputComponent(campo('limite', { max: 2, obrigatorio: true, valor: String(c.selfbot.limite) })),
			rotulo('Com arquivos suspeitos (IMG_, Untitled)', 'De 2 a 20.').setTextInputComponent(campo('suspeito', { max: 2, obrigatorio: true, valor: String(c.selfbot.limiteSuspeito) })),
			rotulo('Em quantos segundos', 'De 3 a 120.').setTextInputComponent(campo('segundos', { max: 3, obrigatorio: true, valor: String(c.selfbot.segundos) })),
		);
}

function modalWhitelist(guild: Guild, c: ConfigModeracao) {
	const menu = new RoleSelectMenuBuilder().setCustomId('cargos').setMinValues(0).setMaxValues(MAX_WHITELIST).setRequired(false).setPlaceholder('Cargos que podem mandar convites');
	const existentes = c.convites.whitelist.filter((id) => guild.roles.cache.has(id));
	if (existentes.length) menu.setDefaultRoles(existentes);
	return new ModalBuilder()
		.setCustomId(MODAL.whitelist)
		.setTitle('Whitelist do anti-invite')
		.addTextDisplayComponents(texto('Dono, administradores e quem tem **Gerenciar mensagens** já podem mandar convites. Escolha outros cargos que também podem.'))
		.addLabelComponents(rotulo('Cargos', `Até ${MAX_WHITELIST}.`).setRoleSelectMenuComponent(menu));
}

function modalCanais(guild: Guild, c: ConfigModeracao) {
	const menu = new ChannelSelectMenuBuilder()
		.setCustomId('canais')
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setMinValues(0)
		.setMaxValues(MAX_CANAIS_ARMADILHA)
		.setRequired(false)
		.setPlaceholder('Escolha os canais armadilha');
	const existentes = c.armadilha.canais.filter((id) => guild.channels.cache.has(id));
	if (existentes.length) menu.setDefaultChannels(existentes);
	return new ModalBuilder()
		.setCustomId(MODAL.canais)
		.setTitle('Canais armadilha')
		.addTextDisplayComponents(texto('Tudo o que for mandado nesses canais é apagado e quem mandou é punido (menos administradores).'))
		.addLabelComponents(rotulo('Canais', `Até ${MAX_CANAIS_ARMADILHA}.`).setChannelSelectMenuComponent(menu));
}

// ---------- Interações ----------

const ehModulo = (x: string | undefined): x is Modulo => MODULOS.includes(x as Modulo);

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('mod:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

async function tratarPainel(i: Componente) {
	const c = lerModeracao(i.guildId);
	const [, acao, extra] = i.customId.split(':');
	switch (`mod:${acao}`) {
		case ID.inicio:
			return mostrar(i, painelModeracao(i.guild));
		case ID.escolher:
			if (!i.isStringSelectMenu() || !ehModulo(i.values[0])) return;
			return mostrar(i, painelModulo(i.guild, i.values[0]));
		case ID.ver:
			if (!ehModulo(extra)) return;
			return mostrar(i, painelModulo(i.guild, extra));
		case ID.alternar: {
			if (!ehModulo(extra)) return;
			if (extra === 'armadilha' && !c.armadilha.ativo && !c.armadilha.canais.length) return mostrar(i, painelModulo(i.guild, extra));
			c[extra].ativo = !c[extra].ativo;
			salvar(i.guildId, c);
			return mostrar(i, painelModulo(i.guild, extra, c[extra].ativo ? `${icone('cor_verde')} ${INFO[extra].nome} ativado.` : `${icone('cor_vermelho')} ${INFO[extra].nome} desativado.`));
		}
		case ID.punicao:
			if (!ehModulo(extra) || !i.isButton()) return;
			return i.showModal(modalPunicao(extra, c[extra].punicao));
		case ID.logs:
			if (!i.isButton()) return;
			return i.showModal(modalLogs(i.guild, c));
		case ID.limite:
			if (!i.isButton()) return;
			return i.showModal(modalLimite(c));
		case ID.whitelist:
			if (!i.isButton()) return;
			return i.showModal(modalWhitelist(i.guild, c));
		case ID.canais:
			if (!i.isButton()) return;
			return i.showModal(modalCanais(i.guild, c));
	}
}

/** Guarda o canal de logs da Moderação. */
export function definirLogsDaModeracao(guildId: string, id: string | null): string {
	const c = lerModeracao(guildId);
	c.canalLogs = id;
	salvar(guildId, c);
	return id ? `${icone('logs')} Canal de logs salvo.` : `${icone('info')} Sem canal de logs.`;
}

/** Guarda os cargos que podem mandar convites. */
export function definirWhitelist(guildId: string, ids: string[]): string {
	const c = lerModeracao(guildId);
	c.convites.whitelist = ids;
	salvar(guildId, c);
	return `${icone('verificado')} Whitelist salva.`;
}

/** Guarda os canais armadilha. Sem nenhum, a armadilha fica desativada. */
export function definirArmadilha(guildId: string, ids: string[]): string {
	const c = lerModeracao(guildId);
	c.armadilha.canais = ids;
	if (!ids.length) c.armadilha.ativo = false;
	salvar(guildId, c);
	return ids.length ? `${icone('armadilha')} Canais salvos.` : `${icone('info')} Sem canais, o canal armadilha fica desativado.`;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const c = lerModeracao(i.guildId);
	const [, , formulario, extra] = i.customId.split(':');
	switch (`mod:m:${formulario}`) {
		case MODAL.logs:
			return mostrar(i, painelModeracao(i.guild, definirLogsDaModeracao(i.guildId, i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first()?.id ?? null)));
		case MODAL.punicao: {
			if (!ehModulo(extra)) return;
			const tipo = i.fields.getStringSelectValues('tipo')[0] as TipoPunicao;
			const minutos = lerInteiro(i.fields.getTextInputValue('minutos'), 1, MAX_MINUTOS_CASTIGO);
			if (!(tipo in NOMES_PUNICAO)) return mostrar(i, painelModulo(i.guild, extra));
			if (tipo === 'castigo' && minutos === null) {
				return mostrar(i, painelModulo(i.guild, extra, `${icone('aviso')} Os minutos de castigo precisam ser de 1 a ${MAX_MINUTOS_CASTIGO.toLocaleString('pt-BR')}. Nada mudou.`));
			}
			c[extra].punicao = { tipo, minutos: minutos ?? c[extra].punicao.minutos };
			salvar(i.guildId, c);
			return mostrar(i, painelModulo(i.guild, extra, `${icone('moderacao')} Punição salva: ${descreverPunicao(c[extra].punicao)}.`));
		}
		case MODAL.limite: {
			const limite = lerInteiro(i.fields.getTextInputValue('limite'), 2, 20);
			const suspeito = lerInteiro(i.fields.getTextInputValue('suspeito'), 2, 20);
			const segundos = lerInteiro(i.fields.getTextInputValue('segundos'), 3, 120);
			if (limite === null || suspeito === null || segundos === null) {
				return mostrar(i, painelModulo(i.guild, 'selfbot', `${icone('aviso')} Use limites de 2 a 20 e de 3 a 120 segundos. Nada mudou.`));
			}
			Object.assign(c.selfbot, { limite, limiteSuspeito: suspeito, segundos });
			salvar(i.guildId, c);
			return mostrar(i, painelModulo(i.guild, 'selfbot', `${icone('limite')} Limite salvo.`));
		}
		case MODAL.whitelist:
			return mostrar(i, painelModulo(i.guild, 'convites', definirWhitelist(i.guildId, [...(i.fields.getSelectedRoles('cargos')?.keys() ?? [])].filter((id) => id !== i.guildId))));
		case MODAL.canais:
			return mostrar(i, painelModulo(i.guild, 'armadilha', definirArmadilha(i.guildId, [...(i.fields.getSelectedChannels('canais', false, TIPOS_DE_CANAL)?.keys() ?? [])])));
	}
}

/** Resumo para o menu de proteção. */
export function resumoModeracao(guildId: string): string {
	const c = lerModeracao(guildId);
	const ativos = MODULOS.filter((m) => c[m].ativo).length;
	return `${ativos}/${MODULOS.length} módulos ativos`;
}
