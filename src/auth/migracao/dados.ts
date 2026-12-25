import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../../armazenamento';
import { rodar, todos, transacao, um, type Valor } from '../banco';

/**
 * O que a migração de emergência guarda. A contingência de cada servidor (qual é o reserva, quem comanda, o texto do
 * aviso) fica com as outras configurações dele. As autorizações, cada migração, a fila dela e as quedas ficam no banco.
 */

export const MODULO_RESERVA = 'auth_reserva';
/** Segundos entre uma DM e a próxima: o Discord bloqueia quem abre muitas conversas de uma vez. */
export const RITMOS: readonly number[] = [5, 10, 20, 30, 60];
/** Horas sem o servidor até eu começar sozinho (null = nunca sem a equipe). */
export const ESPERAS: readonly (number | null)[] = [null, 1, 3, 6, 12, 24, 48];
export const MAX_RESPONSAVEIS = 10;

export interface TextoDoAviso {
	titulo: string;
	texto: string;
	atendimento: string;
}
export interface ConfigDaReserva {
	/** O servidor de contingência (null = ainda não escolhido). */
	servidorId: string | null;
	/** Para qual canal de lá o convite leva (null = eu escolho). */
	canalId: string | null;
	/** As pessoas verificadas podem autorizar. */
	pedir: boolean;
	/** O que a equipe acrescenta na explicação da autorização. */
	nota: string;
	aviso: TextoDoAviso;
	/** Quem comanda a migração pelo servidor reserva, além do dono do principal e do dono do bot. */
	responsaveis: string[];
	ritmo: number;
	sozinho: number | null;
	/** Durante uma migração, a página de contingência do site fica aberta. */
	pagina: boolean;
	/**
	 * Como o principal era da última vez que o vi: depois da queda, não tenho mais a quem perguntar. `desde`: quando vi
	 * este dono pela primeira vez (0 = desde o começo); `antes`: o dono anterior.
	 */
	visto: { nome: string; donoId: string; desde: number; antes: string | null } | null;
	/** A última conferência da estrutura do reserva. `restrito`: o Discord aceitou um convite que só uma pessoa usa. */
	conferido: { em: number; graves: number; avisos: number; restrito: boolean } | null;
	/** Quando li a lista de banidos do principal inteira pela última vez. */
	banidosEm: number | null;
}
export const avisoPadrao = (): TextoDoAviso => ({
	titulo: '{servidor}: estamos em outro endereço',
	texto: 'Olá, {pessoa}! A loja continua funcionando no servidor reserva, e este é o seu convite para ele.',
	atendimento: 'abra um ticket no canal de atendimento do servidor reserva. As suas compras e a sua conta no site continuam iguais',
});
const padrao = (): ConfigDaReserva => ({
	servidorId: null,
	canalId: null,
	pedir: false,
	nota: '',
	aviso: avisoPadrao(),
	responsaveis: [],
	ritmo: 10,
	sozinho: null,
	pagina: true,
	visto: null,
	conferido: null,
	banidosEm: null,
});
export const lerReserva = (guildId: string): ConfigDaReserva => lerModulo(guildId, MODULO_RESERVA, padrao);
export const mudarReserva = (guildId: string, f: (c: ConfigDaReserva) => void): ConfigDaReserva => mudarModulo(guildId, MODULO_RESERVA, padrao, f);
/** Sem copiar. */
const ver = (guildId: string) => verModulo<ConfigDaReserva>(guildId, MODULO_RESERVA);
/** Os servidores que têm um reserva escolhido. */
export const principais = (): string[] => servidoresComModulo(MODULO_RESERVA).filter((id) => !!ver(id)?.servidorId);
/** Os que já não têm reserva, mas têm clientes que autorizaram e um dono anotado: a troca de dono também conta neles. */
export const semReserva = (): string[] => servidoresComModulo(MODULO_RESERVA).filter((id) => ver(id)?.visto && !ver(id)?.servidorId);
/** De quem este servidor é o reserva. */
export const principaisDe = (reservaId: string): string[] => principais().filter((id) => ver(id)?.servidorId === reservaId);
export const estaPedindo = (guildId: string): boolean => ver(guildId)?.pedir === true;

