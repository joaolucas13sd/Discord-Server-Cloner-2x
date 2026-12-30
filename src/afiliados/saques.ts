import { randomUUID } from 'node:crypto';
import type { Guild } from 'discord.js';
import { formatarPreco } from '../loja/ereemby';
import { COR_DO_LOG, escrito, registrarEvento, type Registro } from '../logs/registrar';
import { lerChavePix, type TipoDaChavePix } from '../premios/formatos';
import { emCodigo } from '../util/ui';
import { rodar, todos, transacao, um } from './banco';
import { quemE } from './vendas';

/**
 * Os saques dos afiliados: o que está guardado e o que pode acontecer com cada um. Quem manda no saldo é o site: uma
 * aprovação, um pagamento ou uma rejeição feita aqui é primeiro um pedido (`quer`), e só vale quando ele confirma
 * (saques-site.ts). O bot nunca faz Pix.
 */

export type SituacaoDoSaque = 'aguardando' | 'aprovado' | 'pago' | 'rejeitado';
export type Decisao = 'aprovado' | 'pago' | 'rejeitado';
export const SITUACOES: Record<SituacaoDoSaque, { emoji: string; nome: string; titulo: string }> = {
	aguardando: { emoji: '🟡', nome: 'Aguardando aprovação', titulo: 'NOVA SOLICITAÇÃO DE SAQUE' },
	aprovado: { emoji: '🔵', nome: 'Aprovado, aguardando o pagamento', titulo: 'SAQUE APROVADO' },
	pago: { emoji: '🟢', nome: 'Pagamento realizado', titulo: 'SAQUE PAGO' },
	rejeitado: { emoji: '🔴', nome: 'Rejeitado', titulo: 'SAQUE REJEITADO' },
};

/** O que a equipe pode decidir pelo Discord. Pago e rejeitado não mudam mais. */
const DECISOES: Record<SituacaoDoSaque, readonly Decisao[]> = { aguardando: ['aprovado', 'rejeitado'], aprovado: ['pago', 'rejeitado'], pago: [], rejeitado: [] };
/** A ordem delas: um aviso que demorou a chegar não faz um saque voltar atrás. */
const PASSO: Record<SituacaoDoSaque, number> = { aguardando: 0, aprovado: 1, pago: 2, rejeitado: 2 };
export const emAberto = (s: SituacaoDoSaque) => DECISOES[s].length > 0;

/** Os tipos de chave, como o site escreve. */
export const TIPOS_DE_CHAVE = { cpf: ['CPF', 'CPF'], cnpj: ['CNPJ', 'CNPJ'], email: ['E-mail', 'e-mail'], telefone: ['Telefone', 'telefone'], aleatoria: ['Chave aleatória', 'aleatória'] } as const satisfies Record<string, readonly [string, TipoDaChavePix]>;
export type TipoDeChave = keyof typeof TIPOS_DE_CHAVE;
export const ehTipoDeChave = (t: unknown): t is TipoDeChave => typeof t === 'string' && Object.hasOwn(TIPOS_DE_CHAVE, t);

export interface Saque {
	guild: string;
	id: string;
	afiliado: string;
	pessoa: string | null;
	nome: string | null;
	valor: number;
	moeda: string;
	chaveTipo: TipoDeChave | null;
	/** A chave Pix escondida, como o site manda. A inteira nunca é gravada. */
	chaveCurta: string | null;
	pedido: number;
	recebido: number;
	situacao: SituacaoDoSaque;
	mudou: number;
	/** O que a equipe decidiu e o site ainda não confirmou. */
	quer: Decisao | null;
	/** De qual decisão é a resposta que chegou do site. */
	querId: string | null;
	querPor: string | null;
	querNome: string | null;
	querMotivo: string | null;
	querEm: number | null;
	querVezes: number;
	querProxima: number;
	/** Por que o site não aceitou a última decisão. */
	recusa: string | null;
	/** Sobe a cada mudança; `mostrada` é a que está na mensagem do canal. */
	versao: number;
	mostrada: number;
	canal: string | null;
	mensagem: string | null;
	cartaoVezes: number;
	cartaoProxima: number;
}
export interface PassoDoSaque {
	n: number;
	saque: string;
	tipo: 'recebido' | 'situacao' | 'recusa' | 'alerta';
	situacao: SituacaoDoSaque | null;
	/** O Discord de quem fez; null = o site (ou o próprio bot). */
	por: string | null;
	porNome: string | null;
	texto: string | null;
	em: number;
}
export interface AvisoDoSaque {
	n: number;
	guild: string;
	saque: string;
	situacao: Decisao;
	estado: 'esperando' | 'enviado' | 'sem_aviso' | 'falhou';
	comecou: number | null;
	vezes: number;
	erro: string | null;
}

