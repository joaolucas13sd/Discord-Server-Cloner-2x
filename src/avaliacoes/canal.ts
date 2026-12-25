import { type Client, type Guild } from 'discord.js';
import { GLOBAL, lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { lerDivulgacao } from '../loja/divulgacao';
import { ErroDaLoja, buscarCatalogo, buscarLoja, lojaConfigurada, type TipoDeErro } from '../loja/ereemby';
import { buscarAvaliacoes, buscarLojaPublica, linkHttp, lojaPublicaAgora, marcaDaChavePublica, temChavePublica, type Avaliacao } from '../loja/loja-publica';
import { ENVIAR, permissoesFaltando, problemaDoCanal } from '../util/canais';
import { codigoDe, mandar, sumiu, servidorPronto, esperaDaTentativa } from '../util/discord';
import { comTrava } from '../util/trava';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerVendas } from '../vendas/dados';
import {
	MAX_IDS_GUARDADOS,
	MAX_MENSAGENS_GUARDADAS,
	MODULO_AVALIACOES,
	MODULO_LEITURA_DAS_AVALIACOES,
	VERSAO_DO_VISUAL,
	lerAvaliacoesDoServidor,
	padraoLeituraDasAvaliacoes,
	salvarAvaliacoesDoServidor,
	type AvaliacaoPendente,
	type ConfigAvaliacoes,
	type LeituraDasAvaliacoes,
} from './dados';
import { mensagemPronta, motivoParaFicarDeFora, pareceDaAvaliacao, passaNosFiltros, textosDaMensagem, type ContextoDaAvaliacao } from './mensagem';
import { autorDaAvaliacao, buscarDoWebhook, webhookConfigurado, type AvaliacaoDoWebhook } from './webhook';
import { apiDoSite } from '../pontos/vinculos';
import { repetir } from '../util/acompanhar';

/**
 * Feedbacks do site: a cada minuto leio as avaliações novas da loja e posto cada uma no canal
 * escolhido de cada servidor. Duas fontes:
 * - o webhook da Ereemby (feedback_create), que chega na API do Kiro na Cloudflare e o bot lê de lá
 *   (preferido quando a API está configurada: não precisa da chave pública);
 * - a parte pública da loja, com a chave pública (pk_).
 *
 * Só leitura, com a chave pública da loja. As avaliações que já existiam ao ligar não são postadas
 * (para trazer as antigas há o "Postar as últimas" do painel). Uma avaliação aprovada mais tarde
 * (as de nota baixa esperam a loja aprovar) aparece quando for aprovada.
 */

const OLHAR_A_CADA = 60_000;
const PRIMEIRA_OLHADA = 25_000;
/** Avaliações criadas há mais tempo que isso nunca são postadas sozinhas (e saem da memória). */
export const MAX_IDADE = 30 * 24 * 60 * 60_000;
/** Ao ligar, se ninguém leu a lista há tanto tempo, começo do zero (as que existem agora não são postadas). */
export const LEITURA_VELHA = 15 * 60_000;
/** Avaliações postadas por rodada: as outras ficam para a próxima. */
export const MAX_POR_VEZ = 5;
/** Páginas lidas por rodada (100 avaliações cada, das mais novas). */
const PAGINAS_POR_VEZ = 3;
const MAX_VISTAS = 3000;
/** De quanto em quanto tempo releio os dados públicos da loja (nome, ícone, avaliações ligadas). */
const LOJA_A_CADA = 60 * 60_000;
/** O máximo do "Postar as últimas". */
export const MAX_ULTIMAS = 25;

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let olhando = false;
/** Depois de um erro da loja, espero até esse instante para ler de novo (com a mesma chave). */
let pausa: { ate: number; marca: string | null } | null = null;
let ultimoAviso = '';
/** Tentativas de postar uma avaliação que deu erro (o Discord falhou, ou falta permissão no canal), em cerca de uma hora e meia. */
export const MAX_TENTATIVAS = 8;
const MAX_PENDENTES = 100;
/** Tentativas de passar as já postadas para o visual novo (depois disso, só pelo painel). */
const TENTATIVAS_DO_VISUAL = 3;

/** O último erro ao ler as avaliações, com a marca da chave que deu o erro. */
export let erroDaLeitura: { tipo: TipoDeErro; motivo: string; em: number; marca: string | null } | null = null;

