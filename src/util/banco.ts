import fs from 'node:fs';
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { naPastaDeDados } from '../armazenamento';

/**
 * Um banco SQLite (já vem no Node, sem instalar nada) em data/<nome>.db, para o que cresce com o servidor: tem índices,
 * não aceita registro repetido, e cada mudança vale inteira ou não vale.
 *
 * Todo dia sai uma cópia em data/backups-<nome>/. Se o arquivo estragar, volto para a cópia mais nova que abrir.
 */

export type Valor = string | number | null;

const COPIAS_DIARIAS = 14;

interface Opcoes {
	/** O nome do arquivo e da pasta das cópias: "auth". */
	nome: string;
	/** Como aparece no console: "Auth". */
	titulo: string;
	/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
	versoes: readonly string[];
}

export function criarBanco({ nome, titulo, versoes }: Opcoes) {
	const arquivo = () => naPastaDeDados(`${nome}.db`);
	const daCopia = (...partes: string[]) => naPastaDeDados(`backups-${nome}`, ...partes);
	const NOME_DA_COPIA = new RegExp(`^${nome}-\\d{4}-\\d{2}-\\d{2}\\.db$`);

	let banco: DatabaseSync | null = null;
	let motivo: string | null = null;
	let recuperado: { em: number; de: string | null } | null = null;
	const prontos = new Map<string, StatementSync>();

	/** Por que o banco não abriu (null = aberto). Sem ele, só o módulo dele para: o resto do bot não depende dele. */
	const problema = (): string | null => (banco ? null : motivo ?? 'o banco ainda não foi aberto');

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
			if (versao > versoes.length) throw new Error('o banco é de uma versão mais nova do bot');
			for (let v = versao; v < versoes.length; v++) b.exec(`BEGIN IMMEDIATE; ${versoes[v]}; PRAGMA user_version = ${v + 1}; COMMIT`);
			return b;
		} catch (e) {
			b.close();
			throw e;
		}
	}

	const copias = () => (fs.existsSync(daCopia()) ? fs.readdirSync(daCopia()).filter((n) => NOME_DA_COPIA.test(n)).sort().reverse() : []);

	/** O arquivo não abre: guardo ele ao lado e tento as cópias, da mais nova para a mais velha. Sem nenhuma, um banco novo. */
	function recuperar(): DatabaseSync {
		fs.renameSync(arquivo(), `${arquivo()}.corrompido-${Date.now()}`);
		fs.rmSync(`${arquivo()}-journal`, { force: true });
		for (const copia of copias()) {
			try {
				fs.copyFileSync(daCopia(copia), arquivo());
				const b = conectar(arquivo());
				recuperado = { em: Date.now(), de: copia };
				return b;
			} catch {
				fs.rmSync(arquivo(), { force: true });
			}
		}
		const b = conectar(arquivo());
		recuperado = { em: Date.now(), de: null };
		return b;
	}

	/** Abre o banco (de novo, se já estava aberto). Devolve se deu certo; o motivo fica em `problema`. */
	function abrir(): boolean {
		fechar();
		try {
			fs.mkdirSync(naPastaDeDados(), { recursive: true });
			try {
				banco = conectar(arquivo());
			} catch (e) {
				// Só um arquivo estragado troca de lugar: disco cheio, sem permissão ou versão mais nova não são culpa dele
				const codigo = (e as { errcode?: number }).errcode;
				if (!fs.existsSync(arquivo()) || !(codigo === 11 || codigo === 26 || /estragado/.test((e as Error).message))) throw e;
				banco = recuperar();
				console.warn(`⚠️ ${titulo}: o banco estragou. ${recuperado?.de ? `Voltei para a cópia ${recuperado.de}` : 'Não havia cópia, e comecei um novo'}; o arquivo antigo ficou em data/.`);
			}
			motivo = null;
			copiarDoDia();
			return true;
		} catch (e) {
			motivo = e instanceof Error ? e.message : String(e);
			return false;
		}
	}

	function fechar() {
		prontos.clear();
		banco?.close();
		banco = null;
	}

	const aberto = (): DatabaseSync => {
		if (!banco) throw new Error(`o banco (${titulo}) está fechado: ${problema()}`);
		return banco;
	};
	function preparar(sql: string): StatementSync {
		const b = aberto();
		let s = prontos.get(sql);
		if (!s) prontos.set(sql, (s = b.prepare(sql)));
		return s;
	}

	const todos = <T>(sql: string, ...v: Valor[]): T[] => preparar(sql).all(...v) as T[];
	const um = <T>(sql: string, ...v: Valor[]): T | null => (preparar(sql).get(...v) as T | undefined) ?? null;

	let dentro = false;
	/** Vale tudo, ou nada: um erro no meio desfaz o que veio antes. Não espere nada (await) lá dentro. */
	function transacao<T>(fazer: () => T): T {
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

	/** A cópia de hoje, se ainda não saiu. Uma falha aqui (disco cheio) não para o módulo. */
	function copiarDoDia(): void {
		if (!banco) return;
		const destino = daCopia(`${nome}-${new Date().toISOString().slice(0, 10)}.db`);
		if (fs.existsSync(destino)) return;
		const parcial = `${destino}.parte`;
		try {
			fs.mkdirSync(daCopia(), { recursive: true });
			fs.rmSync(parcial, { force: true });
			banco.prepare('VACUUM INTO ?').run(parcial);
			fs.renameSync(parcial, destino);
			for (const velha of copias().slice(COPIAS_DIARIAS)) fs.rmSync(daCopia(velha), { force: true });
		} catch (e) {
			fs.rmSync(parcial, { force: true });
			console.warn(`${titulo}: não consegui fazer a cópia de hoje do banco:`, e instanceof Error ? e.message : e);
		}
	}

	return {
		abrir,
		fechar,
		problema,
		/** O arquivo estragou e voltei para uma cópia (`de`), ou comecei de novo (null). O antigo fica guardado ao lado. */
		recuperado: () => recuperado,
		todos,
		um,
		/** Quantas linhas mudaram. */
		rodar: (sql: string, ...v: Valor[]): number => Number(preparar(sql).run(...v).changes),
		transacao,
		copiarDoDia,
		versaoDoSqlite: (): string => um<{ v: string }>('SELECT sqlite_version() AS v')?.v ?? '?',
	};
}
