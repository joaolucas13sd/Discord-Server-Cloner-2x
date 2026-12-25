import type { Client, Guild, NewsChannel, TextChannel } from 'discord.js';
import { caminhoImagem, imagemExiste, lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import type { ConfigAtualizacoes } from '../tipos';
import { codigoDe, mandar, recusado, servidorPronto } from '../util/discord';
import { comTrava } from '../util/trava';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { corDaCapa, corDoArquivo } from './cor-da-capa';
import { COR_ATUALIZACOES, PADRAO_TEXTOS_ATUALIZACAO, mensagemDaNovidade, type BannerDoPost } from './cartoes';
import { gifDaNovidade } from './demo-da-novidade';
import { ErroDaLoja, buscarCatalogo, buscarLoja, lojaConfigurada, type Catalogo } from './ereemby';
import { MODULO_ATUALIZACOES } from './ids';
import { enderecoDaNovidade, imagemDaNovidade, lerNovidades, type Novidade } from './novidades';
import { problemaDoCanalDosPosts } from './produtos';
import { esquecerTema, lerArquivoDasNovidades, temaConectado } from './tema';
import { repetir } from '../util/acompanhar';

/**
 * Atualizações do site: cada atualização nova na página Novidades do site (a lista RN_NOVIDADES
 * do tema) vira uma mensagem no canal escolhido, no estilo dos change-logs, com o botão Conferir
 * Atualização. Olho o site a cada 3 minutos; ao ligar, as que já estavam lá não viram post.
 */

export const INTERVALO_ATUALIZACOES = 3 * 60_000;
const PRIMEIRA_OLHADA = 30_000;
/** Posts por olhada: o resto sai nas próximas, para não lotar o canal de uma vez. */
export const MAX_POR_VEZ = 3;
/**
 * Mais que isso de atualizações desconhecidas de uma vez não é novidade: a lista do site foi trocada
 * (as antigas ganharam ids novos). Elas ficam como vistas, sem post, para não lotar o canal.
 */
export const MAX_NOVAS = 10;
const MAX_VISTAS = 2000;
const MAX_HISTORICO = 5;
/** Por quanto tempo o painel reaproveita a lista lida do site. */
const VALIDADE = 60_000;

export const padraoAtualizacoes = (): ConfigAtualizacoes => ({
	ativo: false,
	canalId: null,
	cor: COR_ATUALIZACOES,
	cargoId: null,
	banner: null,
	animacao: true,
	textos: { ...PADRAO_TEXTOS_ATUALIZACAO },
	vistas: null,
	ultimoErro: null,
	pulou: null,
	historico: [],
});
export const lerAtualizacoes = (guildId: string) => lerModulo(guildId, MODULO_ATUALIZACOES, padraoAtualizacoes);
export const salvarAtualizacoes = (guildId: string, c: ConfigAtualizacoes) => salvarModulo(guildId, MODULO_ATUALIZACOES, c);

/** A olhada do site e as mudanças do painel: uma de cada vez por servidor (separado dos Produtos). */
const travar = <T>(guildId: string, fazer: () => Promise<T>) => comTrava(`atu:${guildId}`, fazer);

/** Junta ids às vistas, do mais antigo para o mais novo (as mais antigas saem quando passa do limite). */
function juntar(vistas: string[], ids: string[]): string[] {
	const lista = [...vistas];
	const tem = new Set(lista);
	for (const id of ids) {
		if (tem.has(id)) continue;
		tem.add(id);
		lista.push(id);
	}
	return lista.slice(-MAX_VISTAS);
}

/** As do site, da mais antiga para a mais nova. */
const idsDoSite = (novidades: Novidade[]) => [...novidades].reverse().map((n) => n.id);

// ---------- A lista do site ----------

interface ListaDoSite {
	novidades: Novidade[];
	/** O arquivo do tema de onde ela veio (ex.: assets/rn-novidades2.js). */
	arquivo: string;
	em: number;
}

let lista: ListaDoSite | null = null;
let buscando: Promise<ListaDoSite> | null = null;

/** As atualizações da página Novidades (a mais nova primeiro). Reaproveita a última leitura por 1 minuto, a não ser com `atualizar`. */
export async function buscarNovidades({ atualizar = false } = {}): Promise<ListaDoSite> {
	if (!atualizar && lista && Date.now() - lista.em < VALIDADE) return lista;
	buscando ??= (async () => {
		const { arquivo, conteudo } = await lerArquivoDasNovidades();
		let novidades: Novidade[];
		try {
			novidades = lerNovidades(conteudo);
		} catch (e) {
			throw new ErroDaLoja(`não consegui ler a lista de novidades em ${arquivo} (${e instanceof Error ? e.message : String(e)})`, 'fora');
		}
		lista = { novidades, arquivo, em: Date.now() };
		return lista;
	})().finally(() => {
		buscando = null;
	});
	return buscando;
}

/** A última lista lida (mesmo vencida), sem pedir de novo. */
buscarNovidades.agora = (): ListaDoSite | null => lista;

/** Esquece a lista e o arquivo (ex.: depois de trocar o token do tema). */
export function esquecerNovidades() {
	lista = null;
	esquecerTema();
}

// ---------- Os posts ----------

/** O que o post precisa saber da loja: o endereço do site, o nome e os produtos (para os links e as imagens). */
interface Contexto {
	site: string;
	loja: string;
	cat: Catalogo | null;
}

/** O endereço do site e o nome da loja conectada. */
async function dadosDoSite(): Promise<{ site: string; loja: string } | null> {
	if (!lojaConfigurada()) return null;
	const loja = await buscarLoja().catch(() => buscarLoja.agora());
	try {
		return loja ? { site: new URL(loja.url).origin, loja: loja.name.trim() || 'loja' } : null;
	} catch {
		return null;
	}
}

/** Lê a loja para montar os posts (só quando tem post para fazer). */
async function lerContexto(): Promise<Contexto | { erro: string }> {
	const dados = await dadosDoSite();
	if (!dados) return { erro: lojaConfigurada() ? 'não consegui ler o endereço do site (a loja não respondeu)' : 'falta conectar a loja (Conectar loja, no painel de Produtos)' };
	const cat = await buscarCatalogo().catch(() => buscarCatalogo.agora() ?? null);
	return { ...dados, cat };
}

/** O nome do GIF da demonstração no post. */
export const ARQUIVO_DA_ANIMACAO = 'atualizacao.gif';
/** O Discord aceita anexos de até 10 MB; um GIF maior que isso (não deve acontecer) fica de fora. */
const MAX_ANIMACAO = 8 * 1024 * 1024;

/**
 * O banner do post: com a animação ligada, a demonstração animada da atualização (a da página
 * Novidades, em GIF); sem ela (ou se a atualização não tem demonstração), o banner escolhido no
 * painel ou a imagem do produto da atualização.
 */
async function bannerDoPost(n: Novidade, cfg: ConfigAtualizacoes, ctx: Contexto): Promise<BannerDoPost | null> {
	if (cfg.animacao) {
		const gif = await gifDaNovidade(n, new URL(ctx.site).host, ctx.loja);
		if (gif && gif.length <= MAX_ANIMACAO) return { url: `attachment://${ARQUIVO_DA_ANIMACAO}`, arquivo: { conteudo: gif, nome: ARQUIVO_DA_ANIMACAO } };
	}
	const b = cfg.banner;
	if (b?.arquivo && imagemExiste(b.arquivo)) {
		const nome = `banner.${b.arquivo.split('.').pop()}`;
		return { url: `attachment://${nome}`, arquivo: { conteudo: caminhoImagem(b.arquivo), nome } };
	}
	if (b?.url) return { url: b.url };
	const foto = imagemDaNovidade(n, ctx.cat);
	return foto ? { url: foto } : null;
}

/**
 * A cor da barra: a que mais aparece no banner do post. Se ele não dá para ler (o GIF da
 * animação), a da foto do produto da atualização; sem nenhuma, a cor do painel.
 */
export async function corDaAtualizacao(n: Novidade, banner: BannerDoPost | null, cfg: Pick<ConfigAtualizacoes, 'cor'>, ctx: Pick<Contexto, 'cat'>): Promise<number> {
	const doBanner = banner ? await (banner.arquivo ? corDoArquivo(banner.arquivo.conteudo) : corDaCapa(banner.url)) : null;
	if (doBanner !== null) return doBanner;
	const foto = imagemDaNovidade(n, ctx.cat);
	const daFoto = foto && foto !== banner?.url ? await corDaCapa(foto) : null;
	return daFoto ?? cfg.cor;
}

/** O post de uma atualização (o mesmo do canal e da prévia). */
export async function montarPost(guild: Guild, cfg: ConfigAtualizacoes, n: Novidade, ctx: Contexto, comBanner = true) {
	const cargoId = cfg.cargoId && guild.roles.cache.has(cfg.cargoId) ? cfg.cargoId : null;
	const banner = comBanner ? await bannerDoPost(n, cfg, ctx) : null;
	const cor = await corDaAtualizacao(n, banner, cfg, ctx);
	const post = mensagemDaNovidade(n, enderecoDaNovidade(n, ctx.site, ctx.cat), banner, { cor, cargoId, textos: cfg.textos, loja: ctx.loja, guild });
	return { post, banner };
}

type Postado = ConfigAtualizacoes['historico'][number];

/** `codigo`: o mesmo código nos minutos seguintes não posta de novo (veja umaVezSo). */
async function postar(canal: TextChannel | NewsChannel, guild: Guild, cfg: ConfigAtualizacoes, n: Novidade, ctx: Contexto, codigo?: string): Promise<Postado> {
	const { post, banner } = await montarPost(guild, cfg, n, ctx);
	let msg;
	try {
		msg = await mandar(canal, post, { codigo, vezes: 1 });
	} catch (e) {
		// Sem o banner, se foi ele que o Discord recusou
		if (!banner || !recusado(e)) throw e;
		msg = await mandar(canal, (await montarPost(guild, cfg, n, ctx, false)).post, { codigo, vezes: 1 });
	}
	return { em: Date.now(), nome: n.titulo, url: msg.url };
}

interface Resultado {
	/** Ids que passam a contar como vistos. */
	vistas?: string[];
	postados?: Postado[];
	/** Quantas ficaram como vistas sem post (muitas de uma vez). */
	pulou?: number;
	erro: string | null;
}

/** Guarda o resultado da olhada (sem sobrescrever o que o painel mudou nesse meio-tempo). */
function anotar(alvo: Guild | { id: string; name: string }, r: Resultado) {
	const guild = 'client' in alvo ? alvo : null;
	const c = lerAtualizacoes(alvo.id);
	let mudou = false;
	if (r.vistas) {
		c.vistas = juntar(c.vistas ?? [], r.vistas);
		mudou = true;
	}
	if (r.postados?.length) {
		c.historico = [...[...r.postados].reverse(), ...c.historico].slice(0, MAX_HISTORICO);
		c.pulou = null;
		mudou = true;
		if (guild) for (const x of r.postados) void registrarEvento(guild, 'atualizacoes.post', { linhas: [['Post', `${escrito(x.nome)} · [ver a mensagem](${x.url})`]] });
	}
	if (r.pulou) {
		c.pulou = { em: Date.now(), quantas: r.pulou };
		console.warn(`Atualizações do site em "${alvo.name}": ${r.pulou} atualizações desconhecidas de uma vez (a lista foi trocada?); ficaram como vistas, sem post.`);
		mudou = true;
	}
	if ((r.erro ?? null) !== (c.ultimoErro?.motivo ?? null)) {
		c.ultimoErro = r.erro ? { em: Date.now(), motivo: r.erro } : null;
		if (r.erro) {
			console.warn(`Atualizações do site em "${alvo.name}": ${r.erro}`);
			if (guild) void registrarEvento(guild, 'atualizacoes.erro', { cor: COR_DO_LOG.ruim, linhas: [['Motivo', escrito(r.erro)]] });
		}
		mudou = true;
	}
	if (mudou) salvarAtualizacoes(alvo.id, c);
}

async function olharServidor(guild: Guild, novidades: Novidade[], contexto: () => Promise<Contexto | { erro: string }>) {
	const cfg = lerAtualizacoes(guild.id);
	if (!cfg.ativo) return;
	// Primeira olhada depois de ligar (o site não tinha respondido): o que já está lá não vira post
	if (cfg.vistas === null) return anotar(guild, { vistas: idsDoSite(novidades), erro: null });
	const vistas = new Set(cfg.vistas);
	const novas = novidades.filter((n) => !vistas.has(n.id)).reverse();
	if (!novas.length) return anotar(guild, { erro: null });
	if (novas.length > MAX_NOVAS) return anotar(guild, { vistas: novas.map((n) => n.id), pulou: novas.length, erro: null });
	const falta = problemaDoCanalDosPosts(guild, cfg);
	if (falta) return anotar(guild, { erro: `falta ${falta}` });
	const ctx = await contexto();
	if ('erro' in ctx) return anotar(guild, { erro: ctx.erro });
	const canal = canalDeTexto(guild, cfg.canalId)!;
	const r: Required<Omit<Resultado, 'pulou'>> = { vistas: [], postados: [], erro: null };
	for (const n of novas.slice(0, MAX_POR_VEZ)) {
		try {
			r.postados.push(await postar(canal, guild, cfg, n, ctx, codigoDe('novidade', canal.id, n.id)));
			r.vistas.push(n.id);
		} catch (e) {
			// O Discord recusa esse post sempre: pula ele, senão a fila trava nele
			if (recusado(e)) r.vistas.push(n.id);
			r.erro = `não consegui postar “${n.titulo}”: ${explicarErro(e)}`;
			break;
		}
	}
	anotar(guild, r);
}

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let olhando = false;

const comAtualizacoesLigadas = () => servidoresComModulo(MODULO_ATUALIZACOES).filter((id) => verModulo<ConfigAtualizacoes>(id, MODULO_ATUALIZACOES)?.ativo);

/** Olha a página Novidades e posta o que for novo em cada servidor com as atualizações ligadas. */
export async function verificarAtualizacoes(client = cliente): Promise<void> {
	if (olhando || !client) return;
	const servidores = comAtualizacoesLigadas();
	if (!servidores.length) return;
	olhando = true;
	try {
		const avisar = (erro: string) => {
			for (const id of servidores) anotar(client.guilds.cache.get(id) ?? { id, name: id }, { erro });
		};
		if (!temaConectado()) return avisar('falta conectar o tema do site (o dono do bot, em Conectar tema)');
		let novidades: Novidade[];
		try {
			novidades = (await buscarNovidades({ atualizar: true })).novidades;
		} catch (e) {
			return avisar(e instanceof ErroDaLoja ? e.message : 'não consegui ler a página Novidades do site');
		}
		// A loja só é lida se algum servidor tiver post para fazer
		let ctx: Promise<Contexto | { erro: string }> | undefined;
		const contexto = () => (ctx ??= lerContexto());
		for (const id of servidores) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			await travar(id, () => olharServidor(guild, novidades, contexto)).catch((e) => console.error(`Erro nas atualizações do site em "${guild.name}":`, e));
		}
	} finally {
		olhando = false;
	}
}