export type FonteDosFeedbacks = 'webhook' | 'publica';
/** De onde vêm as avaliações: o webhook (pela API do Kiro), a chave pública, ou nenhuma. */
export const fonteDosFeedbacks = (): FonteDosFeedbacks | null => (webhookConfigurado() ? 'webhook' : temChavePublica() ? 'publica' : null);
/** A marca da fonte de agora: com outra fonte (outra chave ou outra API), o erro e a espera não valem. */
function marcaDaFonte(): string | null {
	const fonte = fonteDosFeedbacks();
	return fonte === 'webhook' ? `webhook:${apiDoSite()!.url}` : fonte === 'publica' ? marcaDaChavePublica() : null;
}

/** O erro da leitura que o painel mostra: só o da fonte de agora (sem fonte, ou com outra, ele não vale mais). */
export function erroDaLeituraAtual() {
	const marca = marcaDaFonte();
	return erroDaLeitura && marca && erroDaLeitura.marca === marca ? erroDaLeitura : null;
}

const trava = (guildId: string) => `avs:${guildId}`;

// ---------- O que já li ----------

const lerLeitura = (): LeituraDasAvaliacoes => lerModulo(GLOBAL, MODULO_LEITURA_DAS_AVALIACOES, padraoLeituraDasAvaliacoes);
const salvarLeitura = (l: LeituraDasAvaliacoes) => salvarModulo(GLOBAL, MODULO_LEITURA_DAS_AVALIACOES, l, { logo: false });

/** Marca as avaliações de agora como vistas, sem postar (ao ligar, ou com outra chave). */
function semear(l: LeituraDasAvaliacoes, lista: Avaliacao[], agora: number) {
	l.vistas = {};
	for (const a of lista) l.vistas[a.id] = a.criadaEm;
	l.marca = marcaDaChavePublica();
	l.pendentes = [];
	l.ate = agora;
}

/** Esquece as avaliações velhas demais para serem postadas (e as mais velhas, se forem muitas). */
function podar(l: LeituraDasAvaliacoes, agora: number) {
	const limite = agora - MAX_IDADE - 24 * 60 * 60_000;
	for (const [id, em] of Object.entries(l.vistas)) if (em < limite) delete l.vistas[id];
	const ids = Object.keys(l.vistas);
	if (ids.length <= MAX_VISTAS) return;
	ids.sort((x, y) => l.vistas[x] - l.vistas[y]);
	for (const id of ids.slice(0, ids.length - MAX_VISTAS)) delete l.vistas[id];
}

// ---------- Postar ----------

/** O que falta no canal para postar os feedbacks (null = tudo certo). Sem "Inserir links", o Discord tira a embed da mensagem. */
export const problemaDoCanalDosFeedbacks = (guild: Guild, cfg: Pick<ConfigAvaliacoes, 'canalId'>): string | null =>
	problemaDoCanal(guild, cfg.canalId, { escolher: 'escolher o canal dos feedbacks', precisa: [...ENVIAR, 'EmbedLinks'] });

/** Dá para mandar o banner (ou a arte) no canal dos feedbacks? (Sem "Anexar arquivos", sai o banner do produto.) */
export function podeAnexarNoCanal(guild: Guild, canalId: string | null): boolean {
	const canal = canalDeTexto(guild, canalId);
	return !!canal && !permissoesFaltando(guild, canal, ['AttachFiles']).length;
}

export function pendenciasDosFeedbacks(guild: Guild, cfg: ConfigAvaliacoes): string[] {
	const falta: string[] = [];
	if (!lojaConfigurada()) falta.push('conectar a loja');
	if (!fonteDosFeedbacks()) falta.push('ligar o webhook da Ereemby (pela API do Kiro) ou colocar a chave pública da loja');
	const canal = problemaDoCanalDosFeedbacks(guild, cfg);
	if (canal) falta.push(canal);
	return falta;
}

/** Os produtos que alguém liberou no painel (na Divulgação ou nas Vendas no Discord). */
export const liberadosDo = (guildId: string): ReadonlySet<string> => new Set([...lerDivulgacao(guildId).liberados, ...lerVendas(guildId).liberados]);

/**
 * O catálogo (para o nome, o link e a foto do produto, e para as regras do Discord) e a loja (para o
 * rodapé). Sem o catálogo não dá para conferir o produto avaliado: aí nada é postado.
 */