const DIA = 24 * 60 * 60_000;
/** A conta `c` foi banida do servidor principal, e isso vale: sem convite, nem pela fila, nem pedindo. */
export const SEM_CONVITE = "EXISTS (SELECT 1 FROM banidos b WHERE b.guild = c.guild AND b.pessoa = c.pessoa AND b.como IN ('banida', 'mantida'))";
const LIGADA = "c.situacao != 'desvinculada'";
/** Quem pode receber o convite, se autorizar. */
const PODE = `${LIGADA} AND NOT ${SEM_CONVITE}`;

// ---------- As autorizações ----------

/** Muda quando o texto da autorização muda de sentido: cada resposta guarda qual a pessoa leu. */
export const VERSAO_DO_TEXTO = 1;
export type Resposta = 'aceita' | 'recusada' | 'revogada';
export interface Autorizacao {
	guild: string;
	pessoa: string;
	resposta: Resposta;
	em: number;
	/** Quando aceitou da última vez (null = nunca). */
	aceita_em: number | null;
	versao: number;
	origem: 'discord' | 'pagina';
	/** Quem revogou, quando não foi a própria pessoa. */
	por: string | null;
}
export const autorizacaoDe = (guildId: string, pessoa: string): Autorizacao | null => um<Autorizacao>('SELECT * FROM autorizacoes WHERE guild = ? AND pessoa = ?', guildId, pessoa);

/** Guarda a resposta. Quem já tinha autorizado e agora diz que não está revogando. */
export function guardarResposta(guildId: string, pessoa: string, sim: boolean, { origem = 'discord', por = null }: { origem?: Autorizacao['origem']; por?: string | null } = {}, agora = Date.now()): Resposta {
	return transacao(() => {
		const antes = autorizacaoDe(guildId, pessoa);
		const resposta: Resposta = sim ? 'aceita' : antes?.aceita_em ? 'revogada' : 'recusada';
		rodar(
			`INSERT INTO autorizacoes (guild, pessoa, resposta, em, aceita_em, versao, origem, por) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
			ON CONFLICT (guild, pessoa) DO UPDATE SET resposta = ?3, em = ?4, aceita_em = ?5, versao = ?6, origem = ?7, por = ?8`,
			guildId,
			pessoa,
			resposta,
			agora,
			sim ? agora : (antes?.aceita_em ?? null),
			VERSAO_DO_TEXTO,
			origem,
			por,
		);
		return resposta;
	});
}

/** Uma autorização só vale com as três coisas: a pessoa aceitou, a conta dela continua vinculada, e ela não foi banida do principal. */
export const estaAutorizada = (guildId: string, pessoa: string): boolean =>
	!!um(`SELECT 1 AS sim FROM autorizacoes a JOIN contas c USING (guild, pessoa) WHERE a.guild = ? AND a.pessoa = ? AND a.resposta = 'aceita' AND ${PODE}`, guildId, pessoa);
export const autorizadas = (guildId: string): string[] =>
	todos<{ pessoa: string }>(`SELECT a.pessoa FROM autorizacoes a JOIN contas c USING (guild, pessoa) WHERE a.guild = ? AND a.resposta = 'aceita' AND ${PODE} ORDER BY a.aceita_em, a.pessoa`, guildId).map((x) => x.pessoa);