export function iniciarAtualizacoes(client: Client<true>) {
	pararAtualizacoes();
	cliente = client;
	primeira = setTimeout(() => void verificarAtualizacoes(), PRIMEIRA_OLHADA);
	relogio = repetir('Atualizações do site', () => verificarAtualizacoes(), INTERVALO_ATUALIZACOES);
}

export function pararAtualizacoes() {
	clearTimeout(primeira);
	clearInterval(relogio);
	primeira = relogio = undefined;
	cliente = undefined;
}

// ---------- Mudanças pelo painel ----------

/** O que falta para as atualizações saírem (vazio = tudo certo). */
export function pendenciasDasAtualizacoes(guild: Guild, cfg: ConfigAtualizacoes): string[] {
	const falta: string[] = [];
	if (!temaConectado()) falta.push('conectar o tema do site (o dono do bot, em **Conectar tema**)');
	if (!lojaConfigurada()) falta.push('conectar a loja (em **Conectar loja**, no painel de Produtos)');
	const canal = problemaDoCanalDosPosts(guild, cfg);
	if (canal) falta.push(canal);
	return falta;
}

/**
 * Liga ou desliga. Ao ligar, as atualizações que já estão no site ficam como vistas: devolve
 * quantas eram, o motivo de o site não ter respondido (aí a primeira olhada faz isso) ou, com o
 * token recusado, o erro (e não liga).
 */
