import { AuditLogEvent, ButtonStyle, PermissionFlagsBits, SnowflakeUtil, escapeMarkdown, type Client, type Guild } from 'discord.js';
import { dadosDoServidor, servidoresComModulo } from '../armazenamento';
import { icone } from '../emojis';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { repetir, tarefa } from '../util/acompanhar';
import { servidorPronto } from '../util/discord';
import { segundos } from '../util/texto';
import { comTrava } from '../util/trava';
import { FLAGS_PAINEL, botao, container, painel, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { compararConfig, compararEstruturas, descreverMudanca, type Mudanca } from './comparar';
import { MODULO_BACKUP, automaticoLigado, estaPausado, lerConfigDoBackup } from './config';
import { arrumarVersoes, lerBackup, problemaDaVersao, separarEstragada, trocarIds, versaoAtual, versoesDe, versoesEstragadas, type Versao } from './dados';
import { falhasEmTexto, lerDiario } from './diario';
import { BackupSuspeito, atualizarDoDiscord, fazerBackup, retratar } from './fazer';
import { idsTrocados, recriadoEm, saiuDeProposito, tirarDeProposito, uidDe } from './identidade';
import { ID_BACKUP } from './ids';
import { anotarOcorrencia, resolverOcorrencia, type Ocorrencia } from './ocorrencias';
import { estaRestaurando, restaurarBackup, retomarRestauracao, retomarRestauracoes, type RelatorioDaRestauracao } from './restaurar';

/**
 * Acompanha o servidor: compara com o último backup inteiro de hora em hora e logo depois de uma mudança. O que sumiu
 * é recriado sozinho quando é seguro; o que mudou é registrado, com um botão para desfazer. Só depois disso o backup
 * novo é feito: uma versão com canais faltando não toma o lugar da boa.
 */

const HORA = 60 * 60_000;
const DIA = 24 * HORA;
/** Espero o servidor parar de mudar: apagar uma categoria e os canais dela é uma coisa só. */
let JUNTAR_POR = 10_000;
const NO_MAXIMO = 60_000;
/** Um canal recriado e apagado de novo por alguém nesse tempo foi de propósito. */
const INSISTIU_EM = 7 * DIA;
/** Canais que outro bot cria e apaga (calls temporárias, tickets de outro bot) duram pouco. */
const TEMPORARIO = DIA;

export const _mudarEsperaDoMonitor = (ms: number) => void (JUNTAR_POR = ms);

// ---------- Avisos ----------

/** O mesmo problema é registrado uma vez por dia. */
const falhasRegistradas = new Map<string, { motivo: string; em: number }>();
export function registrarFalha(guild: Guild, por: string | null, e: unknown) {
	const motivo = explicarErro(e);
	const ultima = falhasRegistradas.get(guild.id);
	if (!por && ultima?.motivo === motivo && Date.now() - ultima.em < DIA) return;
	falhasRegistradas.set(guild.id, { motivo, em: Date.now() });
	void registrarEvento(guild, 'backup.falhou', { cor: COR_DO_LOG.ruim, por, linhas: [['Motivo', motivo]] });
}
/** A última vez que o backup não deu certo, se ele ainda não voltou a funcionar. */
export const falhaDoBackup = (guildId: string) => falhasRegistradas.get(guildId) ?? null;

/** DM para o dono, uma vez por dia para cada assunto: o canal de registros pode ser o que sumiu. */
const avisados = new Map<string, number>();
async function avisarDono(guild: Guild, assunto: string, titulo: string, linhas: string[]) {
	const chave = `${guild.id}:${assunto}`;
	if (Date.now() - (avisados.get(chave) ?? 0) < DIA) return;
	avisados.set(chave, Date.now());
	const dono = await guild.client.users.fetch(guild.ownerId).catch(() => null);
	await dono?.send({ ...painel(container([texto([`## ${icone('aviso')} ${titulo}`, ...linhas].join('\n'))], 0xfee75c)), flags: FLAGS_PAINEL }).catch(() => {});
}

// ---------- O que mudou ----------

/** O que mudou no servidor desde uma versão do backup. Os canais dos tickets não contam. */
export function mudancasDesde(guild: Guild, v: Versao, { config = false } = {}): Mudanca[] {
	const b = lerBackup(guild.id, v.n);
	if (!b) return [];
	const era = trocarIds(b, idsTrocados(guild.id));
	return [...compararEstruturas(era, retratar(guild)), ...(config ? compararConfig(era.config, dadosDoServidor(guild.id)) : [])];
}

const uidDaMudanca = (guild: Guild, m: Mudanca) => uidDe(guild.id, m.o === 'cargo' ? 'cargo' : 'canal', m.id);
const ehDeCanal = (m: Mudanca) => m.o === 'canal' || m.o === 'categoria';

interface Autor {
	id: string;
	bot: boolean;
}
/** Quem fez cada mudança, pelo registro de auditoria do Discord. Sem a permissão de ler, ninguém. */
async function quemMexeu(guild: Guild, mudancas: readonly Mudanca[], desde: number): Promise<Map<string, Autor>> {
	const tem = (tipo: Mudanca['tipo'], canal: boolean) => mudancas.some((m) => m.tipo === tipo && (canal ? ehDeCanal(m) : m.o === 'cargo'));
	const { ChannelDelete, ChannelCreate, ChannelUpdate, ChannelOverwriteCreate, ChannelOverwriteUpdate, ChannelOverwriteDelete, RoleDelete, RoleCreate, RoleUpdate } = AuditLogEvent;
	const tipos = [
		...(tem('sumiu', true) ? [ChannelDelete] : []),
		...(tem('novo', true) ? [ChannelCreate] : []),
		...(tem('mudou', true) ? [ChannelUpdate, ChannelOverwriteCreate, ChannelOverwriteUpdate, ChannelOverwriteDelete] : []),
		...(tem('sumiu', false) ? [RoleDelete] : []),
		...(tem('novo', false) ? [RoleCreate] : []),
		...(tem('mudou', false) ? [RoleUpdate] : []),
	];
	const r = new Map<string, Autor>();
	const eu = guild.client.user.id;
	for (const type of tipos) {
		const registro = await guild.fetchAuditLogs({ type, limit: 50 }).catch(() => null);
		for (const e of registro?.entries.values() ?? []) {
			if (!e.targetId || !e.executorId || (e.createdTimestamp ?? Date.now()) < desde) continue;
			// Se uma pessoa e um bot mexeram no mesmo canal, o que importa é a pessoa
			const bot = e.executorId === eu || !!e.executor?.bot;
			const antes = r.get(e.targetId);
			if (!antes || (antes.bot && !bot)) r.set(e.targetId, { id: e.executorId, bot });
		}
	}
	return r;
}

/** Por que não dá para recriar sozinho agora (null = dá). */
export function impedimento(guild: Guild): string | null {
	const c = lerConfigDoBackup(guild.id);
	if (!c.automatico) return 'o backup automático está desligado';
	if (!c.recuperar) return 'a recuperação automática está desligada';
	if (estaPausado(c)) return `a recuperação está pausada até <t:${segundos(c.pausadoAte!)}:t>`;
	if (!guild.members.me?.permissions.has(PermissionFlagsBits.Administrator)) return 'preciso da permissão Administrador';
	return null;
}

/** Separa o que sumiu: o que é normal sumir, o que foi de propósito e o que precisa voltar. */
function separar(guild: Guild, sumiram: readonly Mudanca[], quem: ReadonlyMap<string, Autor>) {
	const r = { voltar: [] as Mudanca[], insistiram: [] as Mudanca[] };
	const eu = guild.client.user.id;
	for (const m of sumiram) {
		const uid = uidDaMudanca(guild, m);
		if (saiuDeProposito(guild.id, uid)) continue;
		const autor = quem.get(m.id);
		if (autor?.id === eu || (autor?.bot && Date.now() - SnowflakeUtil.timestampFrom(m.id) < TEMPORARIO)) tirarDeProposito(guild.id, [uid], 'bot', autor.id);
		else if (Date.now() - recriadoEm(guild.id, uid) < INSISTIU_EM) {
			tirarDeProposito(guild.id, [uid], 'equipe', autor?.id ?? null);
			r.insistiram.push(m);
		} else r.voltar.push(m);
	}
	return r;
}

const nomes = (ms: readonly Mudanca[]) => {
	const lista = ms.slice(0, 15).map((m) => `${m.o === 'canal' ? '#' : m.o === 'cargo' ? '@' : ''}${escapeMarkdown(m.nome)}`);
	return `${lista.join(', ')}${ms.length > 15 ? ` e mais ${ms.length - 15}` : ''}`;
};
const autores = (ms: readonly Mudanca[], quem: ReadonlyMap<string, Autor>) => [...new Set(ms.flatMap((m) => quem.get(m.id)?.id ?? []))];
const mencoes = (ids: readonly string[]) => (ids.length ? ids.map((id) => `<@${id}>`).join(', ') : 'não deu para saber');

const botaoRecriar = (o: Ocorrencia) => botao(`${ID_BACKUP.recriar}:${o.id}`, 'Recriar', { estilo: ButtonStyle.Success, emoji: icone('restaurar') });

/** Recria o que uma ocorrência diz que sumiu. */
export async function recriarOcorrencia(guild: Guild, o: Ocorrencia, sozinho = false): Promise<RelatorioDaRestauracao | null> {
	const b = lerBackup(guild.id, o.versao);
	if (!b) return null;
	const r = await restaurarBackup(guild, b, { so: o.ids, feedbacks: true, config: true, servidor: false, limparPadrao: false, sozinho });
	if (r.canais + r.cargos + r.adotados) resolverOcorrencia(guild.id, o.id);
	return r;
}

/** Os mesmos avisos não se repetem a cada rodada (quando o backup está segurado, a comparação continua com a mesma versão). */
const jaAvisei = new Map<string, number>();
function repetido(guild: Guild, linhas: readonly string[]): boolean {
	const chave = `${guild.id}:${linhas.join('|')}`;
	if (Date.now() - (jaAvisei.get(chave) ?? 0) < DIA) return true;
	if (jaAvisei.size > 200) jaAvisei.clear();
	jaAvisei.set(chave, Date.now());
	return false;
}

async function recuperar(guild: Guild, v: Versao, sumiram: Mudanca[], quem: ReadonlyMap<string, Autor>) {
	const quemFoi = autores(sumiram, quem);
	const linhas = sumiram.map(descreverMudanca);
	// O backup do formato antigo pode ter mais de um dia: não sei se o que falta saiu de propósito
	const motivo = v.motivo === 'importado' ? 'comecei a acompanhar o servidor agora, e isso pode ter sido de propósito' : impedimento(guild);
	if (motivo && repetido(guild, linhas)) return;
	const o = anotarOcorrencia(guild.id, { tipo: 'sumiu', versao: v.n, ids: sumiram.map((m) => m.id), linhas, quem: quemFoi, resolvida: estaPausado(lerConfigDoBackup(guild.id)) ? Date.now() : null });
	if (motivo) return avisarQueSumiu(guild, sumiram, quemFoi, o, motivo);
	console.warn(`♻️ Sumiram ${sumiram.length} canal(is) de "${guild.name}". Recriando...`);
	try {
		const r = await recriarOcorrencia(guild, o, true);
		if (!r) return avisarQueSumiu(guild, sumiram, quemFoi, o, 'o backup não abriu');
		const errado = [...(r.problemas ?? []), ...r.avisos];
		const ruim = errado.length + r.falhas.length;
		void registrarEvento(guild, 'backup.recuperado', {
			cor: ruim ? COR_DO_LOG.atencao : COR_DO_LOG.bom,
			linhas: [
				['Sumiu', nomes(sumiram)],
				['Quem apagou', mencoes(quemFoi)],
				['Recriei', r.criados.map((x) => escapeMarkdown(x)).slice(0, 15).join(', ') || null],
				['Mensagens e painéis de volta', r.mensagens + r.paineis || null],
				['Mensagens que falharam', falhasEmTexto(r.falhas, 5)],
				['Já estava de volta', r.adotados || null],
				['Registros religados', r.logs || null],
				['Webhooks com endereço novo', r.webhooks.join(', ')],
				['Ainda errado', errado.slice(0, 6).join('\n')],
				['Foi de propósito?', 'apague de novo: eu entendo e não recrio'],
			],
		});
	} catch (e) {
		await avisarQueSumiu(guild, sumiram, quemFoi, o, explicarErro(e));
	}
}

async function avisarQueSumiu(guild: Guild, sumiram: Mudanca[], quemFoi: string[], o: Ocorrencia, motivo: string) {
	void registrarEvento(guild, 'backup.sumiu', { cor: COR_DO_LOG.ruim, linhas: [['Sumiu', nomes(sumiram)], ['Quem apagou', mencoes(quemFoi)], ['Por que não recriei', motivo]], botoes: [botaoRecriar(o)] });
	await avisarDono(guild, 'sumiu', 'Sumiram canais do servidor', [`Em **${escapeMarkdown(guild.name)}**: ${nomes(sumiram)}.`, `Não recriei sozinho: ${motivo}.`, '-# Para recriar, use **/backup verificar** no servidor.']);
}

/** O que mudou e continua lá: não desfaço sozinho (pode ser a equipe arrumando), mas registro e deixo o botão. */
function avisarMudancas(guild: Guild, v: Versao, mudancas: Mudanca[], quem: ReadonlyMap<string, Autor>) {
	// O que eu mesmo faço (abrir e fechar canais no horário) e os contadores de outros bots não são novidade para ninguém
	const daEquipe = mudancas.filter((m) => (m.exposto && quem.get(m.id)?.id !== guild.client.user.id) || !quem.get(m.id)?.bot);
	if (!daEquipe.length) return;
	const desfazer = daEquipe.filter((m) => (m.tipo === 'mudou' && (ehDeCanal(m) || m.o === 'cargo') && m.id) || (m.tipo === 'sumiu' && m.o === 'cargo'));
	const quemFoi = autores(daEquipe, quem);
	const linhas = daEquipe.map(descreverMudanca);
	if (repetido(guild, linhas)) return;
	const exposto = daEquipe.some((m) => m.exposto);
	const o = desfazer.length ? anotarOcorrencia(guild.id, { tipo: 'mudou', versao: v.n, ids: desfazer.map((m) => m.id), linhas, quem: quemFoi, resolvida: exposto ? null : Date.now() }) : null;
	void registrarEvento(guild, 'backup.mudou', {
		...(exposto ? { titulo: 'Um canal escondido ficou visível para todos', cor: COR_DO_LOG.ruim } : {}),
		linhas: [['O que mudou', `\n${linhas.slice(0, 12).map((l) => `- ${l}`).join('\n')}${linhas.length > 12 ? `\n- e mais ${linhas.length - 12}` : ''}`], ['Quem mudou', mencoes(quemFoi)]],
		botoes: o ? [botao(`${ID_BACKUP.desfazer}:${o.id}`, 'Desfazer', { emoji: icone('restaurar') })] : [],
	});
}

// ---------- A rodada ----------

const ultimaTentativa = new Map<string, number>();
const conferidas = new Map<string, number>();
/** Quando sai o próximo backup automático. */
export function proximoBackup(guildId: string): number {
	const v = versoesDe(guildId).find((x) => x.motivo !== 'antes');
	return Math.max(v?.conferidoEm ?? 0, ultimaTentativa.get(guildId) ?? 0) + HORA;
}

/** Abre todas as versões e confere cada parte. */
export function conferirVersoes(guildId: string): { certas: number; erradas: { n: number; motivo: string }[] } {
	const erradas = versoesEstragadas(guildId).map((n) => ({ n, motivo: 'o arquivo da versão está estragado' }));
	let certas = 0;
	for (const v of versoesDe(guildId)) {
		const motivo = problemaDaVersao(guildId, v);
		if (motivo) erradas.push({ n: v.n, motivo });
		else certas++;
	}
	return { certas, erradas };
}
/** Depois de um backup novo (que grava de novo as partes que ainda valem), o que continua sem abrir sai do caminho. */
export function separarEstragadas(guild: Guild) {
	const { certas, erradas } = conferirVersoes(guild.id);
	conferidas.set(guild.id, Date.now());
	if (!erradas.length) return;
	for (const { n } of erradas) separarEstragada(guild.id, n);
	void registrarEvento(guild, 'backup.estragado', { cor: COR_DO_LOG.ruim, linhas: [['Versões', erradas.map((e) => `${e.n}: ${e.motivo}`).slice(0, 8).join('\n')], ['Ainda inteiras', certas], ['O que fiz', 'separei as estragadas e uso a mais nova que está inteira']] });
}

/**
 * Uma rodada: continua uma restauração parada, vê o que mudou, recria o que sumiu e guarda a versão nova.
 * `daHora`: faz o backup mesmo sem mudança nos canais (as configurações podem ter mudado).
 */
export const cuidarDoServidor = (guild: Guild, daHora = false): Promise<void> => comTrava(`backup:${guild.id}`, () => rodada(guild, daHora));
async function rodada(guild: Guild, daHora: boolean) {
	if (!automaticoLigado(guild.id) || estaRestaurando(guild.id)) return;
	if (daHora) ultimaTentativa.set(guild.id, Date.now());
	try {
		if (lerDiario(guild.id)) await retomarRestauracao(guild);
		const v = versaoAtual(guild.id);
		let mudancas: Mudanca[] = [];
		let importante = false;
		if (v) {
			// Sem resposta do Discord, para aqui: não ver um canal não quer dizer que ele foi apagado
			await atualizarDoDiscord(guild);
			mudancas = mudancasDesde(guild, v);
			const quem = mudancas.length ? await quemMexeu(guild, mudancas, v.em) : new Map<string, Autor>();
			// Os contadores de outros bots trocam o nome de um canal a toda hora: isso espera o backup da hora
			importante = mudancas.some((m) => m.tipo !== 'mudou' || !quem.get(m.id)?.bot);
			const { voltar, insistiram } = separar(guild, mudancas.filter((m) => m.tipo === 'sumiu' && ehDeCanal(m)), quem);
			if (voltar.length) await recuperar(guild, v, voltar, quem);
			// O que a recuperação já arrumou (um canal que ficou solto sem a categoria) não é mais uma mudança
			const sobrou = voltar.length ? mudancasDesde(guild, v) : mudancas;
			if (insistiram.length) {
				const o = anotarOcorrencia(guild.id, { tipo: 'sumiu', versao: v.n, ids: insistiram.map((m) => m.id), linhas: insistiram.map(descreverMudanca), quem: autores(insistiram, quem), resolvida: Date.now() });
				void registrarEvento(guild, 'backup.sumiu', { cor: COR_DO_LOG.atencao, titulo: 'Apagado de novo: não recriei', linhas: [['Saiu', nomes(insistiram)], ['Quem apagou', mencoes(autores(insistiram, quem))], ['Por quê', 'eu já tinha recriado, e alguém apagou outra vez']], botoes: [botaoRecriar(o)] });
				// Muita coisa de uma vez parece ataque, e não arrumação
				if (insistiram.length >= 3) await avisarDono(guild, 'insistiram', 'Apagaram de novo os canais que recriei', [`Em **${escapeMarkdown(guild.name)}**: ${nomes(insistiram)}.`, 'Parei de recriar para não ficar num vai e vem. Se foi um ataque, tire o acesso de quem apagou e use **/backup restaurar**.']);
			}
			// As escolhas dos registros já aparecem em Registro de alterações
			avisarMudancas(guild, v, sobrou.filter((m) => m.o !== 'log' && !(m.tipo === 'sumiu' && ehDeCanal(m))), quem);
		}
		if (!v || daHora || importante) {
			await fazerBackup(guild, v?.por ?? guild.ownerId, { automatico: true, motivo: mudancas.length ? 'mudanca' : 'automatico' });
			falhasRegistradas.delete(guild.id);
			if (daHora && Date.now() - (conferidas.get(guild.id) ?? 0) > DIA) separarEstragadas(guild);
		}
	} catch (e) {
		console.warn(`Backup automático de "${guild.name}" não foi feito: ${explicarErro(e)}.`);
		registrarFalha(guild, null, e);
		if (e instanceof BackupSuspeito) await avisarDono(guild, 'suspeito', 'Backup automático segurado', [`Em **${escapeMarkdown(guild.name)}**, ${e.message}.`, '-# Se o servidor foi atacado, use **/backup restaurar** para recriar o que sumiu. Se a mudança foi de propósito, use **/backup criar**.']);
	}
}

// ---------- Quando rodar ----------

const esperando = new Map<string, { desde: number; vez: NodeJS.Timeout }>();
/** Um canal ou cargo foi criado, mudado ou apagado: confiro daqui a pouco, quando as mudanças pararem. */
export function aoMudarServidor(guild: Guild | null | undefined) {
	if (!guild || !ligado || !automaticoLigado(guild.id) || estaRestaurando(guild.id)) return;
	const e = esperando.get(guild.id);
	const desde = e?.desde ?? Date.now();
	clearTimeout(e?.vez);
	const vez = setTimeout(
		tarefa('Acompanhar o servidor', () => {
			esperando.delete(guild.id);
			const agora = servidorPronto(guild.client, guild.id);
			return agora && cuidarDoServidor(agora);
		}),
		Math.max(0, Math.min(JUNTAR_POR, desde + NO_MAXIMO - Date.now())),
	);
	vez.unref();
	esperando.set(guild.id, { desde, vez });
}

let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let ligado = false;

async function rodar(client: Client<true>, todos = false) {
	for (const id of servidoresComModulo(MODULO_BACKUP)) {
		const guild = automaticoLigado(id) ? servidorPronto(client, id) : undefined;
		if (guild && (todos || Date.now() >= proximoBackup(id))) await cuidarDoServidor(guild, true);
	}
}

export function iniciarBackups(client: Client<true>) {
	pararBackups();
	ligado = true;
	const seguro = (fazer: () => Promise<unknown>) => () => fazer().catch((e) => console.warn('Erro nos backups automáticos:', explicarErro(e)));
	// Ao ligar: termina o que parou no meio e vê o que aconteceu enquanto o bot estava desligado
	primeira = setTimeout(
		tarefa('Backup ao ligar', seguro(async () => {
			await retomarRestauracoes(client);
			for (const id of servidoresComModulo(MODULO_BACKUP)) arrumarVersoes(id);
			await rodar(client, true);
		})),
		60_000,
	);
	relogio = repetir('Backup automático', seguro(() => rodar(client)), 5 * 60_000);
}

export function pararBackups() {
	ligado = false;
	clearTimeout(primeira);
	clearInterval(relogio);
	for (const e of esperando.values()) clearTimeout(e.vez);
	esperando.clear();
	primeira = relogio = undefined;
}