export interface Autorizacoes {
	/** Contas vinculadas ao servidor: só elas podem autorizar. Sem quem foi banido. */
	elegiveis: number;
	aceita: number;
	recusada: number;
	revogada: number;
	semResposta: number;
	/** Quem autorizou e foi banido do principal, recebendo o convite ou não. */
	banida: number;
}
export function contarAutorizacoes(guildId: string): Autorizacoes {
	const r = { elegiveis: 0, aceita: 0, recusada: 0, revogada: 0, semResposta: 0, banida: 0 };
	for (const x of todos<{ resposta: Resposta | null; n: number }>(`SELECT a.resposta, COUNT(*) AS n FROM contas c LEFT JOIN autorizacoes a USING (guild, pessoa) WHERE c.guild = ? AND ${PODE} GROUP BY a.resposta`, guildId)) {
		r.elegiveis += x.n;
		r[x.resposta ?? 'semResposta'] = x.n;
	}
	r.banida = um<{ n: number }>(`SELECT COUNT(*) AS n ${BANIDAS}`, guildId)!.n;
	return r;
}

/** Quem autorizou e foi banido do servidor principal. */
const BANIDAS = `FROM banidos b JOIN autorizacoes a USING (guild, pessoa) JOIN contas c USING (guild, pessoa) WHERE b.guild = ? AND a.resposta = 'aceita' AND ${LIGADA}`;
export type FiltroDeAutorizacao = Resposta | 'semResposta' | 'banida';
export interface PessoaNaLista {
	pessoa: string;
	nome: string | null;
	apelido: string | null;
	em: number | null;
	/** Só na lista das banidas. */
	como?: ComoFoiBanida;
}
interface Pagina<T> {
	itens: T[];
	total: number;
	pagina: number;
	paginas: number;
}
function emPaginas<T>(colunas: string, resto: string, v: Valor[], ordem: string, pagina: number, porPagina: number): Pagina<T> {
	const total = um<{ n: number }>(`SELECT COUNT(*) AS n ${resto}`, ...v)!.n;
	const paginas = Math.max(1, Math.ceil(total / porPagina));
	const p = Math.min(Math.max(pagina, 0), paginas - 1);
	return { itens: todos<T>(`SELECT ${colunas} ${resto} ORDER BY ${ordem} LIMIT ? OFFSET ?`, ...v, porPagina, p * porPagina), total, pagina: p, paginas };
}
export const listarAutorizacoes = (guildId: string, filtro: FiltroDeAutorizacao, pagina = 0, porPagina = 10): Pagina<PessoaNaLista> =>
	filtro === 'semResposta'
		? emPaginas('c.pessoa, c.nome, c.apelido, NULL AS em', `FROM contas c LEFT JOIN autorizacoes a USING (guild, pessoa) WHERE c.guild = ? AND ${PODE} AND a.pessoa IS NULL`, [guildId], 'c.ultima DESC, c.pessoa', pagina, porPagina)
		: filtro === 'banida'
			? emPaginas('c.pessoa, c.nome, c.apelido, b.em, b.como', BANIDAS, [guildId], 'b.em DESC, b.pessoa', pagina, porPagina)
			: emPaginas('c.pessoa, c.nome, c.apelido, a.em', `FROM autorizacoes a JOIN contas c USING (guild, pessoa) WHERE a.guild = ? AND a.resposta = ? AND ${PODE}`, [guildId, filtro], 'a.em DESC, a.pessoa', pagina, porPagina);

// ---------- Quem foi banido do servidor principal ----------

/**
 * Sem convite: 'banida' e 'mantida' (a equipe decidiu). Com convite: 'em_massa' (muita gente banida de uma vez) e
 * 'liberada' (a equipe decidiu). Guardo só o ID, e só de quem tem conta. `em`: quando vi (null = já estava banida quando
 * comecei a acompanhar).
 */
export type ComoFoiBanida = 'banida' | 'mantida' | 'em_massa' | 'liberada';
export const estaBanida = (guildId: string, pessoa: string): boolean => !!um("SELECT 1 AS sim FROM banidos WHERE guild = ? AND pessoa = ? AND como IN ('banida', 'mantida')", guildId, pessoa);
export const anotarBanida = (guildId: string, pessoa: string, como: ComoFoiBanida, em: number | null): boolean =>
	rodar('INSERT INTO banidos (guild, pessoa, como, em) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM contas WHERE guild = ?1 AND pessoa = ?2) ON CONFLICT DO NOTHING', guildId, pessoa, como, em) > 0;
