import {
	AuditLogEvent,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	ModalBuilder,
	PermissionFlagsBits,
	RoleSelectMenuBuilder,
	type Guild,
	type GuildAuditLogsEntry,
	type GuildMember,
	type ModalSubmitInteraction,
	type Role,
} from 'discord.js';
import { lerModulo, salvarModulo, verModulo } from '../armazenamento';
import { icone, type NomeIcone } from '../emojis';
import { nomesDasPerigosas, permissoesPerigosas } from '../permissoes';
import type { ConfigAntiRaid, PunicaoAntiRaid, TipoProtecao } from '../tipos';
import { insistir } from '../util/discord';
import { buscarMembro } from '../util/membros';
import {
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
	separador,
	texto,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ID_PROTECAO } from './ids';
import { linhaDoLog, registrar } from './punicao';

/**
 * Sistema Anti-Raid: conto o que cada pessoa faz pelo registro de auditoria do servidor. Quem passar
 * dos limites (ex.: apagar 3 canais em 1 minuto) é punido na hora. O dono e os cargos imunes ficam de fora.
 */

const MODULO = 'antiraid';
const MAX_CARGOS = 10;
const MINUTO = 60_000;
const HORA = 3_600_000;

const ID = {
	inicio: 'raid:inicio',
	alternar: 'raid:alternar',
	url: 'raid:url',
	logs: 'raid:logs',
	imunes: 'raid:imunes',
	bots: 'raid:bots',
	punicao: 'raid:punicao',
	/** + ":<punição>" */
	punir: 'raid:punir',
	protecao: 'raid:protecao',
} as const;
const MODAL = { logs: 'raid:m:logs', imunes: 'raid:m:imunes', bots: 'raid:m:bots', protecao: 'raid:m:protecao' } as const;

export const padraoAntiRaid = (): ConfigAntiRaid => ({
	ativo: false,
	punicao: 'remover_cargos',
	canalLogs: null,
	protegerUrl: true,
	cargosImunes: [],
	cargosBots: [],
	protecoes: {
		cargos: { ativo: true, porMinuto: 2, porHora: 3 },
		canais: { ativo: true, porMinuto: 2, porHora: 4 },
		banimentos: { ativo: true, porMinuto: 3, porHora: 4 },
		expulsoes: { ativo: true, porMinuto: 3, porHora: 3 },
		cargosSensiveis: { ativo: true, porMinuto: 0, porHora: 0 },
		bots: { ativo: true, porMinuto: 0, porHora: 0 },
	},
});
export const lerAntiRaid = (guildId: string) => lerModulo(guildId, MODULO, padraoAntiRaid);
const salvar = (guildId: string, c: ConfigAntiRaid) => salvarModulo(guildId, MODULO, c);

export const PROTECOES: Record<TipoProtecao, { nome: string; icone: NomeIcone; limite: boolean; feito: string; descricao: string }> = {
	cargos: { nome: 'Exclusão de Cargos', icone: 'cargo', limite: true, feito: 'cargos apagados', descricao: 'Quem apagar cargos demais' },
	canais: { nome: 'Exclusão de Canais', icone: 'canal', limite: true, feito: 'canais apagados', descricao: 'Quem apagar canais demais' },
	banimentos: { nome: 'Banimentos em Massa', icone: 'moderacao', limite: true, feito: 'banimentos', descricao: 'Quem banir gente demais' },
	expulsoes: { nome: 'Expulsões em Massa', icone: 'expulsar', limite: true, feito: 'expulsões', descricao: 'Quem expulsar gente demais' },
	cargosSensiveis: { nome: 'Cargos Sensíveis', icone: 'chave', limite: false, feito: '', descricao: 'Desfaz cargos com permissões perigosas dados por quem não é imune' },
	bots: { nome: 'Adição de Bots', icone: 'automacao', limite: false, feito: '', descricao: 'Expulsa bots adicionados por quem não tem Perm. Bots' },
};
const TIPOS = Object.keys(PROTECOES) as TipoProtecao[];
const ehTipo = (x: string | undefined): x is TipoProtecao => TIPOS.includes(x as TipoProtecao);

