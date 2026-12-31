import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import type { Guild } from 'discord.js';
import { atualizarSorteio, naPastaDeDados } from '../armazenamento';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import type { Sorteio } from '../tipos';
import { lerAte } from '../util/baixar';
import { ErroDeUsuario } from '../util/validacao';
import { problema, rodar, todos, transacao, um } from './banco';
import { lerConfig, principalDe } from './validacao-config';

/**
 * A validação de um ganhador, do pedido do print até a entrega. Nenhum prêmio sai sem passar por aqui: a entrega
 * (validacao-entrega.ts) só aceita o que está "aprovada", e só `aprovar` põe alguém nesse estado.
 */

export type Estado = 'aguardando_prova' | 'prova_recebida' | 'aguardando_aprovacao' | 'rejeitada' | 'nova_prova' | 'aprovada' | 'entregue' | 'erro_entrega' | 'prazo' | 'cancelada';

export const ESTADOS: Record<Estado, { emoji: string; nome: string }> = {
	aguardando_prova: { emoji: '🟡', nome: 'Aguardando prova' },
	prova_recebida: { emoji: '🔵', nome: 'Prova recebida' },
	aguardando_aprovacao: { emoji: '🟠', nome: 'Aguardando aprovação' },
	rejeitada: { emoji: '🔴', nome: 'Prova rejeitada' },
	nova_prova: { emoji: '🟣', nome: 'Nova prova solicitada' },
	aprovada: { emoji: '🟢', nome: 'Prova aprovada' },
	entregue: { emoji: '✅', nome: 'Prêmio entregue' },
	erro_entrega: { emoji: '⚠️', nome: 'Erro na entrega' },
	prazo: { emoji: '⌛', nome: 'Prazo encerrado' },
	cancelada: { emoji: '⚫', nome: 'Cancelada' },
};

export interface Validacao {
	id: number;
	guild: string;
	sorteio: string;
	pessoa: string;
	premio: string;
	/** O que o print precisa mostrar. */
	pedido: string;
	link: string | null;
	print: number;
	estado: Estado;
	ganhou: number;
	/** Quando declarou que cumpriu os requisitos, ao participar. */
	confirmou: number | null;
	prazo: number | null;
	tentativa: number;
	/** Quem tomou a última decisão. */
	quem: string | null;
	decidiu: number | null;
	motivo: string | null;
	metodo: 'dm' | 'estoque' | 'equipe' | null;
	comecou: number | null;
	vezes: number;
	proxima: number;
	entregue: number | null;
	erro: string | null;
	canal: string | null;
	mensagem: string | null;
	mudou: number;
	cartaoVezes: number;
	cartaoProxima: number;
}
export type TipoDePasso = 'ganhou' | 'prova' | 'aprovada' | 'rejeitada' | 'nova_prova' | 'entregue' | 'erro' | 'prazo' | 'cancelada' | 'dm';
export interface Passo {
	em: number;
	tipo: TipoDePasso;
	texto: string | null;
	por: string | null;
	tentativa: number;
}
export type TipoDeAviso = 'pedido' | 'analise' | 'aprovada' | 'rejeitada' | 'nova_prova' | 'prazo' | 'equipe';
export interface Aviso {
	n: number;
	validacao: number;
	tipo: TipoDeAviso;
	texto: string | null;
	estado: 'esperando' | 'enviado' | 'falhou';
	comecou: number | null;
	vezes: number;
	motivo: string | null;
}
export interface ProvaEnviada {
	arquivo: string;
	tentativa: number;
	tamanho: number;
	em: number;
}

const HORA = 60 * 60_000;
/** Uma prova espera decisão. */
const EM_ANALISE: readonly Estado[] = ['prova_recebida', 'aguardando_aprovacao'];
/** Ainda falta alguma coisa. */
const ABERTOS: readonly Estado[] = ['aguardando_prova', 'nova_prova', 'rejeitada', ...EM_ANALISE, 'aprovada', 'erro_entrega'];
const entre = (estados: readonly Estado[]) => estados.map((e) => `'${e}'`).join(', ');

export const emAnalise = (v: Validacao) => EM_ANALISE.includes(v.estado);
export const emAberto = (v: Validacao) => ABERTOS.includes(v.estado);
/** O ganhador ainda pode mandar o print? */
export const esperaProva = (v: Validacao) => v.estado === 'aguardando_prova' || v.estado === 'nova_prova' || (v.estado === 'rejeitada' && lerConfig(v.guild).reenvio);

