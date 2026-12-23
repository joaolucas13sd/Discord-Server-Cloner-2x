import { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MessageFlags, type Client, type Guild, type Message } from 'discord.js';
import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { icone, type NomeIcone } from '../emojis';
import { quemFez } from '../logs/autor';
import { COR_DO_LOG, registrarEvento, verMensagem } from '../logs/registrar';
import type { ConfigDivulgacao, TextosDaDivulgacao } from '../tipos';
import { mandar, sumiu, servidorPronto, falhaPassageira } from '../util/discord';
import { comTrava } from '../util/trava';
import { canalDeTexto, container, linha, separador, texto, trecho, type ItemDoContainer } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ErroDaLoja, buscarCatalogo, buscarLoja, formatarPreco, lojaConfigurada, type Catalogo, lojaNaoRespondeu } from './ereemby';
import { MODULO_DIVULGACAO } from './ids';
import { itemDoProduto, temEstoque, type ItemDaLoja } from './itens';
import { problemaDoCanalDosPosts } from './produtos';
import { motivoDasRegras, textoSeguro } from './regras-do-discord';

/**
 * Divulgação: uma mensagem com os produtos da loja (por categoria, com o preço e o link de cada
 * um), montada a partir do site e postada de novo de tempos em tempos no canal escolhido. Cada
 * vez ela sai atualizada. Se ninguém falou no canal desde a última, só atualizo a que já está lá
 * (repostar não traria nada e encheria o canal). Segue as regras do Discord (regras-do-discord.ts).
 */

export { MODULO_DIVULGACAO };
/** Opções do painel, em horas. */
export const INTERVALOS_DA_DIVULGACAO = [1, 2, 3, 6, 12, 24] as const;
/** Azul. */
export const COR_DIVULGACAO = 0x3b82f6;
export const PADRAO_TEXTOS_DIVULGACAO: Readonly<TextosDaDivulgacao> = {
	titulo: '{loja}: confira nossa vitrine',
	chamada: 'Toque no nome de um produto para abrir a página dele no site.',
};
const OLHAR_A_CADA = 60_000;
const PRIMEIRA_OLHADA = 45_000;
/** Depois de um erro, tento de novo nesse tempo (e não só no intervalo inteiro). */
export const DE_NOVO_EM = 15 * 60_000;
/** Os textos de uma mensagem somam até 4000 caracteres no Discord: deixo folga para a menção e a prévia. */
const LIMITE_DE_TEXTO = 3800;
/** Blocos de texto das categorias: o Discord aceita até 40 componentes por mensagem. */
const MAX_BLOCOS = 20;
const HORA = 3_600_000;

export const padraoDivulgacao = (): ConfigDivulgacao => ({
	ativo: false,
	canalId: null,
	intervaloHoras: 6,
	cor: COR_DIVULGACAO,
	cargoId: null,
	textos: { ...PADRAO_TEXTOS_DIVULGACAO },
	esgotados: true,
	tirados: [],
	liberados: [],
	mensagem: null,
	proxima: null,
	ultimoErro: null,
});
export const lerDivulgacao = (guildId: string) => lerModulo(guildId, MODULO_DIVULGACAO, padraoDivulgacao);
/** Lê, muda e salva de uma vez (postar demora: a equipe pode ter mudado algo no meio). */
export const mudarDivulgacao = (guildId: string, mudar: (c: ConfigDivulgacao) => void) => mudarModulo(guildId, MODULO_DIVULGACAO, padraoDivulgacao, mudar);

/** O post e as mudanças do painel: um de cada vez por servidor (separado dos outros posts). */
const travar = <T>(guildId: string, fazer: () => Promise<T>) => comTrava(`div:${guildId}`, fazer);

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const intervaloEmTexto = (h: number) => (h === 1 ? 'a cada 1 hora' : `a cada ${h} horas`);
export { intervaloEmTexto };

// ---------- A vitrine: o que entra na mensagem ----------

export interface ProdutoDaVitrine {
	id: string;
	/** O nome pronto para a mensagem (sem o que as regras barram como spam). */
	nome: string;
	/** O nome como está na loja. */
	nomeNaLoja: string;
	categoriaId: string | null;
	item: ItemDaLoja;
	esgotado: boolean;
	/** Por que as regras do Discord deixariam ele de fora (null = pode entrar). */
	regra: string | null;
	/** Quem cuida da loja quer ele na mensagem (o padrão: sim, menos os barrados pelas regras). */
	escolhido: boolean;
	/** Entra na mensagem agora (escolhido e, se esgotado, com os esgotados aparecendo). */
	entra: boolean;
}