const PUNICOES: Record<PunicaoAntiRaid, { nome: string; descricao: string; icone: NomeIcone }> = {
	remover_cargos: { nome: 'Remover todos os cargos', descricao: 'Tiro todos os cargos que estão abaixo do meu', icone: 'cargo' },
	expulsar: { nome: 'Expulsar', descricao: 'Tiro a pessoa do servidor (ela pode voltar)', icone: 'expulsar' },
	banir: { nome: 'Banir', descricao: 'Tiro a pessoa do servidor e ela não pode voltar', icone: 'moderacao' },
};

// ---------- Registro de auditoria ----------

/** Quando cada pessoa fez cada coisa (última hora): "servidor:pessoa:tipo" → instantes. */
const acoes = new Map<string, number[]>();
/** Quem acabou de ser punido, para não punir duas vezes pela mesma onda de ações. */
const punidos = new Map<string, number>();

const ehImune = (m: GuildMember, c: Readonly<ConfigAntiRaid>) => m.id === m.guild.ownerId || m.roles.cache.hasAny(...c.cargosImunes);

export async function aoRegistroDeAuditoria(entrada: GuildAuditLogsEntry, guild: Guild) {
	const c = verModulo<ConfigAntiRaid>(guild.id, MODULO);
	if (!c?.ativo) return;
	const executor = entrada.executorId;
	if (!executor || executor === guild.client.user.id || executor === guild.ownerId) return;
	try {
		switch (entrada.action) {
			case AuditLogEvent.RoleDelete:
				return await contar(guild, c, executor, 'cargos');
			case AuditLogEvent.ChannelDelete:
				return await contar(guild, c, executor, 'canais');
			case AuditLogEvent.MemberBanAdd:
				return await contar(guild, c, executor, 'banimentos');
			case AuditLogEvent.MemberKick:
				return await contar(guild, c, executor, 'expulsoes');
			case AuditLogEvent.BotAdd:
				return await botAdicionado(guild, c, executor, entrada.targetId);
			case AuditLogEvent.MemberRoleUpdate:
				return await cargoDado(guild, c, executor, entrada);
			case AuditLogEvent.RoleUpdate:
				return await cargoMudou(guild, c, executor, entrada);
			case AuditLogEvent.GuildUpdate:
				return await servidorMudou(guild, c, executor, entrada);
		}
	} catch (e) {
		console.warn(`Anti-Raid: erro em "${guild.name}":`, e instanceof Error ? e.message : e);
	}
}

