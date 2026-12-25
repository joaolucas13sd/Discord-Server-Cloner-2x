import type { Guild, User } from 'discord.js';
import type { NomeIcone } from '../emojis';
import { COR_DO_LOG, registrarEvento, type Registro } from '../logs/registrar';
import { encurtar } from '../util/ui';
import { problemaDoBanco, rodar, todos, um, type Valor } from './banco';

/**
 * O histórico do Auth: tudo o que acontece com cada conta, no banco (para as telas) e nos registros do servidor (para os
 * canais de log). Só entram aqui textos escritos pelo bot: nenhum segredo, token ou código do login.
 */

export const TIPOS = {
	iniciada: { nome: 'Nova autenticação', emoji: 'play' },
	concluida: { nome: 'Autenticação concluída', emoji: 'verificado' },
	falhou: { nome: 'Autenticação falhou', emoji: 'fechar' },
	expirada: { nome: 'Sessão expirada', emoji: 'ampulheta' },
	vinculada: { nome: 'Conta vinculada', emoji: 'link' },
	desvinculada: { nome: 'Conta desvinculada', emoji: 'sem_link' },
	venceu: { nome: 'Verificação vencida', emoji: 'calendario' },
	cargo: { nome: 'Cargo entregue', emoji: 'cargo' },
	cargo_falhou: { nome: 'Falha ao entregar cargo', emoji: 'aviso' },
	admin: { nome: 'Ação administrativa', emoji: 'coroa' },
	config: { nome: 'Configuração alterada', emoji: 'configuracoes' },
	api: { nome: 'Erro de API', emoji: 'aviso' },
	autorizou: { nome: 'Migração autorizada', emoji: 'sucesso' },
	recusou: { nome: 'Migração não autorizada', emoji: 'proibido' },
	revogou: { nome: 'Autorização revogada', emoji: 'sem_link' },
	migracao: { nome: 'Migração de emergência', emoji: 'raid' },
	convite: { nome: 'Convite enviado', emoji: 'enviar' },
	convite_falhou: { nome: 'Convite não entregue', emoji: 'aviso' },
	entrou: { nome: 'Entrou no servidor reserva', emoji: 'entrada' },
	incidente: { nome: 'Queda do servidor', emoji: 'sino' },
} as const satisfies Record<string, { nome: string; emoji: NomeIcone }>;
export type TipoDeEvento = keyof typeof TIPOS;

export interface Evento {
	id: number;
	guild: string;
	tipo: TipoDeEvento;
	certo: number;
	pessoa: string | null;
	por: string | null;
	detalhe: string | null;
	em: number;
}
interface Novo {
	certo?: boolean;
	pessoa?: User | string | null;
	/** Quem fez, quando não foi a própria pessoa. */
	por?: string | null;
	/** Uma linha: aparece no histórico e no registro. */
	detalhe?: string | null;
	/** O que mais o registro mostra no canal. */
	linhas?: Registro['linhas'];
	titulo?: string;
}

const CORES: Partial<Record<TipoDeEvento, number>> = {
	concluida: COR_DO_LOG.bom, vinculada: COR_DO_LOG.bom, cargo: COR_DO_LOG.bom, autorizou: COR_DO_LOG.bom, convite: COR_DO_LOG.bom, entrou: COR_DO_LOG.bom,
	falhou: COR_DO_LOG.ruim, cargo_falhou: COR_DO_LOG.ruim, api: COR_DO_LOG.ruim, convite_falhou: COR_DO_LOG.ruim,
	desvinculada: COR_DO_LOG.atencao, venceu: COR_DO_LOG.atencao, expirada: COR_DO_LOG.atencao, revogou: COR_DO_LOG.atencao, migracao: COR_DO_LOG.atencao,
};

/** Guarda no histórico e manda para os registros. Nunca lança erro: não pode atrapalhar o que está sendo registrado. */
export const anotar = (guild: Guild, tipo: TipoDeEvento, novo: Novo = {}): void => anotarEm({ id: guild.id, nome: guild.name }, guild, tipo, novo);

/**
 * O mesmo, para um servidor que pode ter caído: o histórico é sempre o dele, e o registro sai no servidor em que ainda
 * dá para escrever (`onde`: null = nenhum agora).
 */
