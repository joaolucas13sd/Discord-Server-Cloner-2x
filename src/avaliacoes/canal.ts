import { PermissionFlagsBits, type Client, type Guild } from 'discord.js';
import { GLOBAL, lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { lerDivulgacao } from '../loja/divulgacao';
import { ErroDaLoja, buscarCatalogo, buscarLoja, lojaConfigurada, type TipoDeErro } from '../loja/ereemby';
import { buscarAvaliacoes, buscarLojaPublica, linkHttp, lojaPublicaAgora, marcaDaChavePublica, temChavePublica, type Avaliacao } from '../loja/loja-publica';
import { comTrava } from '../loja/produtos';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerVendas } from '../vendas/dados';
import {
	MAX_IDS_GUARDADOS,
	MODULO_AVALIACOES,
	MODULO_LEITURA_DAS_AVALIACOES,
	lerAvaliacoesDoServidor,
	padraoLeituraDasAvaliacoes,
	salvarAvaliacoesDoServidor,
	type ConfigAvaliacoes,
	type LeituraDasAvaliacoes,
} from './dados';
import { mensagemDaAvaliacao, motivoParaFicarDeFora, passaNosFiltros, type ContextoDaAvaliacao } from './mensagem';

/**
 * Feedbacks do site: a cada minuto leio na Ereemby as avaliações aprovadas da loja e posto cada uma
 * nova, numa embed, no canal escolhido de cada servidor.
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
/**
 * Avaliações que deram erro em algum servidor (o Discord falhou, ou falta permissão no canal): tento
 * de novo nas próximas rodadas, só nesses servidores, até MAX_TENTATIVAS vezes. Os outros servidores
 * não recebem de novo (cada um guarda as que já postou).
 */
const comErro = new Map<string, { vezes: number; servidores: Set<string> }>();
const MAX_TENTATIVAS = 3;

/** O último erro ao ler as avaliações, com a marca da chave que deu o erro. */
export let erroDaLeitura: { tipo: TipoDeErro; motivo: string; em: number; marca: string | null } | null = null;