export interface CategoriaDaVitrine {
	nome: string;
	pagina: string | null;
	produtos: ProdutoDaVitrine[];
}

export interface Vitrine {
	/** Todos os produtos à venda na loja (ativos), na ordem da loja. */
	produtos: ProdutoDaVitrine[];
	/** As categorias com os produtos que entram (na ordem da loja; os esgotados no fim de cada uma). */
	categorias: CategoriaDaVitrine[];
	naMensagem: number;
	/** Palavras trocadas ou tiradas dos nomes para seguir as regras (ex.: "foda → incrível"). */
	trocas: string[];
}

/** O que a loja tem agora e o que entra na mensagem. */
export function montarVitrine(cat: Catalogo, cfg: Pick<ConfigDivulgacao, 'tirados' | 'liberados' | 'esgotados'>): Vitrine {
	const tirados = new Set(cfg.tirados);
	const liberados = new Set(cfg.liberados);
	const trocas = new Set<string>();
	const produtos: ProdutoDaVitrine[] = [];
	for (const p of cat.produtos) {
		if (!p.active) continue;
		const item = itemDoProduto(cat, p);
		if (!item) continue;
		const categoria = p.category_id ? (cat.categorias.get(p.category_id) ?? null) : null;
		const regra = motivoDasRegras(p.name, categoria);
		const seguro = textoSeguro(p.name.trim());
		for (const t of seguro.trocas) trocas.add(t);
		const esgotado = !temEstoque(item);
		const escolhido = regra ? liberados.has(p.id) : !tirados.has(p.id);
		produtos.push({
			id: p.id,
			nome: seguro.texto || 'Produto',
			nomeNaLoja: p.name.trim() || 'Sem nome',
			categoriaId: p.category_id && cat.categorias.has(p.category_id) ? p.category_id : null,
			item,
			esgotado,
			regra,
			escolhido,
			entra: escolhido && (!esgotado || cfg.esgotados),
		});
	}
	// Na ordem das categorias da loja; os sem categoria por último
	const ordem = [...cat.categorias.keys()];
	const grupos = new Map<string | null, ProdutoDaVitrine[]>();
	for (const p of produtos) {
		if (!p.entra) continue;
		const lista = grupos.get(p.categoriaId) ?? [];
		lista.push(p);
		grupos.set(p.categoriaId, lista);
	}
	const categorias: CategoriaDaVitrine[] = [];
	for (const id of [...ordem, null]) {
		const lista = grupos.get(id);
		if (!lista?.length) continue;
		const nome = id ? textoSeguro(cat.categorias.get(id) ?? '') : { texto: '', trocas: [] };
		for (const t of nome.trocas) trocas.add(t);
		categorias.push({
			nome: nome.texto || 'Outros produtos',
			pagina: id ? (cat.paginasDasCategorias.get(id) ?? null) : null,
			// Os esgotados no fim, cada grupo na ordem da loja
			produtos: [...lista.filter((p) => !p.esgotado), ...lista.filter((p) => p.esgotado)],
		});
	}
	return { produtos, categorias, naMensagem: categorias.reduce((n, c) => n + c.produtos.length, 0), trocas: [...trocas] };
}

// ---------- A mensagem ----------

export interface DadosDaVitrine {
	/** Nome da loja. */
	loja: string;
	/** Endereço do site (botão Ver loja completa). */
	site: string | null;
	/** Imagem grande do topo (o banner da loja). */
	banner: string | null;
	cor: number;
	cargoId: string | null;
	textos: TextosDaDivulgacao;
}

const linkValido = (url: string | null | undefined): url is string => !!url && /^https?:\/\/[^\s()<>]+$/i.test(url) && url.length <= 512;

/** Um ícone para cada categoria, pelo nome dela. */
export function iconeDaCategoria(nome: string): NomeIcone {
	const n = nome
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();
	if (/\bcontas?\b/.test(n)) return 'usuario';
	if (/jogo|game|steam|xbox|playstation|\bps\d?\b|nintendo|\bkeys?\b/.test(n)) return 'jogo';
	if (/assinatura|streaming|premium|plano/.test(n)) return 'estrela';
	if (/premio|surpresa|presente|gift|caixa/.test(n)) return 'presente';
	if (/curso|ebook|metodo|aula|guia/.test(n)) return 'arquivo';
	if (/servico|otimiza|suporte/.test(n)) return 'raio';
	return 'pacote';
}

