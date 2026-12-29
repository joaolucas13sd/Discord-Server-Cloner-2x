import {
	ButtonStyle,
	ComponentType,
	parseEmoji,
	type APIButtonComponentWithCustomId,
	type Client,
	type Guild,
	type NewsChannel,
	type TextChannel,
} from 'discord.js';
import { lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { quemFez } from '../logs/autor';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import type { ConfigJogos, ConfigOutros, ConfigPostagem, ConfigProdutos, ContaVista, VistosDaLoja } from '../tipos';
import { problemaDoCanal } from '../util/canais';
import { codigoDe, falhaPassageira, mandar, recusado, sumiu, servidorPronto } from '../util/discord';
import { comTrava } from '../util/trava';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import {
	COR_CONTAS,
	COR_JOGOS,
	COR_PRODUTOS,
	PADRAO_TEXTOS_JOGO,
	PADRAO_TEXTOS_PRODUTO,
	mensagemDaConta,
	mensagemDoJogo,
	type DadosDoJogo,
	type DadosDoPost,
	type EstadoDaConta,
} from './cartoes';
import { corDaCapa } from './cor-da-capa';
import { ErroDaLoja, buscarCatalogo, buscarLoja, lojaConfigurada, type Catalogo, type Produto, lojaNaoRespondeu } from './ereemby';
import { ID_LOJA, MODULO_ATUALIZACOES } from './ids';
import { MODULO_JOGOS_NO_TEMPO, anotarJogoPostado } from './jogos-tempo-dados';
import {
	acharItem,
	analisarConta,
	appDaSteam,
	codigoDoItem,
	imagemDoJogo,
	itemDoProduto,
	itensDaLoja,
	nomeDaConta,
	semImagens,
	siglaDaLoja,
	temEstoque,
	temImagens,
	type Conta,
	type ItemDaLoja,
} from './itens';
import { cartaoDaConta } from './minecraft';
import { repetir } from '../util/acompanhar';

/**
 * Produtos: posts automáticos da loja na Ereemby. Produtos: cada produto novo na loja (com
 * estoque) vira um post, menos os jogos da Steam e as contas. Jogos: cada jogo novo na loja (com
 * estoque) vira um post. Contas: cada conta nova no estoque vira um post com Comprar, que muda
 * para Vendido quando o estoque acaba. Olho a loja a cada 2 minutos; ao ligar, o que já estava lá
 * não vira post (só o que entrar depois).
 */

export const MODULO_PRODUTOS = 'produtos';
const MODULO_VISTOS = 'produtos_vistos';
/** "outros" são os posts de Produtos (produtos novos que não são jogos nem contas). */
export type TipoDePost = 'outros' | 'jogos' | 'contas';
/** Na ordem do painel: Produtos no topo. */
export const TIPOS_DE_POST: readonly TipoDePost[] = ['outros', 'jogos', 'contas'];
export const INTERVALO_PRODUTOS = 2 * 60_000;
const PRIMEIRA_OLHADA = 20_000;
/** Posts de cada tipo por olhada: o resto sai nas próximas, para não lotar o canal de uma vez. */
export const MAX_POR_VEZ = 5;
const MAX_VISTOS = 5000;
const MAX_HISTORICO = 5;
/** Produtos novos esperando estoque que vêm com o estoque exato a cada olhada (cada um custa um pedido à loja). */
const MAX_ESPERANDO = 10;

const COR_PADRAO: Record<TipoDePost, number> = { outros: COR_PRODUTOS, jogos: COR_JOGOS, contas: COR_CONTAS };

const padraoPostagem = (tipo: TipoDePost): ConfigPostagem => ({
	ativo: false,
	canalId: null,
	produtos: [],
	escolheuProdutos: false,
	cor: COR_PADRAO[tipo],
	cargoId: null,
	ultimoErro: null,
	historico: [],
});
export const padraoProdutos = (): ConfigProdutos => ({
	outros: { ...padraoPostagem('outros'), corDaCapa: true, textos: { ...PADRAO_TEXTOS_PRODUTO }, categoriasDeFora: null },
	jogos: { ...padraoPostagem('jogos'), corDaCapa: true, textos: { ...PADRAO_TEXTOS_JOGO } },
	contas: padraoPostagem('contas'),
});
export const lerProdutos = (guildId: string) => lerModulo(guildId, MODULO_PRODUTOS, padraoProdutos);
export const salvarProdutos = (guildId: string, c: ConfigProdutos) => salvarModulo(guildId, MODULO_PRODUTOS, c);
const padraoVistos = (): VistosDaLoja => ({ outros: null, jogos: null, contas: null });
export const lerVistos = (guildId: string) => lerModulo(guildId, MODULO_VISTOS, padraoVistos);
const salvarVistos = (guildId: string, v: VistosDaLoja) => salvarModulo(guildId, MODULO_VISTOS, v);

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase();

/** Sugestão: Jogos = produtos com "jogo" no nome (ou numa categoria de jogos); Contas = os das categorias de contas. */
export function sugerirProdutos(cat: Catalogo, tipo: Exclude<TipoDePost, 'outros'>): string[] {
	const aVenda = cat.produtos.filter((p) => p.active);
	const categoria = (p: (typeof aVenda)[number]) => normalizar(cat.categorias.get(p.category_id ?? '') ?? '');
	if (tipo === 'jogos') {
		const jogo = /\b(jogos?|games?)\b/;
		const porNome = aVenda.filter((p) => jogo.test(normalizar(p.name)) && !/\bcontas?\b/.test(normalizar(p.name)));
		const lista = porNome.length ? porNome : aVenda.filter((p) => /\b(jogos?|games?|steam)\b/.test(categoria(p)) && !/\bcontas?\b/.test(categoria(p)));
		return lista.map((p) => p.id);
	}
	const porCategoria = aVenda.filter((p) => /\bcontas?\b/.test(categoria(p)));
	return (porCategoria.length ? porCategoria : aVenda.filter((p) => /\bcontas?\b/.test(normalizar(p.name)))).map((p) => p.id);
}

// ---------- O que fica de fora dos posts de Produtos ----------

/** Jogos, games, Steam ou contas no nome da categoria. */
const DE_JOGOS_OU_CONTAS = /\b(jogos?|games?|steam|contas?)\b/;

/** As categorias de jogos e de contas, pelo nome: as que ficam de fora dos posts de Produtos se ninguém escolher outras. */
export const categoriasDeJogosEContas = (cat: Catalogo): string[] =>
	[...cat.categorias].filter(([, nome]) => DE_JOGOS_OU_CONTAS.test(normalizar(nome))).map(([id]) => id);

/** As categorias que ficam de fora dos posts de Produtos (as escolhidas, ou as de jogos e de contas). */
export const categoriasDeFora = (cat: Catalogo, cfg: Pick<ConfigOutros, 'categoriasDeFora'>) => new Set(cfg.categoriasDeFora ?? categoriasDeJogosEContas(cat));

/** A imagem do produto (ou de uma variação) vem da Steam: é um jogo. */
const temCapaDaSteam = (p: Produto, cat: Catalogo) =>
	(p.images ?? []).some((x) => appDaSteam(x.url) !== null) || (cat.porProduto.get(p.id) ?? []).some((v) => appDaSteam(v.image) !== null);

/** jogos/contas: dos posts de Jogos ou de Contas; categoria: de uma categoria de fora; steam: jogo da Steam (pela imagem); conta: "conta" no nome. */
export type MotivoDeFora = 'jogos' | 'contas' | 'categoria' | 'steam' | 'conta';

/** Por que um produto não vira post de Produtos (null = ele vira): os jogos da Steam e as contas têm os posts deles. */
export function motivoDeFora(p: Produto, cat: Catalogo, c: Pick<ConfigProdutos, 'outros' | 'jogos' | 'contas'>, fora = categoriasDeFora(cat, c.outros)): MotivoDeFora | null {
	if (c.jogos.produtos.includes(p.id)) return 'jogos';
	if (c.contas.produtos.includes(p.id)) return 'contas';
	if (p.category_id && fora.has(p.category_id)) return 'categoria';
	if (temCapaDaSteam(p, cat)) return 'steam';
	if (/\bcontas?\b/.test(normalizar(p.name))) return 'conta';
	return null;
}

/** Os produtos à venda que podem virar post de Produtos agora (com estoque), do mais novo para o mais antigo. */
export function produtosParaPostar(cat: Catalogo, c: ConfigProdutos): ItemDaLoja[] {
	const fora = categoriasDeFora(cat, c.outros);
	return cat.produtos
		.filter((p) => p.active && !motivoDeFora(p, cat, c, fora))
		.flatMap((p) => itemDoProduto(cat, p) ?? [])
		.filter(temEstoque)
		.sort((a, b) => b.criadoEm - a.criadoEm);
}

/** O nome da loja para os posts (o já buscado, se a Ereemby não responder agora). */
export async function nomeDaLoja(): Promise<string> {
	try {
		return (await buscarLoja()).name.trim() || 'loja';
	} catch {
		return buscarLoja.agora()?.name.trim() || 'loja';
	}
}

// ---------- Uma coisa por vez em cada servidor ----------

// ---------- O que já foi visto ----------

/** Marca o que a loja tem agora como visto: ao ligar (ou ao mudar os produtos), só o que vier depois vira post. */
export function fotografar(v: VistosDaLoja, tipo: Exclude<TipoDePost, 'outros'>, itens: ItemDaLoja[]) {
	if (tipo === 'jogos') {
		v.jogos = [...new Set([...(v.jogos ?? []), ...itens.map((i) => i.id)])].slice(-MAX_VISTOS);
		return;
	}
	const contas = (v.contas ??= {});
	for (const i of itens) {
		if (i.qtd === null) continue;
		const vista = contas[i.id];
		if (vista) vista.qtd = i.qtd;
		else contas[i.id] = { qtd: i.qtd };
	}
}

/** Nos posts de Produtos, todos os produtos da loja de agora ficam como vistos (até os desativados: voltar à venda não é ser novo). */
export function fotografarProdutos(v: VistosDaLoja, cat: Catalogo) {
	v.outros = [...new Set([...(v.outros ?? []), ...cat.produtos.map((p) => p.id)])].slice(-MAX_VISTOS);
}

function marcarRefazer(v: VistosDaLoja, tipo: TipoDePost) {
	v.refazer = [...new Set([...(v.refazer ?? []), tipo])];
}

function tirarRefazer(v: VistosDaLoja, tipo: TipoDePost) {
	v.refazer = v.refazer?.filter((t) => t !== tipo);
	if (!v.refazer?.length) delete v.refazer;
}

// ---------- Canal e posts ----------

/** O que impede os posts de saírem no canal (null = nada). */
export const problemaDoCanalDosPosts = (guild: Guild, cfg: Pick<ConfigPostagem, 'canalId'>): string | null =>
	problemaDoCanal(guild, cfg.canalId, { escolher: 'escolher o canal dos posts' });

/** O que falta para os posts saírem (vazio = tudo certo). Os de Produtos olham a loja inteira: não têm produtos para escolher. */
export function pendenciasDosPosts(guild: Guild, cfg: ConfigPostagem, tipo: TipoDePost): string[] {
	const falta: string[] = [];
	const canal = problemaDoCanalDosPosts(guild, cfg);
	if (canal) falta.push(canal);
	if (tipo !== 'outros' && !cfg.produtos.length) falta.push('escolher os produtos acompanhados');
	return falta;
}

export const dadosDoPost = (guild: Guild, cfg: ConfigPostagem, loja: string): DadosDoPost => ({
	loja,
	cor: cfg.cor,
	cargoId: cfg.cargoId && guild.roles.cache.has(cfg.cargoId) ? cfg.cargoId : null,
});

/** Os dados do post de jogo (ou de produto): a cor ainda é a escolhida (a da capa sai em corDoPost, um a um). */
export const dadosDoJogo = (guild: Guild, cfg: ConfigJogos, loja: string): DadosDoJogo & { corDaCapa: boolean } => ({
	...dadosDoPost(guild, cfg, loja),
	textos: cfg.textos,
	corDaCapa: cfg.corDaCapa,
});

/** A cor da faixa do post de um jogo: a que mais aparece na capa, ou a escolhida no painel. */
export const corDoPost = async (capa: string | null, d: Pick<DadosDoPost, 'cor'> & { corDaCapa: boolean }) =>
	d.corDaCapa && capa ? ((await corDaCapa(capa)) ?? d.cor) : d.cor;

export const contaDoItem = (item: ItemDaLoja, cat: Catalogo) => analisarConta(item, cat.categorias.get(item.produto.category_id ?? '') ?? null);

type Postado = ConfigPostagem['historico'][number];

/** `codigo`: o mesmo código nos minutos seguintes não posta de novo (veja umaVezSo). */
async function postarJogo(canal: TextChannel | NewsChannel, item: ItemDaLoja, dados: ReturnType<typeof dadosDoJogo>, codigo?: string): Promise<Postado> {
	const capa = await imagemDoJogo(item);
	const d = { ...dados, cor: await corDoPost(capa, dados) };
	let msg;
	try {
		msg = await mandar(canal, mensagemDoJogo(item, capa, d, canal.guild), { codigo, vezes: 1 });
	} catch (e) {
		// Sem a capa, se foi ela que o Discord recusou
		if (!capa || !recusado(e)) throw e;
		msg = await mandar(canal, mensagemDoJogo(item, null, d, canal.guild), { codigo, vezes: 1 });
	}
	return { em: Date.now(), nome: item.nome, url: msg.url };
}

/** O post de uma conta, com o cartão da skin nas de Minecraft (gera ou usa o guardado; sem ele, o post de sempre). */
export async function postDaConta(item: ItemDaLoja, conta: Conta, codigo: string, estado: EstadoDaConta, d: DadosDoPost) {
	const dc = await comCorDoBanner(conta, d);
	return mensagemDaConta(item, conta, codigo, estado, dc, await cartaoDaConta(conta, codigo, dc.cor));
}

/** A barra do post de uma conta com a cor que mais aparece no banner dela (sem banner legível, a cor do painel). */
export async function comCorDoBanner<T extends Pick<DadosDoPost, 'cor'>>(conta: Conta, d: T): Promise<T> {
	const cor = conta.banner ? await corDaCapa(conta.banner) : null;
	return cor === null ? d : { ...d, cor };
}

/** O banner da conta, se deu para tirar a cor dele (para saber quando a barra do post precisa mudar). */
const bannerComCor = async (conta: Conta) => (conta.banner && (await corDaCapa(conta.banner)) !== null ? conta.banner : undefined);

/** O post tem alguma imagem que o Discord pode recusar (o banner, as fotos ou o cartão da skin). */
const comImagens = (conta: Conta, post: ReturnType<typeof mensagemDaConta>) => temImagens(conta) || post.files.length > 0;

async function postarConta(canal: TextChannel | NewsChannel, item: ItemDaLoja, cat: Catalogo, d: DadosDoPost, codigoDaMensagem?: string) {
	const conta = contaDoItem(item, cat);
	const codigo = codigoDoItem(siglaDaLoja(d.loja), item.id);
	const post = await postDaConta(item, conta, codigo, 'venda', d);
	const envio = { codigo: codigoDaMensagem, vezes: 1 };
	let msg;
	try {
		msg = await mandar(canal, post, envio);
	} catch (e) {
		if (!comImagens(conta, post) || !recusado(e)) throw e;
		msg = await mandar(canal, mensagemDaConta(item, semImagens(conta), codigo, 'venda', await comCorDoBanner(conta, d)), envio);
	}
	return { postado: { em: Date.now(), nome: conta.nome, url: msg.url }, mensagemId: msg.id, banner: await bannerComCor(conta) };
}

type Post = NonNullable<ContaVista['post']>;

/** Edita (ou apaga, com null) o post de uma conta: "sumiu" quando ele não existe mais, "recusado" quando o Discord não aceita a edição. */
async function mudarPost(guild: Guild, post: Post, conteudo: ReturnType<typeof mensagemDaConta> | null): Promise<'ok' | 'sumiu' | 'recusado' | 'erro'> {
	const canal = canalDeTexto(guild, post.canalId);
	if (!canal) return 'sumiu';
	try {
		if (conteudo) await canal.messages.edit(post.mensagemId, { ...conteudo, allowedMentions: { parse: [] } });
		else await canal.messages.delete(post.mensagemId);
		return 'ok';
	} catch (e) {
		return sumiu(e) ? 'sumiu' : recusado(e) ? 'recusado' : 'erro';
	}
}

/** A conta saiu da loja: o botão Comprar do post vira "Indisponível" (o resto do post fica como está). */
async function marcarIndisponivel(guild: Guild, post: Post, itemId: string) {
	const canal = canalDeTexto(guild, post.canalId);
	if (!canal) return;
	try {
		const msg = await canal.messages.fetch(post.mensagemId);
		const json = msg.components.map((c) => c.toJSON());
		// A primeira fileira de botões: dentro do quadro (posts novos) ou logo depois dele (posts antigos)
		const fileiras = json.flatMap((c) => (c.type === ComponentType.Container ? c.components : [c]));
		// As imagens enviadas junto (o cartão da skin) voltam a apontar para o anexo, que fica no post
		for (const c of fileiras) {
			if (c.type !== ComponentType.MediaGallery) continue;
			for (const m of c.items) {
				const anexo = m.media.attachment_id ? msg.attachments.get(m.media.attachment_id) : undefined;
				if (anexo) m.media = { url: `attachment://${anexo.name}` };
			}
		}
		const botoes = fileiras.find((c) => c.type === ComponentType.ActionRow);
		if (botoes?.type !== ComponentType.ActionRow || botoes.components[0]?.type !== ComponentType.Button) return;
		// O Comprar (link para o site, ou botão nos posts mais antigos) vira um botão desativado
		const indisponivel: APIButtonComponentWithCustomId = {
			type: ComponentType.Button,
			custom_id: `${ID_LOJA.comprar}:${itemId}`,
			label: 'Indisponível',
			style: ButtonStyle.Danger,
			disabled: true,
			emoji: parseEmoji(icone('cadeado')) ?? undefined,
		};
		botoes.components[0] = indisponivel;
		await msg.edit({ components: json, allowedMentions: { parse: [] } });
	} catch {
		// O post pode ter sido apagado
	}
}

// ---------- Olhar a loja ----------

interface Resultado {
	postados: Postado[];
	erro: string | null;
}

const NOME_DO_TIPO: Record<TipoDePost, string> = { outros: 'Produtos', jogos: 'Jogos', contas: 'Contas' };

/** Guarda os posts feitos e o problema da vez (sem sobrescrever o que o painel mudou nesse meio-tempo). */
function anotar(guild: Guild, tipo: TipoDePost, r: Resultado) {
	const c = lerProdutos(guild.id);
	const cfg = c[tipo];
	let mudou = false;
	for (const x of r.postados) void registrarEvento(guild, 'posts.post', { por: quemFez(), linhas: [['Tipo', NOME_DO_TIPO[tipo]], ['Post', `${escrito(x.nome)} · [ver a mensagem](${x.url})`]] });
	if (r.postados.length) {
		cfg.historico = [...[...r.postados].reverse(), ...cfg.historico].slice(0, MAX_HISTORICO);
		mudou = true;
	}
	if ((r.erro ?? null) !== (cfg.ultimoErro?.motivo ?? null)) {
		cfg.ultimoErro = r.erro ? { em: Date.now(), motivo: r.erro } : null;
		if (r.erro) {
			console.warn(`Produtos (${tipo}) em "${guild.name}": ${r.erro}`);
			void registrarEvento(guild, 'posts.erro', { cor: COR_DO_LOG.ruim, linhas: [['Tipo', NOME_DO_TIPO[tipo]], ['Motivo', r.erro]] });
		}
		mudou = true;
	}
	if (mudou) salvarProdutos(guild.id, c);
}

/** Os produtos novos sem estoque ainda: na próxima olhada, eles vêm com o estoque exato (a Ereemby não avisa quando o estoque chega). */
const esperandoEstoque = new Set<string>();

/** Os produtos novos na loja: os que são jogos ou contas ficam como vistos sem post; os outros, com estoque, viram post. */
async function olharOutros(guild: Guild, c: ConfigProdutos, v: VistosDaLoja, cat: Catalogo, loja: string): Promise<Resultado> {
	const vistos = (v.outros ??= []);
	const conhecidos = new Set(vistos);
	const fora = categoriasDeFora(cat, c.outros);
	const novos: ItemDaLoja[] = [];
	for (const p of cat.produtos) {
		if (!p.active || conhecidos.has(p.id)) continue;
		if (motivoDeFora(p, cat, c, fora)) {
			// Jogo, conta ou de uma categoria de fora: não vira post, nem depois
			vistos.push(p.id);
			continue;
		}
		const item = itemDoProduto(cat, p);
		if (item && temEstoque(item)) novos.push(item);
		else if (p.has_variants && esperandoEstoque.size < MAX_ESPERANDO) esperandoEstoque.add(p.id);
	}
	return postarNovos(guild, c.outros, v, vistos, novos, loja);
}

async function olharJogos(guild: Guild, cfg: ConfigJogos, v: VistosDaLoja, itens: ItemDaLoja[], loja: string): Promise<Resultado> {
	const vistos = (v.jogos ??= []);
	const conhecidos = new Set(vistos);
	return postarNovos(
		guild,
		cfg,
		v,
		vistos,
		itens.filter((i) => !conhecidos.has(i.id) && temEstoque(i)),
		loja,
	);
}

/**
 * Posta os itens novos (os mais antigos primeiro, até MAX_POR_VEZ) e marca cada um como visto (na
 * lista `vistos`, que é de `v`). Salvo a cada post: um reinício no meio não posta de novo o que já saiu.
 */
async function postarNovos(guild: Guild, cfg: ConfigJogos, v: VistosDaLoja, vistos: string[], itens: ItemDaLoja[], loja: string): Promise<Resultado> {
	const novos = [...itens].sort((a, b) => a.criadoEm - b.criadoEm);
	if (!novos.length) {
		if (vistos.length > MAX_VISTOS) vistos.splice(0, vistos.length - MAX_VISTOS);
		return { postados: [], erro: null };
	}
	const falta = problemaDoCanalDosPosts(guild, cfg);
	if (falta) return { postados: [], erro: `falta ${falta}` };
	const canal = canalDeTexto(guild, cfg.canalId)!;
	const d = dadosDoJogo(guild, cfg, loja);
	const postados: Postado[] = [];
	for (const item of novos.slice(0, MAX_POR_VEZ)) {
		try {
			postados.push(await postarJogo(canal, item, d, codigoDe('produto', canal.id, item.id)));
			vistos.push(item.id);
			salvarVistos(guild.id, v);
			if (vistos === v.jogos) anotarJogoPostado(guild.id, item.id);
		} catch (e) {
			// O Discord recusa esse post sempre: pula ele, senão a fila trava nele
			if (recusado(e)) vistos.push(item.id);
			return { postados, erro: `não consegui postar ${item.nome}: ${explicarErro(e)}` };
		}
	}
	if (vistos.length > MAX_VISTOS) vistos.splice(0, vistos.length - MAX_VISTOS);
	return { postados, erro: null };
}

async function olharContas(guild: Guild, cfg: ConfigPostagem, v: VistosDaLoja, itens: ItemDaLoja[], cat: Catalogo, loja: string): Promise<Resultado> {
	const contas = (v.contas ??= {});
	const d = dadosDoPost(guild, cfg, loja);
	const codigo = (item: ItemDaLoja) => codigoDoItem(siglaDaLoja(loja), item.id);
	const postados: Postado[] = [];
	let erro: string | null = null;
	const acompanhadas = new Set<string>();
	let recoloridos = 0;
	for (const item of itens) {
		// Sem controle de estoque, não dá para ver conta nova entrando
		if (item.qtd === null) continue;
		acompanhadas.add(item.id);
		const vista = (contas[item.id] ??= { qtd: 0 });
		if (item.qtd > vista.qtd) {
			// Conta nova no estoque (o que não couber agora sai na próxima olhada)
			if (erro || postados.length >= MAX_POR_VEZ) continue;
			const falta = problemaDoCanalDosPosts(guild, cfg);
			if (falta) {
				erro = `falta ${falta}`;
				continue;
			}
			try {
				const r = await postarConta(canalDeTexto(guild, cfg.canalId)!, item, cat, d, codigoDe('conta', cfg.canalId, item.id, vista.qtd, item.qtd));
				// Um post por conta: o antigo sai e o novo (com o estoque de agora) fica no fim do canal
				const antigo = vista.post;
				vista.post = { canalId: cfg.canalId!, mensagemId: r.mensagemId, qtd: item.qtd, ...(r.banner && { banner: r.banner }) };
				vista.qtd = item.qtd;
				salvarVistos(guild.id, v);
				postados.push(r.postado);
				if (antigo) await mudarPost(guild, antigo, null);
			} catch (e) {
				// O Discord recusa esse post sempre: pula essa entrada, senão ela trava as próximas
				if (recusado(e)) vista.qtd = item.qtd;
				erro = `não consegui postar ${nomeDaConta(item)}: ${explicarErro(e)}`;
			}
			continue;
		}
		const conta = vista.post ? contaDoItem(item, cat) : null;
		// O banner mudou (ou a cor dele ainda não foi para a barra): o post é editado, uns poucos por vez
		let banner = vista.post?.banner;
		if (conta?.banner && conta.banner !== banner && recoloridos < MAX_POR_VEZ) {
			recoloridos++;
			banner = (await bannerComCor(conta)) ?? banner;
		}
		if (vista.post && conta && (vista.post.qtd !== item.qtd || vista.post.banner !== banner)) {
			const estado = item.qtd === 0 ? 'vendido' : 'venda';
			const post = await postDaConta(item, conta, codigo(item), estado, d);
			let r = await mudarPost(guild, vista.post, post);
			// Sem as imagens, se foram elas que o Discord recusou. Recusado de novo, desiste: senão tentaria a cada olhada
			if (r === 'recusado' && comImagens(conta, post)) r = await mudarPost(guild, vista.post, mensagemDaConta(item, semImagens(conta), codigo(item), estado, await comCorDoBanner(conta, d)));
			if (r === 'sumiu' || (r !== 'erro' && item.qtd === 0)) delete vista.post;
			else if (r !== 'erro') {
				vista.post.qtd = item.qtd;
				if (banner) vista.post.banner = banner;
			}
		}
		vista.qtd = item.qtd;
	}
	for (const [id, vista] of Object.entries(contas)) {
		if (acompanhadas.has(id)) continue;
		// Saiu da loja (apagada ou desativada): o post vira "Indisponível". Se só saiu da lista, o post fica como está.
		if (vista.post && !acharItem(cat, id)) await marcarIndisponivel(guild, vista.post, id);
		delete contas[id];
	}
	return { postados, erro };
}

async function olharServidor(guild: Guild, cat: Catalogo, loja: string) {
	const c = lerProdutos(guild.id);
	const v = lerVistos(guild.id);
	const antes = JSON.stringify(v);
	for (const tipo of TIPOS_DE_POST) {
		const cfg = c[tipo];
		if (!cfg.ativo) continue;
		const itens = tipo === 'outros' ? [] : itensDaLoja(cat, cfg.produtos);
		if (v[tipo] === null || v.refazer?.includes(tipo)) {
			// Primeira olhada depois de ligar: o que já está na loja não vira post
			if (tipo === 'outros') fotografarProdutos(v, cat);
			else fotografar(v, tipo, itens);
			tirarRefazer(v, tipo);
			anotar(guild, tipo, { postados: [], erro: null });
			continue;
		}
		anotar(
			guild,
			tipo,
			tipo === 'outros'
				? await olharOutros(guild, c, v, cat, loja)
				: tipo === 'jogos'
					? await olharJogos(guild, c.jogos, v, itens, loja)
					: await olharContas(guild, cfg, v, itens, cat, loja),
		);
	}
	if (JSON.stringify(v) !== antes) salvarVistos(guild.id, v);
}

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let olhando = false;
/** Olhadas seguidas em que a loja não respondeu. */
let semResposta = 0;

const comPostsLigados = () =>
	servidoresComModulo(MODULO_PRODUTOS).filter((id) => {
		const c = verModulo<ConfigProdutos>(id, MODULO_PRODUTOS);
		return !!(c?.outros?.ativo || c?.jogos?.ativo || c?.contas?.ativo);
	});

/** Os produtos das Contas ligadas: eles precisam do estoque exato a cada olhada. */
const contasAcompanhadas = (servidores: string[]) =>
	new Set(
		servidores.flatMap((id) => {
			const c = verModulo<ConfigProdutos>(id, MODULO_PRODUTOS);
			return c?.contas?.ativo ? c.contas.produtos : [];
		}),
	);

/** Olha a loja e posta o que for novo em cada servidor com os posts ligados. */
export async function verificarProdutos(client = cliente): Promise<void> {
	if (olhando || !client) return;
	const servidores = comPostsLigados();
	if (!servidores.length || !lojaConfigurada()) return;
	olhando = true;
	try {
		let cat: Catalogo;
		try {
			cat = await buscarCatalogo({ atualizar: true, conferir: new Set([...contasAcompanhadas(servidores), ...esperandoEstoque]) });
			// Quem ainda espera estoque volta para a lista nesta olhada
			esperandoEstoque.clear();
			semResposta = 0;
		} catch (e) {
			const erro = e instanceof ErroDaLoja ? e.message : 'não consegui ler a loja';
			// Um instante fora do ar é passageiro: só a terceira olhada seguida sem resposta vira problema no painel e nos registros
			if (lojaNaoRespondeu(e) && ++semResposta < 3) return void console.warn(`Produtos: ${erro}; tento de novo na próxima olhada.`);
			for (const id of servidores) {
				const guild = client.guilds.cache.get(id);
				if (!guild) continue;
				for (const tipo of TIPOS_DE_POST) if (lerProdutos(id)[tipo].ativo) anotar(guild, tipo, { postados: [], erro });
			}
			return;
		}
		const loja = await nomeDaLoja();
		for (const id of servidores) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			await comTrava(id, () => olharServidor(guild, cat, loja)).catch((e) => console.error(`Erro nos posts de produtos em "${guild.name}":`, e));
		}
	} finally {
		olhando = false;
	}
}