export const esquecerBanida = (guildId: string, pessoa: string): boolean => rodar('DELETE FROM banidos WHERE guild = ? AND pessoa = ?', guildId, pessoa) > 0;
export const esquecerBanidas = (guildId: string) => rodar('DELETE FROM banidos WHERE guild = ?', guildId);
/** Deixa como na lista do Discord. Quem foi banido depois de `inicio`, enquanto eu lia, fica. */
export const acertarBanidas = (guildId: string, banidos: ReadonlySet<string>, em: number | null, inicio: number): { novas: string[]; livres: string[] } =>
	transacao(() => {
		const antes = new Map(todos<{ pessoa: string; em: number | null }>('SELECT pessoa, em FROM banidos WHERE guild = ?', guildId).map((x) => [x.pessoa, x.em ?? 0]));
		return {
			novas: [...banidos].filter((id) => !antes.has(id) && anotarBanida(guildId, id, 'banida', em)),
			livres: [...antes].filter(([id, desde]) => !banidos.has(id) && desde < inicio && esquecerBanida(guildId, id)).map(([id]) => id),
		};
	});
/** Das que autorizaram, quantas foram banidas desde então sem a equipe ter decidido, e quantas dessas já vi como em massa. */
export const banidasDesde = (guildId: string, desde: number): { n: number; avisadas: number } =>
	um<{ n: number; avisadas: number }>(`SELECT COUNT(*) AS n, COALESCE(SUM(b.como = 'em_massa'), 0) AS avisadas ${BANIDAS} AND b.em >= ? AND b.como IN ('banida', 'em_massa')`, guildId, desde)!;
/** Troca de situação e devolve quem trocou. */
export const passarBanidas = (guildId: string, de: readonly ComoFoiBanida[], para: ComoFoiBanida, desde = 0): string[] =>
	todos<{ pessoa: string }>(`UPDATE banidos SET como = ? WHERE guild = ? AND como IN (${de.map(() => '?').join(', ')}) AND COALESCE(em, 0) >= ? RETURNING pessoa`, para, guildId, ...de, desde).map((x) => x.pessoa);
/** Das que autorizaram: quantas não recebem, quantas recebem mesmo assim e, destas, quantas a equipe ainda não decidiu. */
export const contarBanidas = (guildId: string): { sem: number; com: number; emMassa: number } =>
	um<{ sem: number; com: number; emMassa: number }>(
		`SELECT COALESCE(SUM(b.como IN ('banida', 'mantida')), 0) AS sem, COALESCE(SUM(b.como IN ('em_massa', 'liberada')), 0) AS com, COALESCE(SUM(b.como = 'em_massa'), 0) AS emMassa ${BANIDAS}`,
		guildId,
	)!;

// ---------- As migrações ----------