/** O que o site mandou, já conferido (saques-site.ts). */
export interface AvisoDeSaque {
	id: string;
	afiliado: { id: string; nome: string | null; pessoa: string | null };
	valor: number;
	moeda: string;
	pix: { tipo: TipoDeChave | null; chave: string | null; escondida: string | null };
	pedido: number;
	aprovado: number | null;
	/** A de agora: um pedido que esperou pode chegar já terminado. */
	situacao: SituacaoDoSaque;
	em: number;
	motivo: string | null;
}

/** Uma mudança mais antiga que isto só é guardada: um acúmulo não enche a DM de ninguém. */
const DIAS_DO_AVISO = 3;
const SEM_DISCORD = 'o afiliado não conectou o Discord no site';

export const verSaque = (guild: string, id: string) => um<Saque>('SELECT * FROM saques WHERE guild = ? AND id = ?', guild, id);
export const passosDo = (s: Pick<Saque, 'guild' | 'id'>) => todos<PassoDoSaque>('SELECT * FROM saques_historico WHERE guild = ? AND saque = ? ORDER BY n', s.guild, s.id);
export const valorDo = (s: Pick<Saque, 'valor' | 'moeda'>) => formatarPreco(s.valor, s.moeda);
export const numeroDo = (id: string) => emCodigo(`#${id}`, 62);

// ---------- A chave Pix ----------

/** As dos saques em aberto, só na memória. Depois de um reinício, pergunto ao site (saques-site.ts). null = ele não mandou uma que sirva. */
const chaves = new Map<string, string | null>();
const lugarDaChave = (s: Pick<Saque, 'guild' | 'id'>) => `${s.guild}:${s.id}`;
/** A chave inteira, só para a mensagem do canal privado. Nunca vai para o disco, registro, histórico, DM nem erro. undefined = não sei. */
export const chaveNaMemoria = (s: Pick<Saque, 'guild' | 'id'>) => chaves.get(lugarDaChave(s));
export const lembrarChave = (s: Pick<Saque, 'guild' | 'id'>, chave: string | null) => void chaves.set(lugarDaChave(s), chave);
/** Como se eu tivesse reiniciado (testes). */
export const _esquecerChaves = () => chaves.clear();
/** A chave parece ser do tipo que o afiliado escolheu? */
export const chaveConfere = (tipo: TipoDeChave | null, chave: string) => !!tipo && lerChavePix(chave)?.tipo === TIPOS_DE_CHAVE[tipo][1];

// ---------- Gravar ----------

const anotar = (guild: string, saque: string, p: Pick<PassoDoSaque, 'tipo' | 'em'> & Partial<PassoDoSaque>) =>
	rodar('INSERT INTO saques_historico (guild, saque, tipo, situacao, por, porNome, texto, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', guild, saque, p.tipo, p.situacao ?? null, p.por ?? null, p.porNome ?? null, p.texto ?? null, p.em);

/** As linhas de todo registro de um saque. A chave Pix não entra, nem escondida. */
const linhasDo = (s: Saque): NonNullable<Registro['linhas']> => [
	['Saque', numeroDo(s.id)],
	['Afiliado', quemE(s)],
	['Valor', valorDo(s)],
];
export const registrarSaque = (guild: Guild, evento: 'saque' | 'saque_falha', s: Saque, r: Registro = {}) => void registrarEvento(guild, `afiliados.${evento}`, { ...r, linhas: [...linhasDo(s), ...(r.linhas ?? [])] });

const LIMPAR_DECISAO = 'quer = NULL, querId = NULL, querPor = NULL, querNome = NULL, querMotivo = NULL, querEm = NULL, querVezes = 0, querProxima = 0';

