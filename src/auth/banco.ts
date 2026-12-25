import fs from 'node:fs';
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { naPastaDeDados } from '../armazenamento';

/**
 * O banco do Auth: data/auth.db, em SQLite (já vem no Node, sem instalar nada). Fica fora do dados.json porque cresce com
 * o servidor: tem índices, não aceita registro repetido e cada mudança vale inteira ou não vale. Nenhum token, senha,
 * e-mail ou IP entra aqui.
 *
 * Todo dia sai uma cópia em data/backups-auth/. Se o arquivo estragar, volto para a cópia mais nova que abrir.
 */

export type Valor = string | number | null;

const COPIAS_DIARIAS = 14;
const arquivo = () => naPastaDeDados('auth.db');
const pastaDasCopias = () => naPastaDeDados('backups-auth');
const NOME_DA_COPIA = /^auth-\d{4}-\d{2}-\d{2}\.db$/;

/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
const VERSOES: readonly string[] = [
	`CREATE TABLE contas (
		guild TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		nome TEXT NOT NULL,
		apelido TEXT,
		busca TEXT NOT NULL,
		situacao TEXT NOT NULL CHECK (situacao IN ('ativa', 'expirada', 'desvinculada')),
		primeira INTEGER NOT NULL,
		ultima INTEGER NOT NULL,
		vale_ate INTEGER,
		vezes INTEGER NOT NULL DEFAULT 1,
		saiu_em INTEGER,
		saiu_por TEXT,
		pendente TEXT,
		PRIMARY KEY (guild, pessoa)
	) STRICT, WITHOUT ROWID;
	CREATE INDEX contas_lista ON contas (guild, situacao, ultima);
	CREATE INDEX contas_da_pessoa ON contas (pessoa);
	CREATE INDEX contas_vencendo ON contas (vale_ate) WHERE situacao = 'ativa' AND vale_ate IS NOT NULL;
	CREATE INDEX contas_pendentes ON contas (guild) WHERE pendente IS NOT NULL;

	CREATE TABLE sessoes (
		id TEXT PRIMARY KEY,
		guild TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		canal TEXT,
		situacao TEXT NOT NULL CHECK (situacao IN ('aberta', 'conferindo', 'concluida', 'falhou', 'cancelada', 'expirada')),
		verificador TEXT,
		criada INTEGER NOT NULL,
		ate INTEGER NOT NULL,
		fim INTEGER
	) STRICT, WITHOUT ROWID;
	CREATE UNIQUE INDEX sessoes_uma_por_pessoa ON sessoes (guild, pessoa) WHERE situacao IN ('aberta', 'conferindo');
	CREATE INDEX sessoes_da_pessoa ON sessoes (pessoa, criada);
	CREATE INDEX sessoes_por_data ON sessoes (criada);

	CREATE TABLE eventos (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		tipo TEXT NOT NULL,
		certo INTEGER NOT NULL CHECK (certo IN (0, 1)),
		pessoa TEXT,
		por TEXT,
		detalhe TEXT,
		em INTEGER NOT NULL
	) STRICT;
	CREATE INDEX eventos_do_servidor ON eventos (guild, id);
	CREATE INDEX eventos_da_pessoa ON eventos (guild, pessoa, id);
	CREATE INDEX eventos_por_tipo ON eventos (guild, tipo, id);
	CREATE INDEX eventos_por_data ON eventos (em);`,

	// A migração de emergência (src/auth/migracao): quem autorizou, cada migração, a fila dela e as quedas do servidor
	`CREATE TABLE autorizacoes (
		guild TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		resposta TEXT NOT NULL CHECK (resposta IN ('aceita', 'recusada', 'revogada')),
		em INTEGER NOT NULL,
		aceita_em INTEGER,
		versao INTEGER NOT NULL,
		origem TEXT NOT NULL CHECK (origem IN ('discord', 'pagina')),
		por TEXT,
		PRIMARY KEY (guild, pessoa)
	) STRICT, WITHOUT ROWID;
	CREATE INDEX autorizacoes_lista ON autorizacoes (guild, resposta, em);
	CREATE INDEX autorizacoes_da_pessoa ON autorizacoes (pessoa);

	CREATE TABLE migracoes (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		reserva TEXT NOT NULL,
		cenario TEXT CHECK (cenario IN ('certo', 'falhas')),
		situacao TEXT NOT NULL CHECK (situacao IN ('andando', 'pausada', 'concluida', 'cancelada')),
		motivo TEXT NOT NULL,
		por TEXT,
		elegiveis INTEGER NOT NULL DEFAULT 0,
		inicio INTEGER NOT NULL,
		fim INTEGER,
		espera TEXT,
		proxima INTEGER NOT NULL DEFAULT 0,
		seguidas INTEGER NOT NULL DEFAULT 0
	) STRICT;
	CREATE UNIQUE INDEX migracoes_uma_por_vez ON migracoes (guild, cenario IS NULL) WHERE situacao IN ('andando', 'pausada');
	CREATE INDEX migracoes_do_servidor ON migracoes (guild, id);
	CREATE INDEX migracoes_da_reserva ON migracoes (reserva, id);

	CREATE TABLE migracao_pessoas (
		migracao INTEGER NOT NULL REFERENCES migracoes (id) ON DELETE CASCADE,
		pessoa TEXT NOT NULL,
		situacao TEXT NOT NULL CHECK (situacao IN ('pendente', 'enviando', 'notificada', 'dm_fechada', 'sem_servidor', 'falhou', 'entrou', 'ja_estava', 'revogou', 'banida')),
		tentativas INTEGER NOT NULL DEFAULT 0,
		tentar_em INTEGER NOT NULL DEFAULT 0,
		convite TEXT,
		convite_ate INTEGER,
		motivo TEXT,
		notificada_em INTEGER,
		entrou_em INTEGER,
		conferida_em INTEGER NOT NULL DEFAULT 0,
		em INTEGER NOT NULL,
		PRIMARY KEY (migracao, pessoa)
	) STRICT, WITHOUT ROWID;
	CREATE INDEX migracao_fila ON migracao_pessoas (migracao, situacao, tentar_em);
	CREATE INDEX migracao_da_pessoa ON migracao_pessoas (pessoa);

	CREATE TABLE convites_soltos (
		codigo TEXT NOT NULL PRIMARY KEY,
		reserva TEXT NOT NULL,
		ate INTEGER NOT NULL
	) STRICT, WITHOUT ROWID;

	CREATE TABLE banidos (
		guild TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		como TEXT NOT NULL CHECK (como IN ('banida', 'mantida', 'em_massa', 'liberada')),
		em INTEGER,
		PRIMARY KEY (guild, pessoa)
	) STRICT, WITHOUT ROWID;

	CREATE TABLE incidentes (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		tipo TEXT NOT NULL CHECK (tipo IN ('fora', 'removido')),
		inicio INTEGER NOT NULL,
		confirmado INTEGER,
		avisado INTEGER,
		sozinho INTEGER,
		fim INTEGER
	) STRICT;
	CREATE UNIQUE INDEX incidentes_um_aberto ON incidentes (guild) WHERE fim IS NULL;
	CREATE INDEX incidentes_do_servidor ON incidentes (guild, id);`,
];