export function iniciarProdutos(client: Client<true>) {
	pararProdutos();
	cliente = client;
	primeira = setTimeout(() => void verificarProdutos(), PRIMEIRA_OLHADA);
	relogio = repetir('Produtos', () => verificarProdutos(), INTERVALO_PRODUTOS);
}

export function pararProdutos() {
	clearTimeout(primeira);
	clearInterval(relogio);
	primeira = relogio = undefined;
	cliente = undefined;
}

// ---------- Mudanças pelo painel ----------

/**
 * Liga ou desliga um tipo de post. Ao ligar, o que já está na loja fica como visto: devolve
 * quantos itens eram, ou o motivo de a loja não ter respondido (aí a primeira olhada faz isso).
 */
export function ligarPosts(guild: Guild, tipo: TipoDePost, ligar: boolean): Promise<{ vistos: number } | { semLoja: string } | null> {
	return comTrava(guild.id, async () => {
		const c = lerProdutos(guild.id);
		c[tipo].ativo = ligar;
		c[tipo].ultimoErro = null;
		salvarProdutos(guild.id, c);
		if (!ligar) return null;
		const v = lerVistos(guild.id);
		let r: { vistos: number } | { semLoja: string };
		try {
			const cat = await buscarCatalogo({ atualizar: true, conferir: tipo === 'contas' ? c[tipo].produtos : [] });
			if (tipo === 'outros') {
				fotografarProdutos(v, cat);
				r = { vistos: cat.produtos.length };
			} else {
				const itens = itensDaLoja(cat, c[tipo].produtos);
				fotografar(v, tipo, itens);
				r = { vistos: itens.length };
			}
			tirarRefazer(v, tipo);
		} catch (e) {
			marcarRefazer(v, tipo);
			r = { semLoja: e instanceof ErroDaLoja ? e.message : 'não consegui ler a loja' };
		}
		salvarVistos(guild.id, v);
		return r;
	});
}