interface Mudanca {
	para: Decisao;
	em: number;
	/** Quem decidiu por aqui; null = foi no painel do site. */
	por: { id: string; nome: string | null } | null;
	motivo: string | null;
}
const quemQuis = (s: Saque) => ({ id: s.querPor!, nome: s.querNome });

/** O site confirmou: a situação muda, a DM entra na fila e, no fim, esqueço a chave Pix. */
function aplicar(guild: Guild, s: Saque, m: Mudanca): void {
	const agora = Date.now();
	// Uma decisão que ficou para trás (o painel do site foi mais rápido) sai daqui, para o site não a receber depois
	rodar(`UPDATE saques SET situacao = ?, mudou = ?, recusa = NULL, versao = versao + 1, ${LIMPAR_DECISAO} WHERE guild = ? AND id = ?`, m.para, m.em, s.guild, s.id);
	if (!emAberto(m.para)) chaves.delete(lugarDaChave(s));
	anotar(s.guild, s.id, { tipo: 'situacao', situacao: m.para, por: m.por?.id, porNome: m.por?.nome, texto: m.motivo, em: m.em });
	// A DM de antes, se ainda não saiu, já não conta a verdade
	rodar("UPDATE saques_avisos SET estado = 'sem_aviso', erro = 'o saque mudou antes de ela sair' WHERE guild = ? AND saque = ? AND estado IN ('esperando', 'falhou')", s.guild, s.id);
	const antiga = m.em < agora - DIAS_DO_AVISO * 86_400_000;
	rodar('INSERT INTO saques_avisos (guild, saque, situacao, criado, estado, erro) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', s.guild, s.id, m.para, agora, antiga || !s.pessoa ? 'sem_aviso' : 'esperando', s.pessoa ? (antiga ? 'a mudança já era antiga quando chegou' : null) : SEM_DISCORD);
	registrarSaque(guild, 'saque', s, {
		titulo: `${SITUACOES[m.para].emoji} ${SITUACOES[m.para].nome}`,
		cor: m.para === 'rejeitado' ? COR_DO_LOG.ruim : COR_DO_LOG.bom,
		...(m.por ? { por: m.por.id } : {}),
		linhas: [
			['Onde', m.por ? null : 'no painel do site'],
			['Antes', SITUACOES[s.situacao].nome],
			['Quando', `<t:${Math.floor(m.em / 1000)}:f>`],
			['Motivo', m.motivo && escrito(m.motivo, 500)],
			['Discord', s.pessoa ? null : `${SEM_DISCORD}: ele não recebe a DM`],
		],
	});
}

const alertar = (guild: Guild, s: Saque, texto: string) => {
	anotar(s.guild, s.id, { tipo: 'alerta', texto, em: Date.now() });
	registrarSaque(guild, 'saque_falha', s, { cor: COR_DO_LOG.ruim, linhas: [['O que houve', texto]] });
};

/** O site mandou o mesmo saque com outro valor, outro dono ou outra chave? */
const mudouOPedido = (s: Saque, a: AvisoDeSaque) => a.valor !== s.valor || a.moeda !== s.moeda || a.afiliado.id !== s.afiliado || (!!s.chaveCurta && !!a.pix.escondida && a.pix.escondida !== s.chaveCurta);

/** Um texto que a equipe precisa ver na mensagem do saque, além do registro. */
function avisarNoCartao(guild: Guild, s: Saque, texto: string) {
	rodar('UPDATE saques SET recusa = ?, versao = versao + 1 WHERE guild = ? AND id = ?', texto, s.guild, s.id);
	alertar(guild, s, texto);
}