function precoDoItem(i: ItemDaLoja): string {
	const antigo = i.precoAntigo && i.precoAntigo > i.preco ? `~~${formatarPreco(i.precoAntigo, i.moeda)}~~ ` : '';
	return `${i.aPartirDe ? 'a partir de ' : ''}${antigo}**${formatarPreco(i.preco, i.moeda)}**`;
}

function linhaDoProduto(p: ProdutoDaVitrine, comLink: boolean): string {
	// Sem colchetes no nome: eles fechariam o link
	const nome = trecho(p.nome.replace(/[[\]]/g, ''), 70);
	const rotulo = comLink && linkValido(p.item.url) ? `[${nome}](${p.item.url})` : nome;
	return `• ${rotulo} — ${p.esgotado ? 'esgotado' : precoDoItem(p.item)}`;
}

function tituloDaCategoria(c: CategoriaDaVitrine, comLink: boolean): string {
	const nome = trecho(c.nome.replace(/[[\]]/g, ''), 60);
	return `### ${icone(iconeDaCategoria(c.nome))} ${comLink && linkValido(c.pagina) ? `[${nome}](${c.pagina})` : nome}`;
}

/**
 * Os blocos das categorias dentro do espaço que sobra. Com muitos produtos, primeiro saem os
 * links (cada um ocupa espaço) e, se ainda não couber, os últimos produtos viram "e mais N".
 */
function blocosDasCategorias(v: Vitrine, espaco: number): string[] {
	const tamanho = (blocos: string[]) => blocos.reduce((n, b) => n + b.length + 1, 0);
	for (const comLink of [true, false]) {
		const blocos = v.categorias.map((c) => [tituloDaCategoria(c, comLink), ...c.produtos.map((p) => linhaDoProduto(p, comLink))].join('\n'));
		if (tamanho(blocos) <= espaco) return blocos;
	}
	// Não cabe nem sem os links: vai até onde der
	const blocos: string[] = [];
	let usado = 0;
	let mostrados = 0;
	const reserva = 60;
	fora: for (const c of v.categorias) {
		const titulo = tituloDaCategoria(c, false);
		if (usado + titulo.length + 1 + reserva > espaco) break;
		const linhas = [titulo];
		usado += titulo.length + 1;
		for (const p of c.produtos) {
			const l = linhaDoProduto(p, false);
			if (usado + l.length + 1 + reserva > espaco) {
				if (linhas.length > 1) blocos.push(linhas.join('\n'));
				break fora;
			}
			linhas.push(l);
			usado += l.length + 1;
			mostrados++;
		}
		blocos.push(linhas.join('\n'));
	}
	const resto = v.naMensagem - mostrados;
	if (resto > 0) blocos.push(`-# ${icone('mais')} E mais ${plural(resto, 'produto', 'produtos')} no site.`);
	return blocos;
}

/** Junta blocos vizinhos quando são muitos (o Discord aceita até 40 componentes por mensagem). */
function juntarBlocos(blocos: string[]): string[] {
	if (blocos.length <= MAX_BLOCOS) return blocos;
	const porGrupo = Math.ceil(blocos.length / MAX_BLOCOS);
	const juntos: string[] = [];
	for (let k = 0; k < blocos.length; k += porGrupo) juntos.push(blocos.slice(k, k + porGrupo).join('\n\n'));
	return juntos;
}

/** Preenche {loja} e {qtd} e passa pelas regras. */
export function preencherTextoDaDivulgacao(modelo: string, padrao: string, loja: string, qtd: number): string {
	const t = (modelo.trim() || padrao)
		.replace(/\{LOJA\}/g, loja.toUpperCase())
		.replace(/\{loja\}/gi, loja)
		.replace(/\{qtd\}/gi, qtd.toLocaleString('pt-BR'));
	return textoSeguro(t).texto;
}

/** A mensagem da divulgação (Components V2). */
export function mensagemDaDivulgacao(v: Vitrine, d: DadosDaVitrine, agora = Date.now()) {
	const titulo = trecho(preencherTextoDaDivulgacao(d.textos.titulo, PADRAO_TEXTOS_DIVULGACAO.titulo, d.loja, v.naMensagem), 150);
	const chamada = trecho(preencherTextoDaDivulgacao(d.textos.chamada, PADRAO_TEXTOS_DIVULGACAO.chamada, d.loja, v.naMensagem), 400);
	const topo = `## ${icone('sacola')} ${titulo}${chamada ? `\n${chamada}` : ''}`;
	const rodape = `-# ${icone('relogio')} Atualizado <t:${Math.floor(agora / 1000)}:R> · ${plural(v.naMensagem, 'produto', 'produtos')} · preços e estoque podem mudar: confira no site.`;
	const espaco = LIMITE_DE_TEXTO - topo.length - rodape.length - (d.cargoId ? 30 : 0);
	const itens: ItemDoContainer[] = [];
	if (linkValido(d.banner)) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL(d.banner!).setDescription(trecho(d.loja, 100))));
	itens.push(texto(topo), separador());
	for (const b of juntarBlocos(blocosDasCategorias(v, espaco))) itens.push(texto(b));
	itens.push(separador());
	if (linkValido(d.site)) itens.push(linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(d.site).setLabel('Ver loja completa').setEmoji(icone('loja'))));
	itens.push(texto(rodape));
	const caixa = container(itens, d.cor);
	return {
		components: d.cargoId ? [texto(`<@&${d.cargoId}>`), caixa] : [caixa],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: d.cargoId ? { roles: [d.cargoId] } : { parse: [] as never[] },
	};
}

