import { criarBanco } from '../util/banco';

/**
 * As compras de Robux: data/robux.db (src/util/banco.ts). Uma linha por compra, uma por conta do Roblox e uma por aviso que o
 * site mandou. Não entra aqui e-mail, telefone nem documento do cliente.
 */

/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
const VERSOES: readonly string[] = [
	`CREATE TABLE compras (
		guild TEXT NOT NULL,
		id TEXT NOT NULL,
		numero TEXT,
		origem TEXT NOT NULL CHECK (origem IN ('site', 'loja')),
		cliente TEXT,
		pessoa TEXT,
		total INTEGER,
		moeda TEXT NOT NULL,
		metodo TEXT,
		via TEXT,
		aprovado INTEGER NOT NULL,
		recebido INTEGER NOT NULL,
		pagamento TEXT NOT NULL DEFAULT 'aprovado' CHECK (pagamento IN ('aprovado', 'reembolsado', 'cancelado')),
		teste INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (guild, id)
	) STRICT;
	CREATE INDEX compras_por_data ON compras (guild, aprovado);
	CREATE INDEX compras_por_numero ON compras (guild, numero) WHERE numero IS NOT NULL;
	CREATE INDEX compras_da_pessoa ON compras (guild, pessoa, aprovado) WHERE pessoa IS NOT NULL;
	CREATE TABLE contas (
		chave INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		compra TEXT NOT NULL,
		n INTEGER NOT NULL,
		marca INTEGER NOT NULL,
		numero TEXT,
		usuario TEXT,
		userId TEXT,
		exibicao TEXT,
		oficial TEXT,
		conferida TEXT NOT NULL DEFAULT 'falta' CHECK (conferida IN ('falta', 'certa', 'nao_existe')),
		avatar TEXT,
		rosto TEXT,
		robux INTEGER,
		valor INTEGER,
		produto TEXT,
		entrega TEXT NOT NULL DEFAULT 'aguardando' CHECK (entrega IN ('aguardando', 'em_entrega', 'entregue', 'cancelada')),
		entregue INTEGER,
		sequencia INTEGER NOT NULL DEFAULT 0,
		aviso TEXT NOT NULL CHECK (aviso IN ('esperando', 'enviado', 'sem_aviso', 'falhou')),
		canal TEXT,
		mensagem TEXT,
		comecou INTEGER,
		enviado INTEGER,
		vezes INTEGER NOT NULL DEFAULT 0,
		proxima INTEGER NOT NULL DEFAULT 0,
		erro TEXT,
		imagem TEXT CHECK (imagem IN ('avatar', 'rosto')),
		mudou INTEGER NOT NULL DEFAULT 0,
		refazer INTEGER,
		refeitas INTEGER NOT NULL DEFAULT 0,
		FOREIGN KEY (guild, compra) REFERENCES compras (guild, id) ON UPDATE CASCADE ON DELETE CASCADE
	) STRICT;
	CREATE INDEX contas_da_compra ON contas (guild, compra, n);
	CREATE INDEX contas_por_numero ON contas (guild, numero) WHERE numero IS NOT NULL;
	CREATE INDEX contas_por_usuario ON contas (guild, usuario COLLATE NOCASE);
	CREATE INDEX contas_por_user_id ON contas (guild, userId) WHERE userId IS NOT NULL;
	CREATE INDEX contas_por_aviso ON contas (guild, aviso, proxima);
	CREATE INDEX contas_por_refazer ON contas (guild, refazer) WHERE refazer IS NOT NULL;
	CREATE TABLE eventos (
		guild TEXT NOT NULL,
		id TEXT NOT NULL,
		tipo TEXT NOT NULL,
		compra TEXT,
		em INTEGER NOT NULL,
		resultado TEXT NOT NULL CHECK (resultado IN ('registrada', 'completou', 'atualizou', 'repetida', 'recusada')),
		motivo TEXT,
		PRIMARY KEY (guild, id)
	) STRICT;
	CREATE INDEX eventos_por_data ON eventos (guild, em);`,
	// Tudo vem dos Pedidos do site, um pedido por conta: cada conta tem o pagamento dela, e a compra sabe quantas são. Um aviso de
	// teste não é mais guardado, nem um que eu recuse
	`DELETE FROM compras WHERE teste = 1;
	DELETE FROM eventos WHERE resultado = 'recusada' OR compra IS NULL;
	ALTER TABLE contas ADD COLUMN pagamento TEXT NOT NULL DEFAULT 'aprovado' CHECK (pagamento IN ('aprovado', 'reembolsado', 'cancelado'));
	ALTER TABLE compras ADD COLUMN quantas INTEGER NOT NULL DEFAULT 1;
	UPDATE contas SET pagamento = (SELECT pagamento FROM compras WHERE compras.guild = contas.guild AND compras.id = contas.compra);
	UPDATE compras SET quantas = (SELECT COUNT(*) FROM contas WHERE contas.guild = compras.guild AND contas.compra = compras.id);
	ALTER TABLE compras DROP COLUMN pagamento;
	ALTER TABLE compras DROP COLUMN origem;
	ALTER TABLE compras DROP COLUMN teste;
	ALTER TABLE eventos DROP COLUMN motivo;`,
];

export const { abrir, fechar, problema, recuperado, todos, um, rodar, transacao, copiarDoDia } = criarBanco({ nome: 'robux', titulo: 'Compras de Robux', versoes: VERSOES });
/** Só para os testes. */
export const _VERSOES = VERSOES;