// ---------- Ler ----------

export const verValidacao = (id: number, guild?: string): Validacao | null => {
	const v = um<Validacao>('SELECT * FROM validacoes WHERE id = ?', id);
	return v && (!guild || v.guild === guild) ? v : null;
};
export const doSorteio = (guild: string, sorteio: string): Validacao[] => (problema() ? [] : todos<Validacao>('SELECT * FROM validacoes WHERE guild = ? AND sorteio = ? ORDER BY id', guild, sorteio));
/** As que esta pessoa ainda precisa resolver, em qualquer servidor. */
export const daPessoa = (pessoa: string): Validacao[] => todos<Validacao>(`SELECT * FROM validacoes WHERE pessoa = ? AND estado IN (${entre([...EM_ANALISE, 'aguardando_prova', 'nova_prova', 'rejeitada', 'prazo'])}) ORDER BY id`, pessoa);
export const passosDe = (id: number): Passo[] => todos<Passo>('SELECT em, tipo, texto, por, tentativa FROM passos WHERE validacao = ? ORDER BY n', id);
export const provasDe = (id: number): ProvaEnviada[] => todos<ProvaEnviada>('SELECT arquivo, tentativa, tamanho, em FROM provas WHERE validacao = ? ORDER BY em, rowid', id);
/** Quantas imagens já chegaram: os botões levam este número, e um botão antigo não vale para uma prova nova. */
export const versaoDe = (id: number): number => um<{ n: number }>('SELECT count(*) AS n FROM provas WHERE validacao = ?', id)!.n;
export const ultimoAviso = (id: number): Aviso | null => um<Aviso>('SELECT * FROM avisos WHERE validacao = ? ORDER BY n DESC LIMIT 1', id);

/** Os filtros das listas do painel. */
export const FILTROS = {
	pendentes: { nome: 'Pendentes', estados: ABERTOS },
	analise: { nome: 'Esperando aprovação', estados: EM_ANALISE },
	aprovadas: { nome: 'Aprovadas', estados: ['aprovada', 'entregue', 'erro_entrega'] },
	rejeitadas: { nome: 'Rejeitadas', estados: ['rejeitada', 'nova_prova'] },
	encerradas: { nome: 'Encerradas', estados: ['entregue', 'prazo', 'cancelada'] },
	todas: { nome: 'Todas', estados: Object.keys(ESTADOS) as Estado[] },
} as const satisfies Record<string, { nome: string; estados: readonly Estado[] }>;
export type Filtro = keyof typeof FILTROS;
export const contar = (guild: string, f: Filtro): number => um<{ n: number }>(`SELECT count(*) AS n FROM validacoes WHERE guild = ? AND estado IN (${entre(FILTROS[f].estados)})`, guild)!.n;
export const listar = (guild: string, f: Filtro, pagina: number, porPagina: number): Validacao[] =>
	todos<Validacao>(`SELECT * FROM validacoes WHERE guild = ? AND estado IN (${entre(FILTROS[f].estados)}) ORDER BY ganhou DESC, id DESC LIMIT ? OFFSET ?`, guild, porPagina, pagina * porPagina);

// ---------- Mudar ----------

const anotar = (v: Validacao, tipo: TipoDePasso, texto: string | null = null, por: string | null = null, em = Date.now()) =>
	rodar('INSERT INTO passos (validacao, em, tipo, texto, por, tentativa) VALUES (?, ?, ?, ?, ?, ?)', v.id, em, tipo, texto, por, v.tentativa);
const avisar = (id: number, tipo: TipoDeAviso, texto: string | null = null) => {
	// O que ainda não saiu perdeu o sentido: a situação já é outra
	rodar("DELETE FROM avisos WHERE validacao = ? AND estado = 'esperando' AND comecou IS NULL", id);
	rodar('INSERT INTO avisos (validacao, tipo, texto) VALUES (?, ?, ?)', id, tipo, texto);
};

/** O prêmio e quem ganhou, para os registros. Nunca o conteúdo. */
export const linhasDoRegistro = (v: Validacao): [string, string][] => [['Prêmio', escrito(v.premio)], ['Ganhador', `<@${v.pessoa}>`], ['Sorteio', `\`${v.sorteio}\``]];