/** 'certo' = todo mundo entra; 'falhas' = um pouco de cada problema. */
export type Cenario = 'certo' | 'falhas';
export interface Migracao {
	id: number;
	/** O servidor principal. */
	guild: string;
	reserva: string;
	/** Só nas simulações (null = de verdade). */
	cenario: Cenario | null;
	situacao: 'andando' | 'pausada' | 'concluida' | 'cancelada';
	motivo: string;
	/** Quem começou (null = eu, pela política que a equipe deixou pronta). */
	por: string | null;
	/** Quantas contas estavam vinculadas quando começou. */
	elegiveis: number;
	inicio: number;
	fim: number | null;
	/** Por que não estou mandando agora: o que espero, ou por que pausei sozinho (null = a equipe pausou, ou nada). */
	espera: string | null;
	/** Antes disto não mando nada. */
	proxima: number;
	/** Falhas do Discord seguidas. */
	seguidas: number;
}
export type SituacaoDaPessoa = 'pendente' | 'enviando' | 'notificada' | 'dm_fechada' | 'sem_servidor' | 'falhou' | 'entrou' | 'ja_estava' | 'revogou' | 'banida';
export interface PessoaDaMigracao {
	migracao: number;
	pessoa: string;
	situacao: SituacaoDaPessoa;
	tentativas: number;
	tentar_em: number;
	/** O código do convite dela (null = nenhum valendo). */
	convite: string | null;
	convite_ate: number | null;
	motivo: string | null;
	notificada_em: number | null;
	entrou_em: number | null;
	conferida_em: number;
	em: number;
}
const ABERTA = "situacao IN ('andando', 'pausada')";
export const NAO_CHEGOU: readonly SituacaoDaPessoa[] = ['dm_fechada', 'sem_servidor', 'falhou'];
/** Quem ainda pode chegar no servidor reserva. */
export const A_CAMINHO: readonly SituacaoDaPessoa[] = ['pendente', 'enviando', 'notificada', ...NAO_CHEGOU];
const lista = (s: readonly SituacaoDaPessoa[]) => s.map((x) => `'${x}'`).join(', ');

export const migracaoDe = (id: number): Migracao | null => um<Migracao>('SELECT * FROM migracoes WHERE id = ?', id);
/** A migração de verdade que não terminou, ou a simulação. */
export const migracaoAberta = (guildId: string, simulacao = false): Migracao | null => um<Migracao>(`SELECT * FROM migracoes WHERE guild = ? AND (cenario IS NULL) = ? AND ${ABERTA}`, guildId, simulacao ? 0 : 1);
export const migracoesAndando = (): Migracao[] => todos<Migracao>("SELECT * FROM migracoes WHERE situacao = 'andando' ORDER BY id");
export const listarMigracoes = (guildId: string, pagina = 0, porPagina = 8): Pagina<Migracao> => emPaginas('*', 'FROM migracoes WHERE guild = ?', [guildId], 'id DESC', pagina, porPagina);
export const ultimaMigracao = (guildId: string): Migracao | null => um<Migracao>('SELECT * FROM migracoes WHERE guild = ? AND cenario IS NULL ORDER BY id DESC LIMIT 1', guildId);
/** Já houve uma de verdade desde então? */
export const migrouDesde = (guildId: string, desde: number): boolean => !!um('SELECT 1 AS sim FROM migracoes WHERE guild = ? AND cenario IS NULL AND inicio >= ?', guildId, desde);

/** Cria a migração com a fila inteira. O banco recusa uma segunda ao mesmo tempo: null = já havia uma. */
export function criarMigracao(m: Pick<Migracao, 'guild' | 'reserva' | 'cenario' | 'motivo' | 'por' | 'elegiveis'>, pessoas: readonly string[], agora = Date.now()): Migracao | null {
	return transacao(() => {
		if (migracaoAberta(m.guild, m.cenario !== null)) return null;
		rodar("INSERT INTO migracoes (guild, reserva, cenario, situacao, motivo, por, elegiveis, inicio) VALUES (?, ?, ?, 'andando', ?, ?, ?, ?)", m.guild, m.reserva, m.cenario, m.motivo, m.por, m.elegiveis, agora);
		const nova = migracaoAberta(m.guild, m.cenario !== null)!;
		for (const p of pessoas) incluirPessoa(nova.id, p, agora);
		return nova;
	});
}
/** Entra na fila de uma migração (false = já estava). */
export const incluirPessoa = (migracao: number, pessoa: string, agora = Date.now()): boolean => rodar("INSERT INTO migracao_pessoas (migracao, pessoa, situacao, em) VALUES (?, ?, 'pendente', ?) ON CONFLICT DO NOTHING", migracao, pessoa, agora) > 0;