/** Guarda o que o site disse dos saques. Um que já chegou não muda nada: cada saque tem uma linha só, e uma mensagem só. */
export function guardarSaques(guild: Guild, avisos: readonly AvisoDeSaque[]): void {
	const agora = Date.now();
	transacao(() => {
		for (const a of avisos) {
			let s = verSaque(guild.id, a.id);
			if (!s) {
				rodar(
					"INSERT INTO saques (guild, id, afiliado, pessoa, nome, valor, moeda, chaveTipo, chaveCurta, pedido, recebido, situacao, mudou) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aguardando', ?)",
					guild.id, a.id, a.afiliado.id, a.afiliado.pessoa, a.afiliado.nome, a.valor, a.moeda, a.pix.tipo, a.pix.escondida, a.pedido, agora, a.pedido,
				);
				anotar(guild.id, a.id, { tipo: 'recebido', situacao: 'aguardando', em: a.pedido });
				s = verSaque(guild.id, a.id)!;
				registrarSaque(guild, 'saque', s, { titulo: '💸 Nova solicitação de saque', linhas: [['Solicitado em', `<t:${Math.floor(a.pedido / 1000)}:f>`]] });
			} else if (mudouOPedido(s, a)) {
				// Fica o que chegou primeiro: trocar o valor ou a chave de um saque que a equipe já viu é perigoso
				lembrarChave(s, null);
				alertar(guild, s, 'O site mandou este saque de novo com o valor, o afiliado ou a chave diferentes. Não troquei nada: confira no painel do site antes de pagar.');
				continue;
			}
			if (a.pix.chave && emAberto(s.situacao)) lembrarChave(s, a.pix.chave);
			if (a.situacao === s.situacao || a.situacao === 'aguardando') continue;
			if (PASSO[a.situacao] <= PASSO[s.situacao]) {
				// Uma situação de antes é só um aviso atrasado. Dois finais diferentes, não
				if (emAberto(a.situacao)) continue;
				alertar(guild, s, `O site diz que este saque está em “${SITUACOES[a.situacao].nome}”, mas aqui ele já terminou em “${SITUACOES[s.situacao].nome}”. Confira no painel do site.`);
				continue;
			}
			if (s.situacao === 'aguardando' && a.situacao !== 'aprovado' && a.aprovado) anotar(s.guild, s.id, { tipo: 'situacao', situacao: 'aprovado', em: a.aprovado });
			const minha = s.quer === a.situacao;
			aplicar(guild, s, { para: a.situacao, em: a.em, por: minha ? quemQuis(s) : null, motivo: minha ? s.querMotivo : a.motivo });
			if (s.quer !== 'pago' || minha) continue;
			// O Pix pode ter saído: isto não pode passar em silêncio
			avisarNoCartao(guild, s, `<@${s.querPor}> tinha registrado o pagamento deste saque, mas no site ele ficou em “${SITUACOES[a.situacao].nome}”. Confira no painel do site.`);
		}
	});
}

// ---------- A decisão da equipe ----------

/** Por que não dá para decidir isto agora (null = dá). */
export function impedeDecidir(s: Saque, para: Decisao): string | null {
	if (s.quer) return `<@${s.querPor}> já decidiu este saque (${SITUACOES[s.quer].nome.toLowerCase()}), e espero o site confirmar`;
	if (DECISOES[s.situacao].includes(para)) return null;
	const quem = passosDo(s).filter((p) => p.tipo === 'situacao').at(-1);
	const feito = `${SITUACOES[s.situacao].nome.toLowerCase()}${quem ? `, ${quem.por ? `por <@${quem.por}>` : 'no painel do site'} <t:${Math.floor(quem.em / 1000)}:R>` : ''}`;
	if (s.situacao === 'aguardando') return 'aprove o saque antes de registrar o pagamento';
	return `este saque já está ${feito}`;
}

/** Guarda a decisão antes de contar ao site. De dois cliques juntos, só o primeiro entra. Devolve o motivo de não ter dado. */
export function decidir(guildId: string, id: string, para: Decisao, quem: { id: string; nome: string }, motivo: string | null = null): string | null {
	return transacao(() => {
		const s = verSaque(guildId, id);
		if (!s) return 'não achei esse saque';
		const impede = impedeDecidir(s, para);
		if (impede) return impede;
		rodar('UPDATE saques SET quer = ?, querId = ?, querPor = ?, querNome = ?, querMotivo = ?, querEm = ?, querVezes = 0, querProxima = 0, recusa = NULL, versao = versao + 1 WHERE guild = ? AND id = ?', para, `asq_${randomUUID()}`, quem.id, quem.nome.slice(0, 80), motivo, Date.now(), guildId, id);
		return null;
	});
}

