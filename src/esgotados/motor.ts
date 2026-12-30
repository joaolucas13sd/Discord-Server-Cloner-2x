import type { Client } from 'discord.js';
import { ouvirCompras } from '../compras/canal';
import { buscarCatalogo, chaveDaLoja, ErroDaLoja, estoqueDeAgora, eventosDeEsgotado, lojaConfigurada, lojaNaoRespondeu, type Catalogo, type EstoqueDeAgora, type ItemDoEstoque, type TipoDeErro } from '../loja/ereemby';
import { acharItem, itensDaLoja } from '../loja/itens';
import { repetir } from '../util/acompanhar';
import { servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { postarAlertas } from './canal';
import { fecharAlertas, lerConfig, mudarConfig, mudarEstoques, novoAlerta, servidoresComAlertas, verEstoques } from './dados';

/**
 * Descobre quando um item da loja chega a zero. Três fontes dizem ONDE olhar (o aviso da própria loja, as vendas pagas e
 * uma conferência geral), e nenhuma delas vira alerta sozinha: leio o item direto na loja, e é essa leitura que vale.
 * O alerta sai na passagem de "tem" para "zero", uma vez. Só depois de uma reposição ele pode sair de novo.
 */

const MINUTO = 60_000;
/** De quanto em quanto pergunto à loja. */
const LOJA_A_CADA = MINUTO;
/** A lista inteira: o estoque mudado à mão no painel da loja não gera aviso nem venda. */
const GERAL_A_CADA = 10 * MINUTO;
/** Volto um pouco na leitura dos avisos, para nenhum que chegou atrasado ficar de fora (os repetidos eu reconheço). */
const SOBREPOR = 10 * MINUTO;
/** Um aviso mais novo que o zero por mais do que isto é de outro esgotamento, não do mesmo. */
const OUTRO_ESGOTAMENTO = 2 * MINUTO;
/** Depois de uma venda, olho de novo: a loja pode demorar a dar baixa. */
const DE_NOVO_EM = 3 * MINUTO;
const LEITURAS_POR_VEZ = 25;
/** Os que estão em zero, para perceber a reposição. */
const ZERADOS_POR_VEZ = 4;
/** A loja guarda os avisos por 30 dias: depois disso não há como um deles voltar. */
const GUARDAR_AVISOS = 31 * 24 * 60 * MINUTO;

export const itemDoId = (id: string): ItemDoEstoque => (id.startsWith('var_') ? { produtoId: '', varianteId: id } : { produtoId: id, varianteId: null });

/** O último problema ao ler a loja (o painel mostra). */
export let erroDaLeitura: { em: number; tipo: TipoDeErro; motivo: string } | null = null;
/** A chave que não tem permissão para os avisos da loja: não insisto com ela (só de hora em hora). */
let semAvisos: { chave: string; ate: number; motivo: string } | null = null;
export const avisosDaLoja = (): { bom: boolean; motivo: string | null } => (semAvisos?.chave === chaveDaLoja() ? { bom: false, motivo: semAvisos.motivo } : { bom: true, motivo: null });

// ---------- O que cada leitura muda ----------

const EMOJI = /\p{Extended_Pictographic}/u;
const primeiroEmoji = (t: string) => /\p{Extended_Pictographic}(?:\u200d\p{Extended_Pictographic}|\ufe0f|\p{Emoji_Modifier})*/u.exec(t)?.[0];
/** "(🟣) HBO MAX (TELA COM PIN)": o emoji da categoria, ou o nome dela, na frente da variação que ainda não tem um. */
export function nomesDoItem(cat: Catalogo | undefined, id: string, lido?: Pick<EstoqueDeAgora, 'nome' | 'produtoId'>): { produto: string; campo: string | null } {
	const daVariacao = id.startsWith('var_');
	const v = cat?.variantes.find((x) => x.id === id);
	const p = cat?.produtos.find((x) => x.id === (daVariacao ? (lido?.produtoId ?? v?.product_id) : id));
	const nome = lido?.nome || (daVariacao ? v?.name.trim() : p?.name.trim()) || id;
	if (!daVariacao) return { produto: nome, campo: null };
	const categoria = p?.category_id ? cat?.categorias.get(p.category_id)?.split(' › ').at(-1)?.trim() : undefined;
	const marca = EMOJI.test(nome) || nome.startsWith('(') ? undefined : (primeiroEmoji(categoria ?? '') ?? primeiroEmoji(p?.name ?? '') ?? categoria);
	return { produto: p?.name.trim() ?? 'Produto', campo: marca ? `(${marca}) ${nome}` : nome };
}

/**
 * Anota o que a loja respondeu agora sobre um item. `em` é quando foi a venda ou o aviso, e `aviso` diz que foi a loja
 * quem avisou que ele acabou. `por` é quem mudou o estoque por aqui.
 */
export function anotarLeitura(id: string, lido: EstoqueDeAgora | null, { em = null, aviso = false, por = null }: { em?: number | null; aviso?: boolean; por?: string | null } = {}) {
	const agora = Date.now();
	const antes = verEstoques().itens[id];
	const cat = buscarCatalogo.agora();
	const pausado = lido && cat?.produtos.find((p) => p.id === lido.produtoId)?.active === false;
	// Apagado, desativado ou sem limite: não tem o que esgotar
	if (!lido || !lido.ativo || pausado || lido.qtd === null || lido.jeito === 'sem_limite') {
		if (antes) mudarEstoques((e) => void delete e.itens[id]);
		return;
	}
	const { qtd } = lido;
	const guardar = (zerado: number | null) => {
		if (!antes || antes.qtd !== qtd || antes.zerado !== zerado) mudarEstoques((e) => void (e.itens[id] = { qtd, zerado }));
	};
	const servidores = servidoresComAlertas();
	if (qtd > 0) {
		if (!antes || antes.qtd === 0) for (const s of servidores) fecharAlertas(s, id, { em: agora, qtd, por });
		return guardar(null);
	}
	// O primeiro contato com um item que já estava em zero não é um esgotamento, a não ser que uma venda ou um aviso me trouxe até ele
	const acabou = antes ? antes.qtd > 0 || (aviso && em !== null && em > (antes.zerado ?? 0) + OUTRO_ESGOTAMENTO) : em !== null;
	if (!acabou) return guardar(antes?.zerado ?? agora);
	const nomes = nomesDoItem(cat, id, lido);
	for (const s of servidores) {
		const { fora, desde } = lerConfig(s);
		if (fora.includes(lido.produtoId) || (em !== null && em <= (desde ?? 0))) continue;
		// Um alerta ainda aberto é de antes de uma reposição que não cheguei a ver
		fecharAlertas(s, id, { em: em ?? agora, qtd: null, por: null });
		novoAlerta(s, { item: id, ...nomes, antes: antes?.qtd || null, em: em ?? agora });
	}
	guardar(aviso && em !== null ? em : agora);
}

/** Lê o item na loja e anota. Lança o erro da loja quando ela não responde. */
async function conferir(id: string, o: { em?: number | null; aviso?: boolean } = {}) {
	const lido = await estoqueDeAgora(itemDoId(id));
	// O alerta leva o nome do produto e a categoria, que vêm da lista: logo depois de ligar, ou com um produto novo, ela ainda não os tem
	const cat = buscarCatalogo.agora();
	if (lido?.qtd === 0 && !cat?.produtos.some((p) => p.id === lido.produtoId)) await buscarCatalogo({ atualizar: !!cat });
	anotarLeitura(id, lido, o);
}

// ---------- De onde vem a pista ----------

/** Os avisos de esgotado da loja, em ordem. Só dou um por tratado depois de ler o item. */
async function lerAvisos(desde: number) {
	const chave = chaveDaLoja();
	if (semAvisos && semAvisos.chave === chave && Date.now() < semAvisos.ate) return;
	const comecei = Date.now();
	const { lidoAte } = verEstoques();
	let avisos;
	try {
		avisos = await eventosDeEsgotado(Math.max(desde, (lidoAte ?? desde) - SOBREPOR));
		semAvisos = null;
	} catch (e) {
		if (!(e instanceof ErroDaLoja) || e.tipo !== 'permissao') throw e;
		semAvisos = { chave, ate: Date.now() + 60 * MINUTO, motivo: e.message };
		return;
	}
	for (const a of avisos) {
		if (a.em <= desde || Object.hasOwn(verEstoques().eventos, a.id)) continue;
		await conferir(a.varianteId ?? a.produtoId, { em: a.em, aviso: true });
		mudarEstoques((e) => void (e.eventos[a.id] = a.em));
	}
	mudarEstoques((e) => {
		e.lidoAte = comecei;
		for (const [id, em] of Object.entries(e.eventos)) if (em < comecei - GUARDAR_AVISOS) delete e.eventos[id];
	});
}

/** O que a lista da loja dizia de cada item na última conferência: só volto a olhar quando ela muda. */
const naLista = new Map<string, number>();
let geralEm = 0;
/** Compara a lista inteira com o que sei. A lista pode estar atrasada: o que diferir entra na fila para ser lido direto. */
async function conferenciaGeral(atualizar = false) {
	const cat = await buscarCatalogo({ atualizar });
	geralEm = Date.now();
	const itens = new Map(itensDaLoja(cat).flatMap((i) => (i.qtd === null ? [] : [[i.id, i.qtd] as const])));
	if (!cat.produtos.length) return;
	mudarEstoques((e) => {
		for (const id of Object.keys(e.itens)) if (!itens.has(id)) delete e.itens[id];
		for (const [id, qtd] of itens) {
			const sei = e.itens[id];
			if (!sei) e.itens[id] = { qtd, zerado: qtd ? null : Date.now() };
			else if (sei.qtd !== qtd && naLista.get(id) !== qtd) e.rever[id] ??= { quando: 0, em: null };
		}
	});
	naLista.clear();
	for (const [id, qtd] of itens) naLista.set(id, qtd);
}

async function reverOsMarcados() {
	const daVez = Object.entries(verEstoques().rever)
		.filter(([, x]) => x.quando <= Date.now())
		.slice(0, LEITURAS_POR_VEZ);
	for (const [id, x] of daVez) {
		await conferir(id, { em: x.em });
		mudarEstoques((e) => void (e.rever[id]?.quando === x.quando && delete e.rever[id]));
	}
}

/** Quando li cada um dos zerados pela última vez. */
const olhados = new Map<string, number>();
async function olharOsZerados() {
	const zerados = Object.entries(verEstoques().itens).flatMap(([id, x]) => (x.qtd ? [] : [id]));
	for (const id of zerados.sort((a, b) => (olhados.get(a) ?? 0) - (olhados.get(b) ?? 0)).slice(0, ZERADOS_POR_VEZ)) {
		await conferir(id);
		olhados.set(id, Date.now());
	}
	if (olhados.size > zerados.length + 100) olhados.clear();
}

let lojaEm = 0;
async function olharALoja(desde: number) {
	if (Date.now() - lojaEm < LOJA_A_CADA) return;
	lojaEm = Date.now();
	try {
		await lerAvisos(desde);
		if (Date.now() - geralEm >= GERAL_A_CADA) await conferenciaGeral();
		await reverOsMarcados();
		await olharOsZerados();
		erroDaLeitura = null;
	} catch (e) {
		const motivo = explicarErro(e);
		if (erroDaLeitura?.motivo !== motivo) console.warn(`📦 Alertas de estoque: não consegui ler a loja: ${motivo}`);
		erroDaLeitura = { em: erroDaLeitura?.em ?? Date.now(), tipo: e instanceof ErroDaLoja ? e.tipo : 'fora', motivo };
	}
}

/** As vendas pagas dizem que itens olhar, na hora e de novo daqui a pouco. */
const daVenda = (itens: { produtoId: string | null; varianteId: string | null }[]) => [...new Set(itens.flatMap((x) => x.varianteId ?? x.produtoId ?? []))];
async function aoVender(itens: Parameters<typeof daVenda>[0], pagoEm: number): Promise<boolean> {
	const ids = daVenda(itens);
	const deNovo = Date.now() + DE_NOVO_EM;
	if (ids.length) mudarEstoques((e) => ids.forEach((id) => void (e.rever[id] = { quando: deNovo, em: pagoEm })));
	try {
		for (const id of ids) await conferir(id, { em: pagoEm });
	} catch (e) {
		if (!lojaNaoRespondeu(e)) console.warn(`📦 Alertas de estoque: ${explicarErro(e)}`);
	}
	// O que não deu para ler agora já está marcado para daqui a pouco
	return true;
}

// ---------- Ligar e o relógio ----------

const comecoDe = (ids: string[]) => Math.min(...ids.map((id) => lerConfig(id).desde ?? Date.now()));

/** Liga num servidor. O que já estava em zero vira o ponto de partida, sem alerta. Lança o erro da loja se ela não responder. */
export async function ligarAlertas(guildId: string) {
	const desde = Date.now();
	const primeiro = !servidoresComAlertas().length;
	// Desligado, eu não acompanhei: o que sabia antes não vale mais
	if (primeiro) {
		mudarEstoques((e) => Object.assign(e, { itens: {}, rever: {}, lidoAte: desde }));
		naLista.clear();
	}
	await conferenciaGeral(true);
	semAvisos = null;
	mudarConfig(guildId, (c) => Object.assign(c, { ativo: true, desde }));
	verJa();
}
/** Olhar a loja já na próxima rodada, sem esperar a vez. */
export const verJa = (tudo = false) => void ((lojaEm = 0), tudo && ((geralEm = 0), (semAvisos = null)));

const A_CADA = 20_000;
let relogio: NodeJS.Timeout | undefined;
let pararDeOuvir: (() => void) | undefined;
let andando: Promise<void> | null = null;

/** Duas rodadas nunca andam juntas: é o que impede dois alertas do mesmo esgotamento. */
export const rodadaDosEsgotados = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		const ids = servidoresComAlertas();
		if (!ids.length) return;
		if (lojaConfigurada()) await olharALoja(comecoDe(ids));
		for (const id of ids) {
			const guild = servidorPronto(client, id);
			if (guild) await postarAlertas(guild);
		}
	})()
		.catch((e) => console.error(`📦 Alertas de estoque: ${explicarErro(e)}`))
		.finally(() => void (andando = null)));

export function iniciarEsgotados(client: Client<true>) {
	pararEsgotados();
	pararDeOuvir = ouvirCompras({
		nome: 'esgotados',
		servidores: () => servidoresComAlertas().map((id) => ({ id, desde: lerConfig(id).desde ?? Date.now() })),
		aoComprar: (_, compra) => aoVender(compra.itens, compra.pagoEm),
	});
	relogio = repetir('Alertas de estoque esgotado', () => rodadaDosEsgotados(client), A_CADA);
	void rodadaDosEsgotados(client);
}
export function pararEsgotados() {
	pararDeOuvir?.();
	clearInterval(relogio);
	relogio = pararDeOuvir = undefined;
}

/** O nome de um item para as telas, com o que já sei da loja. */
export const itemNaLoja = (id: string) => {
	const cat = buscarCatalogo.agora();
	return cat ? acharItem(cat, id) : null;
};