function mudar<T extends object>(tabela: string, onde: string, chaves: Valor[], campos: Partial<T>): number {
	// Os nomes das colunas vêm do código, e nunca de fora
	const nomes = Object.keys(campos);
	return rodar(`UPDATE ${tabela} SET ${nomes.map((n) => `${n} = ?`).join(', ')} WHERE ${onde}`, ...(Object.values(campos) as Valor[]), ...chaves);
}
type OQueMuda = Partial<Pick<Migracao, 'situacao' | 'fim' | 'espera' | 'proxima' | 'seguidas'>>;
/** Muda só se a situação ainda for uma destas (duas pessoas da equipe podem clicar juntas). false = não era mais. */
export const passarMigracao = (id: number, de: readonly Migracao['situacao'][], campos: OQueMuda): boolean => mudar<Migracao>('migracoes', `id = ? AND situacao IN (${de.map(() => '?').join(', ')})`, [id, ...de], campos) > 0;

export const pessoaDa = (migracao: number, pessoa: string): PessoaDaMigracao | null => um<PessoaDaMigracao>('SELECT * FROM migracao_pessoas WHERE migracao = ? AND pessoa = ?', migracao, pessoa);
/** Muda só se a pessoa ainda estiver numa destas situações: ela pode entrar ou revogar enquanto mando a mensagem. */
export const passarPessoa = (migracao: number, pessoa: string, de: readonly SituacaoDaPessoa[], campos: Partial<Omit<PessoaDaMigracao, 'migracao' | 'pessoa'>>, agora = Date.now()): boolean =>
	mudar<PessoaDaMigracao>('migracao_pessoas', `migracao = ? AND pessoa = ? AND situacao IN (${lista(de)})`, [migracao, pessoa], { em: agora, ...campos }) > 0;

/**
 * Convites que ninguém deve mais usar: o de uma migração cancelada, o de quem revogou e o que foi trocado por outro. Saem
 * da ficha da pessoa na hora e ficam só o código e o servidor, até eu conseguir apagá-los no Discord. Devolve quantos
 * ainda valiam.
 */
export const soltarConvites = (migracao: number, pessoa: string | null = null, agora = Date.now()): number =>
	transacao(() => {
		const valiam = rodar(
			`INSERT INTO convites_soltos (codigo, reserva, ate) SELECT p.convite, m.reserva, p.convite_ate FROM migracao_pessoas p JOIN migracoes m ON m.id = p.migracao
			WHERE p.migracao = ?1 AND (?2 IS NULL OR p.pessoa = ?2) AND p.convite IS NOT NULL AND p.convite_ate > ?3 AND m.cenario IS NULL ON CONFLICT DO NOTHING`,
			migracao,
			pessoa,
			agora,
		);
		rodar('UPDATE migracao_pessoas SET convite = NULL WHERE migracao = ?1 AND (?2 IS NULL OR pessoa = ?2) AND convite IS NOT NULL', migracao, pessoa);
		return valiam;
	});
/** Todos os desta pessoa: o de uma migração anterior do mesmo servidor ainda pode estar valendo. */
export const soltarTodosDela = (guildId: string, pessoa: string): number =>
	todos<{ migracao: number }>('SELECT migracao FROM migracao_pessoas WHERE pessoa = ? AND convite IS NOT NULL AND migracao IN (SELECT id FROM migracoes WHERE guild = ?)', pessoa, guildId).reduce((n, x) => n + soltarConvites(x.migracao, pessoa), 0);
/** Um convite que nem chegou à ficha de alguém. */
export const soltarCodigo = (codigo: string, reserva: string, ate: number) => rodar('INSERT INTO convites_soltos (codigo, reserva, ate) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', codigo, reserva, ate);
export const convitesSoltos = (limite: number): { codigo: string; reserva: string; ate: number }[] => todos('SELECT * FROM convites_soltos ORDER BY ate LIMIT ?', limite);
export const esquecerConvite = (codigo: string) => rodar('DELETE FROM convites_soltos WHERE codigo = ?', codigo);