export function anotarEm(servidor: { id: string; nome: string }, onde: Guild | null | undefined, tipo: TipoDeEvento, { certo = true, pessoa = null, por, detalhe = null, linhas = [], titulo }: Novo = {}): void {
	const id = typeof pessoa === 'string' ? pessoa : (pessoa?.id ?? null);
	try {
		if (!problemaDoBanco()) rodar('INSERT INTO eventos (guild, tipo, certo, pessoa, por, detalhe, em) VALUES (?, ?, ?, ?, ?, ?, ?)', servidor.id, tipo, certo ? 1 : 0, id, por ?? null, detalhe && encurtar(detalhe, 300), Date.now());
	} catch (e) {
		console.error('Auth: não consegui guardar no histórico:', e instanceof Error ? e.message : e);
	}
	// As mudanças de configuração já vão para o registro de alterações do bot, com o antes e o depois
	if (tipo === 'config' || !onde) return;
	const usuario = typeof pessoa === 'string' ? (onde.client.users.cache.get(pessoa) ?? null) : pessoa;
	void registrarEvento(onde, `auth.${tipo}`, {
		...(titulo ? { titulo } : {}),
		cor: certo ? (CORES[tipo] ?? COR_DO_LOG.neutro) : COR_DO_LOG.ruim,
		pessoa: usuario,
		...(por ? { por } : {}),
		linhas: [...(id && !usuario ? ([['Pessoa', `<@${id}> (\`${id}\`)`]] as [string, string][]) : id ? ([['ID', `\`${id}\``]] as [string, string][]) : []), ['Servidor', servidor.nome], ...linhas, ['Detalhe', detalhe]],
	});
}

export interface BuscaDeEventos {
	pessoa?: string;
	tipo?: TipoDeEvento;
	/** Só o que não deu certo. */
	erros?: boolean;
	pagina?: number;
	porPagina?: number;
}
export function listarEventos(guildId: string, { pessoa, tipo, erros = false, pagina = 0, porPagina = 10 }: BuscaDeEventos = {}): { eventos: Evento[]; total: number; pagina: number; paginas: number } {
	const onde = ['guild = ?'];
	const v: Valor[] = [guildId];
	if (pessoa) {
		onde.push('pessoa = ?');
		v.push(pessoa);
	}
	if (tipo) {
		onde.push('tipo = ?');
		v.push(tipo);
	}
	if (erros) onde.push('certo = 0');
	const filtros = onde.join(' AND ');
	const total = um<{ n: number }>(`SELECT COUNT(*) AS n FROM eventos WHERE ${filtros}`, ...v)!.n;
	const paginas = Math.max(1, Math.ceil(total / porPagina));
	const p = Math.min(Math.max(pagina, 0), paginas - 1);
	return { eventos: todos<Evento>(`SELECT * FROM eventos WHERE ${filtros} ORDER BY id DESC LIMIT ? OFFSET ?`, ...v, porPagina, p * porPagina), total, pagina: p, paginas };
}

const DIA = 24 * 60 * 60_000;
/** O histórico fica por tantos dias. */
export const GUARDA_DOS_EVENTOS = 365 * DIA;
export const limparEventos = (agora = Date.now()): number => rodar('DELETE FROM eventos WHERE em < ?', agora - GUARDA_DOS_EVENTOS);

export interface Estatisticas {
	/** Verificações concluídas nas últimas 24 horas, em 7 e em 30 dias. */
	hoje: number;
	semana: number;
	mes: number;
	/** Nos últimos 30 dias. */
	iniciadas: number;
	concluidas: number;
	/** Do clique no botão até a conta verificada, em ms (null = nenhuma ainda). */
	tempoMedio: number | null;
	motivos: { motivo: string; n: number }[];
	/** Concluídas por dia, do mais antigo para hoje (14 dias, no fuso de Brasília). */
	porDia: { dia: string; n: number }[];
}
export function estatisticas(guildId: string, agora = Date.now()): Estatisticas {
	const desde = (d: number) => um<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE guild = ? AND tipo = 'concluida' AND em > ?", guildId, agora - d * DIA)!.n;
	const sessoes = um<{ iniciadas: number; concluidas: number | null; tempo: number | null }>(
		"SELECT COUNT(*) AS iniciadas, SUM(situacao = 'concluida') AS concluidas, AVG(CASE WHEN situacao = 'concluida' THEN fim - criada END) AS tempo FROM sessoes WHERE guild = ? AND criada > ? AND situacao NOT IN ('aberta', 'conferindo', 'cancelada')",
		guildId,
		agora - 30 * DIA,
	)!;
	const diaDe = (t: number) => new Date(t - 3 * 60 * 60_000).toISOString().slice(0, 10);
	const contados = new Map(todos<{ dia: string; n: number }>("SELECT strftime('%Y-%m-%d', em / 1000 - 10800, 'unixepoch') AS dia, COUNT(*) AS n FROM eventos WHERE guild = ? AND tipo = 'concluida' AND em > ? GROUP BY dia", guildId, agora - 15 * DIA).map((x) => [x.dia, x.n]));
	return {
		hoje: desde(1),
		semana: desde(7),
		mes: desde(30),
		iniciadas: sessoes.iniciadas,
		concluidas: sessoes.concluidas ?? 0,
		tempoMedio: sessoes.tempo,
		motivos: todos<{ motivo: string; n: number }>("SELECT COALESCE(detalhe, 'sem motivo') AS motivo, COUNT(*) AS n FROM eventos WHERE guild = ? AND tipo = 'falhou' AND em > ? GROUP BY motivo ORDER BY n DESC, motivo LIMIT 5", guildId, agora - 30 * DIA),
		porDia: Array.from({ length: 14 }, (_, k) => diaDe(agora - (13 - k) * DIA)).map((dia) => ({ dia, n: contados.get(dia) ?? 0 })),
	};
}