export async function contextoDasAvaliacoes(): Promise<ContextoDaAvaliacao> {
	const catalogo = lojaConfigurada() ? await buscarCatalogo().catch(() => buscarCatalogo.agora()) : undefined;
	const publica = lojaPublicaAgora() ?? (temChavePublica() ? await buscarLojaPublica().catch(() => null) : null);
	const conectada = buscarLoja.agora();
	const nome = publica?.nome || conectada?.name.trim() || '';
	const iconeDaLoja = publica?.icone ?? linkHttp(conectada?.icon);
	const url = publica?.url ?? linkHttp(conectada?.url);
	return { catalogo, loja: nome || iconeDaLoja || url ? { nome, icone: iconeDaLoja, url } : null };
}

/** Por que não dá para postar agora (sem o catálogo, as regras do Discord não podem ser conferidas). */
const SEM_CATALOGO = 'não consegui ler os produtos da loja (tento de novo em instantes)';

export type ResultadoDoPost = 'postada' | 'repetida' | 'filtrada' | 'de_fora' | 'erro';

/** Posta a avaliação no canal do servidor, se ela passar nos filtros e nas regras do Discord. */
async function postarNoServidor(guild: Guild, a: Avaliacao, ctx: ContextoDaAvaliacao): Promise<ResultadoDoPost> {
	const cfg = lerAvaliacoesDoServidor(guild.id);
	if (cfg.ids.includes(a.id)) return 'repetida';
	if (!passaNosFiltros(a, cfg)) return 'filtrada';
	if (motivoParaFicarDeFora(a, ctx.catalogo, liberadosDo(guild.id))) {
		cfg.deFora++;
		salvarAvaliacoesDoServidor(guild.id, cfg);
		return 'de_fora';
	}
	const problema = problemaDoCanalDosFeedbacks(guild, cfg);
	let erro = problema ? `para postar os feedbacks falta ${problema}` : null;
	if (!erro) {
		try {
			const canal = canalDeTexto(guild, cfg.canalId)!;
			const enviada = await mandar(canal, await mensagemPronta(a, ctx, cfg, podeAnexarNoCanal(guild, canal.id)), { codigo: codigoDe('feedback', canal.id, a.id), vezes: 1 });
			const atual = lerAvaliacoesDoServidor(guild.id);
			// A primeira daqui já sai no visual de agora: não há nada antigo para atualizar
			if (!atual.ids.length) atual.postadasNaVersao = VERSAO_DO_VISUAL;
			atual.postadas++;
			atual.ids = [...atual.ids.filter((id) => id !== a.id), a.id].slice(-MAX_IDS_GUARDADOS);
			lembrarMensagem(atual, a.id, canal.id, enviada.id);
			atual.ultima = { canalId: canal.id, mensagemId: enviada.id, em: Date.now() };
			atual.ultimoErro = null;
			salvarAvaliacoesDoServidor(guild.id, atual);
			return 'postada';
		} catch (e) {
			erro = explicarErro(e);
		}
	}
	const atual = lerAvaliacoesDoServidor(guild.id);
	if (atual.ultimoErro?.motivo !== erro) console.warn(`Feedbacks do site em "${guild.name}": ${erro}`);
	atual.ultimoErro = { em: Date.now(), motivo: erro };
	salvarAvaliacoesDoServidor(guild.id, atual);
	return 'erro';
}

/** Guarda qual mensagem é da avaliação (só das últimas). */
function lembrarMensagem(cfg: ConfigAvaliacoes, id: string, canalId: string, mensagemId: string) {
	const { [id]: _, ...outras } = cfg.mensagens;
	cfg.mensagens = Object.fromEntries([...Object.entries(outras), [id, { canalId, mensagemId }] as const].slice(-MAX_MENSAGENS_GUARDADAS));
}

/**
 * Passa as últimas avaliações já postadas aqui (até MAX_ULTIMAS) para o visual de agora: o banner (a
 * imagem antiga sai), os textos e o botão. As que saíram antes de eu guardar o id da mensagem são procuradas entre as
 * últimas 100 do canal, e só mudo quando tenho certeza de qual avaliação é.
 */