/** Quem vem agora: primeiro quem ficou pela metade (o bot reiniciou no meio), depois a fila, na ordem. */
export const proximaPessoa = (migracao: number, agora = Date.now()): PessoaDaMigracao | null =>
	um<PessoaDaMigracao>("SELECT * FROM migracao_pessoas WHERE migracao = ? AND situacao IN ('enviando', 'pendente') AND tentar_em <= ? ORDER BY situacao = 'pendente', tentar_em, em, pessoa LIMIT 1", migracao, agora);
export const faltaMandar = (migracao: number): number => um<{ n: number }>("SELECT COUNT(*) AS n FROM migracao_pessoas WHERE migracao = ? AND situacao IN ('enviando', 'pendente')", migracao)!.n;
/** Quem ainda pode chegar, e até quando o último convite vale. */
export const faltamChegar = (migracao: number): { n: number; ate: number } => um<{ n: number; ate: number }>(`SELECT COUNT(*) AS n, COALESCE(MAX(convite_ate), 0) AS ate FROM migracao_pessoas WHERE migracao = ? AND situacao IN (${lista(A_CAMINHO)})`, migracao)!;
/** Quem ainda não entrou, das conferidas há mais tempo para cá. */
export const paraConferir = (migracao: number, antesDe: number, limite: number): PessoaDaMigracao[] =>
	todos<PessoaDaMigracao>(`SELECT * FROM migracao_pessoas WHERE migracao = ? AND situacao IN ('notificada', ${lista(NAO_CHEGOU)}) AND conferida_em <= ? ORDER BY conferida_em, pessoa LIMIT ?`, migracao, antesDe, limite);
/** As que não chegaram voltam para a fila. Devolve quantas. */
export const repetirFalhas = (migracao: number, agora = Date.now()): number => rodar(`UPDATE migracao_pessoas SET situacao = 'pendente', tentativas = 0, tentar_em = 0, motivo = NULL, em = ? WHERE migracao = ? AND situacao IN (${lista(NAO_CHEGOU)})`, agora, migracao);

export const contarPessoas = (migracao: number): Record<SituacaoDaPessoa, number> => {
	const r: Record<SituacaoDaPessoa, number> = { pendente: 0, enviando: 0, notificada: 0, dm_fechada: 0, sem_servidor: 0, falhou: 0, entrou: 0, ja_estava: 0, revogou: 0, banida: 0 };
	for (const x of todos<{ situacao: SituacaoDaPessoa; n: number }>('SELECT situacao, COUNT(*) AS n FROM migracao_pessoas WHERE migracao = ? GROUP BY situacao', migracao)) r[x.situacao] = x.n;
	return r;
};
/** Quantas mensagens chegaram, contando as de quem já entrou depois. */
export const contarNotificadas = (migracao: number): number => um<{ n: number }>('SELECT COUNT(*) AS n FROM migracao_pessoas WHERE migracao = ? AND notificada_em IS NOT NULL', migracao)!.n;
/** Por que os convites não chegaram, do motivo mais comum para o mais raro. */
export const motivosDasFalhas = (migracao: number, limite = 6): { motivo: string; n: number }[] =>
	todos(`SELECT COALESCE(motivo, 'sem motivo') AS motivo, COUNT(*) AS n FROM migracao_pessoas WHERE migracao = ? AND situacao IN (${lista(NAO_CHEGOU)}) GROUP BY 1 ORDER BY n DESC, motivo LIMIT ?`, migracao, limite);
