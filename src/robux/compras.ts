import { createHash } from 'node:crypto';
import type { Valor } from '../util/banco';
import { recuperado, rodar, todos, transacao, um } from './banco';

/**
 * As compras no banco. Uma compra é uma linha só, com o ID do pedido na loja: o mesmo pedido nunca vira dois, venha pelo aviso
 * completo do site (robux.purchase.approved) ou pelos Pedidos do site, que mandam uma conta do Roblox por pedido. Pagamento e
 * entrega andam separados: uma compra nasce aguardando a entrega, e só um aviso de entrega muda isso.
 */

export type Origem = 'site' | 'loja';
export type Pagamento = 'aprovado' | 'reembolsado' | 'cancelado';
export type Entrega = 'aguardando' | 'em_entrega' | 'entregue' | 'cancelada';
/** A mensagem no canal. `sem_aviso` = não era para sair (desligado, ou uma compra antiga). */
export type Aviso = 'esperando' | 'enviado' | 'sem_aviso' | 'falhou';
/** O que a imagem da mensagem mostra: o corpo inteiro, ou só o rosto. */
export type Imagem = 'avatar' | 'rosto';
/** O que um aviso do site fez aqui. */
export type Resultado = 'registrada' | 'completou' | 'atualizou' | 'repetida' | 'recusada';

/** Uma conta do Roblox como chegou, já conferida. O que não veio é null, e a mensagem não inventa. */
export interface ContaLida {
	/** O número dela nos Pedidos do site ("ROBLOX-0003"), se cada conta tem o seu. */
	numero: string | null;
	usuario: string | null;
	userId: string | null;
	exibicao: string | null;
	avatar: string | null;
	rosto: string | null;
	robux: number | null;
	/** Em centavos. */
	valor: number | null;
	/** O nome do produto, para quando a quantidade de Robux não veio num campo só dela. */
	produto: string | null;
}
export interface CompraLida {
	/** O ID do pedido na loja. */
	id: string;
	numero: string | null;
	cliente: string | null;
	pessoa: string | null;
	/** Em centavos (null = a soma das contas). */
	total: number | null;
	moeda: string;
	metodo: string | null;
	/** Como os Robux são entregues: "Via Plus". */
	via: string | null;
	aprovado: number;
	teste: boolean;
	contas: ContaLida[];
}