export function ligarAtualizacoes(guild: Guild, ligar: boolean): Promise<{ vistas: number } | { semSite: string } | { erro: string } | null> {
	return travar(guild.id, async () => {
		if (!ligar) {
			const c = lerAtualizacoes(guild.id);
			c.ativo = false;
			c.ultimoErro = null;
			salvarAtualizacoes(guild.id, c);
			return null;
		}
		let r: { vistas: number } | { semSite: string };
		let ids: string[] | null = null;
		try {
			const { novidades } = await buscarNovidades({ atualizar: true });
			ids = idsDoSite(novidades);
			r = { vistas: novidades.length };
		} catch (e) {
			if (e instanceof ErroDaLoja && (e.tipo === 'chave' || e.tipo === 'sem_chave')) return { erro: e.message };
			r = { semSite: e instanceof ErroDaLoja ? e.message : 'não consegui ler a página Novidades do site' };
		}
		// Lê de novo: o painel pode ter mudado algo enquanto o site respondia
		const c = lerAtualizacoes(guild.id);
		c.ativo = true;
		c.ultimoErro = null;
		c.pulou = null;
		c.vistas = ids ? juntar(c.vistas ?? [], ids) : null;
		salvarAtualizacoes(guild.id, c);
		return r;
	});
}

/** Posta uma atualização agora (pelo painel), fora da vez. Ela passa a contar como vista. */
export function postarAgora(guild: Guild, id: string): Promise<{ ok: true; nome: string; url: string } | { erro: string }> {
	return travar(guild.id, async () => {
		const cfg = lerAtualizacoes(guild.id);
		const falta = problemaDoCanalDosPosts(guild, cfg);
		if (falta) return { erro: `falta ${falta}` };
		let novidades: Novidade[];
		try {
			novidades = (await buscarNovidades()).novidades;
		} catch (e) {
			return { erro: e instanceof ErroDaLoja ? e.message : 'não consegui ler a página Novidades do site' };
		}
		const n = novidades.find((x) => x.id === id);
		if (!n) return { erro: 'essa atualização não está mais na página Novidades' };
		const ctx = await lerContexto();
		if ('erro' in ctx) return { erro: ctx.erro };
		let postado: Postado;
		try {
			postado = await postar(canalDeTexto(guild, cfg.canalId)!, guild, cfg, n, ctx);
		} catch (e) {
			return { erro: explicarErro(e) };
		}
		// Sem a primeira olhada ainda, as outras continuam esperando por ela
		anotar(guild, { vistas: lerAtualizacoes(guild.id).vistas === null ? undefined : [n.id], postados: [postado], erro: null });
		return { ok: true as const, nome: postado.nome, url: postado.url };
	});
}

