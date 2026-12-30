import { AttachmentBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits, escapeMarkdown, type Guild } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { contarHistorico, lerArquivo, lerHistorico, problemaDoHistorico } from '../historico/arquivo';
import { exportarHistorico } from '../historico/exportar';
import { diagnosticar } from '../registro/conferir';
import { linhasDe } from '../permanentes/banco';
import { tratarMensagens } from '../permanentes/painel';
import { oQueFalta } from '../permanentes/restaurar';
import { ID_PROTECAO } from '../protecao/ids';
import { escreverData } from '../util/tempo';
import { bom, caber, plural, ruim, segundos, voltarPara } from '../util/texto';
import {
	COR_ATENCAO,
	COR_PERIGO,
	FLAGS_PAINEL,
	botao,
	container,
	encurtar,
	linha,
	lista,
	mostrar,
	opcao,
	painel,
	secao,
	separador,
	texto,
	trecho,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { explicarErro } from '../util/validacao';
import { compararEstruturas, compararVersoes, descreverMudanca, type Mudanca } from './comparar';
import { automaticoLigado, estaPausado, lerConfigDoBackup, mudarConfigDoBackup } from './config';
import { MOTIVOS, lerBackup, mudarResumo, resumoDoBackup, temBackup, trocarIds, verVersao, versaoAtual, versoesDe, versoesEstragadas, type BackupDoServidor, type QualBackup, type Versao } from './dados';
import { contarFalhas, falhasEmTexto, lerRelatorios } from './diario';
import { atualizarDoDiscord, fazerBackup, fazendoBackup, perdaDesdeOUltimo, retratar, salvarLogs } from './fazer';
import { idsTrocados, servidoresDoHistorico } from './identidade';
import { ID_BACKUP } from './ids';
import { conferirVersoes, falhaDoBackup, impedimento, mudancasDesde, proximoBackup, recriarOcorrencia, registrarFalha, separarEstragadas } from './monitor';
import { lerOcorrencias, resolverOcorrencia, type Ocorrencia } from './ocorrencias';
import { backupsDeServidoresCaidos, estaRestaurando, mudaOEveryone, restaurarBackup, restaurarSozinho, type RelatorioDaRestauracao } from './restaurar';

/** Proteção → Backup e o /backup: o estado do backup, criar, restaurar, verificar, comparar, o histórico e as opções. */

const HORA = 60 * 60_000;
/** O painel é atualizado no máximo a cada 3 s durante a restauração. */
const INTERVALO_DO_PROGRESSO = 3000;

const quando = (em: number) => `<t:${segundos(em)}:R>`;
/** Lista de linhas que cabe no espaço, com quantas ficaram de fora. */
const emLista = (linhas: string[], max: number) => {
	const cabem = caber(linhas, max);
	return `${cabem.join('\n')}${cabem.length < linhas.length ? `\n-# e mais ${linhas.length - cabem.length}` : ''}`;
};

/** Linha do resumo (Proteção). */
export function resumoDoBackupNoPainel(guildId: string): string {
	const r = resumoDoBackup(guildId);
	if (!r) return 'nenhum backup ainda';
	return `último ${quando(r.feitoEm)}${automaticoLigado(guildId) ? ' · automático ligado' : ''}`;
}

const semCanal = (guild: Guild) => salvarLogs(guild.id).filter((l) => l.ligado && l.canalId && !guild.channels.cache.has(l.canalId));

/** O que está errado agora, em frases curtas. */
export function problemasAgora(guild: Guild): string[] {
	const v = versaoAtual(guild.id);
	const r: string[] = [];
	const falha = falhaDoBackup(guild.id);
	if (falha) r.push(`o último backup automático falhou ${quando(falha.em)}: ${falha.motivo}`);
	const estragadas = versoesEstragadas(guild.id).length;
	if (estragadas) r.push(`${plural(estragadas, 'versão estragada', 'versões estragadas')}`);
	const sumiram = v ? mudancasDesde(guild, v).filter((m) => m.tipo === 'sumiu') : [];
	if (sumiram.length) r.push(`${plural(sumiram.length, 'item sumiu', 'itens sumiram')} desde o último backup: ${sumiram.slice(0, 5).map((m) => trecho(m.nome, 40)).join(', ')}${sumiram.length > 5 ? '...' : ''}`);
	const foraDoAr = oQueFalta(guild).paineis.length;
	if (foraDoAr) r.push(`${plural(foraDoAr, 'painel não está', 'painéis não estão')} no canal: veja em **Mensagens**`);
	const logs = semCanal(guild).length;
	if (logs) r.push(`${plural(logs, 'tipo de registro aponta', 'tipos de registro apontam')} para um canal apagado`);
	const abertas = lerOcorrencias(guild.id).filter((o) => !o.resolvida).length;
	if (abertas) r.push(`${plural(abertas, 'ocorrência espera', 'ocorrências esperam')} por você em **Verificar**`);
	const h = problemaDoHistorico();
	if (h) r.push(`não consigo gravar o histórico: ${h.motivo}`);
	const impede = impedimento(guild);
	if (automaticoLigado(guild.id) && impede) r.push(`não recrio sozinho: ${impede}`);
	return r;
}

export function painelBackup(guild: Guild, aviso?: string): Painel {
	const versoes = versoesDe(guild.id);
	const v = versaoAtual(guild.id);
	const automatico = automaticoLigado(guild.id);
	const fazendo = fazendoBackup(guild.id);
	const ocupado = fazendo || estaRestaurando(guild.id);
	const topo = [`## ${icone('backup')} Backup do servidor`, '-# Guardo os cargos, as categorias, os canais, as permissões, os registros (logs), as configurações e as minhas mensagens permanentes (painéis e anúncios). Se algo sumir, eu recrio.'];
	if (aviso) topo.push(aviso);
	const problemas = problemasAgora(guild);
	const h = contarHistorico(servidoresDoHistorico(guild.id));
	const restauracoes = lerRelatorios(guild.id).slice(0, 3);
	const mudaram = versoes.filter((x) => x.mudancas.length).slice(0, 4);
	const estado = [
		`**Último backup:** ${fazendo ? `${icone('ampulheta')} fazendo agora...` : v ? `${quando(v.em)} · versão ${v.n}, ${MOTIVOS[v.motivo]}${v.conferidoEm > v.em ? ` · conferido ${quando(v.conferidoEm)}` : ''}` : temBackup(guild.id) ? 'nenhum que abra' : 'nenhum ainda'}`,
		`**Próximo:** ${automatico ? quando(proximoBackup(guild.id)) : `${icone('cor_vermelho')} o automático está desligado`}`,
		...(v ? [`**Guardado:** ${plural(v.resumo.categorias, 'categoria', 'categorias')}, ${plural(v.resumo.canais - v.resumo.categorias, 'canal', 'canais')}, ${plural(v.resumo.cargos, 'cargo', 'cargos')}, ${plural(v.resumo.logs, 'tipo de registro', 'tipos de registro')} e ${plural(v.resumo.feedbacks, 'feedback', 'feedbacks')}`] : []),
		`**Integridade:** ${v ? `${icone('cor_verde')} a versão ${v.n} está inteira · ${plural(versoes.length, 'versão guardada', 'versões guardadas')}` : temBackup(guild.id) ? `${icone('cor_vermelho')} nenhuma versão abre` : 'sem backup para conferir'}`,
		`**Histórico:** ${h.total ? `${plural(h.total, 'registro', 'registros')} desde ${escreverData(h.desde!)}` : 'nenhum registro ainda'}`,
	];
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(estado.join('\n')),
		separador(),
		texto(`**Problemas**\n${problemas.length ? emLista(problemas.map((p) => `- ${icone('aviso')} ${p}`), 900) : `${icone('cor_verde')} Nenhum.`}`),
	];
	if (restauracoes.length) itens.push(texto(`**Últimas restaurações**\n${restauracoes.map((r) => `- ${linhaDaRestauracao(r)}`).join('\n')}`));
	if (mudaram.length) itens.push(texto(`**Últimas mudanças**\n${emLista(mudaram.map((x) => `- ${quando(x.em)}: ${x.mudancas[0]}${x.mudancas.length > 1 ? ` (+${x.mudancas.length - 1})` : ''}`), 700)}`));
	return painel(
		container(itens),
		linha(
			botao(ID_BACKUP.fazer, 'Fazer Backup do Servidor', { estilo: ButtonStyle.Success, emoji: icone('backup'), desativado: ocupado }),
			botao(ID_BACKUP.restaurar, 'Restaurar', { emoji: icone('restaurar'), desativado: estaRestaurando(guild.id) }),
			botao(ID_BACKUP.verificar, 'Verificar', { emoji: icone('verificado'), desativado: !v }),
			botao(ID_BACKUP.comparar, 'Comparar', { emoji: icone('repetir'), desativado: !v }),
		),
		linha(botao(ID_BACKUP.mensagens, 'Mensagens', { emoji: icone('chat') }), botao(ID_BACKUP.historico, 'Histórico', { emoji: icone('historico') }), botao(ID_BACKUP.configurar, 'Configurar', { emoji: icone('configuracoes') }), voltarPara(ID_PROTECAO.inicio)),
	);
}