export async function atualizarPostadas(guild: Guild): Promise<{ atualizadas: number; semMudar: number; erro: string | null }> {
	return comTrava(trava(guild.id), async () => {
		const cfg = lerAvaliacoesDoServidor(guild.id);
		const problema = problemaDoCanalDosFeedbacks(guild, cfg);
		if (problema) return { atualizadas: 0, semMudar: 0, erro: `falta ${problema}` };
		const canal = canalDeTexto(guild, cfg.canalId)!;
		const lista = (await avaliacoesRecentes()).filter((a) => cfg.ids.includes(a.id)).slice(0, MAX_ULTIMAS);
		const ctx = await contextoDasAvaliacoes();
		if (!ctx.catalogo) return { atualizadas: 0, semMudar: lista.length, erro: SEM_CATALOGO };

		const conhecidas = new Set(Object.values(cfg.mensagens).map((m) => m.mensagemId));
		const procurar = lista.some((a) => !cfg.mensagens[a.id]);
		const doCanal = procurar ? await canal.messages.fetch({ limit: 100 }) : null;
		const soltas = [...(doCanal?.values() ?? [])]
			.filter((m) => m.author.id === guild.client.user.id && !conhecidas.has(m.id))
			.map((m) => ({ id: m.id, escrito: textosDaMensagem(m.components) }));

		let atualizadas = 0;
		for (const bruta of lista) {
			const a = await completarAutor(bruta, guild.client);
			let onde: { canalId: string; mensagemId: string } | undefined = cfg.mensagens[a.id];
			if (!onde) {
				const iguais = soltas.filter((m) => pareceDaAvaliacao(m.escrito, a, ctx.catalogo));
				// Duas parecidas: não dá para saber qual é a dela
				if (iguais.length !== 1) continue;
				onde = { canalId: canal.id, mensagemId: iguais[0].id };
			}
			const canalDela = canalDeTexto(guild, onde.canalId);
			if (!canalDela) continue;
			const { components, allowedMentions, files } = await mensagemPronta(a, ctx, lerAvaliacoesDoServidor(guild.id), podeAnexarNoCanal(guild, canalDela.id));
			try {
				await canalDela.messages.edit(onde.mensagemId, { components, allowedMentions, files, attachments: [] });
				atualizadas++;
			} catch (e) {
				if (!sumiu(e)) return { atualizadas, semMudar: lista.length - atualizadas, erro: explicarErro(e) };
				onde = undefined;
			}
			const atual = lerAvaliacoesDoServidor(guild.id);
			if (onde) lembrarMensagem(atual, a.id, onde.canalId, onde.mensagemId);
			else delete atual.mensagens[a.id];
			salvarAvaliacoesDoServidor(guild.id, atual);
		}
		const fim = lerAvaliacoesDoServidor(guild.id);
		fim.postadasNaVersao = VERSAO_DO_VISUAL;
		salvarAvaliacoesDoServidor(guild.id, fim);
		return { atualizadas, semMudar: lista.length - atualizadas, erro: null };
	});
}

/** Quantas vezes já tentei passar as postadas de cada servidor para o visual novo. */
const tentativasDoVisual = new Map<string, number>();

/** Uma vez, depois que o visual de fábrica muda: as últimas já postadas ganham o visual de agora. */
async function atualizarAsAntigas(ligados: Guild[]) {
	for (const guild of ligados) {
		const cfg = lerAvaliacoesDoServidor(guild.id);
		const vezes = tentativasDoVisual.get(guild.id) ?? 0;
		if (!cfg.ids.length || cfg.postadasNaVersao === VERSAO_DO_VISUAL || vezes >= TENTATIVAS_DO_VISUAL) continue;
		tentativasDoVisual.set(guild.id, vezes + 1);
		try {
			const r = await atualizarPostadas(guild);
			if (r.erro) console.warn(`Feedbacks do site em "${guild.name}": não atualizei todas as mensagens já postadas: ${r.erro}`);
			else console.log(`⭐ Feedbacks do site em "${guild.name}": ${r.atualizadas} mensagem(ns) já postada(s) com o visual novo.`);
		} catch (e) {
			console.warn(`Feedbacks do site em "${guild.name}": não atualizei as mensagens já postadas: ${explicarErro(e)}`);
		}
	}
}

interface Ligados {
	prontos: Guild[];
	/** Os que estão fora do ar no Discord agora: a avaliação fica guardada para eles. */
	foraDoAr: string[];
}

