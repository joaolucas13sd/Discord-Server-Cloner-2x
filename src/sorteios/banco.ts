import { criarBanco } from '../util/banco';

/**
 * A validação de cada ganhador: data/sorteios.db (src/util/banco.ts). Uma linha por ganhador de cada sorteio, com as imagens
 * enviadas, o que aconteceu e as DMs. Nada sai daqui: é o histórico. O conteúdo do prêmio nunca entra.
 */

/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
const VERSOES: readonly string[] = [
	`CREATE TABLE validacoes (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		sorteio TEXT NOT NULL,
		pessoa TEXT NOT NULL,
		premio TEXT NOT NULL,
		pedido TEXT NOT NULL,
		link TEXT,
		print INTEGER NOT NULL,
		estado TEXT NOT NULL CHECK (estado IN ('aguardando_prova', 'prova_recebida', 'aguardando_aprovacao', 'rejeitada', 'nova_prova', 'aprovada', 'entregue', 'erro_entrega', 'prazo', 'cancelada')),
		ganhou INTEGER NOT NULL,
		confirmou INTEGER,
		prazo INTEGER,
		tentativa INTEGER NOT NULL DEFAULT 0,
		quem TEXT,
		decidiu INTEGER,
		motivo TEXT,
		metodo TEXT CHECK (metodo IN ('dm', 'estoque', 'equipe')),
		comecou INTEGER,
		vezes INTEGER NOT NULL DEFAULT 0,
		proxima INTEGER NOT NULL DEFAULT 0,
		entregue INTEGER,
		erro TEXT,
		canal TEXT,
		mensagem TEXT,
		mudou INTEGER NOT NULL DEFAULT 0,
		cartaoVezes INTEGER NOT NULL DEFAULT 0,
		cartaoProxima INTEGER NOT NULL DEFAULT 0,
		UNIQUE (guild, sorteio, pessoa)
	) STRICT;
	CREATE INDEX validacoes_por_estado ON validacoes (guild, estado, ganhou);
	CREATE INDEX validacoes_da_pessoa ON validacoes (pessoa, estado);
	CREATE TABLE provas (
		arquivo TEXT PRIMARY KEY,
		validacao INTEGER NOT NULL REFERENCES validacoes (id),
		tentativa INTEGER NOT NULL,
		tamanho INTEGER NOT NULL,
		em INTEGER NOT NULL
	) STRICT;
	CREATE INDEX provas_da_validacao ON provas (validacao, em);
	CREATE TABLE passos (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		validacao INTEGER NOT NULL REFERENCES validacoes (id),
		em INTEGER NOT NULL,
		tipo TEXT NOT NULL,
		texto TEXT,
		por TEXT,
		tentativa INTEGER NOT NULL
	) STRICT;
	CREATE INDEX passos_da_validacao ON passos (validacao, n);
	CREATE TABLE avisos (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		validacao INTEGER NOT NULL REFERENCES validacoes (id),
		tipo TEXT NOT NULL,
		texto TEXT,
		estado TEXT NOT NULL DEFAULT 'esperando' CHECK (estado IN ('esperando', 'enviado', 'falhou')),
		comecou INTEGER,
		vezes INTEGER NOT NULL DEFAULT 0,
		proxima INTEGER NOT NULL DEFAULT 0,
		motivo TEXT
	) STRICT;
	CREATE INDEX avisos_da_validacao ON avisos (validacao, n);
	CREATE INDEX avisos_esperando ON avisos (estado, proxima);`,
];

export const { abrir, fechar, problema, todos, um, rodar, transacao, copiarDoDia } = criarBanco({ nome: 'sorteios', titulo: 'Validação de ganhadores', versoes: VERSOES });