/** Troca os produtos acompanhados (de Jogos ou de Contas). O que os produtos novos na lista já têm não vira post. */
export function mudarProdutosAcompanhados(guild: Guild, tipo: Exclude<TipoDePost, 'outros'>, produtos: string[], cat: Catalogo) {
	return comTrava(guild.id, async () => {
		const c = lerProdutos(guild.id);
		const antes = new Set(c[tipo].produtos);
		c[tipo].produtos = produtos;
		c[tipo].escolheuProdutos = true;
		salvarProdutos(guild.id, c);
		const novos = produtos.filter((p) => !antes.has(p));
		const v = lerVistos(guild.id);
		if (!novos.length || v[tipo] === null) return;
		// Nas contas, o estoque de agora (exato) dos produtos novos na lista: senão as contas que já estavam lá pareceriam novas
		const atual = tipo === 'contas' ? await buscarCatalogo({ atualizar: true, conferir: novos }).catch(() => null) : cat;
		if (!atual) {
			marcarRefazer(v, tipo);
			salvarVistos(guild.id, v);
			return;
		}
		fotografar(v, tipo, itensDaLoja(atual, novos));
		salvarVistos(guild.id, v);
	});
}

/**
 * Posta um item agora (pelo painel ou na postagem automática), fora da vez. Nos posts de Produtos, o item é o
 * produto inteiro (id do produto). `recusado`: o Discord não aceita esse post; `passageira`: vale tentar de novo.
 */
