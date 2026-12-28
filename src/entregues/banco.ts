import { criarBanco } from '../util/banco';

/**
 * As entregas de todos os produtos: data/entregues.db (src/util/banco.ts). Uma linha por pedido entregue, o que aconteceu com
 * cada pedido e os cartões que mostram a situação dele. Não entra aqui chave Pix, e-mail, documento nem o conteúdo entregue.
 */

/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
const VERSOES: readonly string[] = [
	`CREATE TABLE entregas (
		chave INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		categoria TEXT NOT NULL,
		pedido TEXT NOT NULL,
		compra TEXT,
		origem TEXT NOT NULL CHECK (origem IN ('site', 'manual', 'roleta')),
		produto TEXT NOT NULL,
		quantidade INTEGER,
		valor INTEGER,
		moeda TEXT,
		dados TEXT NOT NULL DEFAULT '{}',
		pessoa TEXT,
		usuario TEXT,
		presenteador TEXT,
		quem TEXT,
		quemNome TEXT,
		criado INTEGER NOT NULL,
		em INTEGER NOT NULL,
		situacao TEXT NOT NULL CHECK (situacao IN ('confirmando', 'entregue', 'desfeita')),
		publicacao TEXT NOT NULL CHECK (publicacao IN ('nao', 'falta', 'publicada', 'falhou', 'apagada')),
		canal TEXT,
		mensagem TEXT,
		marca INTEGER NOT NULL,
		comecou INTEGER,
		vezes INTEGER NOT NULL DEFAULT 0,
		proxima INTEGER NOT NULL DEFAULT 0,
		erro TEXT,
		imagem INTEGER NOT NULL DEFAULT 0,
		refazer INTEGER,
		refeitas INTEGER NOT NULL DEFAULT 0,
		dm TEXT NOT NULL CHECK (dm IN ('nao', 'falta', 'enviada', 'falhou')),
		dmComecou INTEGER,
		dmVezes INTEGER NOT NULL DEFAULT 0,
		dmProxima INTEGER NOT NULL DEFAULT 0,
		dmErro TEXT,
		site TEXT NOT NULL CHECK (site IN ('nao', 'falta', 'feito', 'recusado')),
		siteVezes INTEGER NOT NULL DEFAULT 0,
		siteProxima INTEGER NOT NULL DEFAULT 0,
		siteErro TEXT,
		comprovante TEXT,
		nota TEXT,
		prova TEXT,
		UNIQUE (guild, categoria, pedido)
	) STRICT;
	CREATE INDEX entregas_por_data ON entregas (guild, em);
	CREATE INDEX entregas_de_quem ON entregas (guild, quem, em) WHERE quem IS NOT NULL;
	CREATE INDEX entregas_da_pessoa ON entregas (guild, pessoa, em) WHERE pessoa IS NOT NULL;
	CREATE INDEX entregas_da_compra ON entregas (guild, compra) WHERE compra IS NOT NULL;
	CREATE TABLE passos (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		pedido TEXT NOT NULL,
		em INTEGER NOT NULL,
		texto TEXT NOT NULL,
		por TEXT,
		codigo TEXT,
		UNIQUE (guild, codigo)
	) STRICT;
	CREATE INDEX passos_do_pedido ON passos (guild, pedido, em);
	CREATE TABLE cartoes (
		guild TEXT NOT NULL,
		canal TEXT NOT NULL,
		mensagem TEXT NOT NULL,
		pedido TEXT NOT NULL,
		tipo TEXT NOT NULL,
		dados TEXT NOT NULL,
		em INTEGER NOT NULL,
		mudou INTEGER NOT NULL DEFAULT 0,
		vezes INTEGER NOT NULL DEFAULT 0,
		proxima INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (guild, canal, mensagem)
	) STRICT;
	CREATE INDEX cartoes_do_pedido ON cartoes (guild, pedido);
	CREATE TABLE provas (
		guild TEXT NOT NULL,
		categoria TEXT NOT NULL,
		pedido TEXT NOT NULL,
		arquivo TEXT NOT NULL,
		tamanho INTEGER NOT NULL,
		quem TEXT NOT NULL,
		em INTEGER NOT NULL,
		confirmada INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (guild, categoria, pedido, arquivo)
	) STRICT;`,
];

export const { abrir, fechar, problema, recuperado, todos, um, rodar, transacao, copiarDoDia } = criarBanco({ nome: 'entregues', titulo: 'Central de entregas', versoes: VERSOES });
