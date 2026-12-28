import { criarBanco } from '../util/banco';

/**
 * Os afiliados: data/afiliados.db (src/util/banco.ts). Uma linha por venda, uma por afiliado (os últimos números que o site
 * mandou), uma por conquista e uma por DM. Não entra aqui e-mail, documento, chave Pix nem nada de quem comprou.
 */

/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
const VERSOES: readonly string[] = [
	`CREATE TABLE vendas (
		guild TEXT NOT NULL,
		id TEXT NOT NULL,
		afiliado TEXT NOT NULL,
		valor INTEGER,
		comissao INTEGER NOT NULL,
		moeda TEXT NOT NULL,
		produto TEXT,
		aprovada INTEGER NOT NULL,
		recebida INTEGER NOT NULL,
		estornada INTEGER,
		PRIMARY KEY (guild, id)
	) STRICT;
	CREATE INDEX vendas_por_data ON vendas (guild, aprovada);
	CREATE INDEX vendas_do_afiliado ON vendas (guild, afiliado, aprovada);
	CREATE TABLE perfis (
		guild TEXT NOT NULL,
		afiliado TEXT NOT NULL,
		pessoa TEXT,
		nome TEXT,
		moeda TEXT NOT NULL DEFAULT 'BRL',
		total INTEGER NOT NULL DEFAULT 0,
		vendas INTEGER NOT NULL DEFAULT 0,
		maior INTEGER,
		rank INTEGER,
		rankMes INTEGER,
		totalMes INTEGER NOT NULL DEFAULT 0,
		nivel TEXT,
		lido INTEGER,
		conferir INTEGER,
		vezes INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (guild, afiliado)
	) STRICT;
	CREATE INDEX perfis_da_pessoa ON perfis (guild, pessoa) WHERE pessoa IS NOT NULL;
	CREATE INDEX perfis_por_conferir ON perfis (guild, conferir) WHERE conferir IS NOT NULL;
	CREATE TABLE conquistas (
		guild TEXT NOT NULL,
		afiliado TEXT NOT NULL,
		tipo TEXT NOT NULL CHECK (tipo IN ('recompensa', 'nivel')),
		chave TEXT NOT NULL,
		nome TEXT NOT NULL,
		em INTEGER NOT NULL,
		PRIMARY KEY (guild, afiliado, tipo, chave)
	) STRICT;
	CREATE TABLE avisos (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		chave TEXT NOT NULL,
		tipo TEXT NOT NULL CHECK (tipo IN ('venda', 'conquista')),
		afiliado TEXT NOT NULL,
		venda TEXT,
		dados TEXT,
		criado INTEGER NOT NULL,
		estado TEXT NOT NULL CHECK (estado IN ('esperando', 'enviado', 'sem_aviso', 'falhou')),
		comecou INTEGER,
		enviado INTEGER,
		vezes INTEGER NOT NULL DEFAULT 0,
		proxima INTEGER NOT NULL DEFAULT 0,
		erro TEXT,
		UNIQUE (guild, chave)
	) STRICT;
	CREATE INDEX avisos_por_estado ON avisos (guild, estado, proxima);`,
];

export const { abrir, fechar, problema, todos, um, rodar, transacao, copiarDoDia } = criarBanco({ nome: 'afiliados', titulo: 'Afiliados', versoes: VERSOES });