// ---------- Postar ----------

/** O que impede a mensagem de sair (vazio = nada). */
export function pendenciasDaDivulgacao(guild: Guild, cfg: ConfigDivulgacao): string[] {
	const falta: string[] = [];
	if (!lojaConfigurada()) falta.push('conectar a loja');
	const canal = problemaDoCanalDosPosts(guild, cfg);
	if (canal) falta.push(canal);
	return falta;
}

/** Os dados da loja para a mensagem (os já buscados, se a Ereemby não responder agora). */
async function dadosDaLoja(guild: Guild, cfg: ConfigDivulgacao): Promise<DadosDaVitrine> {
	const loja = await buscarLoja().catch(() => buscarLoja.agora());
	return {
		loja: loja?.name.trim() || 'Loja',
		site: loja?.url ?? null,
		banner: loja?.banner_url ?? null,
		cor: cfg.cor,
		cargoId: cfg.cargoId && guild.roles.cache.has(cfg.cargoId) ? cfg.cargoId : null,
		textos: cfg.textos,
	};
}

/** A vitrine de agora e a mensagem dela (para a prévia e para postar). */
export async function montarMensagem(guild: Guild, cfg = lerDivulgacao(guild.id)) {
	const cat = await buscarCatalogo();
	const vitrine = montarVitrine(cat, cfg);
	return { vitrine, mensagem: mensagemDaDivulgacao(vitrine, await dadosDaLoja(guild, cfg)) };
}

export type ResultadoDaDivulgacao = { ok: true; url: string; editada: boolean; qtd: number } | { erro: string };

/**
 * Posta a divulgação (a anterior sai do canal). Se a anterior ainda é a última mensagem do canal,
 * só atualizo ela. `agendada`: um erro deixa a próxima tentativa para daqui a pouco.
 */
export function postarDivulgacao(guild: Guild, { agendada = false } = {}): Promise<ResultadoDaDivulgacao> {
	return travar(guild.id, async () => {
		const cfg = lerDivulgacao(guild.id);
		const falhar = (motivo: string, passageira = false): ResultadoDaDivulgacao => {
			const vezes = (cfg.ultimoErro?.vezes ?? 0) + 1;
			// A agendada tenta de novo sozinha: a loja ou o Discord fora do ar só vira registro na terceira falha seguida
			if (agendada && passageira ? vezes === 3 : cfg.ultimoErro?.motivo !== motivo) void registrarEvento(guild, 'divulgacao.erro', { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] });
			mudarDivulgacao(guild.id, (c) => {
				c.ultimoErro = { em: Date.now(), motivo, vezes };
				if (agendada && c.ativo) c.proxima = Date.now() + DE_NOVO_EM;
			});
			return { erro: motivo };
		};
		const falta = pendenciasDaDivulgacao(guild, cfg);
		if (falta.length) return falhar(`falta ${falta.join(' e ')}`);
		let montada: Awaited<ReturnType<typeof montarMensagem>>;
		try {
			montada = await montarMensagem(guild, cfg);
		} catch (e) {
			return falhar(e instanceof ErroDaLoja ? e.message : `não consegui ler a loja (${explicarErro(e)})`, lojaNaoRespondeu(e));
		}
		if (!montada.vitrine.naMensagem) return falhar('nenhum produto para mostrar (todos esgotados ou fora da mensagem)');
		const canal = canalDeTexto(guild, cfg.canalId)!;
		const anterior = cfg.mensagem;
		let msg: Message | null = null;
		let editada = false;
		try {
			if (anterior && anterior.canalId === canal.id && canal.lastMessageId === anterior.mensagemId) {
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
			return falhar(explicarErro(e), falhaPassageira(e));
		}
		const { id: mensagemId } = msg;
		mudarDivulgacao(guild.id, (c) => {
			c.mensagem = { canalId: canal.id, mensagemId, em: Date.now() };
			c.proxima = c.ativo ? Date.now() + c.intervaloHoras * HORA : null;
			c.ultimoErro = null;
		});
		void registrarEvento(guild, 'divulgacao.enviada', { titulo: editada ? 'Divulgação atualizada' : undefined, por: quemFez(), linhas: [['Onde', `${canal} · ${verMensagem(guild.id, canal.id, mensagemId)}`], ['Produtos', montada.vitrine.naMensagem]] });
		return { ok: true, url: msg.url, editada, qtd: montada.vitrine.naMensagem };
	});
}

