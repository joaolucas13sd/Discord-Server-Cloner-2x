import { criarBanco } from '../util/banco';

/**
 * O registro central das mensagens que ficam nos canais: data/permanentes.db (src/util/banco.ts). Uma linha por mensagem
 * que o bot mantém (um painel, um anúncio, um post), com tudo o que precisa para publicar de novo, e uma linha por vez
 * que uma delas voltou.
 *
 * Só entra o que um módulo declarou (src/registro/registro.ts) ou o que a equipe pediu para guardar. Registros (logs),
 * pedidos, entregas, saques, tickets e mensagens privadas nunca passam por aqui.
 */

/** Cada versão do banco, na ordem. Nunca mude uma que já foi para produção: acrescente outra no fim. */
const VERSOES: readonly string[] = [
	`CREATE TABLE mensagens (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		modulo TEXT NOT NULL,
		chave TEXT NOT NULL,
		nome TEXT NOT NULL,
		tipo TEXT NOT NULL CHECK (tipo IN ('painel', 'anuncio')),
		livre INTEGER NOT NULL DEFAULT 0,
		original TEXT NOT NULL,
		mensagem TEXT NOT NULL,
		canal TEXT NOT NULL,
		canalNome TEXT,
		categoria TEXT,
		canalSalvo TEXT,
		conteudo TEXT,
		arquivos TEXT NOT NULL DEFAULT '[]',
		componentes INTEGER NOT NULL DEFAULT 0,
		criada INTEGER NOT NULL,
		copiada INTEGER,
		mudou INTEGER NOT NULL DEFAULT 0,
		situacao TEXT NOT NULL DEFAULT 'no_ar' CHECK (situacao IN ('no_ar', 'apagada', 'perdida')),
		desde INTEGER NOT NULL,
		mandando INTEGER,
		erro TEXT,
		vezes INTEGER NOT NULL DEFAULT 0,
		UNIQUE (guild, modulo, chave)
	) STRICT;
	CREATE INDEX mensagens_por_id ON mensagens (mensagem);
	CREATE TABLE voltas (
		n INTEGER PRIMARY KEY AUTOINCREMENT,
		guild TEXT NOT NULL,
		modulo TEXT NOT NULL,
		chave TEXT NOT NULL,
		nome TEXT NOT NULL,
		canal TEXT NOT NULL,
		antiga TEXT NOT NULL,
		nova TEXT,
		em INTEGER NOT NULL,
		por TEXT,
		motivo TEXT
	) STRICT;
	CREATE INDEX voltas_por_data ON voltas (guild, em);
	CREATE TABLE marcas (guild TEXT NOT NULL, nome TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (guild, nome)) STRICT;`,
];

export const banco = criarBanco({ nome: 'permanentes', titulo: 'Mensagens permanentes', versoes: VERSOES });

/**
 * no_ar: está no canal. apagada: alguém apagou, e o canal continua lá. perdida: foi embora com o canal. O que sai pelo
 * próprio bot (o painel foi excluído, um envio novo tomou o lugar) sai também daqui.
 */
export type Situacao = 'no_ar' | 'apagada' | 'perdida';
export type TipoDaMensagem = 'painel' | 'anuncio';

/** Um arquivo que vai junto com a mensagem. */
export interface ArquivoGuardado {
	/** O nome na pasta data/permanentes/ (o próprio conteúdo dele). null = não deu para guardar. */
	guardado: string | null;
	/** Com que nome ele aparece na mensagem (o do attachment://). */
	nome: string;
	tipo: string;
	tamanho: number;
}

export interface Linha {
	id: number;
	guild: string;
	modulo: string;
	chave: string;
	nome: string;
	tipo: TipoDaMensagem;
	/** Vale por si: ela volta igual, mesmo que nenhum módulo fale mais dela. As outras só existem enquanto o módulo as mantém. */
	livre: 0 | 1;
	/** O primeiro ID que ela teve no Discord. */
	original: string;
	/** O ID de agora. */
	mensagem: string;
	canal: string;
	canalNome: string | null;
	categoria: string | null;
	/** O canal e a categoria dele como eram (lista de CanalSalvo, src/backup/dados.ts), para criar de novo se o backup não tiver. */
	canalSalvo: string | null;
	/** A mensagem inteira, pronta para mandar de novo. null = ainda não copiei. */
	conteudo: string | null;
	arquivos: string;
	/** Quantos botões e menus respondem a quem toca. */
	componentes: number;
	criada: number;
	copiada: number | null;
	mudou: 0 | 1;
	situacao: Situacao;
	/** Desde quando está nessa situação. */
	desde: number;
	/** Comecei a mandar de novo e ainda não anotei que deu certo. */
	mandando: number | null;
	erro: string | null;
	/** Quantas vezes ela já voltou. */
	vezes: number;
}

export interface Volta {
	n: number;
	guild: string;
	modulo: string;
	chave: string;
	nome: string;
	canal: string;
	antiga: string;
	nova: string | null;
	em: number;
	por: string | null;
	motivo: string | null;
}

export const abrir = () => banco.abrir();
export const fechar = () => banco.fechar();
export const problema = () => banco.problema();

// Sem o banco (disco cheio, arquivo que não abre), o resto do bot e os painéis dos módulos continuam funcionando
const aberto = () => !banco.problema();
const todas = (sql: string, ...v: (string | number | null)[]): Linha[] => (aberto() ? banco.todos<Linha>(sql, ...v) : []);
const uma = (sql: string, ...v: (string | number | null)[]): Linha | null => (aberto() ? banco.um<Linha>(sql, ...v) : null);

