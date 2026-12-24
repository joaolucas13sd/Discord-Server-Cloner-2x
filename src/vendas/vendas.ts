import { MessageFlags, type Client, type Guild, type GuildMember, type Message, type Role } from 'discord.js';
import { GLOBAL, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { PROBLEMA, cargoDaCompra } from '../clientes/cargo';
import { compraSemDono } from '../clientes/cargo-rodada';
import { ouvirCompras, type OuvinteDasCompras } from '../compras/canal';
import { corDoTema, icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ErroDaLoja, buscarCatalogo, buscarComprasPagas, lojaConfigurada, pedidosDoDiscord, type Compra } from '../loja/ereemby';
import { temEstoque } from '../loja/itens';
import { problemaDoCanalDosPosts } from '../loja/produtos';
import { problemaDoCargoDeMembro, type ProblemaDoCargo } from '../membros/cargo';
import { codigoDe, falhaPassageira, mandar, sumiu, umaVezSo, servidorPronto } from '../util/discord';
import { buscarMembro, buscarUsuario, naoRecebeDm } from '../util/membros';
import { hojeNoFuso, instanteLocal } from '../util/tempo';
import { comTrava } from '../util/trava';
import { canalDeTexto, container, separador, texto, trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja, nomeDaOpcao, opcaoPadrao, opcoesDeAgora, produtoAVenda, vitrineDasVendas } from './catalogo';
import {
	MAX_POSTS,
	PADRAO_TEXTOS_VENDAS,
	VALIDADE_DO_AVISO,
	lerAvisos,
	lerVendas,
	mudarVendas,
	posCompraLigado,
	tirarAvisos,
	type ConfigVendas,
	type MensagemDasVendas,
	type PostDeProduto,
} from './dados';
import { MODULO_AVISOS_DE_ESTOQUE, MODULO_VENDAS } from './ids';
import { RODAPE_DAS_VENDAS, assinaturaDe, corDasVendas, dmDaCompra, dmDeReestoque, mensagemDaVitrine, mensagemDoPost } from './mensagens';

/**
 * Vendas no Discord, a parte que roda sozinha: posta e mantém atualizadas a vitrine e os posts de
 * produto (a cada 2 minutos, editando só o que mudou), manda os avisos de "chegou ao estoque" e,
 * depois de uma compra aprovada no site, a DM de agradecimento e o cargo de cliente.
 */

const OLHAR_A_CADA = 2 * 60_000;
const PRIMEIRA_OLHADA = 50_000;
/** Produtos com aviso conferidos por rodada (cada um é uma consulta à loja). */
const MAX_PRODUTOS_POR_RODADA = 15;
/** DMs de "chegou ao estoque" por rodada, com uma pausa entre elas. */
const MAX_DMS_POR_RODADA = 30;
let PAUSA_ENTRE_DMS = 1000;
/** Para os testes: a pausa entre as DMs de aviso. */
export const _mudarPausaDosAvisos = (ms: number) => void (PAUSA_ENTRE_DMS = ms);
const DIA = 24 * 60 * 60_000;

const travar = <T>(guildId: string, fazer: () => Promise<T>) => comTrava(`vnd:${guildId}`, fazer);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const linkDa = (guildId: string, m: Pick<MensagemDasVendas, 'canalId' | 'mensagemId'>) => `https://discord.com/channels/${guildId}/${m.canalId}/${m.mensagemId}`;

// ---------- A vitrine ----------

/** O que impede a vitrine de sair (vazio = nada). */
export function pendenciasDaVitrine(guild: Guild, cfg: Pick<ConfigVendas, 'canalId'>): string[] {
	const falta: string[] = [];
	if (!lojaConfigurada()) falta.push('conectar a loja');
	if (!cfg.canalId) falta.push('escolher o canal da vitrine');
	else {
		const canal = problemaDoCanalDosPosts(guild, cfg);
		if (canal) falta.push(canal);
	}
	return falta;
}

/** A vitrine de agora (para a prévia e para postar). */
export async function montarAVitrine(guild: Guild, cfg = lerVendas(guild.id)) {
	const cat = await buscarCatalogo();
	const vitrine = vitrineDasVendas(cat, cfg);
	return { vitrine, mensagem: mensagemDaVitrine(vitrine, await dadosDaLoja(), cfg, corDoTema()) };
}

export type ResultadoDaVitrine = { ok: true; url: string; editada: boolean; qtd: number } | { erro: string };

/**
 * Posta a vitrine no canal escolhido. Se ela já está lá, só atualizo (com `novaMensagem`, posto de
 * novo, no fim do canal, e apago a anterior).
 */
export function postarVitrine(guild: Guild, { novaMensagem = false } = {}): Promise<ResultadoDaVitrine> {
	return travar(guild.id, async () => {
		const cfg = lerVendas(guild.id);
		const falhar = (motivo: string): ResultadoDaVitrine => {
			mudarVendas(guild.id, (c) => (c.ultimoErro = { em: Date.now(), motivo }));
			return { erro: motivo };
		};
		const falta = pendenciasDaVitrine(guild, cfg);
		if (falta.length) return falhar(`falta ${falta.join(' e ')}`);
		let montada: Awaited<ReturnType<typeof montarAVitrine>>;
		try {
			montada = await montarAVitrine(guild, cfg);
		} catch (e) {
			return falhar(`não consegui ler a loja (${explicarErro(e)})`);
		}
		const canal = canalDeTexto(guild, cfg.canalId)!;
		const anterior = cfg.vitrine;
		let msg: Message | null = null;
		let editada = false;
		try {
			if (anterior && anterior.canalId === canal.id && !novaMensagem) {
				try {
					msg = await canal.messages.edit(anterior.mensagemId, montada.mensagem);
					editada = true;
				} catch (e) {
					if (!sumiu(e)) throw e;
				}
			}
			if (!msg) {
				msg = await mandar(canal, montada.mensagem, { vezes: 1 });
				if (anterior) await apagarMensagem(guild, anterior);
			}
		} catch (e) {
			return falhar(explicarErro(e));
		}
		const agora = Date.now();
		const nova: MensagemDasVendas = { canalId: canal.id, mensagemId: msg.id, em: editada ? anterior!.em : agora, assinatura: assinaturaDe(montada.mensagem), mudouEm: agora };
		mudarVendas(guild.id, (c) => {
			c.vitrine = nova;
			c.ultimoErro = null;
		});
		return { ok: true, url: msg.url, editada, qtd: montada.vitrine.naMensagem };
	});
}

/** Tira a vitrine do canal. */
export function apagarVitrine(guild: Guild): Promise<boolean> {
	return travar(guild.id, async () => {
		const m = lerVendas(guild.id).vitrine;
		if (!m) return false;
		await apagarMensagem(guild, m);
		mudarVendas(guild.id, (c) => (c.vitrine = null));
		return true;
	});
}

async function apagarMensagem(guild: Guild, m: Pick<MensagemDasVendas, 'canalId' | 'mensagemId'>) {
	await canalDeTexto(guild, m.canalId)
		?.messages.delete(m.mensagemId)
		.catch(() => {});
}

// ---------- Posts de produto ----------

export type ResultadoDoPost = { ok: true; url: string } | { erro: string };

/** Posta um produto só no canal escolhido. */
export function postarProduto(guild: Guild, produtoId: string, canalId: string): Promise<ResultadoDoPost> {
	return travar(guild.id, async () => {
		const cfg = lerVendas(guild.id);
		if (!lojaConfigurada()) return { erro: 'falta conectar a loja' };
		if (cfg.posts.length >= MAX_POSTS) return { erro: `já tem ${MAX_POSTS} posts de produto: apague algum antes` };
		const problema = problemaDoCanalDosPosts(guild, { canalId });
		if (problema) return { erro: `falta ${problema}` };
		let post: ReturnType<typeof mensagemDoPost>;
		let nome: string;
		try {
			const cat = await buscarCatalogo();
			const p = produtoAVenda(vitrineDasVendas(cat, cfg), produtoId);
			if (!p) return { erro: 'esse produto não está à venda no Discord (saiu da loja, foi tirado das vendas ou as regras do Discord barram)' };
			post = mensagemDoPost(p, (await opcoesDeAgora(cat, p.item.produto)).itens, cfg, corDoTema());
			nome = p.nomeNaLoja;
		} catch (e) {
			return { erro: `não consegui ler a loja (${explicarErro(e)})` };
		}
		let msg: Message;
		try {
			msg = await mandar(canalDeTexto(guild, canalId)!, post, { vezes: 1 });
		} catch (e) {
			return { erro: explicarErro(e) };
		}
		const agora = Date.now();
		const novo: PostDeProduto = { canalId, mensagemId: msg.id, em: agora, assinatura: assinaturaDe(post), mudouEm: agora, produtoId, nome: trecho(nome, 100) };
		mudarVendas(guild.id, (c) => c.posts.push(novo));
		return { ok: true, url: msg.url };
	});
}

/** Apaga um post de produto (do canal e da lista). */
export function apagarPost(guild: Guild, mensagemId: string): Promise<PostDeProduto | null> {
	return travar(guild.id, async () => {
		const post = lerVendas(guild.id).posts.find((p) => p.mensagemId === mensagemId);
		if (!post) return null;
		await apagarMensagem(guild, post);
		mudarVendas(guild.id, (c) => (c.posts = c.posts.filter((p) => p.mensagemId !== mensagemId)));
		return post;
	});
}

/** O post de um produto que saiu das vendas. */
function postEncerrado(nome: string, cfg: ConfigVendas, tema: number) {
	return {
		components: [
			container(
				[texto(`## ${trecho(nome, 120)}\n${icone('info')} Este produto não está mais à venda por aqui.`), separador(), texto(`-# ${icone('relogio')} ${RODAPE_DAS_VENDAS}`)],
				corDasVendas(cfg, tema),
			),
		],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as never[] },
	};
}