/** Para os testes. */
export const _VERSAO_ATUAL = VERSOES.length;

let banco: DatabaseSync | null = null;
let motivo: string | null = null;
let recuperado: { em: number; de: string | null } | null = null;
const prontos = new Map<string, StatementSync>();

/** Por que o banco não abriu (null = aberto). Sem ele, só o Auth para: o resto do bot não depende dele. */
export const problemaDoBanco = (): string | null => (banco ? null : motivo ?? 'o banco ainda não foi aberto');
/** O arquivo estragou e voltei para uma cópia (`de`), ou comecei de novo (null). O antigo fica guardado ao lado. */
export const bancoRecuperado = () => recuperado;

function conectar(caminho: string): DatabaseSync {
	// Pedido assim, um Node sem SQLite devolve nada em vez de derrubar o bot
	const sqlite = process.getBuiltinModule?.('node:sqlite');
	if (!sqlite) throw new Error(`o Node desta hospedagem (${process.version}) não tem o SQLite: use o Node 22.13 ou mais novo`);
	const b = new sqlite.DatabaseSync(caminho);
	try {
		// Diário apagado a cada gravação (e não WAL): copiar a pasta data/ com o bot ligado leva sempre um banco inteiro
		b.exec('PRAGMA journal_mode = TRUNCATE; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000; PRAGMA cache_size = -1024');
		const r = b.prepare('PRAGMA quick_check').get() as { quick_check?: string } | undefined;
		if (r?.quick_check !== 'ok') throw new Error('o arquivo está estragado');
		const { user_version: versao } = b.prepare('PRAGMA user_version').get() as { user_version: number };
		if (versao > VERSOES.length) throw new Error('o banco é de uma versão mais nova do bot');
		for (let v = versao; v < VERSOES.length; v++) b.exec(`BEGIN IMMEDIATE; ${VERSOES[v]}; PRAGMA user_version = ${v + 1}; COMMIT`);
		return b;
	} catch (e) {
		b.close();
		throw e;
	}
}