const linhaDaRestauracao = (r: ReturnType<typeof lerRelatorios>[number]) =>
	`${quando(r.em)}: ${plural(r.canais, 'canal', 'canais')} e ${plural(r.cargos, 'cargo', 'cargos')} ${r.sozinho ? 'recriados sozinho' : `por ${r.por ? `<@${r.por}>` : 'mim'}`}${r.terminou ? (r.problemas?.length ? ` · ${icone('aviso')} ${plural(r.problemas.length, 'coisa ficou diferente', 'coisas ficaram diferentes')}` : '') : ` · ${icone('aviso')} parou no meio`}`;

export function telaConfigurar(guild: Guild, aviso?: string): Painel {
	const c = lerConfigDoBackup(guild.id);
	const r = resumoDoBackup(guild.id);
	const sozinho = r?.restaurarSozinho ?? true;
	const pausado = estaPausado(c);
	const chave = (id: string, ligado: boolean, desativado = false) =>
		ligado ? botao(id, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('pausar'), desativado }) : botao(id, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('play'), desativado });
	const cor = (ligado: boolean) => (ligado ? `${icone('cor_verde')} Ligado` : `${icone('cor_vermelho')} Desligado`);
	return painel(
		container([
			texto([`## ${icone('configuracoes')} Opções do backup`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			secao(`**Backup automático**\n-# ${cor(c.automatico)}: um por hora, e logo depois de uma mudança nos canais ou nos cargos. Também é ele que acompanha o servidor.`, chave(ID_BACKUP.auto, c.automatico)),
			secao(`**Recriar sozinho o que sumir**\n-# ${cor(c.recuperar)}: um canal ou categoria apagado volta em segundos. Se foi de propósito, apague de novo: aí eu não recrio.`, chave(ID_BACKUP.recuperar, c.recuperar, !c.automatico)),
			secao(
				`**Pausa para arrumar o servidor**\n-# ${pausado ? `${icone('pausar')} Não recrio nada até <t:${segundos(c.pausadoAte!)}:t>.` : 'Vai apagar vários canais? Pause por 1 hora antes.'}`,
				botao(ID_BACKUP.pausar, pausado ? 'Tirar a pausa' : 'Pausar 1 hora', { emoji: icone(pausado ? 'play' : 'pausar'), desativado: !c.automatico || !c.recuperar }),
			),
			secao(
				`**Restaurar num servidor novo**\n-# ${cor(sozinho)}: se este servidor cair e o dono (ou quem fez o backup, ou um administrador) me adicionar num servidor novo, com a permissão **Administrador**, eu recrio tudo lá sozinho.`,
				chave(ID_BACKUP.sozinho, sozinho, !r),
			),
		]),
		linha(voltarPara(ID_BACKUP.inicio)),
	);
}

// ---------- Restaurar ----------

const chaveDaEscolha = (guildId: string, qual: QualBackup) => (qual === 'atual' ? guildId : `${guildId}:${qual}`);
function lerEscolha(chave: string): { guildId: string; qual: QualBackup } {
	const [guildId, qual] = chave.split(':');
	return { guildId, qual: qual === 'anterior' ? qual : /^\d{1,6}$/.test(qual ?? '') ? Number(qual) : 'atual' };
}

/** Um backup na lista de restaurar. */
interface Escolha {
	guildId: string;
	qual: QualBackup;
	v: Versao;
}
/** Os backups que dá para restaurar aqui: as versões deste servidor e a última (e a anterior) de cada servidor que caiu, de quem pode. */
function backupsParaRestaurar(guild: Guild, userId: string): Escolha[] {
	const duas = (guildId: string, versoes: Versao[]): Escolha[] => versoes.slice(0, 2).map((v, k) => ({ guildId, qual: k ? 'anterior' : 'atual', v }));
	const caidos = backupsDeServidoresCaidos(guild, [userId, guild.ownerId]).flatMap((r) => duas(r.guildId, versoesDe(r.guildId).filter((v) => v.motivo !== 'antes')));
	const daqui = versoesDe(guild.id);
	const principais = daqui.filter((v) => v.motivo !== 'antes');
	const usadas = new Set(principais.slice(0, 2).map((v) => v.n));
	return [...duas(guild.id, principais), ...caidos.slice(0, 13), ...daqui.filter((v) => !usadas.has(v.n)).map((v): Escolha => ({ guildId: guild.id, qual: v.n, v }))].slice(0, 25);
}

/** O backup escolhido, se essa pessoa puder restaurar ele aqui. */
function abrirEscolha(guild: Guild, userId: string, chave: string): { b: BackupDoServidor; qual: QualBackup } | null {
	const { guildId, qual } = lerEscolha(chave);
	if (guildId !== guild.id && !backupsDeServidoresCaidos(guild, [userId, guild.ownerId]).some((r) => r.guildId === guildId)) return null;
	const b = lerBackup(guildId, qual);
	return b && { b, qual };
}

export function telaRestaurar(guild: Guild, userId: string, aviso?: string): Painel {
	const backups = backupsParaRestaurar(guild, userId);
	const topo = [`## ${icone('restaurar')} Restaurar backup`, '-# Escolha a versão. Antes de começar, eu mostro tudo o que vou fazer.'];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (!backups.length) itens.push(texto(`${icone('info')} Nenhum backup para restaurar aqui. Faça um em **Fazer Backup do Servidor**.`));
	const rows = backups.length
		? [
				linha(
					lista(
						ID_BACKUP.escolher,
						...backups.map(({ guildId, qual, v }) => {
							const daqui = guildId === guild.id;
							const nome = daqui ? `Versão ${v.n}${qual === 'atual' ? ' (a última)' : ''}` : `${trecho(v.resumo.nome, 60)} (servidor que caiu)${qual === 'anterior' ? ' · anterior' : ''}`;
							return opcao(chaveDaEscolha(guildId, qual), nome, {
								emoji: icone(!daqui ? 'restaurar' : qual === 'atual' ? 'backup' : 'historico'),
								descricao: `${escreverData(v.em, 'dataEHora')} · ${MOTIVOS[v.motivo]} · ${v.resumo.canais} canais · ${v.resumo.cargos} cargos`,
							});
						}),
					).setPlaceholder('Selecione a versão'),
				),
			]
		: [];
	return painel(container(itens), ...rows, linha(voltarPara(ID_BACKUP.inicio)));
}

/** O servidor encolheu desde o último backup: antes de trocar o backup bom por um incompleto, pergunto. */
function telaPerda(p: NonNullable<ReturnType<typeof perdaDesdeOUltimo>>): Painel {
	return painel(
		container(
			[
				texto(
					[
						`## ${icone('aviso')} O servidor está bem menor que no último backup`,
						`**Antes** (<t:${segundos(p.antes.feitoEm)}:R>): ${p.antes.canais} canais e ${p.antes.cargos} cargos`,
						`**Agora:** ${p.canais} canais e ${p.cargos} cargos`,
						'',
						'Se o servidor foi atacado, **restaure** o backup em vez de fazer outro. Se a mudança foi de propósito, pode fazer o novo.',
						'-# O backup de antes continua guardado: ele aparece em **Restaurar**.',
					].join('\n'),
				),
				linha(
					botao(ID_BACKUP.restaurar, 'Restaurar', { estilo: ButtonStyle.Primary, emoji: icone('restaurar') }),
					botao(ID_BACKUP.fazerSim, 'Fazer o backup mesmo assim', { estilo: ButtonStyle.Danger, emoji: icone('backup') }),
					botao(ID_BACKUP.inicio, 'Voltar', { emoji: icone('voltar') }),
				),
			],
			COR_PERIGO,
		),
	);
}

/** O que está diferente entre o backup e o servidor agora (só no mesmo servidor). */
const diferencasDaqui = (guild: Guild, b: BackupDoServidor): Mudanca[] => (b.guildId === guild.id ? compararEstruturas(trocarIds(b, idsTrocados(guild.id)), retratar(guild)) : []);

/** Quantos painéis e anúncios faltam aqui (num servidor novo, todos os de lá). */
function mensagensQueVoltam(guild: Guild, b: BackupDoServidor): { paineis: number; anuncios: number; apagados: number } {
	if (b.guildId === guild.id) {
		const { paineis, perdidos, apagados } = oQueFalta(guild);
		return { paineis: paineis.length, anuncios: perdidos.length, apagados: apagados.length };
	}
	const deLa = linhasDe(b.guildId);
	const anuncios = deLa.filter((l) => l.tipo === 'anuncio');
	const apagados = anuncios.filter((l) => l.situacao === 'apagada').length;
	return { paineis: deLa.length - anuncios.length, anuncios: anuncios.length - apagados, apagados };
}

/** O que a restauração vai fazer aqui (no mesmo servidor, só o que falta). */
function previa(guild: Guild, b: BackupDoServidor) {
	const mesmo = b.guildId === guild.id;
	const trocados = idsTrocados(guild.id);
	const sumiram = diferencasDaqui(guild, b).filter((m) => m.tipo === 'sumiu');
	return {
		mesmo,
		cargos: mesmo ? sumiram.filter((m) => m.o === 'cargo').length : b.cargos.length,
		canais: mesmo ? sumiram.filter((m) => m.o !== 'cargo').length : b.canais.length,
		feedbacks: mesmo ? b.feedbacks.filter((f) => !guild.channels.cache.has(trocados.get(f.canalId) ?? f.canalId)).length : b.feedbacks.length,
		...mensagensQueVoltam(guild, b),
		nomes: sumiram.map((m) => `${m.o === 'cargo' ? '@' : m.o === 'canal' ? '#' : ''}${trecho(m.nome, 40)}`),
	};
}

const SEM_ADMIN = 'Preciso da permissão **Administrador** para restaurar (para criar os cargos e dar as permissões de cada canal).';
const semAdministrador = (guild: Guild) => !guild.members.me?.permissions.has(PermissionFlagsBits.Administrator);

export function telaConfirmar(guild: Guild, b: BackupDoServidor, qual: QualBackup): Painel {
	const p = previa(guild, b);
	const semAdmin = semAdministrador(guild);
	const mudaram = diferencasDaqui(guild, b).filter((m) => m.tipo === 'mudou' && m.o !== 'log').length;
	const vai = [
		`${icone('cargo')} **${plural(p.cargos, 'cargo', 'cargos')}** e **${plural(p.canais, 'canal', 'canais')}**, com as permissões e a posição${p.nomes.length ? `\n-# ${p.nomes.slice(0, 12).join(', ')}${p.nomes.length > 12 ? ` e mais ${p.nomes.length - 12}` : ''}` : ''}`,
		`${icone('configuracoes')} As minhas configurações e os registros (logs), com os canais e cargos novos`,
		`${icone('chat')} **${plural(p.paineis, 'painel', 'painéis')}** e **${plural(p.anuncios, 'anúncio', 'anúncios')}** que não estão nos canais, com os botões funcionando${p.apagados ? `\n-# ${plural(p.apagados, 'anúncio apagado', 'anúncios apagados')} à mão ${p.apagados === 1 ? 'fica' : 'ficam'} de fora, a não ser que você toque em **Restaurar com os apagados**` : ''}`,
		`${icone('webhook')} **${p.feedbacks}** ${p.feedbacks === 1 ? 'feedback' : 'feedbacks'} reenviados por webhook, com o nome e a foto de cada cliente`,
	];
	if (!p.mesmo) vai.push(`${icone('editar')} O nome, o ícone e as configurações gerais do servidor viram os de lá`);
	const rodape = p.mesmo
		? `-# Só crio o que falta aqui: nada que existe é apagado, e os dados do bot (tickets, pedidos, pontos, histórico) continuam os de agora.${mudaOEveryone(guild, b) ? ' A única coisa que muda é o **@everyone**, que volta às permissões do backup.' : ''}`
		: `-# Nada daqui é apagado, menos os canais que o Discord cria sozinho num servidor novo ("geral").`;
	const itens: ItemDoContainer[] = [
		texto([`## ${icone('restaurar')} Restaurar ${p.mesmo ? 'este servidor' : `"${escapeMarkdown(b.servidor.nome)}"`}?`, `-# ${b.n ? `Versão ${b.n}, de` : 'Backup de'} <t:${segundos(b.feitoEm)}:f>`].join('\n')),
		separador(),
		texto(`${icone('seta')} Vou criar aqui:\n${vai.join('\n')}`),
		texto(rodape),
	];
	if (semAdmin) itens.push(texto(`${icone('aviso')} ${SEM_ADMIN}`));
	const chave = chaveDaEscolha(b.guildId, qual);
	return painel(
		container(itens),
		linha(
			botao(`${ID_BACKUP.confirmar}:${chave}`, 'Restaurar agora', { estilo: ButtonStyle.Danger, emoji: icone('restaurar'), desativado: semAdmin }),
			...(p.apagados ? [botao(`${ID_BACKUP.confirmarMsg}:${chave}`, `Restaurar com os apagados (${p.apagados})`, { emoji: icone('anuncio'), desativado: semAdmin })] : []),
			...(p.mesmo ? [botao(`${ID_BACKUP.tudo}:${chave}`, `Voltar também o que mudou${mudaram ? ` (${mudaram})` : ''}`, { emoji: icone('historico'), desativado: semAdmin })] : []),
			voltarPara(ID_BACKUP.restaurar),
		),
	);
}

/** Voltar também o que mudou troca coisas que existem: mostro uma por uma e peço outra confirmação. */
function telaTudo(guild: Guild, b: BackupDoServidor, qual: QualBackup): Painel {
	const mudaram = diferencasDaqui(guild, b).filter((m) => m.tipo === 'mudou' && m.o !== 'log');
	const chave = chaveDaEscolha(b.guildId, qual);
	return painel(
		container(
			[
				texto(`## ${icone('aviso')} Trocar o que existe pelo que está no backup?\n-# ${b.n ? `Versão ${b.n}, de` : 'Backup de'} <t:${segundos(b.feitoEm)}:f>`),
				texto(mudaram.length ? `**Vai voltar a ser como era:**\n${emLista(mudaram.map((m) => `- ${descreverMudanca(m)}`), 2200)}` : `${icone('info')} Os canais e os cargos que existem estão iguais aos do backup.`),
				texto(`As opções dos painéis do bot também voltam às dessa versão.\n-# Os tickets, os pedidos, os pontos e o histórico não mudam. O que foi criado depois fica. Antes de começar eu guardo como está agora: dá para voltar atrás em **Restaurar**.`),
				linha(botao(`${ID_BACKUP.tudoSim}:${chave}`, 'Sim, voltar tudo', { estilo: ButtonStyle.Danger, emoji: icone('historico'), desativado: semAdministrador(guild) }), voltarPara(ID_BACKUP.restaurar, 'Não, voltar')),
			],
			COR_PERIGO,
		),
	);
}

const telaProgresso = (etapa: string) =>
	painel(container([texto(`## ${icone('ampulheta')} Restaurando o backup...\n-# ${etapa}\n-# Pode levar alguns minutos. Não precisa esperar aqui: eu aviso na DM quando terminar.`)]));

/** Os números, a situação e o que falhou, na mesma ordem em qualquer lugar: aqui, na DM e no servidor novo. */
export function blocosDoRelatorio(r: RelatorioDaRestauracao, onde = ''): ItemDoContainer[] {
	const falhas = contarFalhas(r);
	const numeros: [NomeIcone, string, number][] = [
		['container', 'Categorias restauradas', r.categorias],
		['canal', 'Canais restaurados', r.canais - r.categorias],
		['chat', 'Mensagens restauradas', r.mensagens],
		['painel', 'Painéis reconstruídos', r.paineis],
		['ligar', 'Componentes reativados', r.componentes],
		['aviso', 'Falhas encontradas', falhas],
	];
	const quais = falhasEmTexto(r.falhas, 8);
	return [
		texto(`## ${icone('restaurar')} ${falhas ? 'BACKUP RESTAURADO, COM FALHAS' : 'BACKUP RESTAURADO COM SUCESSO'}${onde ? `\n-# ${onde}` : ''}`),
		separador(),
		texto(numeros.map(([i, nome, n]) => `${icone(i)} ${nome}: **${n}**`).join('\n')),
		separador(),
		texto(`${icone(falhas ? 'cor_amarelo' : 'cor_verde')} **Status:** Restauração concluída${falhas ? ', com falhas' : ''}.`),
		...(quais ? [texto(`**Mensagens que falharam**\n${emLista(quais.split('\n').map((l) => `- ${l}`), 1300)}`)] : []),
		texto(caber(detalhesDoRelatorio(r), 1700).join('\n')),
	];
}

function detalhesDoRelatorio(r: RelatorioDaRestauracao): string[] {
	const linhas = [`${icone('cargo')} **${r.cargos}** ${r.cargos === 1 ? 'cargo criado' : 'cargos criados'}, com as permissões`, `${icone('configuracoes')} ${r.config ? 'Configurações postas com os canais e cargos novos' : 'Configurações: não mexi'}`];
	if (r.lojaDePontos) linhas.push(`${icone('moedas')} A **Loja de Pontos** veio junto, com as recompensas e os resgates`);
	if (r.adotados) linhas.push(`${icone('info')} **${r.adotados}** ${r.adotados === 1 ? 'já tinha sido criado' : 'já tinham sido criados'} de novo: usei, sem duplicar`);
	if (r.reposicionados) linhas.push(`${icone('repetir')} **${r.reposicionados}** ${r.reposicionados === 1 ? 'canal voltou' : 'canais voltaram'} para o lugar de antes`);
	if (r.alterados) linhas.push(`${icone('historico')} **${r.alterados}** ${r.alterados === 1 ? 'coisa voltou' : 'coisas voltaram'} a ser como no backup`);
	if (r.logs) linhas.push(`${icone('logs')} **${r.logs}** ${r.logs === 1 ? 'tipo de registro religado' : 'tipos de registro religados'}`);
	if (r.webhooks.length) linhas.push(`${icone('webhook')} Webhooks criados de novo, com endereço novo (troque onde você usa): ${r.webhooks.map((w) => trecho(w, 80)).slice(0, 6).join(', ')}`);
	if (r.feedbacks) linhas.push(`${icone('feedback')} **${r.feedbacks}** ${r.feedbacks === 1 ? 'feedback reenviado' : 'feedbacks reenviados'}`);
	if (r.problemas) linhas.push(r.problemas.length ? `${icone('aviso')} Conferi, e ainda está diferente:\n${r.problemas.slice(0, 6).map((p) => `- ${trecho(p, 160)}`).join('\n')}${r.problemas.length > 6 ? `\n-# e mais ${r.problemas.length - 6}` : ''}` : `${icone('verificado')} Conferi os canais e os cargos: iguais ao backup`);
	if (r.avisos.length) linhas.push(`-# ${icone('aviso')} Não deu certo: ${r.avisos.slice(0, 6).map((a) => encurtar(a, 200)).join(' · ')}${r.avisos.length > 6 ? ` (+${r.avisos.length - 6})` : ''}`);
	return linhas;
}

const corDoRelatorio = (r: RelatorioDaRestauracao) => (contarFalhas(r) ? COR_ATENCAO : 0x57f287);
const telaRelatorio = (r: RelatorioDaRestauracao) => painel(container(blocosDoRelatorio(r), corDoRelatorio(r)), linha(voltarPara(ID_BACKUP.inicio)));

/** Mostra o andamento, restaura e conta como ficou (também na DM: pode demorar mais que o Discord deixa eu responder). */
async function restaurarMostrando(i: Interacao, fazer: (progresso: (etapa: string) => void) => Promise<RelatorioDaRestauracao | null>) {
	const guild = i.guild;
	if (estaRestaurando(guild.id)) return mostrar(i, painelBackup(guild, `${icone('ampulheta')} Já estou restaurando um backup aqui.`));
	await mostrar(i, telaProgresso('Começando...'));
	let ultima = 0;
	const progresso = (etapa: string) => {
		const agora = Date.now();
		if (agora - ultima < INTERVALO_DO_PROGRESSO) return;
		ultima = agora;
		void i.editReply({ ...telaProgresso(etapa), flags: FLAGS_PAINEL }).catch(() => {});
	};
	try {
		const r = await fazer(progresso);
		if (!r) return void (await mostrar(i, painelBackup(guild, ruim('essa versão do backup não está mais guardada'))));
		await i.editReply({ ...telaRelatorio(r), flags: FLAGS_PAINEL }).catch(() => {});
		await i.user.send({ ...painel(container(blocosDoRelatorio(r, `Em ${escapeMarkdown(guild.name)}`), corDoRelatorio(r))), flags: FLAGS_PAINEL }).catch(() => {});
	} catch (e) {
		await i.editReply({ ...painelBackup(guild, `${icone('aviso')} A restauração parou: ${explicarErro(e)}.`), flags: FLAGS_PAINEL }).catch(() => {});
	}
}

async function confirmar(i: Interacao, chave: string, { alterados = false, anunciosApagados = false }) {
	if (!i.isButton()) return;
	const guild = i.guild;
	const escolha = abrirEscolha(guild, i.user.id, chave);
	if (!escolha) return mostrar(i, telaRestaurar(guild, i.user.id, `${icone('aviso')} Esse backup não está mais disponível para você.`));
	const { b, qual } = escolha;
	if (semAdministrador(guild)) return mostrar(i, telaConfirmar(guild, b, qual));
	const mesmo = b.guildId === guild.id;
	console.log(`♻️ ${i.user.tag} pediu para restaurar o backup de "${b.servidor.nome}" em "${guild.name}".`);
	if (!mesmo && !estaRestaurando(guild.id)) mudarResumo(b.guildId, (r) => (r.restaurado = { para: guild.id, em: Date.now() }));
	await restaurarMostrando(i, (progresso) => restaurarBackup(guild, b, { feedbacks: true, config: true, servidor: !mesmo, limparPadrao: !mesmo, manter: i.channelId, ...(mesmo && alterados ? { alterados: true } : {}), ...(anunciosApagados ? { anunciosApagados: true } : {}) }, progresso));
}

// ---------- Verificar, comparar e histórico ----------

/** Confere as versões, o servidor, os registros e os módulos. Não muda nada. */
export async function telaVerificar(guild: Guild): Promise<Painel> {
	await atualizarDoDiscord(guild);
	let { certas, erradas } = conferirVersoes(guild.id);
	const tinha = erradas.length;
	if (tinha && !estaRestaurando(guild.id)) {
		// Um backup novo grava de novo as partes que ainda valem; o que continuar sem abrir sai do caminho
		await fazerBackup(guild, guild.ownerId, { automatico: true }).catch(() => null);
		({ certas, erradas } = conferirVersoes(guild.id));
		if (certas) separarEstragadas(guild);
	}
	const v = versaoAtual(guild.id);
	const mudancas = v ? mudancasDesde(guild, v) : [];
	const sumiram = mudancas.filter((m) => m.tipo === 'sumiu');
	const logs = semCanal(guild);
	const modulos = diagnosticar(guild).flatMap((d) => d.problemas.filter((p) => / apagad[oa]/.test(p.motivo)).map((p) => `${d.modulo.nome}${p.onde ? `, ${p.onde}` : ''}: ${p.motivo}`));
	const abertas = lerOcorrencias(guild.id).filter((o) => !o.resolvida).slice(0, 4);
	const parte = (certo: boolean, titulo: string, linhas: string[], max = 700) => texto(`${icone(certo ? 'cor_verde' : 'cor_vermelho')} **${titulo}**${linhas.length ? `\n${emLista(linhas.map((l) => `- ${l}`), max)}` : ''}`);
	return painel(
		container([
			texto(`## ${icone('verificado')} Verificação do backup`),
			separador(),
			parte(!erradas.length && !!v, v ? `${plural(certas, 'versão abre', 'versões abrem')} e o conteúdo confere${tinha ? `; ${plural(tinha, 'estava estragada', 'estavam estragadas')}, e cuidei disso` : ''}` : 'Nenhum backup que abra', erradas.map((e) => `versão ${e.n}: ${e.motivo}`)),
			parte(!sumiram.length, sumiram.length ? `${plural(sumiram.length, 'item sumiu', 'itens sumiram')} desde o último backup` : 'Nada sumiu desde o último backup', sumiram.map(descreverMudanca)),
			parte(!logs.length, logs.length ? 'Registros (logs) que apontam para um canal apagado' : 'Todos os registros (logs) ligados têm canal que existe', logs.map((l) => l.nome)),
			parte(!modulos.length, modulos.length ? 'Tickets e outros módulos com algo apagado' : 'Tickets e outros módulos: os canais e cargos escolhidos existem', modulos),
			...(abertas.length ? [separador(), ...abertas.map((o) => secao(`**${o.tipo === 'sumiu' ? 'Sumiu e não voltou' : 'Mudou'}** ${quando(o.em)}\n-# ${trecho(o.linhas.join(' · '), 250)}`, botao(`${ID_BACKUP.desfazer}:${o.id}`, 'Resolver', { emoji: icone('olho') })))] : []),
		]),
		linha(...(sumiram.length && v ? [botao(`${ID_BACKUP.confirmar}:${chaveDaEscolha(guild.id, v.n)}`, 'Recriar o que falta', { estilo: ButtonStyle.Success, emoji: icone('restaurar'), desativado: semAdministrador(guild) })] : []), botao(ID_BACKUP.verificar, 'Verificar de novo', { emoji: icone('repetir') }), voltarPara(ID_BACKUP.inicio)),
	);
}

/** O que mudou entre duas versões, ou de uma versão até agora. */
export function telaComparar(guild: Guild, de: number | null, com: number | null = null): Painel {
	const versoes = versoesDe(guild.id).filter((v) => v.motivo !== 'antes');
	const a = de === null ? versoes[0] : verVersao(guild.id, de);
	const b = com === null ? null : verVersao(guild.id, com);
	const escolher = versoes.length ? [linha(lista(`${ID_BACKUP.comparar}:de`, ...versoes.slice(0, 25).map((v) => opcao(String(v.n), `Versão ${v.n}`, { emoji: icone('historico'), descricao: `${escreverData(v.em, 'dataEHora')} · ${MOTIVOS[v.motivo]} · ${plural(v.mudancas.length, 'mudança', 'mudanças')}`, padrao: v.n === a?.n }))).setPlaceholder('Comparar outra versão com agora'))] : [];
	const montar = (corpo: string) => painel(container([texto(`## ${icone('repetir')} Comparar backups`), separador(), texto(corpo)]), ...escolher, linha(voltarPara(ID_BACKUP.inicio)));
	if (!a || (com !== null && !b)) return montar(ruim(versoes.length ? 'essa versão não existe mais. Escolha uma da lista' : 'ainda não há backup para comparar'));
	let mudancas: Mudanca[];
	if (b) {
		const trocados = idsTrocados(guild.id);
		const [x, y] = [lerBackup(guild.id, a.n), lerBackup(guild.id, b.n)];
		if (!x || !y) return montar(ruim('uma dessas versões está estragada'));
		mudancas = compararVersoes(trocarIds(x, trocados), trocarIds(y, trocados));
	} else mudancas = mudancasDesde(guild, a, { config: true });
	const titulo = `**Versão ${a.n}** (<t:${segundos(a.em)}:f>) ${icone('seta')} ${b ? `**versão ${b.n}** (<t:${segundos(b.em)}:f>)` : '**agora**'}`;
	return montar(`${titulo}\n${mudancas.length ? emLista(mudancas.map((m) => `- ${descreverMudanca(m)}`), 3000) : bom('Está tudo igual.')}`);
}

export function telaHistorico(guild: Guild): Painel {
	const versoes = versoesDe(guild.id);
	const restauracoes = lerRelatorios(guild.id);
	const ocorrencias = lerOcorrencias(guild.id);
	const h = contarHistorico(servidoresDoHistorico(guild.id));
	const conversas = lerHistorico(servidoresDoHistorico(guild.id), { comArquivo: true, limite: 25 });
	return painel(
		container([
			texto(`## ${icone('historico')} Histórico do backup`),
			separador(),
			texto(`**Versões guardadas (${versoes.length})**\n${versoes.length ? emLista(versoes.slice(0, 12).map((v) => `- **${v.n}** ${quando(v.em)}, ${MOTIVOS[v.motivo]} · ${v.resumo.canais} canais, ${v.resumo.cargos} cargos${v.mudancas.length ? ` · ${plural(v.mudancas.length, 'mudança', 'mudanças')}` : ''}`), 1100) : 'Nenhuma ainda.'}`),
			texto(`**Restaurações (${restauracoes.length})**\n${restauracoes.length ? emLista(restauracoes.slice(0, 6).map((r) => `- ${linhaDaRestauracao(r)}`), 800) : 'Nenhuma ainda.'}`),
			texto(`**O que aconteceu no servidor**\n${ocorrencias.length ? emLista(ocorrencias.slice(0, 6).map((o) => `- ${quando(o.em)}: ${trecho(o.linhas.join(' · '), 140)}${o.quem.length ? `, por ${o.quem.map((id) => `<@${id}>`).join(', ')}` : ''}`), 900) : 'Nada de diferente ainda.'}`),
			separador(),
			texto(`**Registros guardados (${h.total.toLocaleString('pt-BR')})**\n-# ${h.total ? `Desde ${escreverData(h.desde!)}. ` : ''}Tudo o que os canais de logs mostram também fica aqui, fora do Discord, e nenhuma restauração apaga. O arquivo traz os mais recentes.`),
		]),
		...(conversas.length ? [linha(lista(ID_BACKUP.arquivo, ...conversas.map((c) => opcao(c.arquivo!, trecho(c.arquivo!.replace(/^\d+-|\.html$/g, ''), 90), { emoji: icone('ticket'), descricao: escreverData(c.em, 'dataEHora') }))).setPlaceholder('Abrir a conversa de um ticket fechado'))] : []),
		linha(botao(ID_BACKUP.baixar, 'Baixar os registros', { emoji: icone('enviar'), desativado: !h.total }), voltarPara(ID_BACKUP.inicio)),
	);
}

async function baixar(i: Interacao) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const h = exportarHistorico(servidoresDoHistorico(i.guildId));
	if (!h) return void (await i.editReply({ content: 'Ainda não há registros guardados.' }));
	await i.editReply({ content: `${icone('historico')} ${plural(h.quantos, 'registro', 'registros')}, do mais antigo para o mais novo.`, files: [new AttachmentBuilder(h.arquivo, { name: `registros-${escreverData(Date.now()).replace(/\D+/g, '-')}.txt` })], allowedMentions: { parse: [] } });
}

async function abrirConversa(i: Interacao, nome: string) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const conteudo = servidoresDoHistorico(i.guildId).map((id) => lerArquivo(id, nome)).find((x) => x);
	if (!conteudo) return void (await i.editReply({ content: 'Não consegui abrir essa conversa: o arquivo não está mais aqui, ou a chave que o protege mudou.' }));
	await i.editReply({ content: `${icone('ticket')} A conversa do ticket. Baixe e abra no navegador.`, files: [new AttachmentBuilder(conteudo, { name: nome })], allowedMentions: { parse: [] } });
}

// ---------- Os botões dos avisos ----------

/** O aviso fica num canal da equipe: a resposta é só de quem tocou. */
async function abrirSoParaMim(i: Interacao) {
	if (!i.message?.flags.has(MessageFlags.Ephemeral)) await i.deferReply({ flags: MessageFlags.Ephemeral });
}

function telaDesfazer(guild: Guild, o: Ocorrencia): Painel {
	const sumiu = o.tipo === 'sumiu';
	return painel(
		container(
			[
				texto([`## ${icone('restaurar')} ${sumiu ? 'Recriar o que sumiu?' : 'Desfazer estas mudanças?'}`, `-# De ${quando(o.em)}${o.quem.length ? `, por ${o.quem.map((id) => `<@${id}>`).join(', ')}` : ''}. ${sumiu ? 'Volta' : 'Voltam a ser'} como na versão ${o.versao}.`, emLista(o.linhas.map((l) => `- ${l}`), 2500), '-# Só estes canais e cargos são mexidos, e antes eu guardo como estão agora.'].join('\n')),
				linha(
					botao(`${sumiu ? ID_BACKUP.recriar : ID_BACKUP.desfazerSim}:${o.id}`, sumiu ? 'Recriar' : 'Sim, desfazer', { estilo: ButtonStyle.Danger, emoji: icone('restaurar'), desativado: semAdministrador(guild) || !verVersao(guild.id, o.versao) }),
					botao(`${ID_BACKUP.desfazer}:${o.id}:manter`, 'Deixar como está', { emoji: icone('check') }),
				),
			],
			COR_PERIGO,
		),
	);
}

async function tratarOcorrencia(i: Interacao, acao: string, id: string, extra?: string) {
	const guild = i.guild;
	await abrirSoParaMim(i);
	const o = lerOcorrencias(guild.id).find((x) => x.id === id);
	if (!o) return mostrar(i, painelBackup(guild, ruim('esse aviso é antigo, e não tenho mais os dados dele. Use Restaurar')));
	if (extra === 'manter') {
		resolverOcorrencia(guild.id, id);
		return mostrar(i, painelBackup(guild, bom('Certo, deixei como está.')));
	}
	if (acao === ID_BACKUP.desfazer) return mostrar(i, telaDesfazer(guild, o));
	if (semAdministrador(guild)) return mostrar(i, painelBackup(guild, `${icone('aviso')} ${SEM_ADMIN}`));
	if (acao === ID_BACKUP.recriar) return restaurarMostrando(i, () => recriarOcorrencia(guild, o));
	return restaurarMostrando(i, async (progresso) => {
		const b = lerBackup(guild.id, o.versao);
		if (!b) return null;
		const r = await restaurarBackup(guild, b, { so: o.ids, alterados: true, feedbacks: false, config: true, servidor: false, limparPadrao: false }, progresso);
		resolverOcorrencia(guild.id, o.id);
		return r;
	});
}

// ---------- Fazer ----------

/** Faz o backup à mão e conta o que guardou; uma falha fica registrada antes de ser lançada. O primeiro já liga o automático (dá para desligar). */
export async function backupAMao(guild: Guild, userId: string): Promise<string> {
	const primeiro = !resumoDoBackup(guild.id);
	try {
		const { n, resumo: r } = await fazerBackup(guild, userId);
		if (primeiro) mudarConfigDoBackup(guild.id, (c) => (c.automatico = true));
		return `Backup feito e conferido (versão ${n}): ${r.cargos} cargos, ${r.canais} canais e ${r.feedbacks} feedbacks.${primeiro ? ' O backup automático ficou ligado.' : ''}`;
	} catch (e) {
		registrarFalha(guild, userId, e);
		throw e;
	}
}
export const fazerAMao = (guild: Guild, userId: string): Promise<string> => backupAMao(guild, userId).then(bom, (e: unknown) => `${icone('aviso')} Não consegui fazer o backup: ${explicarErro(e)}.`);
/** O que impede de fazer agora: já estou no meio de algo, ou o servidor encolheu (aí pergunto antes). */
export function antesDeFazer(guild: Guild, mesmoAssim = false): Painel | null {
	if (fazendoBackup(guild.id) || estaRestaurando(guild.id)) return painelBackup(guild, `${icone('ampulheta')} Espere terminar o que está acontecendo agora.`);
	const perda = mesmoAssim ? null : perdaDesdeOUltimo(guild);
	return perda && telaPerda(perda);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('bkp:')) return false;
	const guild = i.guild;
	const partes = i.customId.split(':');
	const id = partes.slice(0, 2).join(':');
	const resto = partes.slice(2).join(':');
	if (id === ID_BACKUP.inicio) await mostrar(i, painelBackup(guild));
	else if (id === ID_BACKUP.fazer || id === ID_BACKUP.fazerSim) {
		const antes = antesDeFazer(guild, id === ID_BACKUP.fazerSim);
		if (antes) {
			await mostrar(i, antes);
			return true;
		}
		const feito = fazerAMao(guild, i.user.id);
		await mostrar(i, painelBackup(guild, `${icone('ampulheta')} Fazendo o backup... os feedbacks com imagens demoram um pouco mais.`));
		await mostrar(i, painelBackup(guild, await feito));
	} else if (id === ID_BACKUP.configurar) await mostrar(i, telaConfigurar(guild));
	else if (id === ID_BACKUP.auto) {
		mudarConfigDoBackup(guild.id, (c) => (c.automatico = !c.automatico));
		await mostrar(i, telaConfigurar(guild, automaticoLigado(guild.id) ? bom('Backup automático ligado: um por hora, e depois de cada mudança.') : `${icone('cor_vermelho')} Backup automático desligado. Também parei de acompanhar o servidor.`));
	} else if (id === ID_BACKUP.recuperar) {
		mudarConfigDoBackup(guild.id, (c) => (c.recuperar = !c.recuperar));
		await mostrar(i, telaConfigurar(guild, lerConfigDoBackup(guild.id).recuperar ? bom('Recrio sozinho o que sumir.') : `${icone('cor_vermelho')} Não recrio mais sozinho: só aviso, com um botão para recriar.`));
	} else if (id === ID_BACKUP.pausar) {
		mudarConfigDoBackup(guild.id, (c) => (c.pausadoAte = estaPausado(c) ? null : Date.now() + HORA));
		await mostrar(i, telaConfigurar(guild));
	} else if (id === ID_BACKUP.sozinho) {
		const r = mudarResumo(guild.id, (x) => (x.restaurarSozinho = !x.restaurarSozinho));
		await mostrar(i, telaConfigurar(guild, r ? (r.restaurarSozinho ? bom('Restaurar num servidor novo: ligado.') : `${icone('cor_vermelho')} Restaurar num servidor novo: desligado.`) : undefined));
	} else if (id === ID_BACKUP.restaurar) await mostrar(i, telaRestaurar(guild, i.user.id));
	else if (id === ID_BACKUP.escolher && i.isStringSelectMenu()) {
		const escolha = abrirEscolha(guild, i.user.id, i.values[0]);
		await mostrar(i, escolha ? telaConfirmar(guild, escolha.b, escolha.qual) : telaRestaurar(guild, i.user.id, `${icone('aviso')} Esse backup não está mais disponível.`));
	} else if (id === ID_BACKUP.confirmar || id === ID_BACKUP.confirmarMsg || id === ID_BACKUP.tudoSim) await confirmar(i, resto, { alterados: id === ID_BACKUP.tudoSim, anunciosApagados: id === ID_BACKUP.confirmarMsg });
	else if (id === ID_BACKUP.tudo) {
		const escolha = abrirEscolha(guild, i.user.id, resto);
		await mostrar(i, escolha ? telaTudo(guild, escolha.b, escolha.qual) : telaRestaurar(guild, i.user.id, `${icone('aviso')} Esse backup não está mais disponível.`));
	} else if (id === ID_BACKUP.verificar) {
		if (!i.isModalSubmit()) await i.deferUpdate();
		await mostrar(i, await telaVerificar(guild).catch((e) => painelBackup(guild, `${icone('aviso')} Não terminei de verificar: ${explicarErro(e)}.`)));
	} else if (id === ID_BACKUP.comparar) await mostrar(i, telaComparar(guild, i.isStringSelectMenu() ? Number(i.values[0]) : null));
	else if (id === ID_BACKUP.historico) await mostrar(i, telaHistorico(guild));
	else if (id === ID_BACKUP.baixar) await baixar(i);
	else if (id === ID_BACKUP.arquivo && i.isStringSelectMenu()) await abrirConversa(i, i.values[0]);
	else if (id === ID_BACKUP.recriar || id === ID_BACKUP.desfazer || id === ID_BACKUP.desfazerSim) await tratarOcorrencia(i, id, partes[2], partes[3]);
	else return tratarMensagens(i, id, resto);
	return true;
}