// ---------- O relógio: mantém tudo atualizado ----------

type Edicao = 'ok' | 'sumiu' | 'erro';

async function editar(guild: Guild, m: MensagemDasVendas, conteudo: { components: unknown[] } & object): Promise<Edicao> {
	const canal = canalDeTexto(guild, m.canalId);
	if (!canal) return 'sumiu';
	try {
		await canal.messages.edit(m.mensagemId, conteudo as Parameters<typeof canal.messages.edit>[1]);
		return 'ok';
	} catch (e) {
		if (sumiu(e)) return 'sumiu';
		console.warn(`Vendas em "${guild.name}": não consegui atualizar uma mensagem: ${explicarErro(e)}`);
		return 'erro';
	}
}

/** Atualiza a vitrine e os posts de um servidor (só os que mudaram). */
export function atualizarServidor(guild: Guild): Promise<void> {
	return travar(guild.id, async () => {
		const cfg = lerVendas(guild.id);
		if (!cfg.vitrine && !cfg.posts.length) return;
		const cat = await buscarCatalogo();
		const v = vitrineDasVendas(cat, cfg);
		const tema = corDoTema();
		if (cfg.vitrine) {
			const m = mensagemDaVitrine(v, await dadosDaLoja(), cfg, tema);
			const assinatura = assinaturaDe(m);
			if (assinatura !== cfg.vitrine.assinatura) {
				const id = cfg.vitrine.mensagemId;
				const r = await editar(guild, cfg.vitrine, m);
				if (r === 'ok') {
					mudarVendas(guild.id, (c) => {
						if (c.vitrine?.mensagemId !== id) return;
						c.vitrine.assinatura = assinatura;
						c.vitrine.mudouEm = Date.now();
					}, { logo: false });
				} else if (r === 'sumiu') mudarVendas(guild.id, (c) => c.vitrine?.mensagemId === id && (c.vitrine = null));
			}
		}
		for (const post of cfg.posts) {
			const p = produtoAVenda(v, post.produtoId);
			const m = p ? mensagemDoPost(p, (await opcoesDeAgora(cat, p.item.produto)).itens, cfg, tema) : postEncerrado(post.nome, cfg, tema);
			const assinatura = assinaturaDe(m);
			if (assinatura === post.assinatura) continue;
			const r = await editar(guild, post, m);
			if (r === 'ok') {
				mudarVendas(guild.id, (c) => {
					const atual = c.posts.find((x) => x.mensagemId === post.mensagemId);
					if (!atual) return;
					atual.assinatura = assinatura;
					atual.mudouEm = Date.now();
				}, { logo: false });
			} else if (r === 'sumiu') mudarVendas(guild.id, (c) => (c.posts = c.posts.filter((x) => x.mensagemId !== post.mensagemId)));
		}
	});
}

