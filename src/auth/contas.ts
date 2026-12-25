import { semAcentos } from '../util/busca';
import { rodar, todos, transacao, um, type Valor } from './banco';
import { SEM_CONVITE, apagarDaMigracao } from './migracao/dados';

/** Quem se verificou, em cada servidor: uma linha por pessoa e servidor, garantida pelo banco. */

export type SituacaoDaConta = 'ativa' | 'expirada' | 'desvinculada';
export interface Conta {
	guild: string;
	pessoa: string;
	/** O @ da pessoa quando se verificou. */
	nome: string;
	apelido: string | null;
	situacao: SituacaoDaConta;
	primeira: number;
	ultima: number;
	/** null = não vence. */
	vale_ate: number | null;
	vezes: number;
	saiu_em: number | null;
	/** Quem desvinculou (a própria pessoa ou alguém da equipe). */
	saiu_por: string | null;
	/** Por que os cargos ainda não estão como deveriam (null = estão). */
	pendente: string | null;
}
const COLUNAS = 'guild, pessoa, nome, apelido, situacao, primeira, ultima, vale_ate, vezes, saiu_em, saiu_por, pendente';
const DIA = 24 * 60 * 60_000;
const CARGOS_A_CAMINHO = 'os cargos ainda não foram conferidos';
/** Depois de se desvincular, o registro da conta fica por tantos dias (para a equipe entender o que houve) e é apagado. */
export const GUARDA_DO_DESVINCULADO = 90 * DIA;

export const contaDe = (guildId: string, pessoa: string): Conta | null => um<Conta>(`SELECT ${COLUNAS} FROM contas WHERE guild = ? AND pessoa = ?`, guildId, pessoa);
export const estaVerificado = (guildId: string, pessoa: string): boolean => contaDe(guildId, pessoa)?.situacao === 'ativa';

/** Guarda a verificação: a mesma pessoa nunca vira duas contas. Devolve como ela estava antes (null = é nova). */
export function registrarConta(guildId: string, p: { id: string; nome: string; apelido: string | null }, validade: number | null, agora = Date.now()): Conta | null {
	return transacao(() => {
		const antes = contaDe(guildId, p.id);
		rodar(
			`INSERT INTO contas (guild, pessoa, nome, apelido, busca, situacao, primeira, ultima, vale_ate, pendente) VALUES (?1, ?2, ?3, ?4, ?5, 'ativa', ?6, ?6, ?7, ?8)
			ON CONFLICT (guild, pessoa) DO UPDATE SET nome = ?3, apelido = ?4, busca = ?5, situacao = 'ativa', ultima = ?6, vale_ate = ?7, vezes = vezes + 1, saiu_em = NULL, saiu_por = NULL, pendente = ?8`,
			guildId,
			p.id,
			p.nome,
			p.apelido,
			semAcentos(`${p.nome} ${p.apelido ?? ''}`),
			agora,
			validade === null ? null : agora + validade * DIA,
			CARGOS_A_CAMINHO,
		);
		return antes;
	});
}

/** Desfaz o vínculo (false = não havia). */
export const desvincularConta = (guildId: string, pessoa: string, por: string, agora = Date.now()): boolean =>
	rodar("UPDATE contas SET situacao = 'desvinculada', vale_ate = NULL, saiu_em = ?, saiu_por = ?, pendente = ? WHERE guild = ? AND pessoa = ? AND situacao != 'desvinculada'", agora, por, CARGOS_A_CAMINHO, guildId, pessoa) > 0;

/** Como ficaram os cargos (null = tudo certo). Gravado antes e depois de mexer: se o bot cair no meio, ele sabe o que falta. */
export const marcarPendente = (guildId: string, pessoa: string, motivo: string | null) => rodar('UPDATE contas SET pendente = ? WHERE guild = ? AND pessoa = ?', motivo && motivo.slice(0, 300), guildId, pessoa);
/** `novas`: só as que ainda não tentei (as que falharam esperam mais tempo pela próxima vez, sorteadas, para nenhuma ficar para trás). */
export const contasPendentes = (limite: number, novas = false): Conta[] =>
	novas ? todos<Conta>(`SELECT ${COLUNAS} FROM contas WHERE pendente = ? ORDER BY ultima DESC LIMIT ?`, CARGOS_A_CAMINHO, limite) : todos<Conta>(`SELECT ${COLUNAS} FROM contas WHERE pendente IS NOT NULL ORDER BY random() LIMIT ?`, limite);
/** Os cargos de todas as contas verificadas do servidor vão ser conferidos de novo. Devolve quantas são. */
export const marcarTodas = (guildId: string): number => rodar("UPDATE contas SET pendente = ? WHERE guild = ? AND situacao = 'ativa'", CARGOS_A_CAMINHO, guildId);
export const quantasPendentes = (guildId: string): number => um<{ n: number }>('SELECT COUNT(*) AS n FROM contas WHERE guild = ? AND pendente IS NOT NULL', guildId)!.n;

/** Marca as que venceram e devolve quais foram. */
export const vencerContas = (agora = Date.now(), limite = 100): Conta[] =>
	transacao(() => {
		const vencidas = todos<Conta>(`SELECT ${COLUNAS} FROM contas WHERE situacao = 'ativa' AND vale_ate IS NOT NULL AND vale_ate <= ? ORDER BY vale_ate LIMIT ?`, agora, limite);
		for (const c of vencidas) rodar("UPDATE contas SET situacao = 'expirada', pendente = ? WHERE guild = ? AND pessoa = ?", CARGOS_A_CAMINHO, c.guild, c.pessoa);
		return vencidas;
	});

