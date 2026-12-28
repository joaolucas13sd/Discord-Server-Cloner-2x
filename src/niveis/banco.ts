import { criarBanco } from '../util/banco';

/**
 * Os níveis de clientes: data/niveis.db (src/util/banco.ts). Uma linha por cliente (os últimos números oficiais), uma por
 * compra avisada, uma por mudança de nível e uma por DM. Não entra aqui e-mail, documento nem o que foi comprado.
 */

/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
const VERSOES: readonly string[] = [
	`CREATE TABLE clientes (
		guild TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		nome TEXT,
		moeda TEXT NOT NULL DEFAULT 'BRL',
		total INTEGER NOT NULL DEFAULT 0,
		compras INTEGER NOT NULL DEFAULT 0,
		maior INTEGER,
		rank INTEGER,
		rankMes INTEGER,
		totalMes INTEGER NOT NULL DEFAULT 0,
		mes TEXT,
		origem TEXT,
		vinculado INTEGER NOT NULL DEFAULT 1,
		nivel TEXT,
		cargo TEXT,
		problema TEXT,
		lido INTEGER,
		conferir INTEGER,
		pressa INTEGER NOT NULL DEFAULT 0,
		vezes INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (guild, pessoa)
	) STRICT;
	CREATE INDEX clientes_por_conferir ON clientes (guild, pressa, conferir) WHERE conferir IS NOT NULL;
	CREATE INDEX clientes_por_total ON clientes (guild, total);
	CREATE TABLE compras (
		guild TEXT NOT NULL,
		id TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		valor INTEGER NOT NULL,
		aprovada INTEGER NOT NULL,
		recebida INTEGER NOT NULL,
		desfeita INTEGER,
		PRIMARY KEY (guild, id)
	) STRICT;
	CREATE INDEX compras_do_cliente ON compras (guild, pessoa);
	CREATE TABLE historico (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		de TEXT,
		para TEXT,
		total INTEGER NOT NULL,
		motivo TEXT NOT NULL CHECK (motivo IN ('primeira', 'subiu', 'desceu', 'desvinculou')),
		em INTEGER NOT NULL
	) STRICT;
	CREATE INDEX historico_do_cliente ON historico (guild, pessoa, n);
	CREATE TABLE avisos (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		nivel TEXT NOT NULL,
		total INTEGER NOT NULL,
		criado INTEGER NOT NULL,
		estado TEXT NOT NULL CHECK (estado IN ('esperando', 'enviado', 'sem_aviso', 'falhou')),
		comecou INTEGER,
		enviado INTEGER,
		vezes INTEGER NOT NULL DEFAULT 0,
		proxima INTEGER NOT NULL DEFAULT 0,
		erro TEXT,
		UNIQUE (guild, pessoa, nivel)
	) STRICT;
	CREATE INDEX avisos_por_estado ON avisos (guild, estado, proxima);`,
];

export const { abrir, fechar, problema, todos, um, rodar, transacao, copiarDoDia } = criarBanco({ nome: 'niveis', titulo: 'Níveis de clientes', versoes: VERSOES });
