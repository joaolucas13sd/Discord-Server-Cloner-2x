import { rodar, todos, um } from './banco';
import { lerCompras, lerContas, type Compra, type Conta, type Resultado } from './compras';
import { DIA, DIAS_DO_AVISO } from './dados';

/** O que o relógio, o painel e o Kiro procuram nas compras. */

// ---------- O relógio ----------

const POR_VOLTA = 30;

/** As contas sem mensagem que já podem ir, da compra mais antiga para a mais nova, e na ordem dentro de cada uma. */
export const paraAvisar = (guild: string): Conta[] =>
	lerContas(
		"JOIN compras ON compras.guild = contas.guild AND compras.id = contas.compra WHERE contas.guild = ? AND contas.aviso = 'esperando' AND contas.proxima <= ? ORDER BY compras.aprovado, contas.compra, contas.n, contas.chave LIMIT ?",
		guild, Date.now(), POR_VOLTA,
	);

/** As mensagens que saíram incompletas (a skin não carregou) ou que mudaram depois. */
export const paraRefazer = (guild: string): Conta[] => lerContas("WHERE guild = ? AND aviso = 'enviado' AND refazer IS NOT NULL AND refazer <= ? ORDER BY refazer LIMIT ?", guild, Date.now(), POR_VOLTA);

/** Pede de novo os avisos: os que falharam e, se a equipe mandar, os que não eram para sair. Devolve quantos. */
export const pedirAvisos = (guild: string, { compra = null, semAviso = false }: { compra?: string | null; semAviso?: boolean } = {}): number =>
	rodar(
		"UPDATE contas SET aviso = 'esperando', vezes = 0, proxima = 0, erro = NULL WHERE guild = ? AND (? IS NULL OR compra = ?) AND (aviso = 'falhou' OR (aviso = 'esperando' AND erro IS NOT NULL) OR (? = 1 AND aviso = 'sem_aviso'))",
		guild, compra, compra, Number(semAviso),
	);

/** Ao ligar de novo, o que ficou esperando há muito tempo não enche o canal. */
export const largarAntigas = (guild: string) =>
	rodar("UPDATE contas SET aviso = 'sem_aviso' WHERE guild = ? AND aviso = 'esperando' AND compra IN (SELECT id FROM compras WHERE guild = ? AND aprovado <= ?)", guild, guild, Date.now() - DIAS_DO_AVISO * DIA);

const DIAS_DOS_EVENTOS = 180;
/** Os avisos antigos do site não ficam para sempre. As compras ficam. */
export const limpar = () => rodar('DELETE FROM eventos WHERE em < ?', Date.now() - DIAS_DOS_EVENTOS * DIA);

// ---------- As listas ----------

const TEM = (onde: string) => `EXISTS (SELECT 1 FROM contas WHERE contas.guild = compras.guild AND contas.compra = compras.id AND (${onde}))`;
/** Uma conta paga que ainda não recebeu. */
const FALTA_ENTREGAR = "contas.pagamento = 'aprovado' AND contas.entrega IN ('aguardando', 'em_entrega')";
export const FILTROS = {
	todas: { nome: 'Todas as compras', onde: '1' },
	entregar: { nome: 'Esperando a entrega', onde: TEM(FALTA_ENTREGAR) },
	entregues: { nome: 'Entregues', onde: `${TEM("entrega = 'entregue'")} AND NOT ${TEM(FALTA_ENTREGAR)}` },
	falhas: { nome: 'Com falha no aviso', onde: TEM("aviso = 'falhou' OR (aviso = 'esperando' AND erro IS NOT NULL)") },
	sem_aviso: { nome: 'Sem mensagem no canal', onde: TEM("aviso = 'sem_aviso'") },
	devolvidas: { nome: 'Reembolsadas ou canceladas', onde: TEM("pagamento <> 'aprovado' OR entrega = 'cancelada'") },
} as const satisfies Record<string, { nome: string; onde: string }>;
export type Filtro = keyof typeof FILTROS;
export const ehFiltro = (v: string | undefined): v is Filtro => !!v && Object.hasOwn(FILTROS, v);

export const NA_PAGINA = 8;
export function listar(guild: string, filtro: Filtro, pagina: number, quantas = NA_PAGINA): { itens: Compra[]; total: number } {
	const { onde } = FILTROS[filtro];
	return {
		itens: quantas ? lerCompras(`guild = ? AND ${onde} ORDER BY aprovado DESC, id LIMIT ? OFFSET ?`, guild, quantas, pagina * quantas) : [],
		total: um<{ n: number }>(`SELECT COUNT(*) AS n FROM compras WHERE guild = ? AND ${onde}`, guild)?.n ?? 0,
	};
}

