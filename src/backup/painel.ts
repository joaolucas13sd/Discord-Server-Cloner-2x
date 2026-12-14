import { ButtonStyle, PermissionFlagsBits, escapeMarkdown, type Client, type Guild } from 'discord.js';
import { lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { ID_PROTECAO } from '../protecao/ids';
import {
	FLAGS_PAINEL,
	botao,
	container,
	linha,
	lista,
	mostrar,
	opcao,
	painel,
	secao,
	separador,
	texto,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerBackup, mudarResumo, resumoDoBackup, type BackupDoServidor, type ResumoDoBackup } from './dados';
import { BackupSuspeito, fazerBackup, fazendoBackup } from './fazer';
import { backupsDeServidoresCaidos, estaRestaurando, restaurarBackup, restaurarSozinho, type RelatorioDaRestauracao } from './restaurar';

/** Proteção → Backup: fazer o backup, o backup automático, o Restaurar sozinho e restaurar pelo painel. */

const MODULO = 'backup';
const DIA = 24 * 60 * 60_000;
/** O painel é atualizado no máximo a cada 3 s durante a restauração. */
const INTERVALO_DO_PROGRESSO = 3000;

interface ConfigBackup {
	/** Um backup novo por dia. */
	automatico: boolean;
}

export const ID_BACKUP = {
	inicio: 'bkp:inicio',
	fazer: 'bkp:fazer',
	auto: 'bkp:auto',
	sozinho: 'bkp:sozinho',
	restaurar: 'bkp:restaurar',
	escolher: 'bkp:escolher',
	/** + ":<servidor do backup>" */
	confirmar: 'bkp:confirmar',
} as const;

const ler = (guildId: string) => lerModulo<ConfigBackup>(guildId, MODULO, () => ({ automatico: false }));
const segundos = (ms: number) => Math.floor(ms / 1000);

/** Linha do resumo (Proteção). */
export function resumoDoBackupNoPainel(guildId: string): string {
	const r = resumoDoBackup(guildId);
	if (!r) return 'nenhum backup ainda';
	return `último <t:${segundos(r.feitoEm)}:R>${ler(guildId).automatico ? ' · automático ligado' : ''}`;
}

export function painelBackup(guild: Guild, aviso?: string): Painel {
	const r = resumoDoBackup(guild.id);
	const c = ler(guild.id);
	const fazendo = fazendoBackup(guild.id);
	const topo = [
		`## ${icone('backup')} Backup do servidor`,
		'-# Guardo os cargos (com as permissões), as categorias, os canais, as minhas configurações e os feedbacks dos clientes. Se o servidor cair, eu recrio tudo num servidor novo.',
	];
	if (aviso) topo.push(aviso);
	const ultimo = r
		? `<t:${segundos(r.feitoEm)}:R>, por <@${r.feitoPor}> · ${r.cargos} cargos · ${r.canais} canais · ${r.feedbacks} feedbacks`
		: 'Nenhum ainda. Toque em **Fazer Backup do Servidor**.';
	const sozinho = r?.restaurarSozinho ?? true;
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(`**Último backup**\n-# ${fazendo ? `${icone('ampulheta')} Fazendo o backup agora...` : ultimo}`),
		secao(
			`**Backup automático**\n-# ${c.automatico ? `${icone('cor_verde')} Ligado: um backup novo por dia${r ? `, o próximo <t:${segundos(r.feitoEm + DIA)}:R>` : ''}.` : `${icone('cor_vermelho')} Desligado: o backup só muda quando você fizer um.`}`,
			c.automatico
				? botao(ID_BACKUP.auto, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('pausar') })
				: botao(ID_BACKUP.auto, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('play') }),
		),
		secao(
			`**Restaurar sozinho**\n-# ${sozinho ? `${icone('cor_verde')} Ligado` : `${icone('cor_vermelho')} Desligado`}: se este servidor cair e o dono (ou quem fez o backup, ou um administrador) me adicionar num servidor novo, eu recrio tudo lá sozinho.`,
			sozinho
				? botao(ID_BACKUP.sozinho, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('pausar'), desativado: !r })
				: botao(ID_BACKUP.sozinho, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('play'), desativado: !r }),
		),
		texto(
			[
				`-# ${icone('info')} No servidor novo, me adicione com a permissão **Administrador**: eu crio os cargos, as categorias e os canais com as permissões, me reconfiguro (canais e cargos novos) e reenvio os feedbacks por ${icone('webhook')} webhook, com o nome e a foto de cada cliente.`,
			].join('\n'),
		),
	];
	return painel(
		container(itens),
		linha(
			botao(ID_BACKUP.fazer, 'Fazer Backup do Servidor', { estilo: ButtonStyle.Success, emoji: icone('backup'), desativado: fazendo || estaRestaurando(guild.id) }),
			botao(ID_BACKUP.restaurar, 'Restaurar', { emoji: icone('restaurar'), desativado: estaRestaurando(guild.id) }),
		),
		linha(botao(ID_PROTECAO.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

/** Os backups que dá para restaurar aqui: o deste servidor e os dos servidores que caíram (de quem pode). */
function backupsParaRestaurar(guild: Guild, userId: string): ResumoDoBackup[] {
	const daqui = resumoDoBackup(guild.id);
	return [...(daqui ? [daqui] : []), ...backupsDeServidoresCaidos(guild, [userId, guild.ownerId])].slice(0, 25);
}

function telaRestaurar(guild: Guild, userId: string, aviso?: string): Painel {
	const backups = backupsParaRestaurar(guild, userId);
	const topo = [`## ${icone('restaurar')} Restaurar backup`, '-# Escolha o backup. Antes de começar, eu mostro tudo o que vou fazer.'];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (!backups.length) itens.push(texto(`${icone('info')} Nenhum backup para restaurar aqui. Faça um em **Fazer Backup do Servidor**.`));
	const rows = backups.length
		? [
				linha(
					lista(
						ID_BACKUP.escolher,
						...backups.map((r) =>
							opcao(r.guildId, r.guildId === guild.id ? 'Este servidor' : `${r.nome} (servidor que caiu)`, {
								emoji: icone(r.guildId === guild.id ? 'backup' : 'restaurar'),
								descricao: `${new Date(r.feitoEm).toLocaleDateString('pt-BR')} · ${r.cargos} cargos · ${r.canais} canais · ${r.feedbacks} feedbacks`,
							}),
						),
					).setPlaceholder('Selecione o backup'),
				),
			]
		: [];
	return painel(container(itens), ...rows, linha(botao(ID_BACKUP.inicio, 'Voltar', { emoji: icone('voltar') })));
}

/** O que a restauração vai fazer aqui (no mesmo servidor, só o que falta). */
function previa(guild: Guild, b: BackupDoServidor) {
	const mesmo = b.guildId === guild.id;
	const cargos = mesmo ? b.cargos.filter((c) => !guild.roles.cache.has(c.id)).length : b.cargos.length;
	const canais = mesmo ? b.canais.filter((c) => !guild.channels.cache.has(c.id)).length : b.canais.length;
	const feedbacks = mesmo ? b.feedbacks.filter((f) => !guild.channels.cache.has(f.canalId)).length : b.feedbacks.length;
	return { mesmo, cargos, canais, feedbacks };
}

function telaConfirmar(guild: Guild, b: BackupDoServidor): Painel {
	const p = previa(guild, b);
	const semAdmin = !guild.members.me?.permissions.has(PermissionFlagsBits.Administrator);
	const linhas = [
		`## ${icone('restaurar')} Restaurar ${p.mesmo ? 'este servidor' : `"${escapeMarkdown(b.servidor.nome)}"`}?`,
		`-# Backup de <t:${segundos(b.feitoEm)}:f>`,
	];
	const vai = [
		`${icone('cargo')} **${p.cargos}** ${p.cargos === 1 ? 'cargo' : 'cargos'} e **${p.canais}** ${p.canais === 1 ? 'canal' : 'canais'}, com as permissões`,
		`${icone('configuracoes')} As minhas configurações, com os canais e cargos novos`,
		`${icone('webhook')} **${p.feedbacks}** ${p.feedbacks === 1 ? 'feedback' : 'feedbacks'} reenviados por webhook, com o nome e a foto de cada cliente`,
	];
	if (!p.mesmo) vai.push(`${icone('editar')} O nome, o ícone e as configurações gerais do servidor viram os de lá`);
	const rodape = p.mesmo
		? `-# Só crio o que falta aqui: nada que existe é apagado ou mudado.`
		: `-# Nada daqui é apagado, menos os canais que o Discord cria sozinho num servidor novo ("geral").`;
	const itens: ItemDoContainer[] = [texto(linhas.join('\n')), separador(), texto(`${icone('seta')} Vou criar aqui:\n${vai.join('\n')}`), texto(rodape)];
	if (semAdmin) itens.push(texto(`${icone('aviso')} Preciso da permissão **Administrador** para restaurar (para criar os cargos e dar as permissões de cada canal).`));
	return painel(
		container(itens),
		linha(
			botao(`${ID_BACKUP.confirmar}:${b.guildId}`, 'Restaurar agora', { estilo: ButtonStyle.Danger, emoji: icone('restaurar'), desativado: semAdmin }),
			botao(ID_BACKUP.restaurar, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

const telaProgresso = (etapa: string) =>
	painel(container([texto(`## ${icone('ampulheta')} Restaurando o backup...\n-# ${etapa}\n-# Pode levar alguns minutos. Não precisa esperar aqui: eu aviso na DM quando terminar.`)]));

export function relatorioEmTexto(r: RelatorioDaRestauracao): string[] {
	const linhas = [
		`${icone('cargo')} **${r.cargos}** ${r.cargos === 1 ? 'cargo criado' : 'cargos criados'} e **${r.canais}** ${r.canais === 1 ? 'canal' : 'canais'}, com as permissões`,
		`${icone('configuracoes')} ${r.config ? 'Configurações postas com os canais e cargos novos' : 'Configurações: não mexi'}`,
	];
	if (r.mensagensDePedidos) linhas.push(`${icone('estoque')} **${r.mensagensDePedidos}** ${r.mensagensDePedidos === 1 ? 'mensagem' : 'mensagens'} de pedir estoque enviadas de novo`);
	if (r.paineisDeTicket) linhas.push(`${icone('ticket')} **${r.paineisDeTicket}** ${r.paineisDeTicket === 1 ? 'painel de ticket enviado' : 'painéis de ticket enviados'} de novo`);
	linhas.push(`${icone('webhook')} **${r.feedbacks}** ${r.feedbacks === 1 ? 'feedback reenviado' : 'feedbacks reenviados'}`);
	if (r.avisos.length) linhas.push(`-# ${icone('aviso')} Não deu certo: ${r.avisos.slice(0, 6).join(' · ')}${r.avisos.length > 6 ? ` (+${r.avisos.length - 6})` : ''}`);
	return linhas;
}

const telaRelatorio = (guild: Guild, r: RelatorioDaRestauracao) =>
	painel(
		container([texto(`## ${icone('sucesso')} Backup restaurado\n${relatorioEmTexto(r).join('\n')}`)], 0x57f287),
		linha(botao(ID_BACKUP.inicio, 'Voltar', { emoji: icone('voltar') })),
	);

async function confirmar(i: Interacao, origem: string) {
	if (!i.isButton()) return;
	const guild = i.guild;
	const permitido = backupsParaRestaurar(guild, i.user.id).some((r) => r.guildId === origem);
	const b = permitido ? lerBackup(origem) : null;
	if (!b) return mostrar(i, telaRestaurar(guild, i.user.id, `${icone('aviso')} Esse backup não está mais disponível para você.`));
	if (!guild.members.me?.permissions.has(PermissionFlagsBits.Administrator)) return mostrar(i, telaConfirmar(guild, b));
	if (estaRestaurando(guild.id)) return mostrar(i, painelBackup(guild, `${icone('ampulheta')} Já estou restaurando um backup aqui.`));
	await i.update({ ...telaProgresso('Começando...'), flags: FLAGS_PAINEL });
	let ultima = 0;
	const progresso = (etapa: string) => {
		const agora = Date.now();
		if (agora - ultima < INTERVALO_DO_PROGRESSO) return;
		ultima = agora;
		void i.editReply({ ...telaProgresso(etapa), flags: FLAGS_PAINEL }).catch(() => {});
	};
	const mesmo = origem === guild.id;
	console.log(`♻️ ${i.user.tag} pediu para restaurar o backup de "${b.servidor.nome}" em "${guild.name}".`);
	if (!mesmo) mudarResumo(origem, (r) => (r.restaurado = { para: guild.id, em: Date.now() }));
	try {
		const r = await restaurarBackup(guild, b, { feedbacks: true, config: true, servidor: !mesmo, limparPadrao: !mesmo, manter: i.channelId }, progresso);
		await i.editReply({ ...telaRelatorio(guild, r), flags: FLAGS_PAINEL }).catch(() => {});
		await i.user.send({ ...painel(container([texto(`## ${icone('sucesso')} Backup restaurado em ${escapeMarkdown(guild.name)}\n${relatorioEmTexto(r).join('\n')}`)], 0x57f287)), flags: FLAGS_PAINEL }).catch(() => {});
	} catch (e) {
		await i.editReply({ ...painelBackup(guild, `${icone('aviso')} A restauração parou: ${explicarErro(e)}.`), flags: FLAGS_PAINEL }).catch(() => {});
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('bkp:')) return false;
	const guild = i.guild;
	if (i.customId === ID_BACKUP.inicio) await mostrar(i, painelBackup(guild));
	else if (i.customId === ID_BACKUP.fazer) {
		if (fazendoBackup(guild.id) || estaRestaurando(guild.id)) {
			await mostrar(i, painelBackup(guild, `${icone('ampulheta')} Espere terminar o que está acontecendo agora.`));
			return true;
		}
		const primeiro = !resumoDoBackup(guild.id);
		const tarefa = fazerBackup(guild, i.user.id);
		await mostrar(i, painelBackup(guild, `${icone('ampulheta')} Fazendo o backup... os feedbacks com imagens demoram um pouco mais.`));
		try {
			const r = await tarefa;
			// O primeiro backup já liga o automático (dá para desligar)
			if (primeiro) salvarModulo(guild.id, MODULO, { ...ler(guild.id), automatico: true });
			await mostrar(i, painelBackup(guild, `${icone('sucesso')} Backup feito: ${r.cargos} cargos, ${r.canais} canais e ${r.feedbacks} feedbacks.${primeiro ? ' O backup automático ficou ligado.' : ''}`));
		} catch (e) {
			await mostrar(i, painelBackup(guild, `${icone('aviso')} Não consegui fazer o backup: ${explicarErro(e)}.`));
		}
	} else if (i.customId === ID_BACKUP.auto) {
		const c = ler(guild.id);
		c.automatico = !c.automatico;
		salvarModulo(guild.id, MODULO, c);
		await mostrar(i, painelBackup(guild, c.automatico ? `${icone('sucesso')} Backup automático ligado: um backup novo por dia.` : `${icone('cor_vermelho')} Backup automático desligado.`));
	} else if (i.customId === ID_BACKUP.sozinho) {
		const r = mudarResumo(guild.id, (x) => (x.restaurarSozinho = !x.restaurarSozinho));
		await mostrar(i, painelBackup(guild, r ? (r.restaurarSozinho ? `${icone('sucesso')} Restaurar sozinho ligado.` : `${icone('cor_vermelho')} Restaurar sozinho desligado.`) : undefined));
	} else if (i.customId === ID_BACKUP.restaurar) await mostrar(i, telaRestaurar(guild, i.user.id));
	else if (i.customId === ID_BACKUP.escolher && i.isStringSelectMenu()) {
		const origem = i.values[0];
		const b = backupsParaRestaurar(guild, i.user.id).some((r) => r.guildId === origem) ? lerBackup(origem) : null;
		await mostrar(i, b ? telaConfirmar(guild, b) : telaRestaurar(guild, i.user.id, `${icone('aviso')} Esse backup não está mais disponível.`));
	} else if (i.customId.startsWith(`${ID_BACKUP.confirmar}:`)) await confirmar(i, i.customId.split(':')[2]);
	return true;
}

// ---------- Servidor novo e backup automático ----------

/** Entrei num servidor: se for o servidor novo de um que caiu, restauro sozinho e aviso na DM. */
export async function aoEntrarNoServidor(guild: Guild) {
	const r = await restaurarSozinho(guild);
	if (!r) return;
	const nome = escapeMarkdown(r.aviso.backup.nome);
	const corpo =
		r.aviso.tipo === 'sem_permissao'
			? [
					`## ${icone('restaurar')} Achei o backup de ${nome}`,
					`Entrei em **${escapeMarkdown(guild.name)}**, mas sem a permissão **Administrador** não consigo recriar os cargos e os canais.`,
					`-# Me dê o cargo com Administrador (ou me adicione de novo com essa permissão) e use **/painel → Proteção → Backup → Restaurar**.`,
				]
			: [`## ${icone('sucesso')} Servidor restaurado`, `Recriei **${nome}** em **${escapeMarkdown(guild.name)}**:`, ...relatorioEmTexto(r.aviso.relatorio)];
	for (const id of r.para) {
		const u = await guild.client.users.fetch(id).catch(() => null);
		await u?.send({ ...painel(container([texto(corpo.join('\n'))], r.aviso.tipo === 'pronto' ? 0x57f287 : 0xfee75c)), flags: FLAGS_PAINEL }).catch(() => {});
	}
}

/** Avisa o dono (uma vez por dia) que o backup automático não trocou o backup porque o servidor perdeu muita coisa. */
const avisadosDoSuspeito = new Map<string, number>();
async function avisarBackupSuspeito(guild: Guild, motivo: string) {
	const ultimo = avisadosDoSuspeito.get(guild.id) ?? 0;
	if (Date.now() - ultimo < DIA) return;
	avisadosDoSuspeito.set(guild.id, Date.now());
	const dono = await guild.client.users.fetch(guild.ownerId).catch(() => null);
	const corpo = [
		`## ${icone('aviso')} Backup automático segurado`,
		`Em **${escapeMarkdown(guild.name)}**, ${motivo}.`,
		`-# Se o servidor foi atacado, use **/painel → Proteção → Backup → Restaurar** para recriar o que sumiu. Se a mudança foi de propósito, toque em **Fazer Backup do Servidor**.`,
	];
	await dono?.send({ ...painel(container([texto(corpo.join('\n'))], 0xfee75c)), flags: FLAGS_PAINEL }).catch(() => {});
}

let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let rodando = false;

async function backupsAutomaticos(client: Client<true>) {
	if (rodando) return;
	rodando = true;
	try {
		for (const id of servidoresComModulo(MODULO)) {
			if (!verModulo<ConfigBackup>(id, MODULO)?.automatico) continue;
			const guild = client.guilds.cache.get(id);
			if (!guild?.available) continue;
			const r = resumoDoBackup(id);
			if (r && Date.now() - r.feitoEm < DIA) continue;
			try {
				await fazerBackup(guild, r?.feitoPor ?? guild.ownerId, { automatico: true });
			} catch (e) {
				console.warn(`Backup automático de "${guild.name}" não foi feito: ${explicarErro(e)}.`);
				if (e instanceof BackupSuspeito) await avisarBackupSuspeito(guild, e.message);
			}
		}
	} finally {
		rodando = false;
	}
}

export function iniciarBackups(client: Client<true>) {
	pararBackups();
	primeira = setTimeout(() => void backupsAutomaticos(client), 5 * 60_000);
	relogio = setInterval(() => void backupsAutomaticos(client), 30 * 60_000);
}

export function pararBackups() {
	clearTimeout(primeira);
	clearInterval(relogio);
	primeira = relogio = undefined;
}