/** O sorteio sai do histórico quando ninguém mais espera nada dele. */
function acertarSorteio(guild: string, sorteio: string) {
	const falta = doSorteio(guild, sorteio).some(emAberto);
	atualizarSorteio(sorteio, (s) => (falta ? (s.validando = true) : delete s.validando));
}

const nomeDoPremio = (s: Sorteio) => s.produto?.nome ?? s.titulo;

/** O que pedir ao ganhador: o que o sorteio diz, os requisitos dele ou o texto geral do servidor. */
export function pedidoDaProva(s: Pick<Sorteio, 'guildId' | 'prova' | 'requisitos'>): { print: boolean; pedido: string; link: string | null } {
	const print = s.prova?.pedir ?? true;
	const r = s.requisitos?.ativo ? s.requisitos : null;
	return { print, pedido: s.prova?.texto.trim() || r?.descricao.trim() || lerConfig(s.guildId).pedido.trim(), link: r?.link || null };
}

const novoPrazo = (guild: string) => {
	const { prazoHoras } = lerConfig(guild);
	return prazoHoras > 0 ? Date.now() + prazoHoras * HORA : null;
};

/** Abre a validação de cada ganhador que ainda não tem uma, e pede o print. Lança se o banco não abriu. */
export function abrirValidacoes(guild: Guild, s: Sorteio, ganhadores: readonly string[]): number {
	if (!ganhadores.length) return 0;
	const { print, pedido, link } = pedidoDaProva(s);
	let novas = 0;
	transacao(() => {
		for (const pessoa of ganhadores) {
			if (s.entregas[pessoa]?.ok) continue;
			const criou = rodar(
				'INSERT OR IGNORE INTO validacoes (guild, sorteio, pessoa, premio, pedido, link, print, estado, ganhou, confirmou, prazo, mudou) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
				guild.id,
				s.id,
				pessoa,
				nomeDoPremio(s),
				pedido,
				link,
				print ? 1 : 0,
				print ? 'aguardando_prova' : 'aguardando_aprovacao',
				Date.now(),
				(s.requisitos?.ativo && s.entrou?.[pessoa]) || null,
				print ? novoPrazo(guild.id) : null,
				print ? 0 : 1,
			);
			if (!criou) continue;
			novas++;
			const v = um<Validacao>('SELECT * FROM validacoes WHERE guild = ? AND sorteio = ? AND pessoa = ?', guild.id, s.id, pessoa)!;
			anotar(v, 'ganhou');
			avisar(v.id, print ? 'pedido' : 'analise');
		}
	});
	acertarSorteio(guild.id, s.id);
	return novas;
}

// ---------- A prova ----------

const pasta = (...partes: string[]) => naPastaDeDados('provas-sorteios', ...partes);
export const LIMITE_DA_PROVA = 8 * 1024 * 1024;
/** O que cabe numa mensagem do bot, com folga. */
const LIMITE_JUNTAS = 9 * 1024 * 1024;
export const MAX_IMAGENS = 4;