/** O site aceitou a decisão. `jaEstava` = alguém tinha feito o mesmo no painel do site, antes. */
export function siteConfirmou(guild: Guild, id: string, querId: string, jaEstava: boolean): void {
	transacao(() => {
		const s = verSaque(guild.id, id);
		if (!s?.quer || s.querId !== querId) return;
		aplicar(guild, s, { para: s.quer, em: s.querEm!, por: jaEstava ? null : quemQuis(s), motivo: s.querMotivo });
		if (jaEstava && s.quer === 'pago') avisarNoCartao(guild, s, `Este saque já estava pago no painel do site quando <@${s.querPor}> registrou o pagamento. Confira se o Pix não foi feito duas vezes.`);
	});
}

/** O site entendeu e não aceitou: o saque fica como estava, e a equipe vê o motivo. */
export function siteRecusou(guild: Guild, id: string, querId: string, motivo: string, semSaldo = false): void {
	transacao(() => {
		const s = verSaque(guild.id, id);
		if (!s?.quer || s.querId !== querId) return;
		const texto = `O site não aceitou “${SITUACOES[s.quer].nome}”: ${escrito(motivo, 300)}`;
		const conselho = s.quer === 'pago' ? ' O Pix já foi feito? Não pague de novo: confira este saque no painel do site.' : semSaldo ? ' Você pode rejeitar este saque.' : '';
		rodar(`UPDATE saques SET recusa = ?, versao = versao + 1, ${LIMPAR_DECISAO} WHERE guild = ? AND id = ?`, `${texto.replace(/[.\s]+$/, '')}.${conselho}`, guild.id, id);
		anotar(guild.id, id, { tipo: 'recusa', situacao: s.quer, por: s.querPor, porNome: s.querNome, texto: motivo, em: Date.now() });
		registrarSaque(guild, 'saque_falha', s, { titulo: 'O site não aceitou uma decisão', por: s.querPor, cor: COR_DO_LOG.ruim, linhas: [['Decisão', SITUACOES[s.quer].nome], ['Motivo', escrito(motivo, 400)], ['O que fazer', conselho.trim() || null]] });
	});
}

/** Não sei se chegou: tento de novo mais tarde. */
export const adiarDecisao = (guildId: string, id: string, querId: string, proxima: number) => void rodar('UPDATE saques SET querVezes = querVezes + 1, querProxima = ? WHERE guild = ? AND id = ? AND querId = ?', proxima, guildId, id, querId);

// ---------- O que o relógio procura ----------

/** A próxima volta do relógio conta todas ao site, sem esperar a vez. */
export const decisoesJa = (guildId: string) => void rodar('UPDATE saques SET querProxima = 0 WHERE guild = ? AND quer IS NOT NULL', guildId);
export const decisoesNaHora = (guildId: string) => todos<Saque>('SELECT * FROM saques WHERE guild = ? AND quer IS NOT NULL AND querProxima <= ? ORDER BY querEm', guildId, Date.now());
/** Os que mudaram desde a última mensagem, e os que esperam e estão em outro canal. */
export const paraMostrar = (guildId: string, canal: string) =>
	todos<Saque>("SELECT * FROM saques WHERE guild = ? AND cartaoProxima <= ? AND (mostrada < versao OR (situacao IN ('aguardando', 'aprovado') AND canal IS NOT ?)) ORDER BY pedido LIMIT 25", guildId, Date.now(), canal);
export const mostrei = (s: Saque, canal: string, mensagem: string | null) => void rodar('UPDATE saques SET canal = ?, mensagem = ?, mostrada = ?, cartaoVezes = 0, cartaoProxima = 0 WHERE guild = ? AND id = ?', canal, mensagem, s.versao, s.guild, s.id);
/** A mensagem saiu, mas sem a chave: tento completar mais tarde. */
export const mostreiSemChave = (s: Saque, canal: string, mensagem: string, proxima: number) => void rodar('UPDATE saques SET canal = ?, mensagem = ?, mostrada = ?, cartaoVezes = cartaoVezes + 1, cartaoProxima = ? WHERE guild = ? AND id = ?', canal, mensagem, s.versao - 1, proxima, s.guild, s.id);
export const adiarCartao = (s: Saque, proxima: number) => void rodar('UPDATE saques SET cartaoVezes = cartaoVezes + 1, cartaoProxima = ? WHERE guild = ? AND id = ?', proxima, s.guild, s.id);
export const semMensagem = (s: Saque) => void rodar('UPDATE saques SET mensagem = NULL, canal = NULL WHERE guild = ? AND id = ?', s.guild, s.id);

