import { criarBanco } from '../util/banco';

/**
 * O banco do Auth: data/auth.db (src/util/banco.ts). Fica fora do dados.json porque cresce com o servidor. Nenhum token,
 * senha, e-mail ou IP entra aqui.
 */

export type { Valor } from '../util/banco';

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

export const {
	abrir: abrirBanco,
	fechar: fecharBanco,
	problema: problemaDoBanco,
	recuperado: bancoRecuperado,
	versaoDoSqlite: versaoDoBanco,
	todos,
	um,
	rodar,
	transacao,
	copiarDoDia,
} = criarBanco({ nome: 'auth', titulo: 'Auth', versoes: VERSOES });