/** A validade mudou no painel: vale para quem já se verificou, contando da última verificação. */
export const aplicarValidade = (guildId: string, dias: number | null): number =>
	dias === null ? rodar("UPDATE contas SET vale_ate = NULL WHERE guild = ? AND situacao = 'ativa'", guildId) : rodar("UPDATE contas SET vale_ate = ultima + ? WHERE guild = ? AND situacao = 'ativa'", dias * DIA, guildId);

export type Filtro = 'todas' | SituacaoDaConta;
export interface Busca {
	filtro?: Filtro;
	/** Um pedaço do nome ou o começo do ID. */
	texto?: string;
	pagina?: number;
	porPagina?: number;
}
export function listarContas(guildId: string, { filtro = 'todas', texto = '', pagina = 0, porPagina = 10 }: Busca = {}): { contas: Conta[]; total: number; pagina: number; paginas: number } {
	const onde = ['guild = ?'];
	const v: Valor[] = [guildId];
	if (filtro !== 'todas') {
		onde.push('situacao = ?');
		v.push(filtro);
	}
	const procurado = semAcentos(texto.trim().replace(/^@/, ''));
	if (procurado) {
		const parecido = procurado.replace(/[\\%_]/g, '\\$&');
		onde.push("(busca LIKE ? ESCAPE '\\' OR pessoa LIKE ? ESCAPE '\\')");
		v.push(`%${parecido}%`, `${parecido}%`);
	}
	const filtros = onde.join(' AND ');
	const total = um<{ n: number }>(`SELECT COUNT(*) AS n FROM contas WHERE ${filtros}`, ...v)!.n;
	const paginas = Math.max(1, Math.ceil(total / porPagina));
	const p = Math.min(Math.max(pagina, 0), paginas - 1);
	return { contas: todos<Conta>(`SELECT ${COLUNAS} FROM contas WHERE ${filtros} ORDER BY ultima DESC, pessoa LIMIT ? OFFSET ?`, ...v, porPagina, p * porPagina), total, pagina: p, paginas };
}
/** Todas de um servidor, para exportar (sem juntar tudo na memória de uma vez). */
export function* todasAsContas(guildId: string, filtro: Filtro = 'todas'): Generator<Conta> {
	for (let depois = ''; ; ) {
		const pagina = todos<Conta>(`SELECT ${COLUNAS} FROM contas WHERE guild = ? AND pessoa > ? ORDER BY pessoa LIMIT 500`, guildId, depois);
		for (const c of pagina) if (filtro === 'todas' || c.situacao === filtro) yield c;
		if (pagina.length < 500) return;
		depois = pagina.at(-1)!.pessoa;
	}
}

export const contagem = (guildId: string): Record<SituacaoDaConta, number> => {
	const r = { ativa: 0, expirada: 0, desvinculada: 0 };
	for (const x of todos<{ situacao: SituacaoDaConta; n: number }>('SELECT situacao, COUNT(*) AS n FROM contas WHERE guild = ? GROUP BY situacao', guildId)) r[x.situacao] = x.n;
	return r;
};
/** Em quais servidores a pessoa está verificada. */
export const servidoresDaConta = (pessoa: string): string[] => todos<{ guild: string }>("SELECT guild FROM contas WHERE pessoa = ? AND situacao = 'ativa'", pessoa).map((x) => x.guild);

/** Apaga tudo o que o Auth sabe da pessoa neste servidor. */
export const apagarDadosDaPessoa = (guildId: string, pessoa: string): boolean =>
	transacao(() => {
		const n = rodar('DELETE FROM contas WHERE guild = ? AND pessoa = ?', guildId, pessoa);
		rodar('DELETE FROM sessoes WHERE guild = ? AND pessoa = ?', guildId, pessoa);
		const eventos = rodar('DELETE FROM eventos WHERE guild = ? AND pessoa = ?', guildId, pessoa);
		return n + eventos + apagarDaMigracao(guildId, pessoa) > 0;
	});

/**
 * Quem já se verificou no servidor principal vale também no reserva (só essa pessoa, ou todas). Uma conta que já existe
 * lá não muda; a que a pessoa desvinculou e a de quem foi banido do principal não vão.
 */
export const levarContas = (de: string, para: string, pessoa: string | null = null): number =>
	rodar(
		`INSERT INTO contas (guild, pessoa, nome, apelido, busca, situacao, primeira, ultima, vale_ate, vezes, pendente)
		SELECT ?1, pessoa, nome, apelido, busca, situacao, primeira, ultima, vale_ate, vezes, ?2 FROM contas c WHERE guild = ?3 AND situacao != 'desvinculada' AND NOT ${SEM_CONVITE} AND (?4 IS NULL OR pessoa = ?4)
		ON CONFLICT DO NOTHING`,
		para,
		CARGOS_A_CAMINHO,
		de,
		pessoa,
	);

export const limparDesvinculadas = (agora = Date.now()): number => rodar("DELETE FROM contas WHERE situacao = 'desvinculada' AND saiu_em < ?", agora - GUARDA_DO_DESVINCULADO);
