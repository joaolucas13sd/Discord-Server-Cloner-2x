import { createHash } from 'node:crypto';
import { numeroDaCompra } from '../pedidos/evento';
import type { Valor } from '../util/banco';
import { recuperado, rodar, todos, transacao, um } from './banco';

/**
 * As compras no banco. Uma compra é uma linha só, com o ID dela na loja, e cada conta do Roblox é outra: o site manda um pedido por
 * conta (ROBLOX-0012-1, ROBLOX-0012-2...), e o mesmo pedido nunca vira dois. Pagamento e entrega andam separados: uma conta nasce
 * aguardando a entrega, e só um aviso de entrega muda isso.
 */

export type Pagamento = 'aprovado' | 'reembolsado' | 'cancelado';
export type Entrega = 'aguardando' | 'em_entrega' | 'entregue' | 'cancelada';
/** A mensagem no canal. `sem_aviso` = não era para sair (desligado, ou uma compra antiga). */
export type Aviso = 'esperando' | 'enviado' | 'sem_aviso' | 'falhou';
/** O que a imagem da mensagem mostra: o corpo inteiro, ou só o rosto. */
export type Imagem = 'avatar' | 'rosto';
/** O que um aviso do site fez aqui. */
export type Resultado = 'registrada' | 'completou' | 'atualizou' | 'repetida';

/** Uma conta do Roblox como o site mandou, já conferida. O que não veio é null, e a mensagem não inventa. */
export interface ContaLida {
	usuario: string | null;
	userId: string | null;
	exibicao: string | null;
	avatar: string | null;
	rosto: string | null;
	robux: number | null;
	/** Em centavos. */
	valor: number | null;
	/** O nome do produto, para quando o site não diz quantos Robux são. */
	produto: string | null;
}
export interface CompraLida {
	/** O ID dela na loja, o mesmo em todas as contas. */
	id: string;
	cliente: string | null;
	pessoa: string | null;
	/** Em centavos (null = a soma das contas). */
	total: number | null;
	moeda: string;
	metodo: string | null;
	/** Como os Robux são entregues: "Via Plus". */
	via: string | null;
	aprovado: number;
	/** Quantas contas ela tem. Aqui nunca é menos do que as que já chegaram. */
	quantas: number;
}

export interface Compra extends CompraLida {
	guild: string;
	/** "ROBLOX-0012". null = os pedidos dela não têm um número em comum. */
	numero: string | null;
	recebido: number;
}
export interface Conta extends ContaLida {
	/** Nunca muda. */
	chave: number;
	guild: string;
	compra: string;
	/** O número do pedido desta conta. */
	numero: string;
	/** A posição na compra: 1, 2, 3... */
	n: number;
	/** Vai escondida na mensagem, e é por ela que acho a mensagem no canal. */
	marca: number;
	/** De quem é este User ID no Roblox, quando não é do usuário que o site mandou. É o nome que a mensagem mostra. */
	oficial: string | null;
	conferida: 'falta' | 'certa' | 'nao_existe';
	pagamento: Pagamento;
	entrega: Entrega;
	entregue: number | null;
	/** A do último aviso do site que valeu. */
	sequencia: number;
	aviso: Aviso;
	canal: string | null;
	mensagem: string | null;
	/** Quando comecei a mandar: se caí no meio, procuro no canal antes de repetir. */
	comecou: number | null;
	enviado: number | null;
	/** As falhas seguidas, quando tento de novo e o último motivo. */
	vezes: number;
	proxima: number;
	erro: string | null;
	imagem: Imagem | null;
	/** Os dados mudaram depois que a mensagem saiu. */
	mudou: boolean;
	/** Quando mexer de novo na mensagem que já saiu (null = está pronta), e quantas vezes já tentei. */
	refazer: number | null;
	refeitas: number;
}

// ---------- Ler ----------

type LinhaDaConta = Omit<Conta, 'mudou'> & { mudou: number };
export const lerCompras = (resto: string, ...v: Valor[]): Compra[] => todos<Compra>(`SELECT compras.* FROM compras WHERE ${resto}`, ...v);
export const lerContas = (resto: string, ...v: Valor[]): Conta[] => todos<LinhaDaConta>(`SELECT contas.* FROM contas ${resto}`, ...v).map((l) => ({ ...l, mudou: !!l.mudou }));

export const verCompra = (guild: string, id: string): Compra | null => lerCompras('guild = ? AND id = ?', guild, id)[0] ?? null;
export const contasDa = (c: Pick<Compra, 'guild' | 'id'>): Conta[] => lerContas('WHERE guild = ? AND compra = ? ORDER BY n, chave', c.guild, c.id);
export const verConta = (chave: number): Conta | null => lerContas('WHERE chave = ?', chave)[0] ?? null;