/** Atualiza as mensagens daqui a pouco (várias mudanças seguidas no painel viram uma atualização só). */
const agendadas = new Map<string, NodeJS.Timeout>();
export function agendarAtualizacao(guild: Guild, em = 3000) {
	clearTimeout(agendadas.get(guild.id));
	const t = setTimeout(() => {
		agendadas.delete(guild.id);
		void atualizarServidor(guild).catch(() => {});
	}, em);
	t.unref?.();
	agendadas.set(guild.id, t);
}

// ---------- Avisos de estoque ----------

/** Quando cada produto com aviso foi conferido ("<servidor>:<produto>"): os mais esquecidos vão primeiro. */
const conferidos = new Map<string, number>();

/** Manda os avisos de "chegou ao estoque" (no máximo MAX_DMS_POR_RODADA por vez). Devolve quantos foram. */
export async function verificarAvisos(client: Client): Promise<number> {
	let mandados = 0;
	for (const guildId of servidoresComModulo(MODULO_AVISOS_DE_ESTOQUE)) {
		const guild = servidorPronto(client, guildId);
		if (!guild) continue;
		const agora = Date.now();
		tirarAvisos(guildId, (a) => agora - a.em >= VALIDADE_DO_AVISO);
		const cfg = lerVendas(guildId);
		const avisos = lerAvisos(guildId).lista;
		if (!cfg.avisos || !avisos.length) continue;
		let cat;
		try {
			cat = await buscarCatalogo();
		} catch {
			return mandados;
		}
		// Produtos que saíram da loja: os avisos deles não têm mais como chegar
		const existem = new Set(cat.produtos.map((p) => p.id));
		tirarAvisos(guildId, (a) => !existem.has(a.p));
		const v = vitrineDasVendas(cat, cfg);
		const produtos = [...new Set(lerAvisos(guildId).lista.map((a) => a.p))]
			.sort((a, b) => (conferidos.get(`${guildId}:${a}`) ?? 0) - (conferidos.get(`${guildId}:${b}`) ?? 0))
			.slice(0, MAX_PRODUTOS_POR_RODADA);
		let d: Awaited<ReturnType<typeof dadosDaLoja>> | null = null;
		for (const produtoId of produtos) {
			conferidos.set(`${guildId}:${produtoId}`, Date.now());
			const p = produtoAVenda(v, produtoId);
			if (!p) continue;
			const opcoes = await opcoesDeAgora(cat, p.item.produto);
			// Sem o estoque de agora, não aviso (podia avisar de algo que já acabou)
			if (!opcoes.exato) continue;
			for (const a of lerAvisos(guildId).lista.filter((x) => x.p === produtoId)) {
				const item = a.v ? opcoes.itens.find((x) => x.id === a.v) : opcaoPadrao(opcoes.itens.filter(temEstoque));
				const mesmo = (x: typeof a) => x.u === a.u && x.p === a.p && x.v === a.v && x.em === a.em;
				// A opção saiu da loja
				if (a.v && !item) {
					tirarAvisos(guildId, mesmo);
					continue;
				}
				if (!item || !temEstoque(item)) continue;
				if (mandados >= MAX_DMS_POR_RODADA) return mandados;
				d ??= await dadosDaLoja();
				const nome = a.v ? `${p.nome} — ${nomeDaOpcao(item, 60)}` : p.nome;
				let foi = false;
				try {
					const usuario = await buscarUsuario(client, a.u);
					if (usuario) {
						const aviso = dmDeReestoque(guild, item, nome, a.em, d, corDasVendas(cfg, corDoTema()), cfg.textos.botao || PADRAO_TEXTOS_VENDAS.botao);
						await usuario.send({ ...aviso, ...umaVezSo(codigoDe('reestoque', guildId, a.u, a.p, a.v, a.em)) });
						foi = true;
					}
				} catch (e) {
					// O Discord falhou agora: o aviso continua na lista e a próxima rodada tenta de novo
					if (falhaPassageira(e)) return mandados;
					// DM fechada: o aviso sai do mesmo jeito (não tem como entregar)
					if (!naoRecebeDm(e)) console.warn(`Aviso de estoque em "${guild.name}": ${explicarErro(e)}`);
				}
				tirarAvisos(guildId, mesmo);
				if (foi) mudarVendas(guildId, (c) => c.contagem.avisosEnviados++, { logo: false });
				if (foi) void registrarEvento(guild, 'vendas.aviso_estoque', { linhas: [['Cliente', `<@${a.u}>`], ['Voltou', escrito(nome)]] });
				mandados++;
				await esperar(PAUSA_ENTRE_DMS);
			}
		}
	}
	return mandados;
}