// ---------- Servidor novo ----------

/** Entrei num servidor: se for o servidor novo de um que caiu, restauro sozinho e aviso na DM. */
export async function aoEntrarNoServidor(guild: Guild) {
	const r = await restaurarSozinho(guild);
	if (!r) return;
	const { aviso } = r;
	const nome = escapeMarkdown(aviso.backup.nome);
	const semPermissao = [
		`## ${icone('restaurar')} Achei o backup de ${nome}`,
		`Entrei em **${escapeMarkdown(guild.name)}**, mas sem a permissão **Administrador** não consigo recriar os cargos e os canais.`,
		`-# Me dê o cargo com Administrador (ou me adicione de novo com essa permissão) e use **/painel → Proteção → Backup → Restaurar**.`,
	];
	const conteudo = aviso.tipo === 'pronto' ? container(blocosDoRelatorio(aviso.relatorio, `Recriei ${nome} em ${escapeMarkdown(guild.name)}`), corDoRelatorio(aviso.relatorio)) : container([texto(semPermissao.join('\n'))], COR_ATENCAO);
	for (const id of r.para) {
		const u = await guild.client.users.fetch(id).catch(() => null);
		await u?.send({ ...painel(conteudo), flags: FLAGS_PAINEL }).catch(() => {});
	}
}