/** A compra deste pedido: pelo ID na loja, pelo número dela ou pelo do próprio pedido. */
const acharCompra = (guild: string, { compra: { id }, numero }: PedidoDaLoja): Compra | null =>
	lerCompras('guild = ? AND (id = ? OR numero = ? OR id IN (SELECT compra FROM contas WHERE guild = ? AND numero = ?)) ORDER BY id = ? DESC LIMIT 1', guild, id, numeroDaCompra(numero), guild, numero, id)[0] ?? null;

// ---------- Gravar ----------

const paraOBanco = (v: unknown): Valor => (typeof v === 'boolean' ? Number(v) : ((v as Valor | undefined) ?? null));
const por = (tabela: 'compras' | 'contas', linha: object) => rodar(`INSERT INTO ${tabela} (${Object.keys(linha).join(', ')}) VALUES (${Object.keys(linha).map(() => '?').join(', ')})`, ...Object.values(linha).map(paraOBanco));
const mudar = (tabela: 'compras' | 'contas', campos: object, onde: string, ...v: Valor[]) => rodar(`UPDATE ${tabela} SET ${Object.keys(campos).map((k) => `${k} = ?`).join(', ')} WHERE ${onde}`, ...Object.values(campos).map(paraOBanco), ...v);

type Mudanca = Partial<Omit<Conta, 'chave' | 'guild' | 'compra' | 'numero' | 'marca'>>;
/** Grava o que mudou na conta, e devolve ela com isso. */
export function gravarConta(c: Conta, campos: Mudanca): Conta {
	mudar('contas', campos, 'chave = ?', c.chave);
	return { ...c, ...campos };
}
export const gravarCompra = (c: Compra, campos: Partial<Omit<Compra, 'guild' | 'id'>>) => mudar('compras', campos, 'guild = ? AND id = ?', c.guild, c.id);

/** Sai do número do pedido, e não da ordem de chegada: se eu perder o banco, a mesma conta ganha a mesma marca, até depois de trocada. */
function novaMarca(guild: string, compra: string, numero: string): number {
	for (let k = 0; ; k++) {
		const marca = 1_000_000_000 + (parseInt(createHash('sha256').update([guild, numero, k].join('|')).digest('hex').slice(0, 12), 16) % 1_000_000_000);
		if (!um('SELECT 1 AS sim FROM contas WHERE guild = ? AND compra = ? AND marca = ?', guild, compra, marca)) return marca;
	}
}
function porConta({ guild, id: compra }: Compra, { numero, conta, n }: PedidoDaLoja, aviso: Aviso) {
	const usadas = contasDa({ guild, id: compra }).map((x) => x.n);
	// Se o banco voltou de uma cópia, o que é novo para mim pode já ter mensagem: procuro no canal antes de mandar
	const comecou = recuperado() ? Date.now() : null;
	por('contas', { guild, compra, n: n && !usadas.includes(n) ? n : Math.max(0, ...usadas) + 1, marca: novaMarca(guild, compra, numero), numero, aviso, comecou, ...conta });
}

/** As mensagens que já saíram (ou que estão saindo agora) precisam mostrar os dados novos: as da compra inteira, ou só a de uma conta. */
const refazerAsEnviadas = ({ guild, id }: Compra, chave: number | null = null) =>
	rodar("UPDATE contas SET mudou = 1, refazer = ?, refeitas = 0 WHERE guild = ? AND compra = ? AND (? IS NULL OR chave = ?) AND (aviso = 'enviado' OR comecou IS NOT NULL)", Date.now(), guild, id, chave, chave);

// ---------- Um pedido do site ----------

/** Um pedido de Robux: uma conta do Roblox de uma compra. */
export interface PedidoDaLoja {
	numero: string;
	/** Cresce a cada mudança do pedido. */
	sequencia: number;
	compra: CompraLida;
	conta: ContaLida;
	/** A posição da conta na compra (null = o site não disse). */
	n: number | null;
	pagamento: Pagamento | null;
	/** Só vem num aviso de entrega: um pagamento aprovado nunca conta como entrega. */
	entrega: Entrega | null;
	entregue: number;
}

/** O que o pedido diz da compra inteira. De um aviso atrasado, só aproveito o que ainda faltava. */
function dadosDaCompra(antes: Compra, contas: readonly Conta[], veio: CompraLida, atrasado: boolean) {
	const vale = <T>(tinha: T | null, chegou: T | null) => (atrasado ? (tinha ?? chegou) : (chegou ?? tinha));
	const [numero, ...outros] = new Set(contas.map((x) => numeroDaCompra(x.numero)));
	return {
		numero: outros.length ? null : numero,
		cliente: vale(antes.cliente, veio.cliente),
		pessoa: vale(antes.pessoa, veio.pessoa),
		total: vale(antes.total, veio.total),
		metodo: vale(antes.metodo, veio.metodo),
		via: vale(antes.via, veio.via),
		quantas: Math.max(antes.quantas, veio.quantas, contas.length),
	};
}