export const listarPessoas = (migracao: number, situacoes: readonly SituacaoDaPessoa[], pagina = 0, porPagina = 10): Pagina<PessoaDaMigracao & { nome: string | null; apelido: string | null }> =>
	emPaginas(
		'p.*, c.nome, c.apelido',
		`FROM migracao_pessoas p JOIN migracoes m ON m.id = p.migracao LEFT JOIN contas c ON c.guild = m.guild AND c.pessoa = p.pessoa WHERE p.migracao = ? AND p.situacao IN (${situacoes.map(() => '?').join(', ')})`,
		[migracao, ...situacoes],
		'p.em DESC, p.pessoa',
		pagina,
		porPagina,
	);

/** Onde esta pessoa aparece, nas migrações de verdade para este reserva que não foram canceladas. */
export const migracoesDaPessoa = (reservaId: string, pessoa: string): (PessoaDaMigracao & { guild: string })[] =>
	todos("SELECT p.*, m.guild FROM migracao_pessoas p JOIN migracoes m ON m.id = p.migracao WHERE m.reserva = ? AND p.pessoa = ? AND m.cenario IS NULL AND m.situacao != 'cancelada'", reservaId, pessoa);

// ---------- As quedas do servidor principal ----------

export interface Incidente {
	id: number;
	guild: string;
	/** 'fora' = o Discord diz que o servidor está indisponível; 'removido' = não estou mais nele. */
	tipo: 'fora' | 'removido';
	inicio: number;
	/** Quando o Discord confirmou que o servidor não existe mais para mim. */
	confirmado: number | null;
	avisado: number | null;
	/** Quando a política de recuperação agiu. */
	sozinho: number | null;
	fim: number | null;
}
export const incidenteAberto = (guildId: string): Incidente | null => um<Incidente>('SELECT * FROM incidentes WHERE guild = ? AND fim IS NULL', guildId);
export function abrirIncidente(guildId: string, tipo: Incidente['tipo'], inicio: number): Incidente {
	rodar('INSERT INTO incidentes (guild, tipo, inicio) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', guildId, tipo, inicio);
	return incidenteAberto(guildId)!;
}
export const mudarIncidente = (id: number, campos: Partial<Pick<Incidente, 'tipo' | 'confirmado' | 'avisado' | 'sozinho' | 'fim'>>) => mudar<Incidente>('incidentes', 'id = ?', [id], campos);
export const listarIncidentes = (guildId: string, limite = 5): Incidente[] => todos<Incidente>('SELECT * FROM incidentes WHERE guild = ? ORDER BY id DESC LIMIT ?', guildId, limite);

// ---------- Limpeza ----------

/** As simulações saem em 30 dias; o resto fica por um ano, como o histórico. A autorização de uma conta que não existe mais também sai. */
export const limparMigracoes = (agora = Date.now()): number =>
	rodar(`DELETE FROM migracoes WHERE NOT (${ABERTA}) AND fim < CASE WHEN cenario IS NULL THEN ? ELSE ? END`, agora - 365 * DIA, agora - 30 * DIA) +
	rodar('DELETE FROM incidentes WHERE fim < ?', agora - 365 * DIA) +
	rodar('DELETE FROM autorizacoes WHERE NOT EXISTS (SELECT 1 FROM contas c WHERE c.guild = autorizacoes.guild AND c.pessoa = autorizacoes.pessoa)') +
	rodar('DELETE FROM banidos WHERE NOT EXISTS (SELECT 1 FROM contas c WHERE c.guild = banidos.guild AND c.pessoa = banidos.pessoa)');

/** Apaga o que a migração sabe da pessoa neste servidor (o convite que ainda vale fica só como um código para eu apagar no Discord). */
export function apagarDaMigracao(guildId: string, pessoa: string): number {
	soltarTodosDela(guildId, pessoa);
	esquecerBanida(guildId, pessoa);
	return rodar('DELETE FROM autorizacoes WHERE guild = ? AND pessoa = ?', guildId, pessoa) + rodar('DELETE FROM migracao_pessoas WHERE pessoa = ? AND migracao IN (SELECT id FROM migracoes WHERE guild = ?)', pessoa, guildId);
}