/** Os servidores com os feedbacks do site ligados. */
function servidoresLigados(client: Client): Ligados {
	const ids = servidoresComModulo(MODULO_AVALIACOES).filter((id) => {
		const c = verModulo<ConfigAvaliacoes>(id, MODULO_AVALIACOES);
		return c?.ativo && c.canalId && client.guilds.cache.has(id);
	});
	const prontos = ids.flatMap((id) => servidorPronto(client, id) ?? []);
	return { prontos, foraDoAr: ids.filter((id) => !prontos.some((g) => g.id === id)) };
}

/** Lê as avaliações novas e posta cada uma nos servidores ligados. Devolve quantas foram tratadas. */
export async function verificarAvaliacoes(client = cliente): Promise<number> {
	// Sem a loja conectada não há catálogo: as regras do Discord não podem ser conferidas
	const fonte = fonteDosFeedbacks();
	if (olhando || !client || !fonte || !lojaConfigurada()) return 0;
	const marca = marcaDaFonte();
	// Com outra chave (trocada no painel ou no .env), tento de novo na hora
	if (pausa && Date.now() < pausa.ate && pausa.marca === marca) return 0;
	const ligados = servidoresLigados(client);
	if (!ligados.prontos.length) return 0;
	olhando = true;
	try {
		await atualizarAsAntigas(ligados.prontos);
		if (fonte === 'webhook') return await verificarPeloWebhook(client, ligados, marca);
		const agora = Date.now();
		let lista: Avaliacao[];
		try {
			lista = await buscarAvaliacoes({ desde: agora - MAX_IDADE, maxPaginas: PAGINAS_POR_VEZ });
		} catch (e) {
			avisarErroDaLeitura(e);
			return 0;
		}
		erroDaLeitura = null;
		pausa = null;
		ultimoAviso = '';
		// De hora em hora, os dados públicos da loja (o rodapé e o aviso de avaliações desligadas)
		const loja = lojaPublicaAgora();
		if (!loja || agora - loja.em > LOJA_A_CADA) await buscarLojaPublica().catch(() => undefined);

		const leitura = lerLeitura();
		// Primeira leitura, ou outra loja: as que existem agora não são postadas
		if (!leitura.ate || leitura.marca !== marca) {
			semear(leitura, lista, agora);
			salvarLeitura(leitura);
			return 0;
		}
		// Uma pendente que não está mais na lista foi apagada (ou é velha demais)
		leitura.pendentes = (leitura.pendentes ?? []).filter((p) => p.seq || lista.some((a) => a.id === p.id));
		const pendentes = new Map(leitura.pendentes.map((p) => [p.id, p]));
		const daVez = (a: Avaliacao) => (pendentes.has(a.id) ? pendentes.get(a.id)!.proxima <= agora : !Object.hasOwn(leitura.vistas, a.id));
		const agoraVai = lista.filter(daVez).sort((x, y) => x.criadaEm - y.criadaEm).slice(0, MAX_POR_VEZ);
		if (agoraVai.length) {
			const ctx = await contextoDasAvaliacoes();
			// Sem o catálogo, as novas esperam a próxima rodada (continuam sem ser vistas)
			if (!ctx.catalogo) {
				erroDaLeitura = { tipo: 'fora', motivo: SEM_CATALOGO, em: agora, marca };
				return 0;
			}
			for (const a of agoraVai) {
				await tratar(ligados, a, ctx, leitura, pendentes.get(a.id));
				// Guardado a cada uma: se eu reiniciar no meio, as que já saíram não saem de novo
				leitura.vistas[a.id] = a.criadaEm;
				salvarLeitura(leitura);
			}
		}
		leitura.ate = agora;
		podar(leitura, agora);
		salvarLeitura(leitura);
		return agoraVai.length;
	} finally {
		olhando = false;
	}
}

/**
 * Posta a avaliação nos servidores ligados. O servidor que deu erro (ou está fora do ar) fica guardado, e ela volta
 * só nele: os outros não recebem de novo, e as avaliações seguintes não esperam por ela.
 */
