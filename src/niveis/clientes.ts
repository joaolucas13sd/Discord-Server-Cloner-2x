import type { NovidadeDoCliente } from '../clientes/ouvintes';
import { formatarPreco } from '../loja/ereemby';
import { escrito } from '../logs/registrar';
import { rodar, todos, transacao, um } from './banco';
import { lerConfig } from './dados';
import { mesDe } from './site';

/** Os clientes, as compras avisadas, o histórico e as DMs guardados. Só lê e grava: quem consulta o site é o motor. */

export interface Cliente {
	guild: string;
	pessoa: string;
	nome: string | null;
	moeda: string;
	total: number;
	compras: number;
	maior: number | null;
	rank: number | null;
	rankMes: number | null;
	totalMes: number;
	/** O mês do `totalMes`: "2026-12". */
	mes: string | null;
	origem: 'site' | 'pedidos' | null;
	/** 0 = desligou o Discord da conta do site. */
	vinculado: number;
	nivel: string | null;
	/** O cargo do Discord que confirmei nele. */
	cargo: string | null;
	/** Por que ele está sem o cargo do nível. */
	problema: string | null;
	/** Quando o site mandou estes números; null = ainda não perguntei. */
	lido: number | null;
	/** Quando perguntar de novo; null = está em dia. */
	conferir: number | null;
	/** 1 = comprou ou entrou agora: passa na frente da conferência geral. */
	pressa: number;
	vezes: number;
}
export interface Mudanca {
	n: number;
	pessoa: string;
	de: string | null;
	para: string | null;
	total: number;
	motivo: 'primeira' | 'subiu' | 'desceu' | 'desvinculou';
	em: number;
}
export interface Aviso {
	n: number;
	guild: string;
	pessoa: string;
	nivel: string;
	total: number;
	criado: number;
	estado: 'esperando' | 'enviado' | 'sem_aviso' | 'falhou';
	comecou: number | null;
	enviado: number | null;
	vezes: number;
	proxima: number;
	erro: string | null;
}

export const FORA = 'não está no servidor';

export const verCliente = (guild: string, pessoa: string) => um<Cliente>('SELECT * FROM clientes WHERE guild = ? AND pessoa = ?', guild, pessoa);
/** Quem é, como aparece nos registros. */
export const quemE = (c: Pick<Cliente, 'pessoa' | 'nome'>) => `<@${c.pessoa}>${c.nome ? ` · ${escrito(c.nome, 80)}` : ''}`;
export const reais = (v: number, moeda = 'BRL') => formatarPreco(v, moeda);

/** Pede os números desta pessoa ao site na próxima volta. */
export const marcar = (guild: string, pessoa: string, pressa = true) =>
	rodar(
		`INSERT INTO clientes (guild, pessoa, conferir, pressa) VALUES (?1, ?2, ?3, ?4)
		ON CONFLICT (guild, pessoa) DO UPDATE SET conferir = ?3, pressa = MAX(pressa, ?4), vezes = 0`,
		guild, pessoa, Date.now(), pressa ? 1 : 0,
	);
export const marcarTodos = (guild: string) => rodar('UPDATE clientes SET conferir = ?, vezes = 0 WHERE guild = ? AND conferir IS NULL', Date.now(), guild) + rodar('UPDATE clientes SET conferir = ?, vezes = 0 WHERE guild = ? AND vezes > 0', Date.now(), guild);

/** Uma novidade do site ou da loja: guardo a compra (a mesma não conta duas vezes) e peço os números. */
export function guardarNovidade(guild: string, { pessoa, compra, pressa }: NovidadeDoCliente): void {
	transacao(() => {
		if (compra?.aprovada && compra.valor > 0)
			rodar('INSERT INTO compras (guild, id, pessoa, valor, aprovada, recebida) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', guild, compra.id, pessoa, compra.valor, compra.aprovada, Date.now());
		else if (compra) rodar('UPDATE compras SET desfeita = COALESCE(desfeita, ?) WHERE guild = ? AND id = ? AND pessoa = ?', Date.now(), guild, compra.id, pessoa);
		marcar(guild, pessoa, pressa);
	});
}
/** Quanto desta pessoa já chegou por aviso: numa primeira leitura, só o que passou do resto é novidade. */
export const somaAvisada = (guild: string, pessoa: string) => um<{ soma: number }>('SELECT COALESCE(SUM(valor), 0) AS soma FROM compras WHERE guild = ? AND pessoa = ? AND desfeita IS NULL', guild, pessoa)!.soma;

