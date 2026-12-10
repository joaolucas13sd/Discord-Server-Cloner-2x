import {
	ButtonStyle,
	ComponentType,
	DiscordAPIError,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	parseEmoji,
	type APIButtonComponentWithCustomId,
	type Client,
	type Guild,
	type NewsChannel,
	type TextChannel,
} from 'discord.js';
import { lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import type { ConfigPostagem, ConfigProdutos, ContaVista, VistosDaLoja } from '../tipos';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { COR_CONTAS, COR_JOGOS, mensagemDaConta, mensagemDoJogo, type DadosDoPost } from './cartoes';
import { ErroDaLoja, buscarCatalogo, buscarLoja, lojaConfigurada, type Catalogo } from './ereemby';
import { ID_LOJA, MODULO_ATUALIZACOES } from './ids';
import {
	acharItem,
	analisarConta,
	codigoDoItem,
	imagemDoJogo,
	itensDaLoja,
	nomeDaConta,
	semImagens,
	siglaDaLoja,
	temEstoque,
	temImagens,
	type ItemDaLoja,
} from './itens';

/**
 * Produtos: posts automáticos da loja na Ereemby. Jogos: cada jogo novo na loja (com estoque)
 * vira um post. Contas: cada conta nova no estoque vira um post com Comprar, que muda para
 * Vendido quando o estoque acaba. Olho a loja a cada 2 minutos; ao ligar, o que já estava lá não
 * vira post (só o que entrar depois).
 */

export const MODULO_PRODUTOS = 'produtos';
const MODULO_VISTOS = 'produtos_vistos';
export type TipoDePost = 'jogos' | 'contas';
export const TIPOS_DE_POST: readonly TipoDePost[] = ['jogos', 'contas'];
export const INTERVALO_PRODUTOS = 2 * 60_000;
const PRIMEIRA_OLHADA = 20_000;
/** Posts de cada tipo por olhada: o resto sai nas próximas, para não lotar o canal de uma vez. */
export const MAX_POR_VEZ = 5;
const MAX_VISTOS = 5000;
const MAX_HISTORICO = 5;

const padraoPostagem = (tipo: TipoDePost): ConfigPostagem => ({
	ativo: false,
	canalId: null,
	produtos: [],
	escolheuProdutos: false,
	cor: tipo === 'jogos' ? COR_JOGOS : COR_CONTAS,
	cargoId: null,
	ultimoErro: null,
	historico: [],
});
export const padraoProdutos = (): ConfigProdutos => ({ jogos: padraoPostagem('jogos'), contas: padraoPostagem('contas') });
export const lerProdutos = (guildId: string) => lerModulo(guildId, MODULO_PRODUTOS, padraoProdutos);
export const salvarProdutos = (guildId: string, c: ConfigProdutos) => salvarModulo(guildId, MODULO_PRODUTOS, c);
const padraoVistos = (): VistosDaLoja => ({ jogos: null, contas: null });
export const lerVistos = (guildId: string) => lerModulo(guildId, MODULO_VISTOS, padraoVistos);
const salvarVistos = (guildId: string, v: VistosDaLoja) => salvarModulo(guildId, MODULO_VISTOS, v);

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase();

/** Sugestão: Jogos = produtos com "jogo" no nome (ou numa categoria de jogos); Contas = os das categorias de contas. */
export function sugerirProdutos(cat: Catalogo, tipo: TipoDePost): string[] {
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

/** O nome da loja para os posts (o já buscado, se a Ereemby não responder agora). */
export async function nomeDaLoja(): Promise<string> {
	try {
		return (await buscarLoja()).name.trim() || 'loja';
	} catch {
		return buscarLoja.agora()?.name.trim() || 'loja';
	}
}

// ---------- Uma coisa por vez em cada servidor ----------

const travas = new Map<string, Promise<unknown>>();

/** A olhada da loja e as mudanças do painel mexem no que já foi visto: uma de cada vez por servidor. */
export function comTrava<T>(guildId: string, fazer: () => Promise<T>): Promise<T> {
	const atual = (travas.get(guildId) ?? Promise.resolve()).then(fazer, fazer);
	const fim = atual.then(
		() => undefined,
		() => undefined,
	);
	travas.set(guildId, fim);
	void fim.then(() => {
		if (travas.get(guildId) === fim) travas.delete(guildId);
	});
	return atual;
}

// ---------- O que já foi visto ----------

/** Marca o que a loja tem agora como visto: ao ligar (ou ao mudar os produtos), só o que vier depois vira post. */
export function fotografar(v: VistosDaLoja, tipo: TipoDePost, itens: ItemDaLoja[]) {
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

function marcarRefazer(v: VistosDaLoja, tipo: TipoDePost) {
	v.refazer = [...new Set([...(v.refazer ?? []), tipo])];
}

function tirarRefazer(v: VistosDaLoja, tipo: TipoDePost) {
	v.refazer = v.refazer?.filter((t) => t !== tipo);
	if (!v.refazer?.length) delete v.refazer;
}

// ---------- Canal e posts ----------

/** O que impede os posts de saírem no canal (null = nada). */
export function problemaDoCanal(guild: Guild, cfg: Pick<ConfigPostagem, 'canalId'>): string | null {
	if (!cfg.canalId) return 'escolher o canal dos posts';
	const canal = canalDeTexto(guild, cfg.canalId);
	if (!canal) return 'escolher outro canal (o escolhido não existe mais)';
	const eu = guild.members.me;
	if (!eu) return 'me achar no servidor (tente de novo em instantes)';
	const p = canal.permissionsFor(eu);
	const sem = [!p.has(PermissionFlagsBits.ViewChannel) && 'Ver canal', !p.has(PermissionFlagsBits.SendMessages) && 'Enviar mensagens'].filter(Boolean);
	return sem.length ? `me dar permissão em ${canal}: ${sem.join(', ')}` : null;
}

/** O que falta para os posts saírem (vazio = tudo certo). */
export function pendenciasDosPosts(guild: Guild, cfg: ConfigPostagem): string[] {
	const falta: string[] = [];
	const canal = problemaDoCanal(guild, cfg);
	if (canal) falta.push(canal);
	if (!cfg.produtos.length) falta.push('escolher os produtos acompanhados');
	return falta;
}

export const dadosDoPost = (guild: Guild, cfg: ConfigPostagem, loja: string): DadosDoPost => ({
	loja,
	cor: cfg.cor,
	cargoId: cfg.cargoId && guild.roles.cache.has(cfg.cargoId) ? cfg.cargoId : null,
});

export const contaDoItem = (item: ItemDaLoja, cat: Catalogo) => analisarConta(item, cat.categorias.get(item.produto.category_id ?? '') ?? null);

type Postado = ConfigPostagem['historico'][number];

/** O Discord recusou o conteúdo do post (ex.: uma imagem com endereço que ele não aceita). */
export const recusado = (e: unknown) => e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.InvalidFormBodyOrContentType;

async function postarJogo(canal: TextChannel | NewsChannel, item: ItemDaLoja, d: DadosDoPost): Promise<Postado> {
	const capa = await imagemDoJogo(item);
	let msg;
	try {
		msg = await canal.send(mensagemDoJogo(item, capa, d));
	} catch (e) {
		// Sem a capa, se foi ela que o Discord recusou
		if (!capa || !recusado(e)) throw e;
		msg = await canal.send(mensagemDoJogo(item, null, d));
	}
	return { em: Date.now(), nome: item.nome, url: msg.url };
}

async function postarConta(canal: TextChannel | NewsChannel, item: ItemDaLoja, cat: Catalogo, d: DadosDoPost) {
	const conta = contaDoItem(item, cat);
	const codigo = codigoDoItem(siglaDaLoja(d.loja), item.id);
	let msg;
	try {
		msg = await canal.send(mensagemDaConta(item, conta, codigo, 'venda', d));
	} catch (e) {
		if (!temImagens(conta) || !recusado(e)) throw e;
		msg = await canal.send(mensagemDaConta(item, semImagens(conta), codigo, 'venda', d));
	}
	return { postado: { em: Date.now(), nome: conta.nome, url: msg.url }, mensagemId: msg.id };
}

type Post = NonNullable<ContaVista['post']>;
const sumiu = (e: unknown) =>
	e instanceof DiscordAPIError && (e.code === RESTJSONErrorCodes.UnknownMessage || e.code === RESTJSONErrorCodes.UnknownChannel);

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
		const botoes = json.find((c) => c.type === ComponentType.ActionRow);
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

/** Guarda os posts feitos e o problema da vez (sem sobrescrever o que o painel mudou nesse meio-tempo). */
function anotar(guild: Pick<Guild, 'id' | 'name'>, tipo: TipoDePost, r: Resultado) {
	const c = lerProdutos(guild.id);
	const cfg = c[tipo];
	let mudou = false;
	if (r.postados.length) {
		cfg.historico = [...[...r.postados].reverse(), ...cfg.historico].slice(0, MAX_HISTORICO);
		mudou = true;
	}
	if ((r.erro ?? null) !== (cfg.ultimoErro?.motivo ?? null)) {
		cfg.ultimoErro = r.erro ? { em: Date.now(), motivo: r.erro } : null;
		if (r.erro) console.warn(`Produtos (${tipo}) em "${guild.name}": ${r.erro}`);
		mudou = true;
	}
	if (mudou) salvarProdutos(guild.id, c);
}

async function olharJogos(guild: Guild, cfg: ConfigPostagem, v: VistosDaLoja, itens: ItemDaLoja[], loja: string): Promise<Resultado> {
	const vistos = (v.jogos ??= []);
	const conhecidos = new Set(vistos);
	const novos = itens.filter((i) => !conhecidos.has(i.id) && temEstoque(i)).sort((a, b) => a.criadoEm - b.criadoEm);
	if (!novos.length) return { postados: [], erro: null };
	const falta = problemaDoCanal(guild, cfg);
	if (falta) return { postados: [], erro: `falta ${falta}` };
	const canal = canalDeTexto(guild, cfg.canalId)!;
	const d = dadosDoPost(guild, cfg, loja);
	const postados: Postado[] = [];
	for (const item of novos.slice(0, MAX_POR_VEZ)) {
		try {
			postados.push(await postarJogo(canal, item, d));
			vistos.push(item.id);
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
	for (const item of itens) {
		// Sem controle de estoque, não dá para ver conta nova entrando
		if (item.qtd === null) continue;
		acompanhadas.add(item.id);
		const vista = (contas[item.id] ??= { qtd: 0 });
		if (item.qtd > vista.qtd) {
			// Conta nova no estoque (o que não couber agora sai na próxima olhada)
			if (erro || postados.length >= MAX_POR_VEZ) continue;
			const falta = problemaDoCanal(guild, cfg);
			if (falta) {
				erro = `falta ${falta}`;
				continue;
			}
			try {
				const r = await postarConta(canalDeTexto(guild, cfg.canalId)!, item, cat, d);
				// Um post por conta: o antigo sai e o novo (com o estoque de agora) fica no fim do canal
				if (vista.post) await mudarPost(guild, vista.post, null);
				vista.post = { canalId: cfg.canalId!, mensagemId: r.mensagemId, qtd: item.qtd };
				vista.qtd = item.qtd;
				postados.push(r.postado);
			} catch (e) {
				// O Discord recusa esse post sempre: pula essa entrada, senão ela trava as próximas
				if (recusado(e)) vista.qtd = item.qtd;
				erro = `não consegui postar ${nomeDaConta(item)}: ${explicarErro(e)}`;
			}
			continue;
		}
		if (vista.post && vista.post.qtd !== item.qtd) {
			const conta = contaDoItem(item, cat);
			const estado = item.qtd === 0 ? 'vendido' : 'venda';
			let r = await mudarPost(guild, vista.post, mensagemDaConta(item, conta, codigo(item), estado, d));
			// Sem as imagens, se foram elas que o Discord recusou. Recusado de novo, desiste: senão tentaria a cada olhada
			if (r === 'recusado' && temImagens(conta)) r = await mudarPost(guild, vista.post, mensagemDaConta(item, semImagens(conta), codigo(item), estado, d));
			if (r === 'sumiu' || (r !== 'erro' && item.qtd === 0)) delete vista.post;
			else if (r !== 'erro') vista.post.qtd = item.qtd;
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
		const itens = itensDaLoja(cat, cfg.produtos);
		if (v[tipo] === null || v.refazer?.includes(tipo)) {
			// Primeira olhada depois de ligar: o que já está na loja não vira post
			fotografar(v, tipo, itens);
			tirarRefazer(v, tipo);
			anotar(guild, tipo, { postados: [], erro: null });
			continue;
		}
		anotar(guild, tipo, tipo === 'jogos' ? await olharJogos(guild, cfg, v, itens, loja) : await olharContas(guild, cfg, v, itens, cat, loja));
	}
	if (JSON.stringify(v) !== antes) salvarVistos(guild.id, v);
}

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let olhando = false;

const comPostsLigados = () =>
	servidoresComModulo(MODULO_PRODUTOS).filter((id) => {
		const c = verModulo<ConfigProdutos>(id, MODULO_PRODUTOS);
		return !!(c?.jogos?.ativo || c?.contas?.ativo);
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
			cat = await buscarCatalogo({ atualizar: true, conferir: contasAcompanhadas(servidores) });
		} catch (e) {
			const erro = e instanceof ErroDaLoja ? e.message : 'não consegui ler a loja';
			for (const id of servidores) {
				const guild = client.guilds.cache.get(id);
				for (const tipo of TIPOS_DE_POST) if (lerProdutos(id)[tipo].ativo) anotar(guild ?? { id, name: id }, tipo, { postados: [], erro });
			}
			return;
		}
		const loja = await nomeDaLoja();
		for (const id of servidores) {
			const guild = client.guilds.cache.get(id);
			if (!guild?.available) continue;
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
	relogio = setInterval(() => void verificarProdutos(), INTERVALO_PRODUTOS);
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
			const itens = itensDaLoja(await buscarCatalogo({ atualizar: true, conferir: tipo === 'contas' ? c[tipo].produtos : [] }), c[tipo].produtos);
			fotografar(v, tipo, itens);
			tirarRefazer(v, tipo);
			r = { vistos: itens.length };
		} catch (e) {
			marcarRefazer(v, tipo);
			r = { semLoja: e instanceof ErroDaLoja ? e.message : 'não consegui ler a loja' };
		}
		salvarVistos(guild.id, v);
		return r;
	});
}

/** Troca os produtos acompanhados. O que os produtos novos na lista já têm não vira post. */
export function mudarProdutosAcompanhados(guild: Guild, tipo: TipoDePost, produtos: string[], cat: Catalogo) {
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

/** Posta um item agora (pelo painel), fora da vez. */
export function postarAgora(guild: Guild, tipo: TipoDePost, itemId: string): Promise<{ ok: true; nome: string; url: string } | { erro: string }> {
	return comTrava(guild.id, async () => {
		const cfg = lerProdutos(guild.id)[tipo];
		const falta = problemaDoCanal(guild, cfg);
		if (falta) return { erro: `falta ${falta}` };
		let cat: Catalogo;
		try {
			cat = await buscarCatalogo(tipo === 'contas' ? { atualizar: true, conferir: cfg.produtos } : {});
		} catch (e) {
			return { erro: e instanceof ErroDaLoja ? e.message : 'não consegui ler a loja' };
		}
		const item = acharItem(cat, itemId);
		if (!item) return { erro: 'esse item não está mais à venda' };
		const loja = await nomeDaLoja();
		const d = dadosDoPost(guild, cfg, loja);
		const canal = canalDeTexto(guild, cfg.canalId)!;
		const v = lerVistos(guild.id);
		// Sem a primeira olhada ainda: marca para fazer, senão o resto da loja pareceria novo
		if (v[tipo] === null) marcarRefazer(v, tipo);
		let postado: Postado;
		try {
			if (tipo === 'jogos') {
				postado = await postarJogo(canal, item, d);
				const jogos = (v.jogos ??= []);
				if (!jogos.includes(item.id)) jogos.push(item.id);
			} else {
				const r = await postarConta(canal, item, cat, d);
				postado = r.postado;
				if (item.qtd !== null) {
					const contas = (v.contas ??= {});
					const vista = (contas[item.id] ??= { qtd: item.qtd });
					if (vista.post) await mudarPost(guild, vista.post, null);
					vista.post = { canalId: canal.id, mensagemId: r.mensagemId, qtd: item.qtd };
					vista.qtd = item.qtd;
				}
			}
		} catch (e) {
			return { erro: explicarErro(e) };
		}
		salvarVistos(guild.id, v);
		anotar(guild, tipo, { postados: [postado], erro: null });
		return { ok: true as const, nome: postado.nome, url: postado.url };
	});
}

/** Linha do painel principal. */
export function resumoProdutos(guild: Guild): string {
	const c = verModulo<ConfigProdutos>(guild.id, MODULO_PRODUTOS);
	const ligados = [c?.jogos?.ativo && 'Jogos', c?.contas?.ativo && 'Contas'].filter((x): x is string => !!x);
	const atualizacoes = !!verModulo<{ ativo?: boolean }>(guild.id, MODULO_ATUALIZACOES)?.ativo;
	if (!ligados.length) return atualizacoes ? 'atualizações do site ligadas' : 'desligados';
	return `posts de ${ligados.join(' e ')}${atualizacoes ? ' e atualizações do site' : ''} ligados`;
}
