import { randomBytes, randomInt } from 'node:crypto';
import { ButtonStyle, MessageFlags, escapeMarkdown, type Client, type Guild } from 'discord.js';
import { LIMITE_SORTEIOS, apagarSorteio, atualizarSorteio, criarSorteio, lerModulo, obterSorteio, salvarModulo, servidoresComModulo } from '../armazenamento';
import { icone } from '../emojis';
import { quemFez } from '../logs/autor';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { buscarCatalogo, disponivel, formatarPreco, lojaConfigurada, type Catalogo } from '../loja/ereemby';
import { podeUsar } from '../permissoes';
import type { CampoSorteavel, ConfigSorteioDiario, ProdutoSorteavel, Sorteio } from '../tipos';
import { problemaDoCanal } from '../util/canais';
import { insistir, mandar, servidorPronto } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { dataISO, hojeNoFuso, instanteLocal, lerDataISO, minutosDoDia, partesNoFuso, somarDias } from '../util/tempo';
import { botao, canalDeTexto, container, linha, separador, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ID_SRTDM } from './ids';
import { COR_SORTEIO, linhasDoEnviado, mensagemDoSorteio } from './mensagem';
import { reprogramarSorteios } from './sorteador';
import { fimDoSorteio } from './tempo';
import { repetir } from '../util/acompanhar';

/**
 * Sorteio diário: todo dia, no horário escolhido, sai um sorteio de um produto da loja.
 *
 * Cada rodada sorteia todos os produtos escolhidos, um por dia e sem repetir, com um campo
 * aleatório de cada (ex.: Netflix sai "Com Pin" ou "Sem Pin"). De uma rodada para outra, os campos
 * vão variando. Com um produto só, o que roda são os campos dele. No fim da rodada, quem ligou o
 * sorteio recebe na DM a pergunta: continuar com os mesmos produtos ou escolher outros.
 */

export const MODULO_DIARIO = 'sorteio_diario';
const MAX_HISTORICO = 20;
/** Campos guardados por produto (o Jogos Steam tem centenas). */
const MAX_CAMPOS = 500;
const MAX_TITULO = 150;

export const TITULO_PADRAO = 'Sorteio diário: {premio}';
export const DESCRICAO_PADRAO = 'Hoje o prêmio é **{premio}**!\nToque em **Participar** para concorrer. Boa sorte!';
export const PREMIO_PADRAO = 'Parabéns! Você ganhou **{premio}** no sorteio diário. Abra um ticket no servidor para resgatar o seu prêmio.';

export const padraoDiario = (): ConfigSorteioDiario => ({
	ativo: false,
	canalId: null,
	horario: 18 * 60,
	duracao: { valor: 1, unidade: 'dias' },
	vencedores: 1,
	cargosPermitidos: [],
	produtos: [],
	escolheuProdutos: false,
	titulo: TITULO_PADRAO,
	descricao: DESCRICAO_PADRAO,
	mensagemPremio: PREMIO_PADRAO,
	doEstoque: true,
	perguntar: true,
	responsavel: null,
	pausado: false,
	sorteados: [],
	camposUsados: {},
	rodada: 1,
	ultimoDia: null,
	ultimoErro: null,
	historico: [],
});

export const lerDiario = (guildId: string) => lerModulo(guildId, MODULO_DIARIO, padraoDiario);

export function salvarDiario(guildId: string, c: ConfigSorteioDiario) {
	salvarModulo(guildId, MODULO_DIARIO, c);
}

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.trim();

// ---------- Produtos e campos da loja ----------

/** Um campo como está na loja agora. */
export interface CampoDaLoja extends CampoSorteavel {
	/** Centavos. */
	preco: number;
	moeda: string;
	/** null = a loja não controla o estoque desse item. */
	estoque: number | null;
	imagem: string | null;
}

/** Um campo para sortear: com os dados da loja, quando deu para consultar. */
export type CampoInfo = CampoSorteavel & Partial<Omit<CampoDaLoja, 'id' | 'nome'>>;