async function tratar(ligados: Ligados, a: Avaliacao, ctx: ContextoDaAvaliacao, leitura: LeituraDasAvaliacoes, antes?: AvaliacaoPendente) {
	const servidores = await postarNosLigados(ligados, a, ctx, antes?.servidores);
	const vezes = (antes?.vezes ?? 0) + 1;
	const outras = (leitura.pendentes ?? []).filter((p) => p.id !== a.id);
	leitura.pendentes = outras;
	if (!servidores.length) return;
	if (vezes < MAX_TENTATIVAS) {
		leitura.pendentes = [...outras, { id: a.id, ...('seq' in a ? { seq: a.seq as number } : {}), servidores, vezes, proxima: Date.now() + esperaDaTentativa(vezes) }].slice(-MAX_PENDENTES);
		return;
	}
	for (const guild of ligados.prontos.filter((g) => servidores.includes(g.id))) {
		naoPostada(guild, a, `tentei ${MAX_TENTATIVAS} vezes e não consegui: ${lerAvaliacoesDoServidor(guild.id).ultimoErro?.motivo ?? 'o Discord recusou'}`);
	}
}

/** Um canal novo ou uma permissão que alguém arrumou: as que esperavam neste servidor vão na próxima rodada. */
export function apressarPendentes(guildId: string) {
	const leitura = lerLeitura();
	const daqui = (leitura.pendentes ?? []).filter((p) => p.servidores.includes(guildId));
	if (!daqui.length) return;
	for (const p of daqui) p.proxima = 0;
	salvarLeitura(leitura);
}

const naoPostada = (guild: Guild, a: Avaliacao, motivo: string) =>
	void registrarEvento(guild, 'avaliacoes.fora', { cor: COR_DO_LOG.atencao, linhas: [['Nota', `${a.nota} de 5`], ['Comentário', escrito(a.comentario)], ['Motivo', motivo]] });

/** Devolve os servidores que ainda precisam receber: deram erro ou estão fora do ar. */
async function postarNosLigados(ligados: Ligados, a: Avaliacao, ctx: ContextoDaAvaliacao, so?: readonly string[]): Promise<string[]> {
	const faltam = ligados.foraDoAr.filter((id) => !so || so.includes(id));
	for (const guild of so ? ligados.prontos.filter((g) => so.includes(g.id)) : ligados.prontos) {
		const r = await comTrava(trava(guild.id), () => postarNoServidor(guild, a, ctx)).catch((e: unknown): ResultadoDoPost => {
			console.warn(`Feedbacks do site em "${guild.name}": ${explicarErro(e)}`);
			return 'erro';
		});
		if (r === 'erro') faltam.push(guild.id);
		if (r === 'filtrada') naoPostada(guild, a, 'não passou nos filtros (nota mínima ou sem comentário)');
		if (r === 'de_fora') naoPostada(guild, a, 'o produto não pode ser divulgado pelas regras do Discord');
	}
	return faltam;
}

/** Com o nome e a foto de quem avaliou (pelo Discord ligado na conta da loja), quando der. */
async function comAutor(a: AvaliacaoDoWebhook, client: Client | undefined): Promise<AvaliacaoDoWebhook> {
	return { ...a, autor: await autorDaAvaliacao(a, client) };
}

/**
 * Pelo webhook: leio a fila da API do Kiro depois do último seq tratado. Na primeira leitura (ou com
 * outra API) começo do fim da fila: as que já estavam lá não são postadas. Só as aprovadas vão para o
 * Discord (as que a Ereemby não publica sozinha esperam aprovação, e a aprovação não gera evento).
 */