/** O formato, pelo começo do arquivo: o nome e o tipo que vêm com ele podem mentir. */
function formatoDe(b: Buffer): 'png' | 'jpg' | 'webp' | null {
	if (b.length < 100) return null;
	if (b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return b.readUInt32BE(16) >= 64 && b.readUInt32BE(20) >= 64 ? 'png' : null;
	if (b.readUInt16BE(0) === 0xffd8 && b[2] === 0xff) return 'jpg';
	return b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
}
export function lerProva(nome: string): Buffer | null {
	try {
		return /^[\w-]+\.(?:png|jpg|webp)$/.test(nome) ? fs.readFileSync(pasta(nome)) : null;
	} catch {
		return null;
	}
}

const mega = (n: number) => `${n / 1024 / 1024} MB`;
async function baixar(anexo: { url: string; size: number }): Promise<{ bytes: Buffer; formato: string }> {
	const grande = new ErroDeUsuario(`a imagem passa de ${mega(LIMITE_DA_PROVA)}: envie uma menor`);
	if (anexo.size > LIMITE_DA_PROVA) throw grande;
	const r = await fetch(anexo.url, { signal: AbortSignal.timeout(20_000) });
	if (!r.ok) throw new ErroDeUsuario('não consegui baixar a imagem do Discord: envie de novo');
	const bytes = await lerAte(r, LIMITE_DA_PROVA);
	if (!bytes) throw grande;
	const formato = formatoDe(bytes);
	if (!formato) throw new ErroDeUsuario('esse arquivo não é uma imagem que eu consiga abrir: envie um PNG, JPG ou WEBP');
	return { bytes, formato };
}

/**
 * Guarda as imagens que o ganhador mandou. Enquanto a prova está em análise, outra imagem se junta à mesma tentativa.
 * As antigas nunca são apagadas.
 */
export async function receberProva(guild: Guild, id: number, anexos: readonly { url: string; size: number }[]): Promise<{ validacao: Validacao; juntou: boolean }> {
	if (anexos.length > MAX_IMAGENS) throw new ErroDeUsuario(`envie até ${MAX_IMAGENS} imagens`);
	const baixadas: Awaited<ReturnType<typeof baixar>>[] = [];
	for (const a of anexos) baixadas.push(await baixar(a));
	// Daqui em diante nada espera: a situação que confiro é a de agora
	const v = verValidacao(id, guild.id);
	const juntou = !!v && emAnalise(v) && v.print === 1;
	if (!v || !(juntou || esperaProva(v))) throw new ErroDeUsuario('esta validação não está esperando uma imagem agora');
	const antes = juntou ? provasDe(id).filter((p) => p.tentativa === v.tentativa) : [];
	if (antes.length + baixadas.length > MAX_IMAGENS) throw new ErroDeUsuario(`já tenho ${antes.length} imagens suas, e o limite é ${MAX_IMAGENS}. Espere a análise`);
	if ([...antes.map((p) => p.tamanho), ...baixadas.map((b) => b.bytes.length)].reduce((a, b) => a + b, 0) > LIMITE_JUNTAS) throw new ErroDeUsuario(`as imagens juntas passam de ${mega(LIMITE_JUNTAS)}: envie menos ou menores`);
	const agora = Date.now();
	fs.mkdirSync(pasta(), { recursive: true });
	const nomes = baixadas.map((b) => `${id}-${agora.toString(36)}-${randomBytes(6).toString('hex')}.${b.formato}`);
	baixadas.forEach((b, k) => fs.writeFileSync(pasta(nomes[k]), b.bytes));
	const tentativa = juntou ? v.tentativa : v.tentativa + 1;
	transacao(() => {
		rodar("UPDATE validacoes SET estado = 'prova_recebida', tentativa = ?, prazo = NULL, mudou = 1, cartaoProxima = 0 WHERE id = ?", tentativa, id);
		nomes.forEach((nome, k) => rodar('INSERT INTO provas (arquivo, validacao, tentativa, tamanho, em) VALUES (?, ?, ?, ?, ?)', nome, id, tentativa, baixadas[k].bytes.length, agora));
		anotar({ ...v, tentativa }, 'prova', `${nomes.length} ${nomes.length === 1 ? 'imagem' : 'imagens'}`, v.pessoa, agora);
	});
	const nova = verValidacao(id)!;
	void registrarEvento(guild, 'sorteios.prova', { cor: COR_DO_LOG.neutro, linhas: [...linhasDoRegistro(nova), ['Tentativa', tentativa], ['Imagens', nomes.length]] });
	return { validacao: nova, juntou };
}

/** O cartão chegou ao canal: a prova passa a esperar a decisão. */
export const chegouAoCanal = (id: number) => rodar("UPDATE validacoes SET estado = 'aguardando_aprovacao' WHERE id = ? AND estado = 'prova_recebida'", id);

// ---------- As decisões ----------

export type Decisao = 'aprovada' | 'rejeitada' | 'nova_prova';
const JA_FOI: Partial<Record<Estado, string>> = {
	aprovada: 'esta prova já foi aprovada',
	entregue: 'este prêmio já foi entregue',
	erro_entrega: 'esta prova já foi aprovada: falta só a entrega',
	rejeitada: 'esta prova já foi rejeitada, e o ganhador ainda não mandou outra',
	nova_prova: 'uma nova prova já foi pedida, e o ganhador ainda não mandou',
	aguardando_prova: 'o ganhador ainda não mandou a prova',
	prazo: 'o prazo desta validação terminou',
	cancelada: 'esta validação foi cancelada',
};

/** Por que esta pessoa não pode decidir (null = pode). Vale para todos os botões do cartão. */
export function impedeDecidir(guild: Guild, v: Validacao, pessoa: string): string | null {
	if (pessoa !== principalDe(guild)) return 'só o administrador principal decide sobre os prêmios';
	return pessoa === v.pessoa ? 'você ganhou este sorteio, e ninguém aprova a própria prova. Escolha outro administrador principal ou sorteie outro ganhador' : null;
}

/** Quando uma nova prova pode ser pedida: durante a análise, ou para reabrir o que foi rejeitado ou venceu. */
export const podePedirOutra = (v: Validacao) => emAnalise(v) || v.estado === 'rejeitada' || v.estado === 'prazo';

/**
 * Guarda a decisão e devolve por que não valeu (null = valeu). `versao` é a da prova que a pessoa viu: se chegou outra
 * imagem depois, o botão antigo não vale.
 */
export function decidir(guild: Guild, id: number, versao: number, decisao: Decisao, por: string, motivo: string | null = null): string | null {
	const v = verValidacao(id, guild.id);
	if (!v) return 'não achei esta validação';
	const impede = impedeDecidir(guild, v, por);
	if (impede) return impede;
	if (!(decisao === 'nova_prova' ? podePedirOutra(v) : emAnalise(v))) return JA_FOI[v.estado] ?? 'esta validação já foi concluída';
	if (versao !== versaoDe(id)) return 'chegou outra imagem depois desta tela. Confira o cartão de novo';
	const agora = Date.now();
	const mudou = transacao(() => {
		const n = rodar(
			`UPDATE validacoes SET estado = ?, quem = ?, decidiu = ?, motivo = ?, prazo = ?, print = ?, mudou = 1, cartaoProxima = 0 WHERE id = ? AND estado = ?`,
			decisao,
			por,
			agora,
			motivo,
			decisao === 'aprovada' || (decisao === 'rejeitada' && !lerConfig(guild.id).reenvio) ? null : novoPrazo(guild.id),
			// Pedir uma prova liga o print, mesmo num sorteio que não pedia
			decisao === 'nova_prova' ? 1 : v.print,
			id,
			v.estado,
		);
		if (!n) return false;
		anotar(v, decisao, motivo, por, agora);
		avisar(id, decisao, motivo);
		return true;
	});
	if (!mudou) return 'esta validação mudou agora. Confira o cartão de novo';
	acertarSorteio(guild.id, v.sorteio);
	const TITULO: Record<Decisao, string> = { aprovada: 'Prova aprovada', rejeitada: 'Prova rejeitada', nova_prova: 'Nova prova solicitada' };
	void registrarEvento(guild, 'sorteios.decisao', { titulo: TITULO[decisao], por, cor: { aprovada: COR_DO_LOG.bom, rejeitada: COR_DO_LOG.ruim, nova_prova: COR_DO_LOG.atencao }[decisao], linhas: [...linhasDoRegistro(v), ['Tentativa', v.tentativa], [decisao === 'nova_prova' ? 'O que corrigir' : 'Motivo', motivo && escrito(motivo, 500)]] });
	return null;
}

// ---------- Prazo, cancelamento ----------

/** Quem não mandou a prova a tempo. O sorteio segue: a equipe sorteia outra pessoa ou reabre. */
export function vencerPrazos(guild: Guild): void {
	for (const v of todos<Validacao>(`SELECT * FROM validacoes WHERE guild = ? AND prazo IS NOT NULL AND prazo <= ? AND estado IN ('aguardando_prova', 'nova_prova', 'rejeitada')`, guild.id, Date.now())) {
		transacao(() => {
			rodar("UPDATE validacoes SET estado = 'prazo', mudou = 1, cartaoProxima = 0 WHERE id = ?", v.id);
			anotar(v, 'prazo');
			avisar(v.id, 'prazo');
		});
		acertarSorteio(guild.id, v.sorteio);
		void registrarEvento(guild, 'sorteios.decisao', { titulo: 'Prazo da prova encerrado', por: null, cor: COR_DO_LOG.atencao, linhas: [...linhasDoRegistro(v), ['O que fazer', 'Sorteios → Gerenciar → Sortear outro, ou reabra em Validação de ganhadores']] });
	}
}

/** A equipe apagou o sorteio: o que estava aberto não pode mais ser entregue. O histórico fica. */
export function cancelarDoSorteio(guild: string, sorteio: string, por: string): void {
	for (const v of doSorteio(guild, sorteio).filter(emAberto))
		transacao(() => {
			rodar("UPDATE validacoes SET estado = 'cancelada', quem = ?, prazo = NULL, mudou = 1, cartaoProxima = 0 WHERE id = ?", por, v.id);
			anotar(v, 'cancelada', 'o sorteio foi apagado', por);
			rodar("DELETE FROM avisos WHERE validacao = ? AND estado = 'esperando'", v.id);
		});
}

// ---------- A entrega ----------

/** Como o prêmio vai sair. `porque`: o motivo de ficar com a equipe. */
export function definirMetodo(v: Validacao, metodo: NonNullable<Validacao['metodo']>, porque: string | null = null): void {
	rodar("UPDATE validacoes SET metodo = ?, erro = ?, mudou = 1, cartaoProxima = 0 WHERE id = ? AND estado = 'aprovada'", metodo, porque, v.id);
	// O aviso da aprovação ainda não saiu: ele mesmo já conta. Senão, vai outro
	if (metodo === 'equipe' && !avisosDe(v.id).length) avisar(v.id, 'equipe');
}
export const comecarEntrega = (id: number) => rodar("UPDATE validacoes SET comecou = coalesce(comecou, ?) WHERE id = ? AND estado = 'aprovada'", Date.now(), id);
/** De volta à fila de entrega: a aprovação continua valendo. */
export const tentarDeNovo = (id: number): boolean =>
	rodar("UPDATE validacoes SET estado = 'aprovada', comecou = CASE WHEN metodo = 'estoque' THEN NULL ELSE comecou END, metodo = NULL, vezes = 0, proxima = 0, erro = NULL, mudou = 1, cartaoProxima = 0 WHERE id = ? AND estado = 'erro_entrega'", id) > 0;

export function foiEntregue(guild: Guild, v: Validacao, por: string | null): boolean {
	const n = transacao(() => {
		const mudou = rodar("UPDATE validacoes SET estado = 'entregue', entregue = ?, erro = NULL, mudou = 1, cartaoProxima = 0 WHERE id = ? AND estado IN ('aprovada', 'erro_entrega', 'cancelada')", Date.now(), v.id);
		if (mudou) anotar(v, 'entregue', por ? 'marcada pela equipe' : null, por);
		return mudou;
	});
	if (!n) return false;
	acertarSorteio(guild.id, v.sorteio);
	void registrarEvento(guild, 'sorteios.entregue', { por, cor: COR_DO_LOG.bom, linhas: [...linhasDoRegistro(v), ['Aprovado por', v.quem && `<@${v.quem}>`]] });
	return true;
}

/** `proxima`: quando tento de novo sozinho (null = espera a equipe). */
export function falhouEntrega(guild: Guild, v: Validacao, motivo: string, proxima: number | null): void {
	transacao(() => {
		rodar('UPDATE validacoes SET estado = ?, erro = ?, vezes = vezes + 1, proxima = ?, mudou = 1, cartaoProxima = 0 WHERE id = ?', proxima ? 'aprovada' : 'erro_entrega', motivo, proxima ?? 0, v.id);
		if (!proxima || !v.vezes) anotar(v, 'erro', motivo);
	});
	// O que vou tentar de novo sozinho ainda não é um problema para a equipe
	if (!proxima) void registrarEvento(guild, 'sorteios.premio', { cor: COR_DO_LOG.ruim, linhas: [...linhasDoRegistro(v), ['Motivo', motivo], ['O que fazer', 'Toque em Tentar de novo no cartão do canal de aprovação']] });
}

export const entregasNaHora = (guild: string): Validacao[] => todos<Validacao>("SELECT * FROM validacoes WHERE guild = ? AND estado = 'aprovada' AND (metodo IS NULL OR metodo != 'equipe') AND proxima <= ? ORDER BY id LIMIT 25", guild, Date.now());

// ---------- As DMs ----------

export const avisoPendente = (n: number): Aviso | null => um<Aviso>("SELECT * FROM avisos WHERE n = ? AND estado = 'esperando'", n);
export const avisosNaHora = (guild: string): number[] => todos<{ n: number }>("SELECT avisos.n FROM avisos JOIN validacoes ON validacoes.id = avisos.validacao WHERE guild = ? AND avisos.estado = 'esperando' AND avisos.proxima <= ? ORDER BY avisos.n LIMIT 25", guild, Date.now()).map((a) => a.n);
export const avisosDe = (id: number): number[] => todos<{ n: number }>("SELECT n FROM avisos WHERE validacao = ? AND estado = 'esperando' ORDER BY n", id).map((a) => a.n);
export const comeceiAviso = (n: number) => rodar('UPDATE avisos SET comecou = coalesce(comecou, ?) WHERE n = ?', Date.now(), n);
export const avisoSaiu = (n: number) => rodar("UPDATE avisos SET estado = 'enviado', motivo = NULL WHERE n = ?", n);
export function avisoFalhou(guild: Guild, a: Aviso, v: Validacao, motivo: string, proxima: number | null): void {
	rodar('UPDATE avisos SET estado = ?, vezes = vezes + 1, proxima = ?, motivo = ? WHERE n = ?', proxima ? 'esperando' : 'falhou', proxima ?? 0, motivo, a.n);
	if (proxima) return;
	anotar(v, 'dm', motivo);
	void registrarEvento(guild, 'sorteios.dm', { cor: COR_DO_LOG.atencao, linhas: [...linhasDoRegistro(v), ['Motivo', motivo], ['O que fazer', 'Peça para a pessoa abrir a DM e me mandar uma mensagem: eu respondo com o que falta']] });
}
/** Manda de novo o que o ganhador precisa saber agora. Dá mais prazo, se o dele estava correndo. */
export function avisarDeNovo(v: Validacao): void {
	transacao(() => {
		avisar(v.id, v.estado === 'rejeitada' || v.estado === 'nova_prova' ? v.estado : 'pedido', v.motivo);
		if (v.prazo) rodar('UPDATE validacoes SET prazo = ? WHERE id = ?', novoPrazo(v.guild), v.id);
	});
}

// ---------- O cartão no canal ----------

export const cartoesNaHora = (guild: string, canal: string): number[] =>
	todos<{ id: number }>(
		// Só vai para o canal o que já tem o que decidir; e o que está aberto acompanha a troca de canal
		`SELECT id FROM validacoes WHERE guild = ? AND cartaoProxima <= ? AND ((mudou = 1 AND (mensagem IS NOT NULL OR estado IN (${entre([...EM_ANALISE, 'aprovada', 'erro_entrega'])}))) OR (mensagem IS NOT NULL AND canal != ? AND estado IN (${entre([...EM_ANALISE, 'aprovada', 'erro_entrega'])}))) ORDER BY id LIMIT 25`,
		guild,
		Date.now(),
		canal,
	).map((v) => v.id);
const aparencia = (v: Validacao | null) => v && JSON.stringify([v.estado, v.metodo, v.erro, v.quem, v.decidiu, v.vezes, v.tentativa]);
/** O cartão desta situação (e desta quantidade de imagens) está no canal. Se algo mudou enquanto ele saía, continua na fila. Devolve se está em dia. */
export function mostrei(v: Validacao, versao: number, canal: string, mensagem: string | null): boolean {
	const emDia = aparencia(verValidacao(v.id)) === aparencia(v) && versaoDe(v.id) === versao;
	rodar('UPDATE validacoes SET canal = ?, mensagem = ?, mudou = ?, cartaoVezes = 0, cartaoProxima = 0 WHERE id = ?', canal, mensagem, emDia ? 0 : 1, v.id);
	return emDia;
}
/** Os cartões que esperam decisão são escritos de novo. */
export const refazerCartoes = (guild: string) => rodar(`UPDATE validacoes SET mudou = 1, cartaoProxima = 0 WHERE guild = ? AND mensagem IS NOT NULL AND estado IN (${entre(EM_ANALISE)})`, guild);
export const adiarCartao = (id: number, proxima: number) => rodar('UPDATE validacoes SET mudou = 1, cartaoVezes = cartaoVezes + 1, cartaoProxima = ? WHERE id = ?', proxima, id);
/** Apagaram estas mensagens: as que ainda importam voltam. Devolve quantas. */
export function perderMensagens(guild: string, mensagens: readonly string[]): number {
	let n = 0;
	for (const m of mensagens) n += rodar(`UPDATE validacoes SET mensagem = NULL, mudou = 1, cartaoProxima = 0 WHERE guild = ? AND mensagem = ? AND estado IN (${entre(ABERTOS)})`, guild, m);
	return n;
}

export const servidoresComValidacao = (): string[] =>
	todos<{ guild: string }>(`SELECT DISTINCT guild FROM validacoes WHERE mudou = 1 OR estado IN (${entre(ABERTOS)}) OR id IN (SELECT validacao FROM avisos WHERE estado = 'esperando')`).map((x) => x.guild);