/** Apagaram mensagens do canal: as dos saques em aberto voltam. Devolve quantas eram. */
export const perderMensagens = (guildId: string, mensagens: readonly string[]) =>
	rodar(`UPDATE saques SET mensagem = NULL, canal = NULL, cartaoProxima = 0 WHERE guild = ? AND situacao IN ('aguardando', 'aprovado') AND mensagem IN (${mensagens.map(() => '?').join(', ')})`, guildId, ...mensagens);

export const dmsNaHora = (guildId: string, max: number) => todos<AvisoDoSaque>("SELECT * FROM saques_avisos WHERE guild = ? AND estado = 'esperando' AND proxima <= ? ORDER BY n LIMIT ?", guildId, Date.now(), max);
export const verDm = (n: number) => um<AvisoDoSaque>('SELECT * FROM saques_avisos WHERE n = ?', n);
export const comeceiDm = (n: number) => void rodar('UPDATE saques_avisos SET comecou = COALESCE(comecou, ?) WHERE n = ?', Date.now(), n);
export const fecharDm = (n: number, estado: AvisoDoSaque['estado'], erro: string | null, vezes: number, proxima = 0) => void rodar('UPDATE saques_avisos SET estado = ?, erro = ?, vezes = ?, proxima = ?, enviado = ? WHERE n = ?', estado, erro, vezes, proxima, estado === 'enviado' ? Date.now() : null, n);
export const dmDo = (s: Pick<Saque, 'guild' | 'id'>, situacao: SituacaoDoSaque) => um<AvisoDoSaque>('SELECT * FROM saques_avisos WHERE guild = ? AND saque = ? AND situacao = ?', s.guild, s.id, situacao);
export const repetirDms = (guildId: string) => rodar("UPDATE saques_avisos SET estado = 'esperando', vezes = 0, proxima = 0, erro = NULL WHERE guild = ? AND estado = 'falhou'", guildId);

// ---------- O painel ----------

export interface ContagemDosSaques {
	aguardando: number;
	aprovados: number;
	aPagar: number;
	pagos: number;
	decisoes: number;
	falhas: number;
}
export const contarSaques = (guildId: string): ContagemDosSaques =>
	um<ContagemDosSaques>(
		`SELECT
			(SELECT COUNT(*) FROM saques WHERE guild = ?1 AND situacao = 'aguardando') AS aguardando,
			(SELECT COUNT(*) FROM saques WHERE guild = ?1 AND situacao = 'aprovado') AS aprovados,
			(SELECT COALESCE(SUM(valor), 0) FROM saques WHERE guild = ?1 AND situacao = 'aprovado' AND moeda = 'BRL') AS aPagar,
			(SELECT COUNT(*) FROM saques WHERE guild = ?1 AND situacao = 'pago') AS pagos,
			(SELECT COUNT(*) FROM saques WHERE guild = ?1 AND quer IS NOT NULL) AS decisoes,
			(SELECT COUNT(*) FROM saques_avisos WHERE guild = ?1 AND estado = 'falhou') AS falhas`,
		guildId,
	)!;
export const FILTROS = { abertos: "situacao IN ('aguardando', 'aprovado')", todos: '1 = 1' } as const;
export type Filtro = keyof typeof FILTROS;
export const listarSaques = (guildId: string, filtro: Filtro, pagina: number, porPagina: number) =>
	todos<Saque>(`SELECT * FROM saques WHERE guild = ? AND ${FILTROS[filtro]} ORDER BY pedido ${filtro === 'abertos' ? 'ASC' : 'DESC'}, id LIMIT ? OFFSET ?`, guildId, porPagina, pagina * porPagina);
export const quantosSaques = (guildId: string, filtro: Filtro) => um<{ n: number }>(`SELECT COUNT(*) AS n FROM saques WHERE guild = ? AND ${FILTROS[filtro]}`, guildId)!.n;