/** A prévia: o post da atualização mais nova do site, para mostrar só a quem pediu. */
export async function previaDaNovidade(guild: Guild): Promise<{ post: Awaited<ReturnType<typeof montarPost>>['post']; nome: string } | { erro: string }> {
	let novidades: Novidade[];
	try {
		novidades = (await buscarNovidades()).novidades;
	} catch (e) {
		return { erro: e instanceof ErroDaLoja ? e.message : 'não consegui ler a página Novidades do site' };
	}
	const n = novidades[0];
	if (!n) return { erro: 'a página Novidades ainda não tem nenhuma atualização' };
	const ctx = await lerContexto();
	if ('erro' in ctx) return { erro: ctx.erro };
	return { post: (await montarPost(guild, lerAtualizacoes(guild.id), n, ctx)).post, nome: n.titulo };
}

/** Linha do painel de Produtos. */
export function situacaoDasAtualizacoes(guild: Guild): string {
	const c = verModulo<ConfigAtualizacoes>(guild.id, MODULO_ATUALIZACOES);
	if (!c?.ativo) return `${icone('cor_vermelho')} desligado`;
	const canal = canalDeTexto(guild, c.canalId ?? null);
	return `${icone('cor_verde')} ligado${canal ? ` em ${canal}` : ''}${c.ultimoErro ? ` · ${icone('aviso')} com problema` : ''}`;
}