async function verificarPeloWebhook(client: Client, ligados: Ligados, marca: string | null): Promise<number> {
	const api = apiDoSite()!;
	const agora = Date.now();
	const leitura = lerLeitura();
	const primeiraVez = leitura.seqWebhook == null || leitura.apiWebhook !== api.url;
	let r: Awaited<ReturnType<typeof buscarDoWebhook>>;
	try {
		r = await buscarDoWebhook({ depois: primeiraVez ? 0 : leitura.seqWebhook!, limite: primeiraVez ? 1 : 25 });
	} catch (e) {
		avisarErroDaLeitura(e, marca);
		return 0;
	}
	erroDaLeitura = null;
	pausa = null;
	ultimoAviso = '';
	if (primeiraVez || r.ultimo < leitura.seqWebhook!) {
		// Primeira vez, ou a fila da API recomeçou (banco novo): começo do fim
		leitura.seqWebhook = r.ultimo;
		leitura.apiWebhook = api.url;
		leitura.pendentes = [];
		leitura.ate = agora;
		salvarLeitura(leitura);
		return 0;
	}
	let tratadas = 0;
	let ctx: ContextoDaAvaliacao | null = null;
	// Primeiro as que deram erro e já podem tentar de novo
	for (const p of (leitura.pendentes ?? []).filter((x) => x.seq && x.proxima <= agora).slice(0, MAX_POR_VEZ)) {
		ctx ??= await contextoDasAvaliacoes();
		if (!ctx.catalogo) break;
		let item: AvaliacaoDoWebhook | undefined;
		try {
			item = (await buscarDoWebhook({ depois: p.seq! - 1, limite: 1 })).itens.find((x) => x.seq === p.seq);
		} catch {
			break;
		}
		if (item) await tratar(ligados, await comAutor(item, client), ctx, leitura, p);
		else leitura.pendentes = leitura.pendentes!.filter((x) => x.id !== p.id);
		salvarLeitura(leitura);
		tratadas++;
	}
	for (const item of r.itens) {
		if (item.seq <= leitura.seqWebhook!) continue;
		const vale = item.aprovada && item.criadaEm >= agora - MAX_IDADE;
		if (vale) {
			if (tratadas >= MAX_POR_VEZ) break;
			ctx ??= await contextoDasAvaliacoes();
			// Sem o catálogo, as novas esperam a próxima rodada
			if (!ctx.catalogo) {
				erroDaLeitura = { tipo: 'fora', motivo: SEM_CATALOGO, em: agora, marca };
				break;
			}
			await tratar(ligados, await comAutor(item, client), ctx, leitura);
			tratadas++;
		}
		// Guardado a cada uma: se eu reiniciar no meio, as que já saíram não saem de novo
		leitura.seqWebhook = item.seq;
		if (vale) salvarLeitura(leitura);
	}
	leitura.ate = agora;
	salvarLeitura(leitura);
	return tratadas;
}

function avisarErroDaLeitura(e: unknown, marca = marcaDaChavePublica()) {
	const tipo: TipoDeErro = e instanceof ErroDaLoja ? e.tipo : 'fora';
	const motivo = e instanceof ErroDaLoja ? e.message : explicarErro(e);
	erroDaLeitura = { tipo, motivo, em: Date.now(), marca };
	// Chave recusada: espero mais (só muda quando alguém trocar a chave)
	pausa = { ate: Date.now() + (tipo === 'chave' ? 5 * 60_000 : 60_000), marca };
	if (motivo !== ultimoAviso) console.warn(`Feedbacks do site: não consegui ler as avaliações: ${motivo}`);
	ultimoAviso = motivo;
}

/**
 * Liga ou desliga os feedbacks do servidor. Ao ligar, confiro a chave lendo as avaliações e, se
 * ninguém estava lendo, marco as de agora como vistas: só as novas aparecem.
 */
export async function ligarAvaliacoes(guildId: string, ligar: boolean): Promise<ConfigAvaliacoes> {
	if (ligar && fonteDosFeedbacks() === 'webhook') {
		// Confiro a API lendo a fila; se ninguém estava lendo (ou é outra API), começo do fim dela
		const api = apiDoSite()!;
		const { ultimo } = await buscarDoWebhook({ depois: 0, limite: 1 });
		const leitura = lerLeitura();
		if (leitura.seqWebhook == null || leitura.apiWebhook !== api.url || Date.now() - (leitura.ate ?? 0) > LEITURA_VELHA) {
			leitura.seqWebhook = ultimo;
			leitura.apiWebhook = api.url;
			leitura.ate = Date.now();
			salvarLeitura(leitura);
		}
		pausa = null;
		erroDaLeitura = null;
	} else if (ligar) {
		const agora = Date.now();
		const lista = await buscarAvaliacoes({ desde: agora - MAX_IDADE, maxPaginas: PAGINAS_POR_VEZ });
		const leitura = lerLeitura();
		if (!leitura.ate || leitura.marca !== marcaDaChavePublica() || agora - leitura.ate > LEITURA_VELHA) {
			semear(leitura, lista, agora);
			salvarLeitura(leitura);
		}
		// Quem liga acabou de conferir a chave: tenta de novo logo
		pausa = null;
		erroDaLeitura = null;
	}
	const c = lerAvaliacoesDoServidor(guildId);
	if (ligar) apressarPendentes(guildId);
	c.ativo = ligar;
	c.desde = ligar ? Date.now() : null;
	c.ultimoErro = null;
	salvarAvaliacoesDoServidor(guildId, c);
	return c;
}