export const linhasDe = (guildId: string): Linha[] => todas('SELECT * FROM mensagens WHERE guild = ? ORDER BY criada, id', guildId);
export const linhaPorId = (guildId: string, id: number): Linha | null => uma('SELECT * FROM mensagens WHERE guild = ? AND id = ?', guildId, id);
export const linhaDaMensagem = (mensagemId: string, guildId?: string): Linha | null =>
	guildId ? uma('SELECT * FROM mensagens WHERE mensagem = ? AND guild = ?', mensagemId, guildId) : uma('SELECT * FROM mensagens WHERE mensagem = ? ORDER BY conteudo IS NULL, id', mensagemId);
/** A linha desta mensagem: pela própria mensagem, ou pela chave que o módulo usa. */
export const acharLinha = (guildId: string, modulo: string, chave: string, mensagemId: string | null): Linha | null =>
	(mensagemId ? uma('SELECT * FROM mensagens WHERE guild = ? AND modulo = ? AND mensagem = ?', guildId, modulo, mensagemId) : null) ?? uma('SELECT * FROM mensagens WHERE guild = ? AND modulo = ? AND chave = ?', guildId, modulo, chave);

type Nova = Pick<Linha, 'guild' | 'modulo' | 'chave' | 'nome' | 'tipo' | 'mensagem' | 'canal' | 'criada'> & Partial<Linha>;
const COLUNAS = ['guild', 'modulo', 'chave', 'nome', 'tipo', 'livre', 'original', 'mensagem', 'canal', 'canalNome', 'categoria', 'canalSalvo', 'conteudo', 'arquivos', 'componentes', 'criada', 'copiada', 'mudou', 'situacao', 'desde', 'mandando', 'erro', 'vezes'] as const;
export function criarLinha(nova: Nova): Linha | null {
	if (!aberto()) return null;
	const l: Omit<Linha, 'id'> = { livre: 0, original: nova.mensagem, canalNome: null, categoria: null, canalSalvo: null, conteudo: null, arquivos: '[]', componentes: 0, copiada: null, mudou: 0, situacao: 'no_ar', desde: Date.now(), mandando: null, erro: null, vezes: 0, ...nova };
	banco.rodar(`INSERT INTO mensagens (${COLUNAS.join(', ')}) VALUES (${COLUNAS.map(() => '?').join(', ')}) ON CONFLICT DO NOTHING`, ...COLUNAS.map((c) => l[c]));
	return acharLinha(l.guild, l.modulo, l.chave, null);
}
export function mudarLinha(id: number, mudancas: Partial<Omit<Linha, 'id'>>): void {
	const campos = COLUNAS.filter((c) => mudancas[c] !== undefined);
	if (!campos.length || !aberto()) return;
	banco.rodar(`UPDATE mensagens SET ${campos.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...campos.map((c) => mudancas[c] ?? null), id);
}
export const mudarSituacao = (l: Pick<Linha, 'id' | 'situacao'>, situacao: Situacao): void => void (l.situacao !== situacao && mudarLinha(l.id, { situacao, desde: Date.now() }));
export const apagarLinha = (id: number): void => void (aberto() && banco.rodar('DELETE FROM mensagens WHERE id = ?', id));

export const anotarVolta = (v: Omit<Volta, 'n'>): void =>
	void (aberto() && banco.rodar('INSERT INTO voltas (guild, modulo, chave, nome, canal, antiga, nova, em, por, motivo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', v.guild, v.modulo, v.chave, v.nome, v.canal, v.antiga, v.nova, v.em, v.por, v.motivo));
/** As últimas vezes que uma mensagem voltou (ou não conseguiu voltar). */
export const voltasDe = (guildId: string, limite = 100): Volta[] => (aberto() ? banco.todos<Volta>('SELECT * FROM voltas WHERE guild = ? ORDER BY n DESC LIMIT ?', guildId, limite) : []);

/** Todos os arquivos que alguma mensagem ainda usa. */
export const arquivosEmUso = (): Set<string> => new Set((aberto() ? banco.todos<{ arquivos: string }>("SELECT arquivos FROM mensagens WHERE arquivos <> '[]'") : []).flatMap((l) => (JSON.parse(l.arquivos) as ArquivoGuardado[]).flatMap((a) => a.guardado ?? [])));

const GUARDAR_APAGADAS = 180 * 24 * 60 * 60_000;
const GUARDAR_VOLTAS = 365 * 24 * 60 * 60_000;
/** O que saiu faz tempo não ocupa espaço para sempre. */
export function limparAntigas(agora = Date.now()): void {
	if (!aberto()) return;
	banco.rodar("DELETE FROM mensagens WHERE situacao <> 'no_ar' AND desde < ?", agora - GUARDAR_APAGADAS);
	banco.rodar('DELETE FROM voltas WHERE em < ?', agora - GUARDAR_VOLTAS);
}

export const temMarca = (guildId: string, nome: string): boolean => aberto() && !!banco.um('SELECT 1 AS x FROM marcas WHERE guild = ? AND nome = ?', guildId, nome);
export const marcar = (guildId: string, nome: string): void => void (aberto() && banco.rodar('INSERT INTO marcas (guild, nome, em) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET em = excluded.em', guildId, nome, Date.now()));
export const marcadaEm = (guildId: string, nome: string): number => (aberto() ? (banco.um<{ em: number }>('SELECT em FROM marcas WHERE guild = ? AND nome = ?', guildId, nome)?.em ?? 0) : 0);