/** Sem estoque só quando a loja diz que acabou (sem consulta ou sem controle, conta como disponível). */
export const temEstoque = (c: CampoInfo) => c.estoque === undefined || c.estoque === null || c.estoque > 0;

/** Os campos de um produto da loja: as variações ativas ou, sem variações, o próprio produto. null se o produto não está à venda. */
export function camposDaLoja(cat: Catalogo, produtoId: string): CampoDaLoja[] | null {
	const p = cat.produtos.find((x) => x.id === produtoId);
	if (!p?.active) return null;
	const imagemDoProduto = [...(p.images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? null;
	if (p.has_variants) {
		return (cat.porProduto.get(p.id) ?? [])
			.filter((v) => v.active)
			.map((v) => ({
				id: v.id,
				nome: v.name.trim() || p.name.trim(),
				preco: v.unit_amount,
				moeda: v.currency,
				estoque: disponivel(v),
				imagem: v.image || imagemDoProduto,
			}));
	}
	return [{ id: p.id, nome: p.name.trim(), preco: p.unit_amount, moeda: p.currency, estoque: disponivel(p), imagem: imagemDoProduto }];
}

/** Os produtos que dá para sortear (à venda e com algum campo), agrupados pela categoria da loja. */
export function produtosDaLoja(cat: Catalogo) {
	const ordem = [...cat.categorias.keys()];
	const posicao = (id: string | null) => {
		const n = id ? ordem.indexOf(id) : -1;
		return n < 0 ? ordem.length : n;
	};
	return cat.produtos
		.map((produto) => ({ produto, campos: camposDaLoja(cat, produto.id) ?? [] }))
		.filter((x) => x.campos.length > 0)
		.sort((a, b) => posicao(a.produto.category_id) - posicao(b.produto.category_id));
}

/** O produto pronto para o sorteio, com todos os campos de agora. */
export function produtoSorteavel(cat: Catalogo, produtoId: string): ProdutoSorteavel | null {
	const p = cat.produtos.find((x) => x.id === produtoId);
	const campos = camposDaLoja(cat, produtoId);
	if (!p || !campos?.length) return null;
	return { id: p.id, nome: p.name.trim(), todos: true, campos: campos.slice(0, MAX_CAMPOS).map(({ id, nome }) => ({ id, nome })) };
}

/** Atualiza nomes e campos guardados com o que a loja tem agora (para sortear mesmo se a loja sair do ar). */
export function atualizarDaLoja(c: ConfigSorteioDiario, cat: Catalogo) {
	for (const p of c.produtos) {
		const daLoja = camposDaLoja(cat, p.id);
		if (!daLoja) continue;
		p.nome = cat.produtos.find((x) => x.id === p.id)!.name.trim();
		if (p.todos) p.campos = daLoja.slice(0, MAX_CAMPOS).map(({ id, nome }) => ({ id, nome }));
		else p.campos = p.campos.map((f) => ({ id: f.id, nome: daLoja.find((x) => x.id === f.id)?.nome ?? f.nome }));
	}
}

/** Os produtos que o pedido citou: Netflix, Disney, HBO, Crunchyroll, Prime, Jogos Steam e Discord Nitro. */
const SUGESTOES: RegExp[][] = [
	[/^netflix$/, /netflix/],
	[/^disney/, /disney/],
	[/^hbo/, /\bhbo\b/],
	[/^crunchyroll$/, /crunchyroll/],
	[/^prime video$/, /\bprime\b/],
	[/^jogos steam$/, /jogos?\b.*\bsteam\b/],
	[/^discord nitro$/, /\bnitro\b/],
];

export function sugerirProdutos(cat: Catalogo): ProdutoSorteavel[] {
	const lista: ProdutoSorteavel[] = [];
	for (const padroes of SUGESTOES) {
		for (const re of padroes) {
			const achado = cat.produtos.find((p) => !lista.some((x) => x.id === p.id) && re.test(normalizar(p.name)) && camposDaLoja(cat, p.id)?.length);
			const produto = achado && produtoSorteavel(cat, achado.id);
			if (produto) {
				lista.push(produto);
				break;
			}
		}
	}
	return lista;
}

/**
 * Troca a lista de produtos e acerta a rodada: tira o que saiu da lista e, se o sorteio passou a
 * rodar campos (um produto só) ou produtos (vários), começa a rodada do zero.
 */
export function mudarProdutos(c: ConfigSorteioDiario, produtos: ProdutoSorteavel[]) {
	const antes = c.produtos;
	const mesmoModo = (antes.length === 1) === (produtos.length === 1) && (produtos.length !== 1 || antes[0].id === produtos[0].id);
	c.produtos = produtos;
	c.escolheuProdutos = true;
	if (!mesmoModo) c.sorteados = [];
	else if (produtos.length !== 1) c.sorteados = c.sorteados.filter((id) => produtos.some((p) => p.id === id));
	for (const id of Object.keys(c.camposUsados)) if (!produtos.some((p) => p.id === id)) delete c.camposUsados[id];
}

/** Troca os campos escolhidos de um produto (e esquece da rodada os que saíram da lista). */
export function mudarCampos(c: ConfigSorteioDiario, produtoId: string, campos: CampoSorteavel[] | 'todos', daLoja: CampoSorteavel[]) {
	const p = c.produtos.find((x) => x.id === produtoId);
	if (!p) return;
	p.todos = campos === 'todos';
	p.campos = (campos === 'todos' ? daLoja : campos).slice(0, MAX_CAMPOS).map(({ id, nome }) => ({ id, nome }));
	const validos = new Set(p.campos.map((f) => f.id));
	if (c.produtos.length === 1) c.sorteados = c.sorteados.filter((id) => validos.has(id));
	if (c.camposUsados[p.id]) c.camposUsados[p.id] = c.camposUsados[p.id].filter((id) => validos.has(id));
}

// ---------- Escolha do prêmio ----------

export interface Candidato {
	produto: ProdutoSorteavel;
	campos: CampoInfo[];
	/** Página do produto na loja. */
	url: string | null;
}

/** O que pode sair hoje: os produtos escolhidos que ainda estão à venda, com os campos escolhidos. */
export function candidatosDoDia(c: ConfigSorteioDiario, cat: Catalogo | null): Candidato[] {
	const lista: Candidato[] = [];
	for (const p of c.produtos) {
		if (!cat) {
			// Sem a loja agora: uso o que ficou guardado
			if (p.campos.length) lista.push({ produto: p, campos: p.campos, url: null });
			continue;
		}
		const daLoja = camposDaLoja(cat, p.id);
		if (!daLoja) continue;
		const campos = p.todos ? daLoja : daLoja.filter((f) => p.campos.some((x) => x.id === f.id));
		if (!campos.length) continue;
		const produto = cat.produtos.find((x) => x.id === p.id)!;
		lista.push({ produto: { ...p, nome: produto.name.trim() }, campos, url: produto.url || null });
	}
	return lista;
}

export interface Escolha {
	produto: ProdutoSorteavel;
	campo: CampoInfo;
	url: string | null;
	/** Um produto só: o que roda são os campos dele. */
	soCampos: boolean;
	/** Tudo o que faltava saiu da lista: esta escolha já abre uma rodada nova. */
	novaRodada: boolean;
	/** Todos os campos deste produto já tinham saído: eles recomeçam. */
	reiniciouCampos: boolean;
	/** Com esta escolha, tudo já saiu: a rodada acabou. */
	fimDaRodada: boolean;
}

/** Sorteia um número de 0 a max - 1. */
export type Sorteador = (max: number) => number;
const sortearIndice: Sorteador = (max) => randomInt(max);
const umDe = <T>(lista: T[], s: Sorteador): T => lista[Math.min(lista.length - 1, Math.max(0, s(lista.length)))];

/** Prefiro o que tem estoque; se nada tiver, qualquer um. */
const preferirComEstoque = (campos: CampoInfo[]) => {
	const com = campos.filter(temEstoque);
	return com.length ? com : campos;
};

/**
 * O prêmio de hoje. Com vários produtos: um que ainda não saiu nesta rodada (primeiro os que têm
 * estoque) e, dele, um campo que ainda não saiu nas últimas rodadas. Com um produto só: um campo
 * que ainda não saiu nesta rodada.
 */
export function escolherPremio(c: ConfigSorteioDiario, candidatos: Candidato[], s: Sorteador = sortearIndice): Escolha | null {
	if (!candidatos.length) return null;

	if (c.produtos.length === 1) {
		const cand = candidatos[0];
		let restantes = cand.campos.filter((f) => !c.sorteados.includes(f.id));
		const novaRodada = !restantes.length;
		if (novaRodada) restantes = cand.campos;
		const campo = umDe(preferirComEstoque(restantes), s);
		const saiu = new Set([...(novaRodada ? [] : c.sorteados), campo.id]);
		return { produto: cand.produto, campo, url: cand.url, soCampos: true, novaRodada, reiniciouCampos: false, fimDaRodada: cand.campos.every((f) => saiu.has(f.id)) };
	}

	let restantes = candidatos.filter((cd) => !c.sorteados.includes(cd.produto.id));
	const novaRodada = !restantes.length;
	if (novaRodada) restantes = candidatos;
	const comEstoque = restantes.filter((cd) => cd.campos.some(temEstoque));
	const cand = umDe(comEstoque.length ? comEstoque : restantes, s);

	const usados = c.camposUsados[cand.produto.id] ?? [];
	let opcoes = cand.campos.filter((f) => !usados.includes(f.id));
	const reiniciouCampos = !opcoes.length;
	if (reiniciouCampos) {
		// Todos já saíram: recomeça, sem repetir o último logo de cara
		const ultimo = usados.at(-1);
		opcoes = cand.campos.length > 1 ? cand.campos.filter((f) => f.id !== ultimo) : cand.campos;
	}
	const campo = umDe(preferirComEstoque(opcoes), s);
	const saiu = new Set([...(novaRodada ? [] : c.sorteados), cand.produto.id]);
	return {
		produto: cand.produto,
		campo,
		url: cand.url,
		soCampos: false,
		novaRodada,
		reiniciouCampos,
		fimDaRodada: candidatos.every((cd) => saiu.has(cd.produto.id)),
	};
}

/** Guarda o que saiu: a rodada, os campos usados e o histórico. */
export function registrarEscolha(c: ConfigSorteioDiario, e: Escolha, info: { sorteioId: string; em: number; premio: string }) {
	if (e.novaRodada) {
		c.sorteados = [];
		c.rodada++;
	}
	if (e.soCampos) c.sorteados.push(e.campo.id);
	else {
		c.sorteados.push(e.produto.id);
		const usados = e.reiniciouCampos ? [] : (c.camposUsados[e.produto.id] ?? []).filter((id) => id !== e.campo.id);
		c.camposUsados[e.produto.id] = [...usados, e.campo.id].slice(-MAX_CAMPOS);
	}
	c.historico = [
		{ em: info.em, rodada: c.rodada, produto: e.produto.nome, premio: info.premio, sorteioId: info.sorteioId, ...(e.campo.estoque === 0 ? { semEstoque: true as const } : {}) },
		...c.historico,
	].slice(0, MAX_HISTORICO);
	if (e.fimDaRodada) {
		c.sorteados = [];
		c.rodada++;
	}
}

/** O que falta sair nesta rodada (nomes dos produtos, ou dos campos quando há um produto só). */
export function faltamNaRodada(c: ConfigSorteioDiario): string[] {
	if (c.produtos.length === 1) return c.produtos[0].campos.filter((f) => !c.sorteados.includes(f.id)).map((f) => f.nome);
	return c.produtos.filter((p) => !c.sorteados.includes(p.id)).map((p) => p.nome);
}

/** Palavras que não dizem de que produto é o campo. */
const GENERICAS = new Set(['conta', 'contas', 'jogo', 'jogos', 'plano', 'produto', 'produtos', 'assinatura', 'assinaturas', 'codigo', 'premium']);

/**
 * O nome do prêmio. Se o campo já diz o produto ("Netflix Plano Premium (COM PIN)"), fica só ele;
 * senão, o produto vai junto: "Resident Evil 4 (Steam)".
 */
export function nomeDoPremio(produto: string, campo: string): string {
	const p = produto.trim();
	const f = campo.trim();
	if (!f || normalizar(f) === normalizar(p)) return p;
	const nf = normalizar(f);
	const palavras = normalizar(p)
		.split(/[^a-z0-9]+/)
		.filter((w) => w.length >= 4 && !GENERICAS.has(w));
	if (nf.includes(normalizar(p)) || palavras.some((w) => new RegExp(`\\b${w}`).test(nf))) return f;
	const curto = p.replace(/^(jogos?|contas?|produtos?|assinaturas?)\s+/i, '').trim() || p;
	return `${f} (${curto})`;
}

/** Troca {premio}, {produto}, {campo}, {preco} e {link} (com ou sem acento, maiúsculas ou não). */
export function preencher(modelo: string, valores: Record<string, string>): string {
	return modelo.replace(/\{([^{}\s]{1,20})\}/g, (m, chave: string) => {
		const k = normalizar(chave);
		return Object.hasOwn(valores, k) ? valores[k] : m;
	});
}

const limitar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

// ---------- Horário ----------

const diaDe = (instante: number) => dataISO(hojeNoFuso(instante));
/** O último que saiu é de hoje? (ou de "amanhã", se o fuso do bot mudou para trás nesse meio-tempo) */
const jaSaiu = (c: ConfigSorteioDiario, hoje: string): boolean => !!c.ultimoDia && c.ultimoDia >= hoje;

/** Já passou do horário hoje e o sorteio de hoje ainda não saiu. */
export function horaDeSortear(c: ConfigSorteioDiario, agora = Date.now()): boolean {
	if (!c.ativo || c.pausado) return false;
	const p = partesNoFuso(agora);
	return !jaSaiu(c, dataISO(p)) && minutosDoDia(p) >= c.horario;
}

/** Quando sai o próximo sorteio (ms). */
export function proximoSorteio(c: ConfigSorteioDiario, agora = Date.now()): number {
	const hoje = hojeNoFuso(agora);
	if (!jaSaiu(c, dataISO(hoje))) return Math.max(instanteLocal(hoje, c.horario), agora);
	return instanteLocal(somarDias(lerDataISO(c.ultimoDia) ?? hoje, 1), c.horario);
}

/**
 * Ao ligar, retomar ou mudar o horário: se o horário de hoje já passou, o primeiro sorteio fica
 * para amanhã (em vez de sair na hora). Devolve true se pulou o de hoje.
 */
export function comecarNoHorario(c: ConfigSorteioDiario, agora = Date.now()): boolean {
	const p = partesNoFuso(agora);
	const hoje = dataISO(p);
	if (jaSaiu(c, hoje) || minutosDoDia(p) < c.horario) return false;
	c.ultimoDia = hoje;
	return true;
}

// ---------- Sortear ----------

/** O que falta para o sorteio diário funcionar (vazio = pronto). */
export function pendenciasDoDiario(c: ConfigSorteioDiario, guild: Guild): string[] {
	const falta: string[] = [];
	const canal = problemaDoCanal(guild, c.canalId);
	if (canal) falta.push(canal);
	if (!c.produtos.length) falta.push('escolher os produtos');
	else if (!c.produtos.some((p) => p.campos.length)) falta.push('escolher os campos dos produtos');
	return falta;
}

const sorteando = new Set<string>();

export type ResultadoDiario = { ok: true; sorteio: Sorteio; premio: string; fimDaRodada: boolean; semEstoque: boolean } | { erro: string };

function novoId(): string {
	let id: string;
	do id = randomBytes(4).toString('hex');
	while (obterSorteio(id));
	return id;
}

function falhou(guildId: string, motivo: string, em: number): ResultadoDiario {
	const c = lerDiario(guildId);
	c.ultimoErro = { em, motivo };
	salvarDiario(guildId, c);
	return { erro: motivo };
}

/** Faz o sorteio de hoje agora: escolhe o prêmio, envia no canal e guarda a rodada. */
export async function sortearDoDia(guild: Guild, { agora = Date.now(), sorteador = sortearIndice }: { agora?: number; sorteador?: Sorteador } = {}): Promise<ResultadoDiario> {
	if (sorteando.has(guild.id)) return { erro: 'já estou fazendo o sorteio diário agora' };
	sorteando.add(guild.id);
	try {
		const c = lerDiario(guild.id);
		const falta = pendenciasDoDiario(c, guild);
		if (falta.length) return falhou(guild.id, `falta ${falta.join(', ')}`, agora);

		let catalogo: Catalogo | null = null;
		if (lojaConfigurada()) {
			// Se a loja não responder, sorteio com o que ficou guardado
			// Com o estoque exato dos produtos escolhidos, para preferir o que tem estoque
			catalogo = await buscarCatalogo({ atualizar: true, conferir: c.produtos.map((p) => p.id) }).catch((e) => {
				console.warn('Sorteio diário: não consegui consultar a loja, uso os produtos guardados:', e instanceof Error ? e.message : e);
				return null;
			});
		}
		const escolha = escolherPremio(c, candidatosDoDia(c, catalogo), sorteador);
		if (!escolha) {
			return falhou(guild.id, catalogo ? 'nenhum dos produtos escolhidos está à venda na loja com campos para sortear' : 'nenhum produto tem campos para sortear', agora);
		}

		const premio = nomeDoPremio(escolha.produto.nome, escolha.campo.nome);
		const valores: Record<string, string> = {
			premio: escapeMarkdown(premio),
			produto: escapeMarkdown(escolha.produto.nome),
			campo: escapeMarkdown(escolha.campo.nome),
			preco: escolha.campo.preco !== undefined ? formatarPreco(escolha.campo.preco, escolha.campo.moeda) : '',
			link: escolha.url ?? '',
		};
		const textoPremio = preencher(c.mensagemPremio, valores).trim();
		const s: Sorteio = {
			id: novoId(),
			guildId: guild.id,
			titulo: limitar(preencher(c.titulo.trim() || TITULO_PADRAO, valores).replace(/\s+/g, ' ').trim(), MAX_TITULO),
			descricao: preencher(c.descricao.trim() || DESCRICAO_PADRAO, valores).trim(),
			vencedores: c.vencedores,
			duracao: c.duracao,
			canalId: c.canalId,
			cargosPermitidos: c.cargosPermitidos.filter((id) => guild.roles.cache.has(id)),
			cargosDuplos: [],
			premio: textoPremio ? { texto: textoPremio, porLinha: false, usadas: 0 } : null,
			status: 'ativo',
			participantes: {},
			mensagemId: null,
			terminaEm: fimDoSorteio(c.duracao, agora),
			ganhadores: [],
			entregas: {},
			autorId: guild.client.user.id,
			criadoEm: agora,
			enviadoEm: agora,
			encerradoEm: null,
			imagem: escolha.campo.imagem ?? null,
			link: escolha.url,
			diario: true,
			produto: { id: escolha.produto.id, campoId: escolha.campo.id, nome: premio, doEstoque: c.doEstoque },
			requisitos: c.requisitos && { ...c.requisitos, titulo: limitar(preencher(c.requisitos.titulo, valores), MAX_TITULO), descricao: limitar(preencher(c.requisitos.descricao, valores), 1000) },
			prova: c.prova && { ...c.prova, texto: limitar(preencher(c.prova.texto, valores), 1000) },
		};
		if (!criarSorteio(s)) return falhou(guild.id, `o servidor já tem ${LIMITE_SORTEIOS} sorteios em andamento (encerre algum em Gerenciar sorteios)`, agora);

		const canal = canalDeTexto(guild, c.canalId)!;
		let mensagemId: string;
		try {
			mensagemId = (await mandar(canal, mensagemDoSorteio(s, guild))).id;
		} catch (e) {
			apagarSorteio(s.id);
			return falhou(guild.id, `não consegui enviar em #${canal.name}: ${explicarErro(e)}`, agora);
		}
		const salvo = atualizarSorteio(s.id, (x) => {
			x.mensagemId = mensagemId;
		});
		if (!salvo) {
			await canal.messages.delete(mensagemId).catch(() => {});
			return falhou(guild.id, 'o sorteio foi apagado enquanto eu enviava', agora);
		}
		reprogramarSorteios();

		// Relê a configuração: ela pode ter mudado enquanto eu enviava
		const atual = lerDiario(guild.id);
		if (catalogo) atualizarDaLoja(atual, catalogo);
		registrarEscolha(atual, escolha, { sorteioId: s.id, em: agora, premio });
		atual.ultimoDia = diaDe(agora);
		atual.ultimoErro = null;
		salvarDiario(guild.id, atual);
		void registrarEvento(guild, 'sorteios.enviado', { titulo: 'Sorteio diário enviado', por: quemFez(), linhas: linhasDoEnviado(salvo) });
		console.log(`Sorteio diário em "${guild.name}": ${premio} (rodada ${escolha.fimDaRodada ? atual.rodada - 1 : atual.rodada}).`);

		if (escolha.fimDaRodada && atual.perguntar) {
			await perguntarFimDaRodada(guild, atual).catch((e) => console.warn('Sorteio diário: não consegui mandar a pergunta do fim da rodada na DM:', explicarErro(e)));
		}
		return { ok: true, sorteio: salvo, premio, fimDaRodada: escolha.fimDaRodada, semEstoque: escolha.campo.estoque === 0 };
	} finally {
		sorteando.delete(guild.id);
	}
}

// ---------- DM de quem cuida do sorteio ----------

/** Quem ligou o sorteio (se ainda pode mexer nos sorteios) ou o dono do servidor. */
export async function quemCuida(guild: Guild, c: Pick<ConfigSorteioDiario, 'responsavel'>): Promise<string> {
	if (c.responsavel) {
		const membro = await insistir(() => buscarMembro(guild, c.responsavel!), 1).catch(() => null);
		if (membro && podeUsar(membro, 'sorteios')) return membro.id;
	}
	return guild.ownerId;
}

const listaCurta = (nomes: string[], max = 15) =>
	nomes.length > max ? `${nomes.slice(0, max).join(', ')} e mais ${nomes.length - max}` : nomes.join(', ');

/** A pergunta do fim da rodada: continuar com os mesmos produtos ou escolher outros. */
export function mensagemFimDaRodada(guild: Guild, c: ConfigSorteioDiario) {
	const so = c.produtos.length === 1 ? c.produtos[0] : null;
	const nomes = c.produtos.map((p) => escapeMarkdown(p.nome));
	const linhas = [
		`## ${icone('repetir')} Rodada ${c.rodada - 1} concluída`,
		so
			? `Todos os campos de **${escapeMarkdown(so.nome)}** já saíram no sorteio diário de **${escapeMarkdown(guild.name)}**.`
			: `Todos os produtos do sorteio diário de **${escapeMarkdown(guild.name)}** já foram sorteados:\n${icone('presente')} ${listaCurta(nomes)}`,
		'',
		'Quer continuar sorteando os mesmos produtos ou escolher novos?',
		'-# Se você não responder, eu continuo com os mesmos no próximo sorteio.',
	];
	return {
		components: [
			container(
				[
					texto(linhas.join('\n')),
					separador(),
					linha(
						botao(`${ID_SRTDM.continuar}:${guild.id}`, 'Continuar com os mesmos', { estilo: ButtonStyle.Success, emoji: icone('repetir') }),
						botao(`${ID_SRTDM.novos}:${guild.id}`, 'Escolher novos produtos', { estilo: ButtonStyle.Primary, emoji: icone('pacote') }),
						botao(`${ID_SRTDM.silenciar}:${guild.id}`, 'Não perguntar mais', { emoji: icone('sem_sino') }),
					),
				],
				COR_SORTEIO,
			),
		],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

export async function perguntarFimDaRodada(guild: Guild, c: ConfigSorteioDiario) {
	const usuario = await guild.client.users.fetch(await quemCuida(guild, c));
	await usuario.send(mensagemFimDaRodada(guild, c));
}

/** Avisa na DM que o sorteio de hoje não saiu (depois de todas as tentativas). */
async function avisarFalha(guild: Guild, motivo: string) {
	const c = lerDiario(guild.id);
	const usuario = await guild.client.users.fetch(await quemCuida(guild, c));
	await usuario.send({
		components: [
			container(
				[
					texto(
						[
							`## ${icone('aviso')} O sorteio diário de hoje não saiu`,
							`Tentei ${MAX_TENTATIVAS} vezes em **${escapeMarkdown(guild.name)}**, mas ${motivo}.`,
							'-# Ajuste em /painel → Sorteios → Sorteio diário. Amanhã eu tento de novo no horário, ou toque em **Sortear agora** no painel.',
						].join('\n'),
					),
				],
				0xed4245,
			),
		],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	});
}

// ---------- Relógio ----------

/** Olha a cada minuto se chegou a hora. */
const INTERVALO = 60_000;
/** Se o sorteio não sair, tento de novo depois desse tempo, até MAX_TENTATIVAS vezes no dia. */
const ESPERA_NOVA_TENTATIVA = 10 * 60_000;
const MAX_TENTATIVAS = 3;

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let verificando = false;
const tentativas = new Map<string, { dia: string; n: number; proxima: number }>();

export function iniciarSorteioDiario(client: Client<true>) {
	cliente = client;
	clearInterval(relogio);
	clearTimeout(primeira);
	relogio = repetir('Sorteio diário', () => verificarDiario(), INTERVALO);
	// Logo depois de ligar (dá tempo de o resto do bot ficar pronto)
	primeira = setTimeout(() => void verificarDiario(), 15_000);
}

export function pararSorteioDiario() {
	clearInterval(relogio);
	clearTimeout(primeira);
	cliente = undefined;
	tentativas.clear();
}

/** Depois de mexer na configuração: tenta de novo sem esperar. */
export function liberarTentativas(guildId: string) {
	tentativas.delete(guildId);
}

/** Faz os sorteios que chegaram na hora. */
export async function verificarDiario(agora = Date.now()) {
	if (!cliente || verificando) return;
	verificando = true;
	try {
		for (const guildId of servidoresComModulo(MODULO_DIARIO)) {
			// Com o servidor fora do ar, o sorteio espera sem gastar uma tentativa
			const guild = servidorPronto(cliente, guildId);
			if (guild) await conferirServidor(guild, agora).catch((e) => console.error(`Erro no sorteio diário de "${guild.name}":`, e));
		}
	} finally {
		verificando = false;
	}
}

async function conferirServidor(guild: Guild, agora: number) {
	if (!horaDeSortear(lerDiario(guild.id), agora) || sorteando.has(guild.id)) return;
	const dia = diaDe(agora);
	const t = tentativas.get(guild.id);
	if (t && t.dia === dia && (t.n >= MAX_TENTATIVAS || agora < t.proxima)) return;
	const r = await sortearDoDia(guild, { agora }).catch((e: unknown) => {
		console.error(`Erro no sorteio diário de "${guild.name}":`, e);
		return { erro: explicarErro(e) };
	});
	if (!('erro' in r)) return void tentativas.delete(guild.id);
	const n = t?.dia === dia ? t.n + 1 : 1;
	tentativas.set(guild.id, { dia, n, proxima: agora + ESPERA_NOVA_TENTATIVA });
	console.warn(`Sorteio diário em "${guild.name}" não saiu (tentativa ${n}/${MAX_TENTATIVAS}): ${r.erro}.`);
	if (n < MAX_TENTATIVAS) return;
	void registrarEvento(guild, 'sorteios.diario_erro', { cor: COR_DO_LOG.ruim, linhas: [['Motivo', r.erro], ['Tentativas', n]] });
	await avisarFalha(guild, r.erro).catch((e) => console.warn(`Sorteio diário em "${guild.name}": não consegui avisar na DM: ${explicarErro(e)}`));
}