export interface Compra extends Omit<CompraLida, 'contas'> {
	guild: string;
	origem: Origem;
	recebido: number;
	pagamento: Pagamento;
}
export interface Conta extends ContaLida {
	/** Nunca muda, nem quando a numeração muda. */
	chave: number;
	guild: string;
	compra: string;
	/** A posição na compra: 1, 2, 3... */
	n: number;
	/** Vai escondida na mensagem, e é por ela que acho a mensagem no canal. */
	marca: number;
	/** De quem é este User ID no Roblox, quando não é do usuário que o site mandou. É o nome que a mensagem mostra. */
	oficial: string | null;
	conferida: 'falta' | 'certa' | 'nao_existe';
	entrega: Entrega;
	entregue: number | null;
	/** A do último aviso dos Pedidos do site que valeu. */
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

type LinhaDaCompra = Omit<Compra, 'teste'> & { teste: number };
type LinhaDaConta = Omit<Conta, 'mudou'> & { mudou: number };
export const lerCompras = (resto: string, ...v: Valor[]): Compra[] => todos<LinhaDaCompra>(`SELECT compras.* FROM compras WHERE ${resto}`, ...v).map((l) => ({ ...l, teste: !!l.teste }));
export const lerContas = (resto: string, ...v: Valor[]): Conta[] => todos<LinhaDaConta>(`SELECT contas.* FROM contas ${resto}`, ...v).map((l) => ({ ...l, mudou: !!l.mudou }));

export const verCompra = (guild: string, id: string): Compra | null => lerCompras('guild = ? AND id = ?', guild, id)[0] ?? null;
export const contasDa = (c: Pick<Compra, 'guild' | 'id'>): Conta[] => lerContas('WHERE guild = ? AND compra = ? ORDER BY n, chave', c.guild, c.id);
export const verConta = (chave: number): Conta | null => lerContas('WHERE chave = ?', chave)[0] ?? null;

/** A compra com este ID, ou com este número (o da compra ou o de uma conta dela). */
const acharCompra = (guild: string, id: string, numero: string | null): Compra | null =>
	lerCompras('guild = ? AND (id = ? OR id = ? OR numero = ? OR id IN (SELECT compra FROM contas WHERE guild = ? AND numero = ?)) ORDER BY id = ? DESC LIMIT 1', guild, id, numero, numero, guild, numero, id)[0] ?? null;

// ---------- Gravar ----------

const CAMPOS = ['numero', 'usuario', 'userId', 'exibicao', 'avatar', 'rosto', 'robux', 'valor', 'produto'] as const satisfies readonly (keyof ContaLida)[];

type Mudanca = Partial<Omit<Conta, 'chave' | 'guild' | 'compra' | 'marca'>>;
/** Grava o que mudou na conta, e devolve ela com isso. */
export function gravarConta(c: Conta, campos: Mudanca): Conta {
	const nomes = Object.keys(campos) as (keyof Mudanca)[];
	rodar(`UPDATE contas SET ${nomes.map((k) => `${k} = ?`).join(', ')} WHERE chave = ?`, ...nomes.map((k): Valor => (typeof campos[k] === 'boolean' ? Number(campos[k]) : ((campos[k] as Valor | undefined) ?? null))), c.chave);
	return { ...c, ...campos };
}
export const gravarMetodo = (c: Compra, metodo: string) => rodar('UPDATE compras SET metodo = ? WHERE guild = ? AND id = ?', metodo, c.guild, c.id);

function porCompra(guild: string, c: CompraLida, origem: Origem) {
	rodar(
		'INSERT INTO compras (guild, id, numero, origem, cliente, pessoa, total, moeda, metodo, via, aprovado, recebido, teste) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
		guild, c.id, c.numero, origem, c.cliente, c.pessoa, c.total, c.moeda, c.metodo, c.via, c.aprovado, Date.now(), Number(c.teste),
	);
}
/** Sai do pedido e da conta, e não da ordem em que chegaram: se eu perder o banco, a mesma conta ganha a mesma marca. */
function novaMarca(guild: string, compra: string, c: ContaLida): number {
	for (let k = 0; ; k++) {
		const conta = [guild, compra, c.usuario?.toLowerCase() ?? c.userId ?? c.numero, k].join('|');
		const marca = 1_000_000_000 + (parseInt(createHash('sha256').update(conta).digest('hex').slice(0, 12), 16) % 1_000_000_000);
		// A mesma conta pode aparecer duas vezes na compra
		if (!um('SELECT 1 AS sim FROM contas WHERE guild = ? AND compra = ? AND marca = ?', guild, compra, marca)) return marca;
	}
}
function porConta(guild: string, compra: string, n: number, c: ContaLida, aviso: Aviso) {
	// Se o banco voltou de uma cópia, o que é novo para mim pode já ter mensagem: procuro no canal antes de mandar
	const comecou = recuperado() ? Date.now() : null;
	rodar(`INSERT INTO contas (guild, compra, n, marca, aviso, comecou, ${CAMPOS.join(', ')}) VALUES (?, ?, ?, ?, ?, ?, ${CAMPOS.map(() => '?').join(', ')})`, guild, compra, n, novaMarca(guild, compra, c), aviso, comecou, ...CAMPOS.map((k) => c[k]));
}
/** As mensagens que já saíram desta compra (ou que estão saindo agora) precisam mostrar os dados novos. */
const refazerAsEnviadas = (guild: string, compra: string) => rodar("UPDATE contas SET mudou = 1, refazer = ?, refeitas = 0 WHERE guild = ? AND compra = ? AND (aviso = 'enviado' OR comecou IS NOT NULL)", Date.now(), guild, compra);

const mesmoNome = (a: string | null, b: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const mesmaConta = (a: ContaLida, b: ContaLida) => (!!a.numero && a.numero === b.numero) || (a.userId && b.userId ? a.userId === b.userId : mesmoNome(a.usuario, b.usuario));

/** Chegou o aviso completo de uma compra que eu tinha montado com os Pedidos do site: acerto os dados e a lista de contas. */
function completar(antes: Compra, c: CompraLida, aviso: Aviso) {
	const { guild } = antes;
	rodar(
		"UPDATE compras SET id = ?, numero = ?, origem = 'site', cliente = ?, pessoa = ?, total = ?, moeda = ?, metodo = ?, via = ?, aprovado = ? WHERE guild = ? AND id = ?",
		c.id, c.numero ?? antes.numero, c.cliente ?? antes.cliente, c.pessoa ?? antes.pessoa, c.total, c.moeda, c.metodo ?? antes.metodo, c.via ?? antes.via, c.aprovado, guild, antes.id,
	);
	const sobram = contasDa({ guild, id: c.id });
	const pares = c.contas.map((nova) => {
		const k = sobram.findIndex((x) => mesmaConta(x, nova));
		return { nova, velha: k < 0 ? undefined : sobram.splice(k, 1)[0] };
	});
	// O nome pode ter vindo diferente nos dois avisos: as que sobraram seguem a ordem
	for (const par of pares) par.velha ??= sobram.shift();
	pares.forEach(({ nova, velha }, k) => {
		if (velha) gravarConta(velha, { ...nova, numero: nova.numero ?? velha.numero, n: k + 1, oficial: null, conferida: 'falta' });
		else porConta(guild, c.id, k + 1, nova, aviso);
	});
	// Uma que o site não tem mais: se já virou mensagem, continua no fim da lista
	let n = pares.length;
	for (const x of sobram) {
		if (x.aviso === 'enviado') gravarConta(x, { n: ++n });
		else rodar('DELETE FROM contas WHERE chave = ?', x.chave);
	}
	refazerAsEnviadas(guild, c.id);
}

/** Guarda uma compra do aviso completo. Repetida, não muda nada. */
export const guardarDoSite = (guild: string, c: CompraLida, aviso: Aviso): Resultado =>
	transacao(() => {
		// A que veio antes pode não ter o ID da loja: aí o ID dela é o número
		const antes = verCompra(guild, c.id) ?? (c.numero ? verCompra(guild, c.numero) : null);
		if (antes?.origem === 'site') return 'repetida';
		if (antes) {
			completar(antes, c, aviso);
			return 'completou';
		}
		porCompra(guild, c, 'site');
		c.contas.forEach((x, k) => porConta(guild, c.id, k + 1, x, aviso));
		return 'registrada';
	});

/** Um pedido de Robux dos Pedidos do site: sempre uma conta só. */
export interface PedidoDaLoja {
	numero: string;
	/** Cresce a cada mudança do pedido. */
	sequencia: number;
	compra: Omit<CompraLida, 'contas'>;
	conta: ContaLida;
	pagamento: Pagamento | null;
	/** Só vem num aviso de entrega: um pagamento aprovado nunca conta como entrega. */
	entrega: Entrega | null;
	entregue: number | null;
}

/** Quais contas da compra são deste pedido. */
function contasDoPedido(c: Compra, contas: readonly Conta[], p: PedidoDaLoja): Conta[] {
	const dele = contas.filter((x) => x.numero === p.numero);
	if (dele.length) return dele;
	const semNumero = contas.filter((x) => !x.numero);
	const iguais = c.numero === p.numero ? [] : semNumero.filter((x) => mesmaConta(x, p.conta));
	return iguais.length ? iguais : semNumero;
}

/** Guarda o que os Pedidos do site contaram. `nova`: pode abrir uma compra, e com qual aviso. null = não é para cá. */
export const guardarDaLoja = (guild: string, p: PedidoDaLoja, nova: Aviso | null): { compra: string; resultado: Resultado } | null =>
	transacao(() => {
		const antes = acharCompra(guild, p.compra.id, p.numero);
		let resultado: Resultado = 'repetida';
		if (!antes) {
			if (!nova) return null;
			porCompra(guild, { ...p.compra, contas: [] }, 'loja');
			porConta(guild, p.compra.id, 1, p.conta, nova);
			resultado = 'registrada';
		}
		const compra = antes ?? verCompra(guild, p.compra.id)!;
		let contas = contasDa(compra);
		if (compra.origem === 'loja' && contas.every((x) => x.numero && x.numero !== p.numero)) {
			// Outro pedido da mesma compra é outra conta. O número é de cada uma, e o ID da loja vale para todas
			if (!nova) return null;
			refazerAsEnviadas(guild, compra.id);
			porConta(guild, compra.id, contas.length + 1, p.conta, nova);
			rodar('UPDATE compras SET numero = NULL WHERE guild = ? AND id = ?', guild, compra.id);
			contas = contasDa(compra);
			resultado = 'completou';
		}
		let pagamento = compra.pagamento;
		for (const c of contasDoPedido(compra, contas, p)) {
			// Um aviso atrasado não desfaz o que veio depois dele
			if (p.sequencia < c.sequencia) continue;
			// O que já foi entregue continua entregue, mesmo com o dinheiro devolvido
			const entrega = p.entrega === 'cancelada' && c.entrega === 'entregue' ? c.entrega : (p.entrega ?? c.entrega);
			gravarConta(c, { sequencia: p.sequencia, entrega, entregue: entrega === 'entregue' ? (c.entregue ?? p.entregue ?? Date.now()) : null });
			pagamento = p.pagamento ?? pagamento;
			if (resultado === 'repetida' && (entrega !== c.entrega || pagamento !== compra.pagamento)) resultado = 'atualizou';
		}
		if (pagamento !== compra.pagamento) {
			rodar('UPDATE compras SET pagamento = ? WHERE guild = ? AND id = ?', pagamento, guild, compra.id);
			refazerAsEnviadas(guild, compra.id);
		}
		rodar('UPDATE compras SET pessoa = COALESCE(pessoa, ?), cliente = COALESCE(cliente, ?) WHERE guild = ? AND id = ?', p.compra.pessoa, p.compra.cliente, guild, compra.id);
		return { compra: compra.id, resultado };
	});

/** Antes de mandar as mensagens que faltam (de uma compra, ou de todas), procuro cada uma no canal. */
export const procurarAntes = (guild: string | null = null, compra: string | null = null) =>
	rodar("UPDATE contas SET comecou = ? WHERE (? IS NULL OR guild = ?) AND (? IS NULL OR compra = ?) AND aviso = 'esperando' AND comecou IS NULL", Date.now(), guild, guild, compra, compra);

// ---------- Os avisos do site ----------

/** Anota o que um aviso fez. Repetido, vale o que ficou da primeira vez; um recusado pode voltar corrigido. */
export const anotarEvento = (guild: string, evento: string, tipo: string, compra: string | null, resultado: Resultado, motivo: string | null = null) =>
	rodar(
		"INSERT INTO eventos (guild, id, tipo, compra, em, resultado, motivo) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (guild, id) DO UPDATE SET tipo = excluded.tipo, compra = excluded.compra, em = excluded.em, resultado = excluded.resultado, motivo = excluded.motivo WHERE eventos.resultado = 'recusada'",
		guild, evento, tipo, compra, Date.now(), resultado, motivo,
	);