/** Quantos avisos estão esperando o produto voltar. */
export const avisosEsperando = (guildId: string) => lerAvisos(guildId).lista.length;

// ---------- Depois da compra: a DM e o cargo de cliente ----------

/** O que impede de dar o cargo de cliente (null = consigo dar). */
export function problemaDoCargoDeCliente(guild: Guild, cargo: Role | undefined): ProblemaDoCargo | null {
	return problemaDoCargoDeMembro(guild, cargo);
}

/** As compras que já ganharam a DM (id → quando): uma por compra, mesmo com o bot em vários servidores. Fica salvo: um reinício não manda de novo. */
const MODULO_DMS_DAS_COMPRAS = 'vendas_dms';
const jaTeveDm = (compraId: string) => !!verModulo<Record<string, number>>(GLOBAL, MODULO_DMS_DAS_COMPRAS)?.[compraId];
function marcarDm(compraId: string) {
	const agora = Date.now();
	mudarModulo<Record<string, number>>(
		GLOBAL,
		MODULO_DMS_DAS_COMPRAS,
		() => ({}),
		(m) => {
			m[compraId] = agora;
			for (const [id, em] of Object.entries(m)) if (agora - em > DIA) delete m[id];
		},
	);
}

interface CargoDado {
	dado: string | null;
	erro: string | null;
}