async function contar(guild: Guild, c: Readonly<ConfigAntiRaid>, executorId: string, tipo: TipoProtecao) {
	const limite = c.protecoes[tipo];
	if (!limite.ativo) return;
	const agora = Date.now();
	if (acoes.size > 1000) for (const [k, v] of acoes) if (agora - (v.at(-1) ?? 0) > HORA) acoes.delete(k);
	const chave = `${guild.id}:${executorId}:${tipo}`;
	const lista = (acoes.get(chave) ?? []).filter((t) => agora - t < HORA);
	lista.push(agora);
	acoes.set(chave, lista);
	const noMinuto = lista.filter((t) => agora - t < MINUTO).length;
	const motivo =
		noMinuto > limite.porMinuto
			? `${noMinuto} ${PROTECOES[tipo].feito} em 1 minuto (limite: ${limite.porMinuto}/min)`
			: lista.length > limite.porHora
				? `${lista.length} ${PROTECOES[tipo].feito} em 1 hora (limite: ${limite.porHora}/hora)`
				: null;
	if (!motivo) return;
	const membro = await procurar(guild, executorId);
	if (membro && ehImune(membro, c)) return;
	const chavePunido = `${guild.id}:${executorId}`;
	if (agora - (punidos.get(chavePunido) ?? 0) < MINUTO) return;
	if (punidos.size > 200) for (const [k, em] of punidos) if (agora - em >= MINUTO) punidos.delete(k);
	// Sem saber quem é, ainda não puni: a próxima ação dessa pessoa tenta de novo
	if (membro !== undefined) punidos.set(chavePunido, agora);
	const resultado = await punirExecutor(guild, c, membro, `Anti-Raid: ${PROTECOES[tipo].nome} acima do limite`);
	console.warn(`Anti-Raid em "${guild.name}": ${membro?.user.tag ?? executorId} → ${motivo} → ${resultado}.`);
	await registrar(guild, 'antiraid.limite', {
		titulo: `${icone('raid')} Anti-Raid · ${PROTECOES[tipo].nome}`,
		cor: 0xed4245,
		usuario: membro?.user,
		linhas: [linhaDoLog('Quem', `<@${executorId}>${membro ? ` (\`${membro.user.username}\`)` : ''}`), linhaDoLog('O que fez', motivo), linhaDoLog('Punição', resultado)],
	});
}

/** Quem fez (ou quem recebeu): null se já saiu; undefined se o Discord não respondeu, mesmo depois de insistir. */
const procurar = (guild: Guild, id: string): Promise<GuildMember | null | undefined> => insistir(() => buscarMembro(guild, id), 2).catch(() => undefined);
const NAO_RESPONDEU = 'o Discord não respondeu: confira e resolva na mão';

/** Pune quem passou do limite. Devolve o que aconteceu, numa frase curta. */
async function punirExecutor(guild: Guild, c: Readonly<ConfigAntiRaid>, membro: GuildMember | null | undefined, motivo: string): Promise<string> {
	if (!membro) return membro === null ? 'a pessoa não está mais no servidor' : NAO_RESPONDEU;
	try {
		switch (c.punicao) {
			case 'banir':
				if (!membro.bannable) return 'não consegui banir: o cargo da pessoa está acima do meu';
				await membro.ban({ reason: motivo });
				return 'banido(a)';
			case 'expulsar':
				if (!membro.kickable) return 'não consegui expulsar: o cargo da pessoa está acima do meu';
				await membro.kick(motivo);
				return 'expulso(a)';
			case 'remover_cargos': {
				const meu = guild.members.me!.roles.highest;
				const removiveis = membro.roles.cache.filter((r) => r.id !== guild.id && !r.managed && meu.comparePositionTo(r) > 0);
				const sobram = membro.roles.cache.filter((r) => r.id !== guild.id && !removiveis.has(r.id));
				// Bots têm um cargo de integração que não sai: aí expulso o bot
				if (membro.user.bot && sobram.some((r) => r.managed) && membro.kickable) {
					await membro.kick(motivo);
					return 'bot expulso (o cargo de integração dele não pode ser removido)';
				}
				if (!removiveis.size) return sobram.size ? 'não consegui tirar os cargos: estão acima do meu' : 'a pessoa não tinha cargos';
				await membro.roles.remove(removiveis, motivo);
				return `${removiveis.size} cargo(s) removido(s)${sobram.size ? ` · ${sobram.size} ficaram (acima do meu ou de integração)` : ''}`;
			}
		}
	} catch (e) {
		return `não consegui punir: ${explicarErro(e)}`;
	}
}

async function botAdicionado(guild: Guild, c: Readonly<ConfigAntiRaid>, executorId: string, botId: string | null) {
	if (!c.protecoes.bots.ativo || !botId) return;
	const executor = await procurar(guild, executorId);
	if (executor && (ehImune(executor, c) || executor.roles.cache.hasAny(...c.cargosBots))) return;
	const bot = await procurar(guild, botId);
	let resultadoBot = bot === null ? 'o bot já tinha saído' : NAO_RESPONDEU;
	if (bot) {
		resultadoBot = bot.kickable
			? await bot.kick('Anti-Raid: bot adicionado por quem não tem permissão').then(
					() => 'bot expulso',
					(e) => `não consegui expulsar o bot: ${explicarErro(e)}`,
				)
			: 'não consegui expulsar o bot: o cargo dele está acima do meu';
	}
	const resultado = await punirExecutor(guild, c, executor, 'Anti-Raid: adicionou um bot sem permissão');
	await registrar(guild, 'antiraid.bot', {
		titulo: `${icone('raid')} Anti-Raid · Adição de Bots`,
		cor: 0xed4245,
		usuario: executor?.user,
		linhas: [
			linhaDoLog('Quem', `<@${executorId}>`),
			linhaDoLog('O que fez', `adicionou o bot <@${botId}> sem ter um cargo de Perm. Bots`),
			linhaDoLog('Bot', resultadoBot),
			linhaDoLog('Punição', resultado),
		],
	});
}

async function cargoDado(guild: Guild, c: Readonly<ConfigAntiRaid>, executorId: string, entrada: GuildAuditLogsEntry) {
	if (!c.protecoes.cargosSensiveis.ativo || !entrada.targetId) return;
	const adicionados = entrada.changes.filter((x) => x.key === '$add').flatMap((x) => (x.new as unknown as { id: string }[] | undefined) ?? []);
	const perigosos = adicionados
		.map((r) => guild.roles.cache.get(r.id))
		.filter((r): r is Role => !!r && !r.managed && permissoesPerigosas(r).length > 0);
	if (!perigosos.length) return;
	const executor = await procurar(guild, executorId);
	if (executor && ehImune(executor, c)) return;
	const alvo = await procurar(guild, entrada.targetId);
	const meu = guild.members.me!.roles.highest;
	const removiveis = perigosos.filter((r) => meu.comparePositionTo(r) > 0);
	let resultado = removiveis.length ? '' : 'não consegui desfazer: o cargo está acima do meu';
	if (alvo && removiveis.length) {
		resultado = await alvo.roles.remove(removiveis, 'Anti-Raid: cargo sensível dado por quem não é imune').then(
			() => `${removiveis.map((r) => `<@&${r.id}>`).join(', ')} tirado(s) de volta`,
			(e) => `não consegui desfazer: ${explicarErro(e)}`,
		);
	} else if (!alvo) resultado = alvo === null ? 'a pessoa que recebeu já saiu do servidor' : NAO_RESPONDEU;
	await registrar(guild, 'antiraid.cargo', {
		titulo: `${icone('raid')} Anti-Raid · Cargos Sensíveis`,
		cor: 0xe67e22,
		usuario: executor?.user,
		linhas: [
			linhaDoLog('Quem', `<@${executorId}>`),
			linhaDoLog('O que fez', `deu ${perigosos.map((r) => `<@&${r.id}>`).join(', ')} para <@${entrada.targetId}>`),
			linhaDoLog('Resultado', resultado),
			'-# Para liberar alguém a dar esses cargos, adicione o cargo dessa pessoa em **Cargos Imunes**.',
		],
	});
}

async function cargoMudou(guild: Guild, c: Readonly<ConfigAntiRaid>, executorId: string, entrada: GuildAuditLogsEntry) {
	if (!c.protecoes.cargosSensiveis.ativo || !entrada.targetId) return;
	const mudanca = entrada.changes.find((x) => x.key === 'permissions');
	if (!mudanca) return;
	const antes = BigInt(String(mudanca.old ?? '0'));
	const depois = BigInt(String(mudanca.new ?? '0'));
	const ganhou = nomesDasPerigosas(depois & ~antes);
	if (!ganhou.length) return;
	const executor = await procurar(guild, executorId);
	if (executor && ehImune(executor, c)) return;
	const cargo = guild.roles.cache.get(entrada.targetId);
	let resultado = 'o cargo já foi apagado';
	if (cargo) {
		resultado = cargo.editable
			? await cargo.setPermissions(antes, 'Anti-Raid: permissões perigosas dadas por quem não é imune').then(
					() => 'permissões voltaram como estavam',
					(e) => `não consegui desfazer: ${explicarErro(e)}`,
				)
			: 'não consegui desfazer: o cargo está acima do meu';
	}
	await registrar(guild, 'antiraid.cargo', {
		titulo: `${icone('raid')} Anti-Raid · Cargos Sensíveis`,
		cor: 0xe67e22,
		usuario: executor?.user,
		linhas: [linhaDoLog('Quem', `<@${executorId}>`), linhaDoLog('O que fez', `deu ${ganhou.join(', ')} ao cargo <@&${entrada.targetId}>`), linhaDoLog('Resultado', resultado)],
	});
}

async function servidorMudou(guild: Guild, c: Readonly<ConfigAntiRaid>, executorId: string, entrada: GuildAuditLogsEntry) {
	if (!c.protegerUrl) return;
	const mudanca = entrada.changes.find((x) => x.key === 'vanity_url_code');
	if (!mudanca) return;
	const executor = await procurar(guild, executorId);
	if (executor && ehImune(executor, c)) return;
	const antigo = typeof mudanca.old === 'string' ? mudanca.old : null;
	const resultado = await punirExecutor(guild, c, executor, 'Anti-Raid: mudou o link personalizado do servidor');
	let link = 'não havia link antes';
	if (antigo) {
		link = await guild.client.rest.patch(`/guilds/${guild.id}/vanity-url`, { body: { code: antigo }, reason: 'Anti-Raid: proteção de URL' }).then(
			() => `voltou para discord.gg/${antigo}`,
			(e) => `não consegui voltar para discord.gg/${antigo} (${explicarErro(e)})`,
		);
	}
	await registrar(guild, 'antiraid.url', {
		titulo: `${icone('raid')} Anti-Raid · Proteção de URL`,
		cor: 0xed4245,
		usuario: executor?.user,
		linhas: [
			linhaDoLog('Quem', `<@${executorId}>`),
			linhaDoLog('O que fez', `mudou o link personalizado${antigo ? ` (era discord.gg/${antigo})` : ''}`),
			linhaDoLog('Link', link),
			linhaDoLog('Punição', resultado),
		],
	});
}

// ---------- Painéis ----------

const descreverLimite = (c: ConfigAntiRaid, t: TipoProtecao) => {
	const p = c.protecoes[t];
	if (!p.ativo) return 'Desativado';
	return PROTECOES[t].limite ? `${p.porMinuto}/min · ${p.porHora}/hora` : 'Ativo';
};

function faltas(guild: Guild, c: ConfigAntiRaid): string[] {
	const eu = guild.members.me;
	if (!eu) return [];
	const alertas: string[] = [];
	const precisa: [bigint, string][] = [
		[PermissionFlagsBits.ViewAuditLog, 'Ver registro de auditoria'],
		[PermissionFlagsBits.ManageRoles, 'Gerenciar cargos'],
		[PermissionFlagsBits.KickMembers, 'Expulsar membros'],
		[PermissionFlagsBits.BanMembers, 'Banir membros'],
	];
	const falta = precisa.filter(([bit]) => !eu.permissions.has(bit)).map(([, nome]) => nome);
	if (falta.length) alertas.push(`${icone('aviso')} Me falta a permissão: ${falta.join(', ')}.`);
	const acima = guild.roles.cache.filter((r) => r.comparePositionTo(eu.roles.highest) > 0).size;
	if (acima) alertas.push(`${icone('aviso')} Há ${acima} cargo(s) acima do meu: não consigo punir quem tem esses cargos. Arraste o meu cargo para o topo em Configurações do servidor → Cargos.`);
	if (c.ativo && !canalDeTexto(guild, c.canalLogs)) alertas.push(`${icone('info')} Escolha um canal de logs para ver o que o Anti-Raid fez.`);
	return alertas;
}

export function painelAntiRaid(guild: Guild, aviso?: string): Painel {
	const c = lerAntiRaid(guild.id);
	const ativas = TIPOS.filter((t) => c.protecoes[t].ativo).length;
	const logs = canalDeTexto(guild, c.canalLogs);
	const topo = [
		`## ${icone('raid')} Sistema Anti-Raid`,
		'-# Proteja seu servidor contra ataques e ações maliciosas de staffs comprometidos.',
		'-# O meu cargo precisa ficar acima de todos os outros.',
	];
	if (aviso) topo.push(aviso);
	const resumo = [
		`**Status:** ${c.ativo ? `${icone('cor_verde')} Habilitado` : `${icone('cor_vermelho')} Desabilitado`}`,
		`**Proteções ativas:** ${ativas}/${TIPOS.length}`,
		`**Punição:** ${PUNICOES[c.punicao].nome}`,
		`**Canal de logs:** ${logs ? `${logs}` : 'nenhum'}`,
		`**Proteção de URL:** ${c.protegerUrl ? 'Ativa' : 'Inativa'}`,
	];
	const limites = TIPOS.map((t) => `${icone(PROTECOES[t].icone)} **${PROTECOES[t].nome}** · \`${descreverLimite(c, t)}\``);
	const imunes = c.cargosImunes.length ? c.cargosImunes.map((id) => `<@&${id}>`).join(', ') : 'nenhum';
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(resumo.join('\n')),
		separador(),
		texto(`**Limites e proteções**\n${limites.join('\n')}`),
		texto(`-# Imunes: o dono e ${imunes} · Perm. Bots: ${c.cargosBots.length ? c.cargosBots.map((id) => `<@&${id}>`).join(', ') : 'só o dono e os imunes'}`),
	];
	const alertas = faltas(guild, c);
	if (alertas.length) itens.push(texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(
		container(itens, c.ativo ? 0x57f287 : 0xed4245),
		linha(
			c.ativo
				? botao(ID.alternar, 'Desabilitar Sistema', { estilo: ButtonStyle.Danger, emoji: icone('pausar') })
				: botao(ID.alternar, 'Habilitar Sistema', { estilo: ButtonStyle.Success, emoji: icone('play') }),
			botao(ID.url, c.protegerUrl ? 'Desativar Proteção URL' : 'Ativar Proteção URL', { emoji: icone('link') }),
			botao(ID.logs, 'Canal de Logs', { emoji: icone('logs') }),
		),
		linha(
			botao(ID.imunes, `Cargos Imunes (${c.cargosImunes.length})`, { emoji: icone('escudo') }),
			botao(ID.punicao, 'Método de Punição', { emoji: icone('moderacao') }),
			botao(ID.bots, `Perm. Bots (${c.cargosBots.length})`, { emoji: icone('automacao') }),
		),
		linha(
			lista(ID.protecao, ...TIPOS.map((t) => opcao(t, PROTECOES[t].nome, { emoji: icone(PROTECOES[t].icone), descricao: descreverLimite(c, t) }))).setPlaceholder(
				'Configurar Proteções Individuais',
			),
		),
		linha(botao(ID_PROTECAO.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

function painelPunicao(guild: Guild, aviso?: string): Painel {
	const c = lerAntiRaid(guild.id);
	const topo = [`## ${icone('moderacao')} Método de punição`, '-# O que eu faço com quem passar dos limites do Anti-Raid.'];
	if (aviso) topo.push(aviso);
	const linhas = (Object.keys(PUNICOES) as PunicaoAntiRaid[]).map(
		(p) => `${p === c.punicao ? icone('cor_verde') : icone('cor_cinza')} **${PUNICOES[p].nome}**\n-# ${PUNICOES[p].descricao}`,
	);
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			texto(linhas.join('\n')),
			linha(
				...(Object.keys(PUNICOES) as PunicaoAntiRaid[]).map((p) =>
					botao(`${ID.punir}:${p}`, PUNICOES[p].nome === 'Remover todos os cargos' ? 'Remover Cargos' : PUNICOES[p].nome, {
						estilo: p === c.punicao ? ButtonStyle.Success : ButtonStyle.Secondary,
						emoji: icone(PUNICOES[p].icone),
					}),
				),
			),
		]),
		linha(botao(ID.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

function modalCargos(guild: Guild, tipo: 'imunes' | 'bots', ids: string[]) {
	const menu = new RoleSelectMenuBuilder().setCustomId('cargos').setMinValues(0).setMaxValues(MAX_CARGOS).setRequired(false).setPlaceholder('Escolha os cargos');
	const existentes = ids.filter((id) => guild.roles.cache.has(id));
	if (existentes.length) menu.setDefaultRoles(existentes);
	const explicacao =
		tipo === 'imunes'
			? 'Quem tiver um destes cargos nunca é punido pelo Anti-Raid. Escolha só cargos de pessoas de total confiança.'
			: 'Quem tiver um destes cargos pode adicionar bots ao servidor. Bots adicionados por outras pessoas são expulsos.';
	return new ModalBuilder()
		.setCustomId(tipo === 'imunes' ? MODAL.imunes : MODAL.bots)
		.setTitle(tipo === 'imunes' ? 'Cargos Imunes' : 'Perm. Bots')
		.addTextDisplayComponents(texto(explicacao))
		.addLabelComponents(rotulo('Cargos', `Até ${MAX_CARGOS}. Vazio = nenhum.`).setRoleSelectMenuComponent(menu));
}

function modalLogs(guild: Guild, c: ConfigAntiRaid) {
	const menu = new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(...TIPOS_DE_CANAL).setRequired(false).setPlaceholder('Escolha o canal de logs');
	if (canalDeTexto(guild, c.canalLogs)) menu.setDefaultChannels(c.canalLogs!);
	return new ModalBuilder()
		.setCustomId(MODAL.logs)
		.setTitle('Canal de logs do Anti-Raid')
		.addLabelComponents(rotulo('Canal', 'Onde eu registro tudo o que o Anti-Raid fizer. Vazio = sem logs.').setChannelSelectMenuComponent(menu));
}

function modalProtecao(c: ConfigAntiRaid, tipo: TipoProtecao) {
	const p = c.protecoes[tipo];
	const info = PROTECOES[tipo];
	const modal = new ModalBuilder()
		.setCustomId(`${MODAL.protecao}:${tipo}`)
		.setTitle(info.nome)
		.addTextDisplayComponents(texto(info.limite ? `${info.descricao}: quem passar do limite é punido.` : `${info.descricao}.`))
		.addLabelComponents(rotulo('Proteção ativa').setCheckboxComponent(new CheckboxBuilder().setCustomId('ativo').setDefault(p.ativo)));
	if (info.limite) {
		modal.addLabelComponents(
			rotulo('Limite por minuto', 'De 1 a 50. Passou disso, puno.').setTextInputComponent(campo('minuto', { max: 2, obrigatorio: true, valor: String(p.porMinuto) })),
			rotulo('Limite por hora', 'De 1 a 500. Precisa ser pelo menos o limite por minuto.').setTextInputComponent(campo('hora', { max: 3, obrigatorio: true, valor: String(p.porHora) })),
		);
	}
	return modal;
}

// ---------- Interações ----------

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('raid:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

async function tratarPainel(i: Componente) {
	const c = lerAntiRaid(i.guildId);
	const [, acao, extra] = i.customId.split(':');
	switch (`raid:${acao}`) {
		case ID.inicio:
			return mostrar(i, painelAntiRaid(i.guild));
		case ID.alternar:
			c.ativo = !c.ativo;
			salvar(i.guildId, c);
			console.log(`Anti-Raid ${c.ativo ? 'habilitado' : 'desabilitado'} em "${i.guild.name}" por ${i.user.tag}.`);
			return mostrar(i, painelAntiRaid(i.guild, c.ativo ? `${icone('cor_verde')} Anti-Raid habilitado.` : `${icone('cor_vermelho')} Anti-Raid desabilitado.`));
		case ID.url:
			c.protegerUrl = !c.protegerUrl;
			salvar(i.guildId, c);
			return mostrar(i, painelAntiRaid(i.guild, c.protegerUrl ? `${icone('link')} Proteção de URL ativada: quem mudar o link personalizado é punido.` : `${icone('link')} Proteção de URL desativada.`));
		case ID.punicao:
			return mostrar(i, painelPunicao(i.guild));
		case ID.punir:
			if (extra !== 'remover_cargos' && extra !== 'expulsar' && extra !== 'banir') return;
			c.punicao = extra;
			salvar(i.guildId, c);
			return mostrar(i, painelPunicao(i.guild, `${icone('moderacao')} Punição salva: ${PUNICOES[extra].nome}.`));
		case ID.logs:
			if (!i.isButton()) return;
			return i.showModal(modalLogs(i.guild, c));
		case ID.imunes:
			if (!i.isButton()) return;
			return i.showModal(modalCargos(i.guild, 'imunes', c.cargosImunes));
		case ID.bots:
			if (!i.isButton()) return;
			return i.showModal(modalCargos(i.guild, 'bots', c.cargosBots));
		case ID.protecao:
			if (!i.isStringSelectMenu() || !ehTipo(i.values[0])) return;
			return i.showModal(modalProtecao(c, i.values[0]));
	}
}

/** Guarda o canal de logs do Anti-Raid. */
export function definirLogsDoAntiRaid(guildId: string, id: string | null): string {
	const c = lerAntiRaid(guildId);
	c.canalLogs = id;
	salvar(guildId, c);
	return id ? `${icone('logs')} Canal de logs salvo.` : `${icone('info')} Sem canal de logs.`;
}

/** Guarda os cargos imunes ou os que podem adicionar bots. */
export function definirCargosDoAntiRaid(guildId: string, quais: 'cargosImunes' | 'cargosBots', ids: string[]): string {
	const c = lerAntiRaid(guildId);
	c[quais] = ids;
	salvar(guildId, c);
	return `${icone('escudo')} Cargos salvos.`;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const c = lerAntiRaid(i.guildId);
	const [, , formulario, extra] = i.customId.split(':');
	switch (`raid:m:${formulario}`) {
		case MODAL.logs:
			return mostrar(i, painelAntiRaid(i.guild, definirLogsDoAntiRaid(i.guildId, i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first()?.id ?? null)));
		case MODAL.imunes:
		case MODAL.bots: {
			const cargos = [...(i.fields.getSelectedRoles('cargos')?.keys() ?? [])].filter((id) => id !== i.guildId);
			return mostrar(i, painelAntiRaid(i.guild, definirCargosDoAntiRaid(i.guildId, formulario === 'imunes' ? 'cargosImunes' : 'cargosBots', cargos)));
		}
		case MODAL.protecao: {
			if (!ehTipo(extra)) return;
			const p = c.protecoes[extra];
			p.ativo = marcado(i, 'ativo');
			if (PROTECOES[extra].limite) {
				const minuto = lerInteiro(i.fields.getTextInputValue('minuto'), 1, 50);
				const hora = lerInteiro(i.fields.getTextInputValue('hora'), 1, 500);
				if (minuto === null || hora === null || hora < minuto) {
					return mostrar(i, painelAntiRaid(i.guild, `${icone('aviso')} Limites inválidos: por minuto de 1 a 50 e por hora de 1 a 500 (e pelo menos o do minuto). Nada mudou.`));
				}
				p.porMinuto = minuto;
				p.porHora = hora;
			}
			salvar(i.guildId, c);
			return mostrar(i, painelAntiRaid(i.guild, `${icone(PROTECOES[extra].icone)} ${PROTECOES[extra].nome}: ${descreverLimite(c, extra)}.`));
		}
	}
}

/** Resumo para o menu de proteção. */
export function resumoAntiRaid(guildId: string): string {
	const c = lerAntiRaid(guildId);
	return `${c.ativo ? 'Habilitado' : 'Desabilitado'} · ${TIPOS.filter((t) => c.protecoes[t].ativo).length}/${TIPOS.length} proteções`;
}