/** É a mesma conta do Roblox? O que guardei pode ter vindo do próprio Roblox: o ID, ou o nome com outras maiúsculas. */
function mesmaConta(guardada: Pick<ContaLida, 'usuario' | 'userId'>, veio: Pick<ContaLida, 'usuario' | 'userId'>): boolean {
	const mesmoNome = guardada.usuario?.toLowerCase() === veio.usuario?.toLowerCase();
	if (veio.userId) return guardada.userId === veio.userId && (mesmoNome || !veio.usuario);
	return veio.usuario ? mesmoNome : !guardada.usuario && !guardada.userId;
}
/** A equipe pode ter trocado a conta do Roblox no site, ou completado uma compra paga sem ela. */
function dadosDoRoblox(antes: Conta, { usuario, userId, exibicao, avatar, rosto }: ContaLida) {
	// A imagem que está na mensagem é da outra conta: qualquer coisa é melhor que ela
	if (!mesmaConta(antes, { usuario, userId })) return { usuario, userId, exibicao, avatar, rosto, oficial: null, conferida: 'falta', imagem: null } as const;
	return { avatar: avatar ?? antes.avatar, rosto: rosto ?? antes.rosto, exibicao: antes.conferida === 'certa' ? antes.exibicao : (exibicao ?? antes.exibicao) };
}

const diferente = <T extends object>(antes: T, depois: Partial<T>) => (Object.keys(depois) as (keyof T)[]).some((k) => antes[k] !== depois[k]);

/** Guarda o que um pedido do site contou. `nova`: pode abrir uma compra ou uma conta, e com qual aviso. null = não é para cá. */
export const guardarDaLoja = (guild: string, p: PedidoDaLoja, nova: Aviso | null): { compra: string; resultado: Resultado } | null =>
	transacao(() => {
		const achada = acharCompra(guild, p);
		const tinha = !!achada && contasDa(achada).some((x) => x.numero === p.numero);
		if (!tinha && !nova) return null;
		if (!achada) por('compras', { guild, ...p.compra, numero: numeroDaCompra(p.numero), recebido: Date.now() });
		const compra = achada ?? verCompra(guild, p.compra.id)!;
		if (!tinha) porConta(compra, p, nova!);
		const contas = contasDa(compra);
		const conta = contas.find((x) => x.numero === p.numero)!;

		// Um aviso atrasado não desfaz o que veio depois dele
		const atrasado = p.sequencia < conta.sequencia;
		const daCompra = dadosDaCompra(compra, contas, p.compra, atrasado);
		const mudouACompra = diferente(compra, daCompra);
		if (mudouACompra) {
			gravarCompra(compra, daCompra);
			refazerAsEnviadas(compra);
		}
		if (atrasado) return { compra: compra.id, resultado: mudouACompra ? 'completou' : 'repetida' };

		const { avatar, rosto, ...roblox } = dadosDoRoblox(conta, p.conta);
		const robux = p.conta.robux ?? conta.robux;
		const dados = { ...roblox, robux, valor: p.conta.valor ?? conta.valor, produto: robux ? null : (p.conta.produto ?? conta.produto) };
		// Uma conta reembolsada só volta a valer por um aviso mais novo
		const pagamento = p.pagamento === 'aprovado' && p.sequencia === conta.sequencia ? conta.pagamento : (p.pagamento ?? conta.pagamento);
		// O que já foi entregue continua entregue, mesmo com o dinheiro devolvido
		const entrega = p.entrega === 'cancelada' && conta.entrega === 'entregue' ? conta.entrega : (p.entrega ?? conta.entrega);
		gravarConta(conta, { ...dados, avatar, rosto, pagamento, entrega, entregue: entrega === 'entregue' ? (conta.entregue ?? p.entregue) : null, sequencia: p.sequencia });

		const mudouAConta = diferente<Conta>(conta, dados);
		if (mudouAConta || pagamento !== conta.pagamento) refazerAsEnviadas(compra, conta.chave);
		const mudouASituacao = pagamento !== conta.pagamento || entrega !== conta.entrega;
		return { compra: compra.id, resultado: !achada ? 'registrada' : !tinha || mudouACompra || mudouAConta ? 'completou' : mudouASituacao ? 'atualizou' : 'repetida' };
	});

/** Antes de mandar as mensagens que faltam (de uma compra, ou de todas), procuro cada uma no canal. */
export const procurarAntes = (guild: string | null = null, compra: string | null = null) =>
	rodar("UPDATE contas SET comecou = ? WHERE (? IS NULL OR guild = ?) AND (? IS NULL OR compra = ?) AND aviso = 'esperando' AND comecou IS NULL", Date.now(), guild, guild, compra, compra);

/** Anota o que um aviso do site fez. Repetido, vale o que ficou da primeira vez. */
export const anotarEvento = (guild: string, id: string, tipo: string, compra: string, resultado: Resultado) =>
	rodar('INSERT INTO eventos (guild, id, tipo, compra, em, resultado) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (guild, id) DO NOTHING', guild, id, tipo, compra, Date.now(), resultado);