const copias = () => (fs.existsSync(pastaDasCopias()) ? fs.readdirSync(pastaDasCopias()).filter((n) => NOME_DA_COPIA.test(n)).sort().reverse() : []);

/** O arquivo não abre: guardo ele ao lado e tento as cópias, da mais nova para a mais velha. Sem nenhuma, um banco novo. */
function recuperar(): DatabaseSync {
	fs.renameSync(arquivo(), `${arquivo()}.corrompido-${Date.now()}`);
	fs.rmSync(`${arquivo()}-journal`, { force: true });
	for (const nome of copias()) {
		try {
			fs.copyFileSync(naPastaDeDados('backups-auth', nome), arquivo());
			const b = conectar(arquivo());
			recuperado = { em: Date.now(), de: nome };
			return b;
		} catch {
			fs.rmSync(arquivo(), { force: true });
		}
	}
	const b = conectar(arquivo());
	recuperado = { em: Date.now(), de: null };
	return b;
}

/** Abre o banco (de novo, se já estava aberto). Devolve se deu certo; o motivo fica em `problemaDoBanco`. */
export function abrirBanco(): boolean {
	fecharBanco();
	try {
		fs.mkdirSync(naPastaDeDados(), { recursive: true });
		try {
			banco = conectar(arquivo());
		} catch (e) {
			// Só um arquivo estragado troca de lugar: disco cheio, sem permissão ou versão mais nova não são culpa dele
			const codigo = (e as { errcode?: number }).errcode;
			if (!fs.existsSync(arquivo()) || !(codigo === 11 || codigo === 26 || /estragado/.test((e as Error).message))) throw e;
			banco = recuperar();
			console.warn(`⚠️ Auth: o banco estragou. ${recuperado?.de ? `Voltei para a cópia ${recuperado.de}` : 'Não havia cópia, e comecei um novo'}; o arquivo antigo ficou em data/.`);
		}
		motivo = null;
		copiarDoDia();
		return true;
	} catch (e) {
		motivo = e instanceof Error ? e.message : String(e);
		return false;
	}
}

export function fecharBanco() {
	prontos.clear();
	banco?.close();
	banco = null;
}

const aberto = (): DatabaseSync => {
	if (!banco) throw new Error(`o banco do Auth está fechado: ${problemaDoBanco()}`);
	return banco;
};
function preparar(sql: string): StatementSync {
	const b = aberto();
	let s = prontos.get(sql);
	if (!s) prontos.set(sql, (s = b.prepare(sql)));
	return s;
}

export const todos = <T>(sql: string, ...v: Valor[]): T[] => preparar(sql).all(...v) as T[];
export const um = <T>(sql: string, ...v: Valor[]): T | null => (preparar(sql).get(...v) as T | undefined) ?? null;
export const versaoDoBanco = (): string => um<{ v: string }>('SELECT sqlite_version() AS v')?.v ?? '?';
/** Quantas linhas mudaram. */
export const rodar = (sql: string, ...v: Valor[]): number => Number(preparar(sql).run(...v).changes);

let dentro = false;
/** Vale tudo, ou nada: um erro no meio desfaz o que veio antes. Não espere nada (await) lá dentro. */
export function transacao<T>(fazer: () => T): T {
	if (dentro) return fazer();
	const b = aberto();
	b.exec('BEGIN IMMEDIATE');
	dentro = true;
	try {
		const r = fazer();
		b.exec('COMMIT');
		return r;
	} catch (e) {
		try {
			b.exec('ROLLBACK');
		} catch {
			/* o próprio SQLite já desfez (disco cheio): o erro que importa é o primeiro */
		}
		throw e;
	} finally {
		dentro = false;
	}
}

/** A cópia de hoje, se ainda não saiu. Uma falha aqui (disco cheio) não para o Auth. */
export function copiarDoDia(): void {
	if (!banco) return;
	const nome = `auth-${new Date().toISOString().slice(0, 10)}.db`;
	const destino = naPastaDeDados('backups-auth', nome);
	if (fs.existsSync(destino)) return;
	const parcial = `${destino}.parte`;
	try {
		fs.mkdirSync(pastaDasCopias(), { recursive: true });
		fs.rmSync(parcial, { force: true });
		banco.prepare('VACUUM INTO ?').run(parcial);
		fs.renameSync(parcial, destino);
		for (const velha of copias().slice(COPIAS_DIARIAS)) fs.rmSync(naPastaDeDados('backups-auth', velha), { force: true });
	} catch (e) {
		fs.rmSync(parcial, { force: true });
		console.warn('Auth: não consegui fazer a cópia de hoje do banco:', e instanceof Error ? e.message : e);
	}
}