/** Os ícones mudaram de cor (Tema da loja): atualiza a divulgação que está no canal, sem postar de novo. */
export function atualizarIconesDaDivulgacao(guild: Guild): Promise<boolean> {
	return travar(guild.id, async () => {
		const cfg = lerDivulgacao(guild.id);
		const m = cfg.mensagem;
		const canal = m && canalDeTexto(guild, m.canalId);
		if (!m || !canal) return false;
		const montada = await montarMensagem(guild, cfg);
		if (!montada.vitrine.naMensagem) return false;
		await canal.messages.edit(m.mensagemId, montada.mensagem);
		return true;
	});
}

async function apagarMensagem(guild: Guild, m: NonNullable<ConfigDivulgacao['mensagem']>) {
	const canal = canalDeTexto(guild, m.canalId);
	await canal?.messages.delete(m.mensagemId).catch(() => {});
}

/** Liga (e posta a primeira na hora) ou desliga. Se a primeira não sai, continua desligada. */
export async function ligarDivulgacao(guild: Guild, ligar: boolean): Promise<ResultadoDaDivulgacao | null> {
	await travar(guild.id, async () => {
		mudarDivulgacao(guild.id, (c) => {
			c.ativo = ligar;
			c.ultimoErro = null;
			c.proxima = ligar ? Date.now() : null;
		});
	});
	if (!ligar) return null;
	const r = await postarDivulgacao(guild);
	if ('erro' in r) {
		await travar(guild.id, async () => {
			mudarDivulgacao(guild.id, (c) => {
				c.ativo = false;
				c.proxima = null;
			});
		});
	}
	return r;
}

/** Muda de quanto em quanto tempo ela sai: conta a partir da última. */
export const mudarIntervalo = (guildId: string, horas: number) =>
	mudarDivulgacao(guildId, (c) => {
		c.intervaloHoras = horas;
		if (c.ativo) c.proxima = (c.mensagem?.em ?? Date.now()) + horas * HORA;
	});

/** A linha da Divulgação no painel de Produtos. */
export function situacaoDaDivulgacao(guild: Guild): string {
	const c = lerDivulgacao(guild.id);
	if (!c.ativo) return `${icone('cor_vermelho')} desligada`;
	const canal = canalDeTexto(guild, c.canalId);
	const proxima = c.proxima ? ` · a próxima <t:${Math.floor(c.proxima / 1000)}:R>` : '';
	return `${icone('cor_verde')} ligada${canal ? ` em ${canal}` : ''}${proxima}${c.ultimoErro ? ` · ${icone('aviso')} com problema` : ''}`;
}

// ---------- O relógio ----------

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let olhando = false;

/** Posta a divulgação dos servidores em que já deu a hora. */
export async function verificarDivulgacoes(client = cliente): Promise<void> {
	if (olhando || !client || !lojaConfigurada()) return;
	olhando = true;
	try {
		for (const id of servidoresComModulo(MODULO_DIVULGACAO)) {
			const c = verModulo<ConfigDivulgacao>(id, MODULO_DIVULGACAO);
			if (!c?.ativo || !c.proxima || c.proxima > Date.now()) continue;
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			const r = await postarDivulgacao(guild, { agendada: true }).catch((e: unknown) => ({ erro: explicarErro(e) }));
			if ('erro' in r) console.error(`Divulgação em "${guild.name}": ${r.erro}`);
		}
	} finally {
		olhando = false;
	}
}

export function iniciarDivulgacao(client: Client<true>) {
	pararDivulgacao();
	cliente = client;
	primeira = setTimeout(() => void verificarDivulgacoes(), PRIMEIRA_OLHADA);
	relogio = setInterval(() => void verificarDivulgacoes(), OLHAR_A_CADA);
}

export function pararDivulgacao() {
	clearTimeout(primeira);
	clearInterval(relogio);
	primeira = relogio = undefined;
	cliente = undefined;
}
