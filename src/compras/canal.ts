import {
	ButtonBuilder,
	ButtonStyle,
	MediaGalleryBuilder,
	MessageFlags,
	escapeMarkdown,
	type Client,
	type Guild,
	type MediaGalleryItemBuilder,
	type User,
} from 'discord.js';
import { GLOBAL, lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { corDoTema, icone, lerTemaDosIcones, type CorDoTema } from '../emojis';
import { baixarImagem, lerPixels } from '../loja/cor-da-capa';
import { lerDivulgacao } from '../loja/divulgacao';
import { ErroDaLoja, buscarCatalogo, buscarComprasPagas, buscarLoja, chaveDaLoja, formatarPreco, lojaConfigurada, type Catalogo, type Compra, type Loja, type TipoDeErro } from '../loja/ereemby';
import { motivoDasRegras, textoSeguro } from '../loja/regras-do-discord';
import { ENVIAR, problemaDoCanal } from '../util/canais';
import { codigoDe, esperaDaTentativa, mandar, recusado } from '../util/discord';
import { lerPngReduzido } from '../util/png';
import { Tela, type Pixels } from '../util/tela';
import { canalDeTexto, container, linha, texto, trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { NOME_DO_COMPROVANTE, desenharComprovante, type DadosDoComprovante, type ItemDoComprovante } from './banner';
import { MODULO_COMPRAS, MODULO_LEITURA_DAS_COMPRAS, lerCompras, mudarCompras, padraoLeitura, salvarCompras, type ConfigCompras, type LeituraDasCompras } from './dados';
import { repetir } from '../util/acompanhar';

/**
 * Canal de compras: a cada 30 segundos leio na Ereemby as compras aprovadas e posto cada uma nova,
 * com o comprovante, no canal escolhido de cada servidor.
 *
 * Só leitura (permissão orders:read). Da compra fico só com os itens, o total, a forma de pagamento
 * e, com a permissão customers:read, a conta do Discord e o nome de quem comprou. O e-mail, os
 * documentos, o código Pix e o que foi entregue nunca são guardados nem postados.
 */

const OLHAR_A_CADA = 30_000;
const PRIMEIRA_OLHADA = 20_000;
/** Cada consulta começa um pouco antes do fim da anterior (uma compra pode aparecer na API com atraso). */
const SOBREPOR = 10 * 60_000;
/** Compras aprovadas há mais tempo que isso não são postadas (ex.: o bot estava desligado). */
export const MAX_ATRASO = 60 * 60_000;
/** Compras postadas por consulta: as outras ficam para a próxima. */
const MAX_POR_VEZ = 15;
/** Lado das imagens guardadas (miniaturas e fotos). */
const LADO_DA_IMAGEM = 152;
const MAX_IMAGENS = 80;
const VALIDADE_DA_IMAGEM = 6 * 60 * 60_000;
/** A que não veio é tentada de novo logo: o site da imagem pode ter ficado fora só um instante. */
const DE_NOVO_A_IMAGEM = 10 * 60_000;

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let olhando = false;
/** Depois de um erro da loja, espero até esse instante para consultar de novo (com a mesma chave). */
let pausa: { ate: number; chave: string } | null = null;
let ultimoAviso = '';

/** O último erro ao ler as compras (o painel mostra). */
export let erroDaLeitura: { tipo: TipoDeErro; motivo: string; em: number } | null = null;

/** Quem mais quer saber das compras novas, além do canal de compras (ex.: a DM e o cargo das Vendas no Discord). */
export interface OuvinteDasCompras {
	/** Um nome fixo: fica salvo enquanto uma compra espera outra tentativa. */
	nome: string;
	/** Os servidores interessados e desde quando (ms): as compras aprovadas antes disso ficam de fora. */
	servidores(): { id: string; desde: number }[];
	/** Devolve false se não deu agora e vale tentar de novo daqui a pouco. */
	aoComprar(guild: Guild, compra: Compra): Promise<boolean>;
}
const ouvintes = new Set<OuvinteDasCompras>();

/** Passa a avisar `o` de cada compra nova. Devolve a função que para. */
export function ouvirCompras(o: OuvinteDasCompras): () => void {
	ouvintes.add(o);
	return () => void ouvintes.delete(o);
}

// ---------- Imagens ----------

const imagens = new Map<string, { px: Pixels | null; em: number }>();

/** A imagem diminuída para caber em LADO × LADO cobrindo tudo, com o fundo escuro onde ela é transparente. */
function reduzir(img: Pixels, lado = LADO_DA_IMAGEM): Pixels {
	const escala = Math.max(lado / img.width, lado / img.height);
	const sw = lado / escala;
	const sh = lado / escala;
	const tela = new Tela(lado, lado, [38, 41, 51]);
	tela.imagem(img, 0, 0, lado, lado, { recorte: [(img.width - sw) / 2, (img.height - sh) / 2, sw, sh] });
	return { width: lado, height: lado, data: new Uint8Array(tela.dados.buffer, tela.dados.byteOffset, tela.dados.byteLength) };
}

/** Baixa e lê uma imagem (PNG ou JPG), guardando por algumas horas. null se não der. */
export async function imagemDe(url: string | null | undefined): Promise<Pixels | null> {
	if (!url || !/^https:\/\//i.test(url)) return null;
	const guardada = imagens.get(url);
	if (guardada && Date.now() - guardada.em < (guardada.px ? VALIDADE_DA_IMAGEM : DE_NOVO_A_IMAGEM)) return guardada.px;
	let px: Pixels | null = null;
	try {
		const bytes = await baixarImagem(url, 6000);
		if (bytes) {
			const png = await lerPngReduzido(bytes, LADO_DA_IMAGEM, LADO_DA_IMAGEM, true).catch(() => null);
			const img = png ?? lerPixels(bytes);
			px = img ? reduzir(img) : null;
		}
	} catch {
		// Imagem fora do ar ou num formato que não leio: o comprovante usa o ícone
	}
	if (imagens.size >= MAX_IMAGENS) imagens.delete(imagens.keys().next().value!);
	imagens.set(url, { px, em: Date.now() });
	return px;
}

// ---------- A mensagem ----------

/** O que vale para todas as compras de uma consulta. */
export interface ContextoDasCompras {
	loja: Loja | undefined;
	iconeDaLoja: Pixels | null;
	catalogo: Catalogo | undefined;
	cor: CorDoTema;
}

export async function contextoDasCompras(): Promise<ContextoDasCompras> {
	const loja = await buscarLoja().catch(() => buscarLoja.agora());
	const catalogo = buscarCatalogo.agora() ?? (await buscarCatalogo().catch(() => undefined));
	return { loja, iconeDaLoja: await imagemDe(loja?.icon), catalogo, cor: lerTemaDosIcones().cor };
}

const dominioDe = (url: string | null | undefined): string | null => {
	try {
		return url ? new URL(url).hostname.replace(/^www\./i, '') : null;
	} catch {
		return null;
	}
};
const linkDoSite = (url: string | null | undefined): string | null => (url && /^https?:\/\//i.test(url) ? url : null);

/** "João da Silva" → "João S." (o nome digitado no checkout: nunca inteiro). */
export function nomeCurto(nome: string | null): string | null {
	if (!nome || /[@\d]/.test(nome)) return null;
	const palavras = nome.trim().split(/\s+/).filter((p) => /\p{L}/u.test(p));
	if (!palavras.length) return null;
	const cap = (p: string) => p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1).toLocaleLowerCase('pt-BR');
	const primeiro = trecho(cap(palavras[0]), 20);
	return palavras.length > 1 ? `${primeiro} ${palavras[palavras.length - 1].charAt(0).toLocaleUpperCase('pt-BR')}.` : primeiro;
}

/** Um item como aparece no comprovante; os que as regras do Discord barram viram "Produto digital". */
interface ItemMostrado extends ItemDoComprovante {
	/** A variação comprada ("R$ 50", "1 mês"), quando o nome do item é o do produto. */
	variante: string | null;
	/** A página do produto (null nos barrados ou nos que saíram da loja). */
	url: string | null;
}

function itensDaCompra(c: Compra, ctx: ContextoDasCompras, liberados: ReadonlySet<string>): { item: Omit<ItemMostrado, 'imagem'>; imagem: string | null }[] {
	const cat = ctx.catalogo;
	return c.itens.map((i) => {
		const produto = i.produtoId ? cat?.produtos.find((p) => p.id === i.produtoId) : undefined;
		const variante = i.varianteId ? cat?.variantes.find((v) => v.id === i.varianteId) : undefined;
		const categoria = produto?.category_id ? (cat?.categorias.get(produto.category_id) ?? null) : null;
		const regra = motivoDasRegras(i.nome, categoria) ?? (produto ? motivoDasRegras(produto.name, categoria) : null);
		const total = i.preco * i.quantidade;
		const vezes = i.quantidade > 1 ? `${i.quantidade} × ${formatarPreco(i.preco)}` : null;
		if (regra && !(produto && liberados.has(produto.id))) {
			return { item: { nome: 'Produto digital', variante: null, detalhe: vezes, total, url: null }, imagem: null };
		}
		// O item de uma variação vem com o nome dela ("R$ 50"): o nome grande fica o do produto
		const doItem = textoSeguro(i.nome).texto || 'Produto';
		const doProduto = produto ? textoSeguro(produto.name.trim()).texto : '';
		const daVariacao = i.varianteId && doProduto && doProduto !== doItem ? doItem : null;
		const imagem = variante?.image ?? [...(produto?.images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? null;
		return {
			item: {
				nome: daVariacao ? doProduto : doItem,
				variante: daVariacao,
				detalhe: [daVariacao, vezes].filter(Boolean).join(' · ') || null,
				total,
				url: linkDoSite(produto?.url),
			},
			imagem,
		};
	});
}

const usuarios = new Map<string, { u: User | null; em: number }>();

/** A conta do Discord de quem comprou (guardada por uma hora). */
async function usuarioDe(client: Client, id: string): Promise<User | null> {
	const g = usuarios.get(id);
	if (g && Date.now() - g.em < 60 * 60_000) return g.u;
	const u = await client.users.fetch(id).catch(() => null);
	if (usuarios.size > 500) usuarios.clear();
	usuarios.set(id, { u, em: Date.now() });
	return u;
}

export interface CompraMontada {
	banner: Buffer;
	/** Quem comprou, como aparece no texto ("Fulano", "Maria S." ou null). */
	quem: string | null;
	itens: ItemMostrado[];
}

/** O comprovante da compra para um servidor (com ou sem quem comprou). */
export async function montarCompra(client: Client, c: Compra, ctx: ContextoDasCompras, cfg: Pick<ConfigCompras, 'mostrarCliente'>, liberados: ReadonlySet<string>): Promise<CompraMontada> {
	const lista = itensDaCompra(c, ctx, liberados);
	const itens: ItemMostrado[] = [];
	for (const { item, imagem } of lista) itens.push({ ...item, imagem: itens.length < 3 ? await imagemDe(imagem) : null });
	let cliente: DadosDoComprovante['cliente'] = null;
	if (cfg.mostrarCliente) {
		const u = c.cliente.discordId ? await usuarioDe(client, c.cliente.discordId) : null;
		if (u) cliente = { nome: u.globalName?.trim() || u.username, usuario: u.username, avatar: await imagemDe(u.displayAvatarURL({ extension: 'png', size: 128, forceStatic: true })) };
		else {
			const nome = nomeCurto(c.cliente.nome);
			if (nome) cliente = { nome, usuario: null, avatar: null };
		}
	}
	const banner = desenharComprovante({
		cor: ctx.cor,
		loja: { nome: ctx.loja?.name.trim() || 'Loja', dominio: dominioDe(ctx.loja?.url), icone: ctx.iconeDaLoja },
		itens,
		total: c.total,
		moeda: c.moeda,
		metodo: c.metodo,
		cliente,
		pagoEm: c.pagoEm,
		pedido: c.id,
	});
	return { banner, quem: cliente?.nome ?? null, itens };
}

/** "**Gift Card Steam** (R$ 50) e mais 2 itens" */
function resumoDosItens(itens: ItemMostrado[]): string {
	if (!itens.length) return 'um pedido';
	const [primeiro] = itens;
	const resto = itens.length - 1;
	const variacao = primeiro.variante ? ` (${trecho(primeiro.variante, 40)})` : '';
	return `**${trecho(primeiro.nome, 80)}**${variacao}${resto ? ` e mais ${resto} ${resto === 1 ? 'item' : 'itens'}` : ''}`;
}

/** A mensagem do canal: o comprovante, uma linha de texto e os links para a loja. */
export function mensagemDaCompra(c: Compra, m: CompraMontada, ctx: ContextoDasCompras) {
	const quem = m.quem ? `**${escapeMarkdown(m.quem)}**` : 'Um cliente';
	const descricao = trecho(`Comprovante: ${m.itens.map((i) => (i.variante ? `${i.nome} (${i.variante})` : i.nome)).join(', ') || 'pedido'} · ${formatarPreco(c.total, c.moeda)}`, 900);
	const galeria = new MediaGalleryBuilder().addItems((g: MediaGalleryItemBuilder) => g.setURL(`attachment://${NOME_DO_COMPROVANTE}`).setDescription(descricao));
	const itens: Parameters<typeof container>[0] = [galeria, texto(`-# ${icone('carrinho')} ${quem} comprou ${resumoDosItens(m.itens)} · <t:${Math.floor(c.pagoEm / 1000)}:R>`)];
	const links: ButtonBuilder[] = [];
	const produto = m.itens.find((i) => i.url)?.url;
	if (produto) links.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(produto).setLabel('Ver produto').setEmoji(icone('sacola')));
	const site = linkDoSite(ctx.loja?.url);
	if (site) links.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(site).setLabel('Ir para a loja').setEmoji(icone('loja')));
	if (links.length) itens.push(linha(...links));
	return {
		components: [container(itens, corDoTema())],
		files: [{ attachment: m.banner, name: NOME_DO_COMPROVANTE }],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

// ---------- Postar ----------

/** O que falta no canal para postar as compras (null = tudo certo). */
export const problemaDoCanalDeCompras = (guild: Guild, cfg: Pick<ConfigCompras, 'canalId'>): string | null =>
	problemaDoCanal(guild, cfg.canalId, { escolher: 'escolher o canal das compras', precisa: [...ENVIAR, 'AttachFiles'] });

export function pendenciasDasCompras(guild: Guild, cfg: ConfigCompras): string[] {
	const falta: string[] = [];
	if (!lojaConfigurada()) falta.push('conectar a loja');
	const canal = problemaDoCanalDeCompras(guild, cfg);
	if (canal) falta.push(canal);
	return falta;
}

/** Posta a compra no canal do servidor. Devolve false se não deu e vale tentar de novo (o painel mostra o erro). */
async function postarCompra(guild: Guild, c: Compra, ctx: ContextoDasCompras): Promise<boolean> {
	const cfg = lerCompras(guild.id);
	const problema = problemaDoCanalDeCompras(guild, cfg);
	let erro = problema ? `para postar as compras falta ${problema}` : '';
	let deNovo = true;
	if (!erro) {
		try {
			const m = await montarCompra(guild.client, c, ctx, cfg, new Set(lerDivulgacao(guild.id).liberados));
			const canal = canalDeTexto(guild, cfg.canalId)!;
			const enviada = await mandar(canal, mensagemDaCompra(c, m, ctx), { codigo: codigoDe('compra', canal.id, c.id), vezes: 1 });
			mudarCompras(guild.id, (x) => {
				x.postadas++;
				x.ultima = { canalId: canal.id, mensagemId: enviada.id, em: Date.now() };
				x.ultimoErro = null;
			});
			return true;
		} catch (e) {
			erro = explicarErro(e);
			// O Discord não aceita esse comprovante: repetir dá no mesmo
			deNovo = !recusado(e);
		}
	}
	if (lerCompras(guild.id).ultimoErro?.motivo !== erro) console.warn(`Canal de compras em "${guild.name}": ${erro}`);
	mudarCompras(guild.id, (x) => (x.ultimoErro = { em: Date.now(), motivo: erro }));
	return !deNovo;
}

/** Para onde cada compra vai. */
interface Destino {
	/** "<quem>:<servidor>": o que fica salvo enquanto a compra espera outra tentativa. */
	chave: string;
	guildId: string;
	desde: number;
	fazer(guild: Guild, c: Compra): Promise<boolean>;
}

/** O canal de compras de cada servidor e quem mais estiver ouvindo (só dos servidores em que ainda estou). */
function destinosDasCompras(client: Client): Destino[] {
	// O logo, a cor e o catálogo: buscados uma vez só, na primeira compra
	let ctx: Promise<ContextoDasCompras> | undefined;
	const lista: Destino[] = [];
	for (const id of servidoresComModulo(MODULO_COMPRAS)) {
		const c = verModulo<ConfigCompras>(id, MODULO_COMPRAS);
		if (!c?.ativo || !c.canalId || !c.desde) continue;
		lista.push({ chave: `canal:${id}`, guildId: id, desde: c.desde, fazer: async (guild, compra) => postarCompra(guild, compra, await (ctx ??= contextoDasCompras())) });
	}
	for (const o of ouvintes) for (const { id, desde } of o.servidores()) lista.push({ chave: `${o.nome}:${id}`, guildId: id, desde, fazer: (guild, compra) => o.aoComprar(guild, compra) });
	return lista.filter((d) => client.guilds.cache.has(d.guildId));
}

const lerLeitura = (): LeituraDasCompras => lerModulo(GLOBAL, MODULO_LEITURA_DAS_COMPRAS, padraoLeitura);

/** Leva a compra a cada destino que falta. Devolve as chaves dos que não deram certo agora. */
async function entregarCompra(client: Client, c: Compra, destinos: Destino[], so: string[] | undefined): Promise<string[]> {
	const faltam: string[] = [];
	for (const d of destinos) {
		// Na primeira vez, vai para quem já estava ligado quando ela foi paga; depois, só para onde ainda não chegou
		if (so ? !so.includes(d.chave) : c.pagoEm <= d.desde) continue;
		const guild = client.guilds.cache.get(d.guildId);
		if (!guild) continue;
		let foi = false;
		try {
			// Com o servidor fora do ar no Discord, a compra espera ele voltar
			foi = guild.available && (await d.fazer(guild, c));
		} catch (e) {
			console.warn(`Compras em "${guild.name}": ${explicarErro(e)}`);
		}
		if (!foi) faltam.push(d.chave);
	}
	return faltam;
}

/** Lê as compras novas e posta cada uma nos servidores ligados. Devolve quantas compras foram tratadas. */
export async function verificarCompras(client = cliente): Promise<number> {
	if (olhando || !client || !lojaConfigurada()) return 0;
	// Com outra chave (trocada no painel ou no .env), tento de novo na hora
	if (pausa && Date.now() < pausa.ate && pausa.chave === chaveDaLoja()) return 0;
	const destinos = destinosDasCompras(client);
	if (!destinos.length) return 0;
	olhando = true;
	try {
		const agora = Date.now();
		const leitura = lerLeitura();
		const inicio = leitura.ate ?? Math.min(...destinos.map((d) => d.desde));
		const depois = Math.max(inicio - SOBREPOR, agora - MAX_ATRASO);
		let compras: Compra[];
		try {
			compras = await buscarComprasPagas(depois);
		} catch (e) {
			avisarErroDaLeitura(e);
			return 0;
		}
		erroDaLeitura = null;
		pausa = null;
		ultimoAviso = '';
		const guardar = () => salvarModulo(GLOBAL, MODULO_LEITURA_DAS_COMPRAS, leitura);
		// Velhas demais para postar: não tento mais
		for (const [id, x] of Object.entries(leitura.faltando)) if (x.pagoEm <= agora - MAX_ATRASO) delete leitura.faltando[id];
		const novas = compras.filter((c) => !Object.hasOwn(leitura.vistas, c.id) && c.pagoEm > agora - MAX_ATRASO && !((leitura.faltando[c.id]?.ate ?? 0) > agora));
		const agoraVai = novas.slice(0, MAX_POR_VEZ);
		for (const c of agoraVai) {
			const antes = leitura.faltando[c.id];
			const destinosQueFaltam = await entregarCompra(client, c, destinos, antes?.destinos);
			if (destinosQueFaltam.length) {
				const vezes = (antes?.vezes ?? 0) + 1;
				leitura.faltando[c.id] = { pagoEm: c.pagoEm, destinos: destinosQueFaltam, vezes, ate: Date.now() + esperaDaTentativa(vezes) };
			} else {
				delete leitura.faltando[c.id];
				leitura.vistas[c.id] = c.pagoEm;
			}
			// Uma por uma: um reinício no meio não posta de novo as que já saíram
			guardar();
		}
		// Com compras para depois, a próxima consulta começa na última postada; senão, agora. As que esperam outra tentativa precisam caber nela.
		leitura.ate = Math.min(novas.length > agoraVai.length ? agoraVai[agoraVai.length - 1].pagoEm : agora, ...Object.values(leitura.faltando).map((x) => x.pagoEm));
		const limite = leitura.ate - SOBREPOR - 60_000;
		for (const [id, em] of Object.entries(leitura.vistas)) if (em < limite) delete leitura.vistas[id];
		salvarModulo(GLOBAL, MODULO_LEITURA_DAS_COMPRAS, leitura, { logo: false });
		return agoraVai.length;
	} finally {
		olhando = false;
	}
}

function avisarErroDaLeitura(e: unknown) {
	const tipo: TipoDeErro = e instanceof ErroDaLoja ? e.tipo : 'fora';
	const motivo = e instanceof ErroDaLoja ? e.message : explicarErro(e);
	erroDaLeitura = { tipo, motivo, em: Date.now() };
	// Chave sem permissão: espero mais (só muda quando alguém trocar a chave)
	pausa = { ate: Date.now() + (tipo === 'chave' || tipo === 'permissao' ? 5 * 60_000 : 60_000), chave: chaveDaLoja() };
	if (motivo !== ultimoAviso) console.warn(`Canal de compras: não consegui ler as compras: ${motivo}`);
	ultimoAviso = motivo;
}

/** Liga ou desliga o canal de compras do servidor. Ao ligar, só as compras aprovadas daqui em diante aparecem. */
export function ligarCompras(guildId: string, ligar: boolean): ConfigCompras {
	const c = lerCompras(guildId);
	c.ativo = ligar;
	c.desde = ligar ? Date.now() : null;
	c.ultimoErro = null;
	salvarCompras(guildId, c);
	if (ligar) {
		// Quem liga acabou de conferir a chave: tenta de novo logo
		pausa = null;
		erroDaLeitura = null;
	}
	return c;
}

/** "ligado em #canal" para o painel de Produtos. */
export function situacaoDasCompras(guild: Guild): string {
	const c = lerCompras(guild.id);
	if (!c.ativo) return `${icone('cor_vermelho')} desligado`;
	const canal = canalDeTexto(guild, c.canalId);
	const problema = c.ultimoErro || erroDaLeitura;
	return `${icone('cor_verde')} ligado${canal ? ` em ${canal}` : ''}${problema ? ` · ${icone('aviso')} com problema` : ''}`;
}

export function iniciarCompras(client: Client<true>) {
	pararCompras();
	cliente = client;
	primeira = setTimeout(() => void verificarCompras(), PRIMEIRA_OLHADA);
	relogio = repetir('Canal de compras', () => verificarCompras(), OLHAR_A_CADA);
}

export function pararCompras() {
	clearTimeout(primeira);
	clearInterval(relogio);
	primeira = relogio = undefined;
	cliente = undefined;
}
