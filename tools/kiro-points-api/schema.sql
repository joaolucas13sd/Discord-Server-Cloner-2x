-- Kiro Points: API de vínculos. O Worker cria estas tabelas sozinho na primeira requisição;
-- este arquivo é para quem prefere criar à mão:
--   npx wrangler d1 execute kiro-points --remote --file=./schema.sql

-- Um vínculo por e-mail e um por conta do Discord. O e-mail fica só como hash (HMAC).
CREATE TABLE IF NOT EXISTS vinculos (
	email_hash TEXT PRIMARY KEY,
	discord_id TEXT NOT NULL UNIQUE,
	ereemby_cliente_id TEXT,
	verificacao TEXT NOT NULL,
	email_discord_confere INTEGER,
	criado_em INTEGER NOT NULL,
	atualizado_em INTEGER NOT NULL
);

-- A fila que o bot lê. O e-mail é apagado quando o bot confirma a leitura.
CREATE TABLE IF NOT EXISTS mudancas (
	seq INTEGER PRIMARY KEY AUTOINCREMENT,
	tipo TEXT NOT NULL CHECK (tipo IN ('vinculo', 'desvinculo')),
	email TEXT,
	email_hash TEXT NOT NULL,
	discord_id TEXT,
	ereemby_cliente_id TEXT,
	verificacao TEXT,
	em INTEGER NOT NULL,
	confirmada INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS mudancas_limpeza ON mudancas (confirmada, em);

-- Nonces usados nos últimos 10 minutos (contra requisições repetidas).
CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, em INTEGER NOT NULL);

-- Avaliações recebidas pelo webhook da Ereemby (feedback_create), só o que vai para o Discord.
-- Apagadas depois de 30 dias (menos a última, para o bot saber onde parou).
CREATE TABLE IF NOT EXISTS avaliacoes (
	seq INTEGER PRIMARY KEY AUTOINCREMENT,
	feedback_id TEXT NOT NULL UNIQUE,
	dados TEXT NOT NULL,
	em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS avaliacoes_em ON avaliacoes (em);