export function postarAgora(guild: Guild, tipo: TipoDePost, itemId: string): Promise<{ ok: true; nome: string; url: string } | { erro: string; recusado?: boolean; passageira?: boolean }> {
	return comTrava(guild.id, async () => {
		const cfg = lerProdutos(guild.id)[tipo];
		const falta = problemaDoCanalDosPosts(guild, cfg);
		if (falta) return { erro: `falta ${falta}` };
		let cat: Catalogo;
		try {
			cat = await buscarCatalogo(
				tipo === 'contas' ? { atualizar: true, conferir: cfg.produtos } : tipo === 'outros' ? { atualizar: true, conferir: [itemId] } : {},
			);
		} catch (e) {
			return { erro: e instanceof ErroDaLoja ? e.message : 'não consegui ler a loja' };
		}
		const produto = tipo === 'outros' ? cat.produtos.find((p) => p.id === itemId) : undefined;
		const item = tipo === 'outros' ? (produto ? itemDoProduto(cat, produto) : null) : acharItem(cat, itemId);
		if (!item) return { erro: tipo === 'outros' ? 'esse produto não está mais à venda' : 'esse item não está mais à venda' };
		const loja = await nomeDaLoja();
		const canal = canalDeTexto(guild, cfg.canalId)!;
		const v = lerVistos(guild.id);
		// Sem a primeira olhada ainda: marca para fazer, senão o resto da loja pareceria novo
		if (v[tipo] === null) marcarRefazer(v, tipo);
		let postado: Postado;
		try {
			if (tipo === 'outros' || tipo === 'jogos') {
				postado = await postarJogo(canal, item, dadosDoJogo(guild, lerProdutos(guild.id)[tipo], loja));
				const vistos = (v[tipo] ??= []);
				if (!vistos.includes(item.id)) vistos.push(item.id);
				if (tipo === 'jogos') anotarJogoPostado(guild.id, item.id);
			} else {
				const r = await postarConta(canal, item, cat, dadosDoPost(guild, cfg, loja));
				postado = r.postado;
				if (item.qtd !== null) {
					const contas = (v.contas ??= {});
					const vista = (contas[item.id] ??= { qtd: item.qtd });
					if (vista.post) await mudarPost(guild, vista.post, null);
					vista.post = { canalId: canal.id, mensagemId: r.mensagemId, qtd: item.qtd, ...(r.banner && { banner: r.banner }) };
					vista.qtd = item.qtd;
				}
			}
		} catch (e) {
			return { erro: explicarErro(e), recusado: recusado(e), passageira: falhaPassageira(e) };
		}
		salvarVistos(guild.id, v);
		anotar(guild, tipo, { postados: [postado], erro: null });
		return { ok: true as const, nome: postado.nome, url: postado.url };
	});
}

/** "a", "a e b", "a, b e c". */
const juntar = (lista: string[]) => (lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista.at(-1)}` : (lista[0] ?? ''));

/** Linha do painel principal. */
export function resumoProdutos(guild: Guild): string {
	const c = verModulo<ConfigProdutos>(guild.id, MODULO_PRODUTOS);
	const jogos = c?.jogos?.ativo || verModulo<{ ativo?: boolean }>(guild.id, MODULO_JOGOS_NO_TEMPO)?.ativo;
	const ligados = [c?.outros?.ativo && 'Produtos', jogos && 'Jogos', c?.contas?.ativo && 'Contas'].filter((x): x is string => !!x);
	const atualizacoes = !!verModulo<{ ativo?: boolean }>(guild.id, MODULO_ATUALIZACOES)?.ativo;
	if (!ligados.length) return atualizacoes ? 'atualizações do site ligadas' : 'desligados';
	return `posts de ${juntar(atualizacoes ? [...ligados, 'atualizações do site'] : ligados)} ligados`;
}