/** Dá um cargo a quem comprou. Devolve o nome dele (se dei agora) ou o que faltou; lança quando o Discord não respondeu. */
async function darCargo(guild: Guild, membro: GuildMember, cargoId: string, qual: string): Promise<CargoDado> {
	const cargo = guild.roles.cache.get(cargoId);
	if (problemaDoCargoDeCliente(guild, cargo) || !cargo) return { dado: null, erro: `não consegui dar o ${qual} (veja Depois da compra)` };
	if (membro.roles.cache.has(cargo.id)) return { dado: null, erro: null };
	try {
		await membro.roles.add(cargo, `Comprou na loja: ${qual}`);
	} catch (e) {
		if (falhaPassageira(e)) throw e;
		return { dado: null, erro: `não consegui dar o ${qual}: ${explicarErro(e)}` };
	}
	mudarVendas(guild.id, (x) => x.contagem.cargos++, { logo: false });
	return { dado: `@${cargo.name}`, erro: null };
}

/** O cargo VIP: soma as compras pagas da pessoa na loja (as reembolsadas não contam) e dá o cargo quando passa do mínimo. */
async function darCargoVip(guild: Guild, membro: GuildMember, vip: ConfigVendas['vip'], c: Compra): Promise<CargoDado> {
	if (!vip.cargoId || membro.roles.cache.has(vip.cargoId)) return { dado: null, erro: null };
	if (c.total < vip.minimo) {
		try {
			const gasto = (await pedidosDoDiscord(membro.id, 100)).reduce((n, p) => n + p.total, 0);
			if (gasto < vip.minimo) return { dado: null, erro: null };
		} catch (e) {
			return { dado: null, erro: `não consegui somar as compras para o cargo VIP: ${explicarErro(e)}` };
		}
	}
	return darCargo(guild, membro, vip.cargoId, 'cargo de cliente VIP');
}

/**
 * A DM e o cargo de quem comprou, se a conta do Discord da compra está neste servidor. Devolve
 * false quando algo não deu e vale tentar de novo (o Discord não respondeu, ou o cargo está sem
 * permissão): a leitura das compras chama outra vez, e a DM não se repete.
 */