/**
 * Posta agora as `quantas` avaliações mais recentes que passam nos filtros (da mais velha para a
 * mais nova), menos as que já foram postadas aqui.
 */
export async function postarUltimas(guild: Guild, quantas: number): Promise<{ postadas: number; deFora: number; erro: string | null }> {
	const n = Math.min(MAX_ULTIMAS, Math.max(1, Math.floor(quantas)));
	return comTrava(trava(guild.id), async () => {
		const cfg = lerAvaliacoesDoServidor(guild.id);
		const problema = problemaDoCanalDosFeedbacks(guild, cfg);
		if (problema) return { postadas: 0, deFora: 0, erro: `falta ${problema}` };
		const lista = await avaliacoesRecentes();
		const ctx = await contextoDasAvaliacoes();
		if (!ctx.catalogo) return { postadas: 0, deFora: 0, erro: SEM_CATALOGO };
		const liberados = liberadosDo(guild.id);
		const candidatas = lista.filter((a) => passaNosFiltros(a, cfg) && !cfg.ids.includes(a.id));
		const deFora = candidatas.filter((a) => motivoParaFicarDeFora(a, ctx.catalogo, liberados)).length;
		const escolhidas = candidatas
			.filter((a) => !motivoParaFicarDeFora(a, ctx.catalogo, liberados))
			.slice(0, n)
			.reverse();
		let postadas = 0;
		for (const a of escolhidas) {
			const r = await postarNoServidor(guild, await completarAutor(a, guild.client), ctx);
			if (r === 'postada') postadas++;
			if (r === 'erro') return { postadas, deFora, erro: lerAvaliacoesDoServidor(guild.id).ultimoErro?.motivo ?? 'não consegui postar' };
		}
		return { postadas, deFora, erro: null };
	});
}

/**
 * As avaliações mais recentes da fonte de agora, da mais nova para a mais velha. Pelo webhook, só as
 * aprovadas (sem o autor: ele é procurado só para as que vão ser postadas).
 */
export async function avaliacoesRecentes(): Promise<Avaliacao[]> {
	if (fonteDosFeedbacks() === 'webhook') {
		const { itens } = await buscarDoWebhook({ ultimas: MAX_ULTIMAS });
		return itens.filter((a) => a.aprovada).reverse();
	}
	return buscarAvaliacoes({ maxPaginas: 2 });
}

/** A avaliação com o autor, quando ela veio do webhook (as da parte pública já vêm com ele). */
export const completarAutor = async (a: Avaliacao, client: Client | undefined): Promise<Avaliacao> => ('seq' in a ? comAutor(a as AvaliacaoDoWebhook, client) : a);

/** "ligado em #canal" para o painel de Produtos. */
export function situacaoDosFeedbacks(guild: Guild): string {
	const c = lerAvaliacoesDoServidor(guild.id);
	if (!c.ativo) return `${icone('cor_vermelho')} desligado`;
	const canal = canalDeTexto(guild, c.canalId);
	const problema = c.ultimoErro || erroDaLeituraAtual() || pendenciasDosFeedbacks(guild, c).length > 0;
	return `${icone('cor_verde')} ligado${canal ? ` em ${canal}` : ''}${problema ? ` · ${icone('aviso')} com problema` : ''}`;
}

/** Para os testes: esquece a espera depois de um erro da loja e as tentativas de mudar o visual. */
export function _esquecerPausa() {
	pausa = null;
	tentativasDoVisual.clear();
}

export function iniciarAvaliacoes(client: Client<true>) {
	pararAvaliacoes();
	cliente = client;
	const olhar = () => verificarAvaliacoes().catch((e) => console.error('Feedbacks do site: erro na rodada:', e));
	primeira = setTimeout(olhar, PRIMEIRA_OLHADA);
	relogio = repetir('Feedbacks do site', olhar, OLHAR_A_CADA);
}

export function pararAvaliacoes() {
	clearTimeout(primeira);
	clearInterval(relogio);
	primeira = relogio = undefined;
	cliente = undefined;
}