// ---------- As posições ----------

/** Já li todos os clientes que o site conhece? Antes disso, uma posição contada aqui seria falsa. */
const listaCompleta = (guild: string) => !!lerConfig(guild).varridoEm && !um('SELECT 1 FROM clientes WHERE guild = ? AND lido IS NULL LIMIT 1', guild);
/** As posições do site, ou, se ele não manda, a contada entre os clientes com o Discord vinculado. */
export function posicoesDe(c: Pick<Cliente, 'guild' | 'moeda' | 'total' | 'totalMes' | 'rank' | 'rankMes' | 'origem'>): { rank: number | null; rankMes: number | null } {
	if (c.origem !== 'pedidos' || !listaCompleta(c.guild)) return { rank: c.rank, rankMes: c.rankMes };
	const acima = (coluna: 'total' | 'totalMes', valor: number, mais = '') =>
		valor > 0 ? um<{ n: number }>(`SELECT COUNT(*) + 1 AS n FROM clientes WHERE guild = ?1 AND vinculado = 1 AND moeda = ?2 AND ${coluna} > ?3${mais}`, c.guild, c.moeda, valor)!.n : null;
	return { rank: acima('total', c.total), rankMes: acima('totalMes', c.totalMes, ` AND mes = '${mesDe(Date.now())}'`) };
}

// ---------- O painel ----------

export interface Contagem {
	clientes: number;
	comNivel: number;
	conferindo: number;
	semCargo: number;
	esperando: number;
	falhas: number;
}
export const contar = (guild: string): Contagem =>
	um<Contagem>(
		`SELECT
			(SELECT COUNT(*) FROM clientes WHERE guild = ?1 AND vinculado = 1 AND lido IS NOT NULL) AS clientes,
			(SELECT COUNT(*) FROM clientes WHERE guild = ?1 AND nivel IS NOT NULL) AS comNivel,
			(SELECT COUNT(*) FROM clientes WHERE guild = ?1 AND conferir IS NOT NULL) AS conferindo,
			(SELECT COUNT(*) FROM clientes WHERE guild = ?1 AND problema IS NOT NULL AND problema <> '${FORA}') AS semCargo,
			(SELECT COUNT(*) FROM avisos WHERE guild = ?1 AND estado = 'esperando') AS esperando,
			(SELECT COUNT(*) FROM avisos WHERE guild = ?1 AND estado = 'falhou') AS falhas`,
		guild,
	)!;
export const porNivel = (guild: string) => new Map(todos<{ nivel: string; n: number }>('SELECT nivel, COUNT(*) AS n FROM clientes WHERE guild = ? AND nivel IS NOT NULL GROUP BY nivel', guild).map((x) => [x.nivel, x.n]));
export const listar = (guild: string, pagina: number, porPagina: number) => todos<Cliente>('SELECT * FROM clientes WHERE guild = ? AND vinculado = 1 AND lido IS NOT NULL ORDER BY total DESC, pessoa LIMIT ? OFFSET ?', guild, porPagina, pagina * porPagina);

export const historicoDe = (guild: string, pessoa: string, max: number) => todos<Mudanca>('SELECT * FROM historico WHERE guild = ? AND pessoa = ? ORDER BY n DESC LIMIT ?', guild, pessoa, max);
export const historico = (guild: string, pagina: number, porPagina: number) => todos<Mudanca>('SELECT * FROM historico WHERE guild = ? ORDER BY n DESC LIMIT ? OFFSET ?', guild, porPagina, pagina * porPagina);
export const totalDoHistorico = (guild: string) => um<{ n: number }>('SELECT COUNT(*) AS n FROM historico WHERE guild = ?', guild)!.n;

// ---------- As DMs ----------

export const avisosNaHora = (guild: string, max: number) => todos<Aviso>("SELECT * FROM avisos WHERE guild = ? AND estado = 'esperando' AND proxima <= ? ORDER BY n LIMIT ?", guild, Date.now(), max);
/** A DM do nível em que ele está. */
export const avisoDe = (guild: string, pessoa: string, nivel: string | null) => um<Aviso>('SELECT * FROM avisos WHERE guild = ? AND pessoa = ? AND nivel = ?', guild, pessoa, nivel);
