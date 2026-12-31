import { criarBanco } from '../util/banco';
import type { Fila } from './fila';
import { paraCadaFila } from './todas';

/**
 * O banco de cada fila: data/nitro.db, data/decoracoes.db, data/impulsos.db (src/util/banco.ts). São iguais por dentro e separados: um estragado
 * não para as outras filas. Cada pedido é uma linha só, então o mesmo pedido nunca abre dois canais na mesma fila. Não entra aqui
 * e-mail, telefone, documento nem o que foi entregue.
 */

/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
const VERSOES: readonly string[] = [
	`CREATE TABLE pedidos (
		guild TEXT NOT NULL,
		id TEXT NOT NULL,
		sequencia INTEGER NOT NULL,
		situacao TEXT NOT NULL CHECK (situacao IN ('aguardando', 'em_atendimento', 'em_entrega', 'problema', 'entregue', 'cancelado')),
		motivo TEXT,
		pago INTEGER NOT NULL,
		pessoa TEXT,
		sair TEXT,
		cliente TEXT,
		itens TEXT NOT NULL,
		total INTEGER,
		moeda TEXT NOT NULL,
		aprovado INTEGER NOT NULL,
		criado INTEGER NOT NULL,
		mudou INTEGER NOT NULL,
		encerrado INTEGER,
		entregador TEXT,
		canal TEXT,
		mensagem TEXT,
		cartao TEXT,
		acesso TEXT NOT NULL DEFAULT 'falta' CHECK (acesso IN ('falta', 'tem', 'fora')),
		cargos TEXT NOT NULL DEFAULT '[]',
		dizer TEXT,
		arquivado INTEGER NOT NULL DEFAULT 0,
		criacoes INTEGER NOT NULL DEFAULT 0,
		versao INTEGER NOT NULL DEFAULT 1,
		feito INTEGER NOT NULL DEFAULT 0,
		vezes INTEGER NOT NULL DEFAULT 0,
		proxima INTEGER NOT NULL DEFAULT 0,
		erro TEXT,
		guardar INTEGER,
		apagar INTEGER,
		teste INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (guild, id)
	) STRICT;
	CREATE INDEX pedidos_da_fila ON pedidos (guild, situacao, aprovado);
	CREATE UNIQUE INDEX pedidos_do_canal ON pedidos (guild, canal) WHERE canal IS NOT NULL;
	CREATE INDEX pedidos_da_pessoa ON pedidos (guild, pessoa) WHERE pessoa IS NOT NULL;
	CREATE TABLE historico (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		pedido TEXT NOT NULL,
		em INTEGER NOT NULL,
		tipo TEXT NOT NULL,
		por TEXT,
		texto TEXT
	) STRICT;
	CREATE INDEX historico_do_pedido ON historico (guild, pedido, n);
	CREATE TABLE saida (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		pedido TEXT NOT NULL,
		dados TEXT NOT NULL
	) STRICT;
	CREATE INDEX saida_do_servidor ON saida (guild, n);`,
	// Os presentes de terceiros, e o registro na Central de entregas
	`ALTER TABLE pedidos ADD COLUMN presente TEXT;
	ALTER TABLE pedidos ADD COLUMN compra TEXT;
	ALTER TABLE pedidos ADD COLUMN conferir TEXT;
	ALTER TABLE pedidos ADD COLUMN presenteador TEXT;
	ALTER TABLE pedidos ADD COLUMN presenteadorNome TEXT;
	ALTER TABLE pedidos ADD COLUMN presenteado TEXT;
	ALTER TABLE pedidos ADD COLUMN presenteadoNome TEXT;
	ALTER TABLE pedidos ADD COLUMN transferido INTEGER;
	ALTER TABLE pedidos ADD COLUMN transferidoPor TEXT;
	ALTER TABLE pedidos ADD COLUMN registrar INTEGER NOT NULL DEFAULT 0;
	CREATE UNIQUE INDEX pedidos_do_presente ON pedidos (guild, presente) WHERE presente IS NOT NULL;
	CREATE INDEX pedidos_da_compra ON pedidos (guild, compra) WHERE compra IS NOT NULL;`,
	// Os impulsos num servidor do cliente, quem começou a entrega, o que o site sabe dela e a mensagem no canal da equipe
	`ALTER TABLE pedidos ADD COLUMN servidor TEXT;
	ALTER TABLE pedidos ADD COLUMN servidorNaCompra TEXT;
	ALTER TABLE pedidos ADD COLUMN impulsos INTEGER;
	ALTER TABLE pedidos ADD COLUMN iniciador TEXT;
	ALTER TABLE pedidos ADD COLUMN iniciado INTEGER;
	ALTER TABLE pedidos ADD COLUMN mexido INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE pedidos ADD COLUMN noSite TEXT;
	ALTER TABLE pedidos ADD COLUMN noSiteEm INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE pedidos ADD COLUMN quadro TEXT;
	ALTER TABLE pedidos ADD COLUMN quadroCanal TEXT;
	ALTER TABLE pedidos ADD COLUMN quadroCartao TEXT;
	ALTER TABLE pedidos ADD COLUMN quadroFeito TEXT;
	ALTER TABLE pedidos ADD COLUMN quadroVezes INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE pedidos ADD COLUMN quadroProxima INTEGER NOT NULL DEFAULT 0;`,
	// Como achei o cliente de um pedido que o site mandou sem o Discord dele
	'ALTER TABLE pedidos ADD COLUMN achado TEXT;',
];

const bancos = paraCadaFila((f) => criarBanco({ nome: f.id, titulo: f.nome, versoes: VERSOES }));
export const bancoDa = (f: Fila) => bancos[f.id];