export async function depoisDaCompra(guild: Guild, c: Compra): Promise<boolean> {
	const cfg = lerVendas(guild.id);
	if (!posCompraLigado(cfg)) return true;
	if (!c.cliente.discordId) return compraSemDono(guild, c), true;
	try {
		// Também vale para quem não está no servidor: a pendência fica guardada e ele tenta de novo sozinho
		const cliente = cfg.cargoId ? await cargoDaCompra(guild, c.cliente.discordId, c) : null;
		if (cliente?.incerto && cliente.motivo) mudarVendas(guild.id, (x) => (x.ultimoErro = { em: Date.now(), motivo: `${PROBLEMA}: ${cliente.motivo}` }));
		const membro = await buscarMembro(guild, c.cliente.discordId);
		if (!membro || membro.user.bot) return true;
		const vip = await darCargoVip(guild, membro, cfg.vip, c);
		const { erro } = vip;
		const dados = [...(cliente?.mudou === 'dado' ? [`@${guild.roles.cache.get(cfg.cargoId!)?.name}`] : []), ...(vip.dado ? [vip.dado] : [])];
		if (vip.dado) void registrarEvento(guild, 'vendas.cargo', { cor: COR_DO_LOG.bom, pessoa: membro.user, linhas: [['Ganhou', escrito(vip.dado)], ['Pedido', `\`${c.id}\``]] });
		// O mesmo problema se repete a cada tentativa: registro só quando ele muda
		if (erro && erro !== cfg.ultimoErro?.motivo) void registrarEvento(guild, 'vendas.cargo_falha', { titulo: 'Cargo de cliente VIP não foi dado', cor: COR_DO_LOG.ruim, pessoa: membro.user, linhas: [['Motivo', erro], ['Pedido', `\`${c.id}\``]] });
		if (erro) mudarVendas(guild.id, (x) => (x.ultimoErro = { em: Date.now(), motivo: erro }));
		if (cfg.dm && !jaTeveDm(c.id)) {
			try {
				const dm = dmDaCompra(c, guild, await dadosDaLoja(), corDasVendas(cfg, corDoTema()), dados);
				await membro.user.send({ ...dm, ...umaVezSo(codigoDe('dm-da-compra', guild.id, c.id)) });
				mudarVendas(guild.id, (x) => x.contagem.dms++, { logo: false });
			} catch (e) {
				if (falhaPassageira(e)) throw e;
				// DM fechada: não tem como entregar
				if (!naoRecebeDm(e)) console.warn(`DM da compra em "${guild.name}": ${explicarErro(e)}`);
			}
			marcarDm(c.id);
		}
		return !erro;
	} catch (e) {
		console.warn(`Depois da compra em "${guild.name}": ${explicarErro(e)}`);
		return false;
	}
}

export const ouvinteDasVendas: OuvinteDasCompras = {
	nome: 'vendas',
	servidores: () =>
		servidoresComModulo(MODULO_VENDAS).flatMap((id) => {
			const c = verModulo<ConfigVendas>(id, MODULO_VENDAS);
			return c && posCompraLigado(c) && c.posCompraDesde ? [{ id, desde: c.posCompraDesde }] : [];
		}),
	aoComprar: depoisDaCompra,
};

/** Liga ou desliga a DM ou o cargo: ao ligar o primeiro, só as compras aprovadas daqui em diante contam. */
export function mudarPosCompra(guildId: string, mudar: (c: ConfigVendas) => void): ConfigVendas {
	return mudarVendas(guildId, (c) => {
		const antes = posCompraLigado(c);
		mudar(c);
		const depois = posCompraLigado(c);
		if (depois && (!antes || !c.posCompraDesde)) c.posCompraDesde = Date.now();
		if (!depois) c.posCompraDesde = null;
	});
}

// ---------- Estatísticas ----------

const VALIDADE_DAS_ESTATISTICAS = 5 * 60_000;
const PAGINAS_DAS_ESTATISTICAS = 10;
let estatisticasGuardadas: { compras: Compra[]; em: number; completas: boolean } | null = null;

/** As compras aprovadas dos últimos 30 dias (reaproveitadas por 5 minutos). Só leitura (orders:read). */
export async function comprasDoMes({ atualizar = false } = {}) {
	if (!atualizar && estatisticasGuardadas && Date.now() - estatisticasGuardadas.em < VALIDADE_DAS_ESTATISTICAS) return estatisticasGuardadas;
	const compras = await buscarComprasPagas(Date.now() - 30 * DIA, PAGINAS_DAS_ESTATISTICAS);
	estatisticasGuardadas = { compras, em: Date.now(), completas: compras.length < PAGINAS_DAS_ESTATISTICAS * 100 };
	return estatisticasGuardadas;
}