/** O erro da leitura que o painel mostra: só o da chave de agora (sem chave, ou com outra, ele não vale mais). */
export function erroDaLeituraAtual() {
	const marca = marcaDaChavePublica();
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

/** O que falta no canal para postar os feedbacks (null = tudo certo). */
export function problemaDoCanalDosFeedbacks(guild: Guild, cfg: Pick<ConfigAvaliacoes, 'canalId'>): string | null {
	if (!cfg.canalId) return 'escolher o canal dos feedbacks';
	const canal = canalDeTexto(guild, cfg.canalId);
	if (!canal) return 'escolher outro canal (o escolhido não existe mais)';
	const eu = guild.members.me;
	if (!eu) return 'me achar no servidor (tente de novo em instantes)';
	const p = canal.permissionsFor(eu);
	const sem = [
		!p.has(PermissionFlagsBits.ViewChannel) && 'Ver canal',
		!p.has(PermissionFlagsBits.SendMessages) && 'Enviar mensagens',
		// Sem ela, o Discord tira a embed da mensagem
		!p.has(PermissionFlagsBits.EmbedLinks) && 'Inserir links',
	].filter(Boolean);
	return sem.length ? `me dar permissão em ${canal}: ${sem.join(', ')}` : null;
}

export function pendenciasDosFeedbacks(guild: Guild, cfg: ConfigAvaliacoes): string[] {
	const falta: string[] = [];
	if (!lojaConfigurada()) falta.push('conectar a loja');
	if (!temChavePublica()) falta.push('colocar a chave pública da loja');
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
			const enviada = await canal.send(mensagemDaAvaliacao(a, ctx, cfg));
			const atual = lerAvaliacoesDoServidor(guild.id);
			atual.postadas++;
			atual.ids = [...atual.ids.filter((id) => id !== a.id), a.id].slice(-MAX_IDS_GUARDADOS);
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

/** Os servidores com os feedbacks do site ligados. */
function servidoresLigados(client: Client): Guild[] {
	return servidoresComModulo(MODULO_AVALIACOES).flatMap((id) => {
		const c = verModulo<ConfigAvaliacoes>(id, MODULO_AVALIACOES);
		const guild = c?.ativo && c.canalId ? client.guilds.cache.get(id) : undefined;
		return guild?.available ? [guild] : [];
	});
}

/** Lê as avaliações novas e posta cada uma nos servidores ligados. Devolve quantas foram tratadas. */
export async function verificarAvaliacoes(client = cliente): Promise<number> {
	// Sem a loja conectada não há catálogo: as regras do Discord não podem ser conferidas
	if (olhando || !client || !temChavePublica() || !lojaConfigurada()) return 0;
	const marca = marcaDaChavePublica();
	// Com outra chave (trocada no painel ou no .env), tento de novo na hora
	if (pausa && Date.now() < pausa.ate && pausa.marca === marca) return 0;
	const ligados = servidoresLigados(client);
	if (!ligados.length) return 0;
	olhando = true;
	try {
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
		const novas = lista.filter((a) => !Object.hasOwn(leitura.vistas, a.id)).sort((x, y) => x.criadaEm - y.criadaEm);
		const agoraVai = novas.slice(0, MAX_POR_VEZ);
		if (agoraVai.length) {
			const ctx = await contextoDasAvaliacoes();
			// Sem o catálogo, as novas esperam a próxima rodada (continuam sem ser vistas)
			if (!ctx.catalogo) {
				erroDaLeitura = { tipo: 'fora', motivo: SEM_CATALOGO, em: agora, marca };
				return 0;
			}
			for (const a of agoraVai) {
				const antes = comErro.get(a.id);
				const deramErro = new Set<string>();
				for (const guild of antes ? ligados.filter((g) => antes.servidores.has(g.id)) : ligados) {
					const r = await comTrava(trava(guild.id), () => postarNoServidor(guild, a, ctx)).catch((e: unknown): ResultadoDoPost => {
						console.warn(`Feedbacks do site em "${guild.name}": ${explicarErro(e)}`);
						return 'erro';
					});
					if (r === 'erro') deramErro.add(guild.id);
				}
				const vezes = (antes?.vezes ?? 0) + 1;
				if (deramErro.size && vezes < MAX_TENTATIVAS) comErro.set(a.id, { vezes, servidores: deramErro });
				else {
					comErro.delete(a.id);
					leitura.vistas[a.id] = a.criadaEm;
				}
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

function avisarErroDaLeitura(e: unknown) {
	const tipo: TipoDeErro = e instanceof ErroDaLoja ? e.tipo : 'fora';
	const motivo = e instanceof ErroDaLoja ? e.message : explicarErro(e);
	erroDaLeitura = { tipo, motivo, em: Date.now(), marca: marcaDaChavePublica() };
	// Chave recusada: espero mais (só muda quando alguém trocar a chave)
	pausa = { ate: Date.now() + (tipo === 'chave' ? 5 * 60_000 : 60_000), marca: marcaDaChavePublica() };
	if (motivo !== ultimoAviso) console.warn(`Feedbacks do site: não consegui ler as avaliações: ${motivo}`);
	ultimoAviso = motivo;
}

/**
 * Liga ou desliga os feedbacks do servidor. Ao ligar, confiro a chave lendo as avaliações e, se
 * ninguém estava lendo, marco as de agora como vistas: só as novas aparecem.
 */
export async function ligarAvaliacoes(guildId: string, ligar: boolean): Promise<ConfigAvaliacoes> {
	if (ligar) {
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
		const lista = await buscarAvaliacoes({ maxPaginas: 2 });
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
			const r = await postarNoServidor(guild, a, ctx);
			if (r === 'postada') postadas++;
			if (r === 'erro') return { postadas, deFora, erro: lerAvaliacoesDoServidor(guild.id).ultimoErro?.motivo ?? 'não consegui postar' };
		}
		return { postadas, deFora, erro: null };
	});
}

/** "ligado em #canal" para o painel de Produtos. */
export function situacaoDosFeedbacks(guild: Guild): string {
	const c = lerAvaliacoesDoServidor(guild.id);
	if (!c.ativo) return `${icone('cor_vermelho')} desligado`;
	const canal = canalDeTexto(guild, c.canalId);
	const problema = c.ultimoErro || erroDaLeituraAtual() || pendenciasDosFeedbacks(guild, c).length > 0;
	return `${icone('cor_verde')} ligado${canal ? ` em ${canal}` : ''}${problema ? ` · ${icone('aviso')} com problema` : ''}`;
}

/** Para os testes: esquece a espera depois de um erro da loja e as tentativas que faltam. */
export function _esquecerPausa() {
	pausa = null;
	comErro.clear();
}

export function iniciarAvaliacoes(client: Client<true>) {
	pararAvaliacoes();
	cliente = client;
	primeira = setTimeout(() => void verificarAvaliacoes(), PRIMEIRA_OLHADA);
	relogio = setInterval(() => void verificarAvaliacoes(), OLHAR_A_CADA);
}

export function pararAvaliacoes() {
	clearTimeout(primeira);
	clearInterval(relogio);
	primeira = relogio = undefined;
	cliente = undefined;
}