/** Pelo pedido, pelo usuário ou User ID do Roblox, ou pelo Discord do comprador. Sem um igual, vale um pedaço do nome. */
export function procurar(guild: string, escrito: string, filtro: Filtro = 'todas', max = 25): Compra[] {
	const t = escrito.trim().replace(/^<@!?(\d+)>$/, '$1').replace(/^[#@]+/, '');
	if (!t) return [];
	const { onde } = FILTROS[filtro];
	const iguais = lerCompras(
		`guild = ? AND ${onde} AND (id = ? OR numero = ? OR pessoa = ? OR ${TEM('contas.numero = ? OR userId = ? OR usuario = ? COLLATE NOCASE OR oficial = ? COLLATE NOCASE OR exibicao = ? COLLATE NOCASE')}) ORDER BY aprovado DESC, id LIMIT ?`,
		guild, t, t.toUpperCase(), t, t.toUpperCase(), t, t, t, t, max,
	);
	if (iguais.length || t.length < 3) return iguais;
	const pedaco = `%${t.replace(/[\\%_]/g, '\\$&')}%`;
	const com = (campo: string) => `${campo} LIKE ? ESCAPE '\\'`;
	return lerCompras(`guild = ? AND ${onde} AND (${com('id')} OR ${com('cliente')} OR ${TEM(`${com('usuario')} OR ${com('oficial')} OR ${com('exibicao')}`)}) ORDER BY aprovado DESC, id LIMIT ?`, guild, pedaco, pedaco, pedaco, pedaco, pedaco, max);
}

/** Só as de quem comprou, pelo Discord que o site confirmou. */
export const daPessoa = (guild: string, pessoa: string, max: number): { itens: Compra[]; total: number } => ({
	itens: lerCompras('guild = ? AND pessoa = ? ORDER BY aprovado DESC, id LIMIT ?', guild, pessoa, max),
	total: um<{ n: number }>('SELECT COUNT(*) AS n FROM compras WHERE guild = ? AND pessoa = ?', guild, pessoa)?.n ?? 0,
});

// ---------- Os números ----------

export interface Numeros {
	compras: number;
	esperando: number;
	falhas: number;
	semAviso: number;
	entregar: number;
}
export const contar = (guild: string): Numeros =>
	um<Numeros>(
		`SELECT COUNT(DISTINCT compras.id) AS compras,
			COALESCE(SUM(contas.aviso = 'esperando'), 0) AS esperando,
			COALESCE(SUM(contas.aviso = 'falhou'), 0) AS falhas,
			COALESCE(SUM(contas.aviso = 'sem_aviso'), 0) AS semAviso,
			COUNT(DISTINCT CASE WHEN ${FALTA_ENTREGAR} THEN compras.id END) AS entregar
		FROM compras JOIN contas ON contas.guild = compras.guild AND contas.compra = compras.id WHERE compras.guild = ?`,
		guild,
	)!;

export interface Totais {
	moeda: string;
	compras: number;
	contas: number;
	robux: number;
	valor: number;
}
/** Quanto foi comprado e pago desde uma data, só com as contas que continuam pagas. Uma linha por moeda. */
export const totais = (guild: string, desde: number): Totais[] =>
	todos<Totais>(
		`SELECT moeda, COUNT(*) AS compras, SUM(pagas) AS contas, COALESCE(SUM(robux), 0) AS robux, COALESCE(SUM(CASE WHEN pagas = quantas THEN COALESCE(total, soma) ELSE soma END), 0) AS valor FROM (
			SELECT compras.moeda, compras.total, compras.quantas, COUNT(*) AS pagas, SUM(contas.robux) AS robux, SUM(contas.valor) AS soma
			FROM compras JOIN contas ON contas.guild = compras.guild AND contas.compra = compras.id
			WHERE compras.guild = ? AND contas.pagamento = 'aprovado' AND compras.aprovado >= ? GROUP BY compras.id
		) GROUP BY moeda ORDER BY compras DESC`,
		guild, desde,
	);
/** A soma das contas. null = falta uma delas, ou o dado de uma delas. */
const somaDe = <K extends 'valor' | 'robux'>(campo: K, { quantas }: Pick<Compra, 'quantas'>, contas: readonly Pick<Conta, K>[]): number | null =>
	contas.length >= quantas && contas.every((x) => x[campo] !== null) ? contas.reduce((s, x) => s + x[campo]!, 0) : null;
/** Quanto a compra custou, e quantos Robux ela tem. */
export const totalDe = (c: Pick<Compra, 'total' | 'quantas'>, contas: readonly Pick<Conta, 'valor'>[]) => c.total ?? somaDe('valor', c, contas);
export const robuxDaCompra = (c: Pick<Compra, 'quantas'>, contas: readonly Pick<Conta, 'robux'>[]) => somaDe('robux', c, contas);

// ---------- Os avisos que o site mandou ----------

export interface EventoRecebido {
	id: string;
	tipo: string;
	compra: string;
	em: number;
	resultado: Resultado;
}
export const NO_REGISTRO = 12;
export const contarEventos = (guild: string): number => um<{ n: number }>('SELECT COUNT(*) AS n FROM eventos WHERE guild = ?', guild)?.n ?? 0;
export const eventosRecebidos = (guild: string, pagina: number): EventoRecebido[] =>
	todos<EventoRecebido>('SELECT id, tipo, compra, em, resultado FROM eventos WHERE guild = ? ORDER BY em DESC, rowid DESC LIMIT ? OFFSET ?', guild, NO_REGISTRO, pagina * NO_REGISTRO);