export interface ResumoDasCompras {
	qtd: number;
	total: number;
	moeda: string;
}

/** Quantas compras e quanto entrou desde `desde` (na moeda mais usada). */
export function resumirCompras(compras: Compra[], desde: number): ResumoDasCompras {
	const lista = compras.filter((c) => c.pagoEm >= desde);
	const porMoeda = new Map<string, number>();
	for (const c of lista) porMoeda.set(c.moeda, (porMoeda.get(c.moeda) ?? 0) + 1);
	const moeda = [...porMoeda.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'BRL';
	return { qtd: lista.length, total: lista.filter((c) => c.moeda === moeda).reduce((n, c) => n + c.total, 0), moeda };
}

/** Os produtos mais vendidos (pela quantidade). */
export function maisVendidos(compras: Compra[], max = 5): { nome: string; qtd: number }[] {
	const porProduto = new Map<string, { nome: string; qtd: number }>();
	for (const c of compras) {
		for (const i of c.itens) {
			const chave = i.produtoId ?? i.nome;
			const atual = porProduto.get(chave) ?? { nome: i.nome, qtd: 0 };
			atual.qtd += i.quantidade;
			porProduto.set(chave, atual);
		}
	}
	return [...porProduto.values()].sort((a, b) => b.qtd - a.qtd).slice(0, max);
}

/** O começo do dia de hoje no fuso do bot (ms). */
export const inicioDeHoje = (agora = Date.now()) => instanteLocal(hojeNoFuso(agora), 0);

// ---------- Situação (painel de Produtos) ----------

export function situacaoDasVendas(guild: Guild): string {
	const c = lerVendas(guild.id);
	if (!c.vitrine && !c.posts.length) return `${icone('cor_vermelho')} vitrine não postada`;
	const partes = [c.vitrine ? `vitrine em <#${c.vitrine.canalId}>` : 'sem vitrine'];
	if (c.posts.length) partes.push(`${c.posts.length} ${c.posts.length === 1 ? 'post' : 'posts'}`);
	return `${icone(c.pausado ? 'pausar' : 'cor_verde')} ${c.pausado ? 'pausadas · ' : ''}${partes.join(' · ')}${c.ultimoErro ? ` · ${icone('aviso')} com problema` : ''}`;
}

export { linkDa };

// ---------- Ligar e desligar ----------

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let olhando = false;
let pararDeOuvir: (() => void) | undefined;

/** Uma rodada: atualiza as mensagens de cada servidor e manda os avisos de estoque. */
export async function rodadaDasVendas(client = cliente): Promise<void> {
	if (olhando || !client || !lojaConfigurada()) return;
	olhando = true;
	try {
		for (const id of servidoresComModulo(MODULO_VENDAS)) {
			const c = verModulo<ConfigVendas>(id, MODULO_VENDAS);
			if (!c?.vitrine && !c?.posts?.length) continue;
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			await atualizarServidor(guild).catch((e: unknown) => {
				if (!(e instanceof ErroDaLoja)) console.warn(`Vendas em "${guild.name}": ${explicarErro(e)}`);
			});
		}
		await verificarAvisos(client).catch((e: unknown) => console.warn(`Vendas: avisos de estoque: ${explicarErro(e)}`));
	} finally {
		olhando = false;
	}
}

export function iniciarVendas(client: Client<true>) {
	pararVendas();
	cliente = client;
	pararDeOuvir = ouvirCompras(ouvinteDasVendas);
	primeira = setTimeout(() => void rodadaDasVendas(), PRIMEIRA_OLHADA);
	relogio = setInterval(() => void rodadaDasVendas(), OLHAR_A_CADA);
}

export function pararVendas() {
	for (const t of agendadas.values()) clearTimeout(t);
	agendadas.clear();
	clearTimeout(primeira);
	clearInterval(relogio);
	pararDeOuvir?.();
	primeira = relogio = pararDeOuvir = undefined;
	cliente = undefined;
}
