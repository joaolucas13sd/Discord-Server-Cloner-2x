import { randomUUID } from 'node:crypto';
import { formatarPreco } from '../loja/ereemby';
import type { Valor } from '../util/banco';
import { quantoTempo } from '../util/texto';
import { rodar, todos, transacao, um } from './banco';
import { DIA, MINUTO, esperaAntesDeGuardar, guardarCanais, lerConfig } from './dados';

/**
 * Os pedidos de Nitro no banco: um por linha, com a situação, o canal, o que já aconteceu com ele e os avisos que ainda
 * não chegaram ao site. Cada mudança grava tudo junto, ou nada: um reinício no meio não perde nem repete.
 */

export type Situacao = 'aguardando' | 'em_atendimento' | 'em_entrega' | 'problema' | 'entregue' | 'cancelado';

/** `nome` é o da equipe; `cliente`, o que aparece no Status da mensagem. */
export const SITUACOES: Record<Situacao, { emoji: string; nome: string; cliente: string }> = {
	aguardando: { emoji: '🟡', nome: 'Aguardando entrega', cliente: 'Pagamento confirmado, aguardando entrega' },
	em_atendimento: { emoji: '🔵', nome: 'Em atendimento', cliente: 'Em atendimento' },
	em_entrega: { emoji: '🟣', nome: 'Em processo de entrega', cliente: 'Entrega em andamento' },
	problema: { emoji: '🔴', nome: 'Problema na entrega', cliente: 'Problema na entrega, a equipe está resolvendo' },
	entregue: { emoji: '🟢', nome: 'Entregue', cliente: 'Entregue' },
	cancelado: { emoji: '⚫', nome: 'Cancelado', cliente: 'Cancelado' },
};
export const ehSituacao = (v: string): v is Situacao => Object.hasOwn(SITUACOES, v);
const NA_FILA: readonly Situacao[] = ['aguardando', 'em_atendimento', 'em_entrega', 'problema'];
/** Ainda espera a entrega? */
export const naFila = (s: Situacao) => NA_FILA.includes(s);

export interface ItemNitro {
	produto: string;
	opcao: string | null;
	quantidade: number;
}
/** O que o site mandou, já conferido. O que ele não informou é null. */
export interface PedidoDoSite {
	id: string;
	/** Cresce a cada aviso do mesmo pedido. */
	sequencia: number;
	pago: boolean;
	/** Por que não vale mais: "pagamento reembolsado". */
	motivo: string | null;
	aprovado: number;
	pessoa: string | null;
	cliente: string | null;
	itens: ItemNitro[];
	/** Em centavos. */
	total: number | null;
	moeda: string;
}
export interface PedidoNitro extends Omit<PedidoDoSite, 'motivo'> {
	guild: string;
	situacao: Situacao;
	/** O problema, ou por que foi cancelado. */
	motivo: string | null;
	criado: number;
	mudou: number;
	encerrado: number | null;
	/** Quem cuida (ou cuidou) da entrega. */
	entregador: string | null;
	canal: string | null;
	mensagem: string | null;
	/** O que a mensagem mostra agora, resumido: igual, não preciso editar. */
	cartao: string | null;
	/** O cliente já vê o canal? 'fora' = ele não está no servidor. */
	acesso: 'falta' | 'tem' | 'fora';
	/** O cliente de antes, quando ele troca de conta no site: perde o acesso. */
	sair: string | null;
	/** Os cargos que eu pus no canal. */
	cargos: string[];
	/** O que falta dizer ao cliente no canal: que ele pode entrar, ou que o pedido foi entregue. */
	dizer: 'chegou' | 'entregue' | null;
	/** O canal já está na categoria dos finalizados. */
	arquivado: boolean;
	/** Quantas vezes criei o canal. */
	criacoes: number;
	/** O canal mostra a versão `feito`. Diferente de `versao`, tem algo nele para acertar. */
	versao: number;
	feito: number;
	/** As falhas seguidas, quando tento de novo e o último motivo. */
	vezes: number;
	proxima: number;
	erro: string | null;
	/** Quando o canal é arquivado (ou apagado, conforme os ajustes), e quando um arquivado some. */
	guardar: number | null;
	apagar: number | null;
	teste: boolean;
}

type Linha = Omit<PedidoNitro, 'itens' | 'cargos' | 'pago' | 'arquivado' | 'teste'> & { itens: string; cargos: string; pago: number; arquivado: number; teste: number };
const abrirLinha = (l: Linha): PedidoNitro => ({ ...l, itens: JSON.parse(l.itens) as ItemNitro[], cargos: JSON.parse(l.cargos) as string[], pago: !!l.pago, arquivado: !!l.arquivado, teste: !!l.teste });
const varios = (onde: string, ...v: Valor[]) => todos<Linha>(`SELECT * FROM pedidos WHERE ${onde}`, ...v).map(abrirLinha);
const DA_FILA = `situacao IN (${NA_FILA.map((s) => `'${s}'`).join(', ')})`;

export const verPedido = (guildId: string, id: string): PedidoNitro | null => varios('guild = ? AND id = ?', guildId, id)[0] ?? null;
export const pedidoDoCanal = (guildId: string, canalId: string): PedidoNitro | null => varios('guild = ? AND canal = ?', guildId, canalId)[0] ?? null;

type Campos = Partial<Pick<PedidoNitro, 'canal' | 'mensagem' | 'cartao' | 'acesso' | 'sair' | 'cargos' | 'dizer' | 'arquivado' | 'criacoes' | 'feito' | 'vezes' | 'proxima' | 'erro' | 'guardar' | 'apagar'>>;
const paraGravar = (v: Campos[keyof Campos]): Valor => (Array.isArray(v) ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : (v ?? null));
/** Grava o que mudou no canal, e devolve o pedido com isso. A situação só muda por `mudarSituacao`. */
export function gravar(p: PedidoNitro, campos: Campos): PedidoNitro {
	const nomes = Object.keys(campos) as (keyof Campos)[];
	rodar(`UPDATE pedidos SET ${nomes.map((n) => `${n} = ?`).join(', ')} WHERE guild = ? AND id = ?`, ...nomes.map((n) => paraGravar(campos[n])), p.guild, p.id);
	if ('canal' in campos) atualizarCanais(p.guild);
	return { ...p, ...campos };
}
export const atualizarCanais = (guildId: string) => guardarCanais(guildId, todos<{ canal: string }>('SELECT canal FROM pedidos WHERE guild = ? AND canal IS NOT NULL ORDER BY criado', guildId).map((x) => x.canal));

const REFAZER = 'versao = versao + 1, vezes = 0, proxima = 0, erro = NULL';
/** Os textos ou a cor mudaram: a mensagem de quem ainda espera é refeita. */
export const refazerPendentes = (guildId: string) => rodar(`UPDATE pedidos SET ${REFAZER} WHERE guild = ? AND canal IS NOT NULL AND ${DA_FILA}`, guildId);
/** Os canais (também os arquivados) que ainda não estão com estes cargos são acertados. */
export const conferirCargos = (guildId: string, cargos: readonly string[]) => rodar(`UPDATE pedidos SET ${REFAZER} WHERE guild = ? AND canal IS NOT NULL AND cargos <> ? AND versao = feito`, guildId, JSON.stringify(cargos));
/** Algo no canal deste pedido precisa ser acertado. */
export const refazer = (p: PedidoNitro) => rodar(`UPDATE pedidos SET ${REFAZER} WHERE guild = ? AND id = ?`, p.guild, p.id);
/** A pessoa pediu para criar o canal de novo, mesmo depois de ele ter sido apagado várias vezes. */
export const pedirCanal = (guildId: string, id: string) => rodar(`UPDATE pedidos SET criacoes = 0, ${REFAZER} WHERE guild = ? AND id = ?`, guildId, id);
/** Alguém entrou no servidor (ou saiu dele). Devolve os pedidos dela que ainda esperam a entrega. */
export function mudarPresenca(guildId: string, pessoa: string, entrou: boolean): string[] {
	const [de, para] = entrou ? ['fora', 'falta'] : ['tem', 'fora'];
	const quais = varios(`guild = ? AND pessoa = ? AND acesso = ? AND ${DA_FILA}`, guildId, pessoa, de).map((p) => p.id);
	for (const id of quais) rodar(`UPDATE pedidos SET acesso = ?, ${REFAZER} WHERE guild = ? AND id = ?`, para, guildId, id);
	return quais;
}
/** O canal não existe mais. O pedido continua igual, e o canal é criado de novo se ele ainda espera a entrega. */
export function perderCanal(p: PedidoNitro): PedidoNitro {
	refazer(p);
	return gravar({ ...p, versao: p.versao + 1 }, { canal: null, mensagem: null, cartao: null, cargos: [], arquivado: false, guardar: null, apagar: null, acesso: p.acesso === 'tem' ? 'falta' : p.acesso });
}
/** Alguém apagou a mensagem principal. */
export const perderMensagem = (p: PedidoNitro) => rodar(`UPDATE pedidos SET cartao = NULL, ${REFAZER} WHERE guild = ? AND id = ?`, p.guild, p.id);
/**
 * O prazo dos canais arquivados mudou (0 = nunca somem), e vale também para os que já estão lá. Quem já passou dele fica
 * mais um dia: dá tempo de voltar atrás. Devolve quantos são esses.
 */
export function mudarPrazoDosArquivados(guildId: string, dias: number): number {
	const amanha = Date.now() + DIA;
	rodar('UPDATE pedidos SET apagar = CASE WHEN ? = 0 THEN NULL ELSE MAX(encerrado + ?, ?) END WHERE guild = ? AND arquivado = 1 AND canal IS NOT NULL', dias, dias * DIA, amanha, guildId);
	return um<{ n: number }>('SELECT COUNT(*) AS n FROM pedidos WHERE guild = ? AND apagar = ?', guildId, amanha)?.n ?? 0;
}
/** Um pedido de teste não deixa nada para trás. */
export function esquecerTeste(p: PedidoNitro) {
	if (!p.teste) return;
	transacao(() => {
		rodar('DELETE FROM pedidos WHERE guild = ? AND id = ?', p.guild, p.id);
		rodar('DELETE FROM historico WHERE guild = ? AND pedido = ?', p.guild, p.id);
	});
	atualizarCanais(p.guild);
}

// ---------- O histórico ----------

const TIPOS = { recebido: 'pedido', canal: 'canal', situacao: 'editar', notificacao: 'notificar', cliente: 'usuario', site: 'link', falha: 'aviso' } as const;
type TipoDoHistorico = keyof typeof TIPOS;
export const iconeDoHistorico = (t: string) => TIPOS[Object.hasOwn(TIPOS, t) ? (t as TipoDoHistorico) : 'situacao'];
export interface NoHistorico {
	n: number;
	em: number;
	tipo: string;
	/** Quem fez (null = o bot ou o site). */
	por: string | null;
	texto: string;
}
export const anotar = (p: Pick<PedidoNitro, 'guild' | 'id'>, tipo: TipoDoHistorico, texto: string, por: string | null = null) =>
	void rodar('INSERT INTO historico (guild, pedido, em, tipo, por, texto) VALUES (?, ?, ?, ?, ?, ?)', p.guild, p.id, Date.now(), tipo, por, texto.slice(0, 1500));
export const NO_HISTORICO = 8;
/** Do mais novo para o mais velho. */
export const historicoDe = (p: Pick<PedidoNitro, 'guild' | 'id'>, pagina: number) => ({
	total: um<{ n: number }>('SELECT COUNT(*) AS n FROM historico WHERE guild = ? AND pedido = ?', p.guild, p.id)?.n ?? 0,
	itens: todos<NoHistorico>('SELECT n, em, tipo, por, texto FROM historico WHERE guild = ? AND pedido = ? ORDER BY n DESC LIMIT ? OFFSET ?', p.guild, p.id, NO_HISTORICO, pagina * NO_HISTORICO),
});

// ---------- Mudar a situação ----------

/** Para onde um pedido pode ir. O que já terminou só volta com quem cuida da fila (src/nitro/equipe.ts). */
const DESTINOS: Record<Situacao, readonly Situacao[]> = {
	aguardando: ['em_atendimento', 'em_entrega', 'problema', 'entregue', 'cancelado'],
	em_atendimento: ['em_entrega', 'problema', 'aguardando', 'entregue', 'cancelado'],
	em_entrega: ['em_atendimento', 'problema', 'aguardando', 'entregue', 'cancelado'],
	problema: ['em_atendimento', 'em_entrega', 'aguardando', 'entregue', 'cancelado'],
	entregue: ['aguardando', 'problema'],
	cancelado: ['aguardando'],
};
/** Se o pagamento voltou para o cliente, o pedido não volta para a fila. */
export const destinosDe = (p: PedidoNitro): readonly Situacao[] => (p.pago ? DESTINOS[p.situacao] : []);

function situar(p: PedidoNitro, para: Situacao, motivo: string | null, texto: string, por: string | null = null) {
	const agora = Date.now();
	const fim = !naFila(para);
	const espera = esperaAntesDeGuardar(lerConfig(p.guild));
	const dados: Record<string, Valor> = {
		situacao: para,
		motivo,
		mudou: agora,
		encerrado: fim ? agora : null,
		guardar: fim && espera !== null ? agora + espera * MINUTO : null,
		apagar: null,
		dizer: para === 'entregue' ? 'entregue' : null,
		// Quem mexeu por último cuida; devolver para a fila deixa sem ninguém. O site não cuida de nada
		entregador: para === 'aguardando' ? null : (por ?? p.entregador),
		// Um canal que volta dos finalizados: o cliente precisa voltar a escrever nele
		acesso: !fim && p.arquivado && p.acesso === 'tem' ? 'falta' : p.acesso,
	};
	const nomes = Object.keys(dados);
	rodar(`UPDATE pedidos SET ${nomes.map((n) => `${n} = ?`).join(', ')}, ${REFAZER} WHERE guild = ? AND id = ?`, ...Object.values(dados), p.guild, p.id);
	anotar(p, 'situacao', texto, por);
}

/** A equipe muda a situação. Grava junto o histórico e o aviso para o site. */
export function mudarSituacao(guildId: string, id: string, para: Situacao, quem: { id: string; nome: string }, motivo: string | null = null): { pedido: PedidoNitro; antes: PedidoNitro } | { erro: string } {
	return transacao(() => {
		const antes = verPedido(guildId, id);
		if (!antes) return { erro: 'esse pedido não está mais guardado' };
		if (antes.situacao === para) return { erro: `esse pedido já está como **${SITUACOES[para].nome}**${antes.entregador ? `, com <@${antes.entregador}>` : ''}, desde <t:${Math.floor((antes.encerrado ?? antes.mudou) / 1000)}:f>` };
		if (!antes.pago) return { erro: 'o site avisou que esse pagamento foi devolvido: o pedido não volta para a fila' };
		if (!destinosDe(antes).includes(para)) return { erro: `um pedido **${SITUACOES[antes.situacao].nome}** não muda para **${SITUACOES[para].nome}**` };
		situar(antes, para, motivo, `${SITUACOES[antes.situacao].nome} → ${SITUACOES[para].nome}${motivo ? `: ${motivo}` : ''}`, quem.id);
		const pedido = verPedido(guildId, id)!;
		avisarSite(pedido, antes.situacao, quem);
		return { pedido, antes };
	});
}

// ---------- O que o site manda ----------

export type Recebido = 'novo' | 'mudou' | 'cancelado' | 'depois' | 'repetido';
/**
 * Guarda o que o site mandou. Um aviso repetido não muda nada, e um pedido não pago nunca entra na fila. 'cancelado' = o
 * pagamento voltou; 'depois' = voltou, mas o pedido já estava entregue.
 */
export function receber(guildId: string, x: PedidoDoSite, teste = false): Recebido {
	return transacao(() => {
		const agora = Date.now();
		const antes = verPedido(guildId, x.id);
		const itens = JSON.stringify(x.itens);
		if (!antes) {
			// Um cancelamento que chega antes da compra também fica: a compra atrasada (sequência menor) não abre nada
			const dados: Record<string, Valor> = {
				guild: guildId, id: x.id, sequencia: x.sequencia, situacao: x.pago ? 'aguardando' : 'cancelado', motivo: x.pago ? null : x.motivo, pago: Number(x.pago), pessoa: x.pessoa, cliente: x.cliente,
				itens, total: x.total, moeda: x.moeda, aprovado: x.aprovado, criado: agora, mudou: agora, encerrado: x.pago ? null : agora, teste: Number(teste),
			};
			const nomes = Object.keys(dados);
			rodar(`INSERT INTO pedidos (${nomes.join(', ')}) VALUES (${nomes.map(() => '?').join(', ')})`, ...Object.values(dados));
			anotar({ guild: guildId, id: x.id }, 'recebido', !x.pago ? `O site avisou antes da compra: ${x.motivo}` : teste ? 'Pedido de teste criado' : 'Pagamento aprovado: o site mandou o pedido');
			return x.pago ? 'novo' : 'repetido';
		}
		if (x.sequencia <= antes.sequencia) return 'repetido';
		const trocou = x.pessoa !== antes.pessoa;
		rodar(
			`UPDATE pedidos SET sequencia = ?, pago = ?, pessoa = ?, sair = ?, acesso = ?, cliente = ?, itens = ?, total = ?, moeda = ?, aprovado = ?, mudou = ?, ${REFAZER} WHERE guild = ? AND id = ?`,
			x.sequencia, Number(x.pago), x.pessoa, trocou ? (antes.pessoa ?? antes.sair) : antes.sair, trocou ? 'falta' : antes.acesso, x.cliente, itens, x.total, x.moeda, x.aprovado || antes.aprovado, agora, guildId, x.id,
		);
		if (trocou) anotar(antes, 'cliente', x.pessoa ? `O Discord do cliente no site agora é <@${x.pessoa}>` : 'O cliente desconectou o Discord no site');
		if (x.pago === antes.pago) return 'mudou';
		const depois = verPedido(guildId, x.id)!;
		if (x.pago) {
			if (antes.situacao === 'cancelado') situar(depois, 'aguardando', null, 'O site confirmou o pagamento de novo');
			return 'mudou';
		}
		if (antes.situacao === 'entregue') {
			anotar(antes, 'site', `Depois da entrega, o site avisou: ${x.motivo}`);
			return 'depois';
		}
		if (antes.situacao === 'cancelado') return 'mudou';
		situar(depois, 'cancelado', x.motivo, `Cancelado pelo site: ${x.motivo}`);
		return 'cancelado';
	});
}

// ---------- Os avisos para o site ----------

/** Põe na fila o que aconteceu com o pedido: outra situação ou, com a mesma, o canal dele. Um de teste não existe no site. */
export function avisarSite(p: PedidoNitro, anterior: Situacao, quem: { id: string; nome: string } | null = null) {
	if (p.teste) return;
	const aviso = {
		id: `ntb_${randomUUID()}`,
		pedido_id: p.id,
		situacao: p.situacao,
		anterior,
		em: new Date(anterior === p.situacao ? Date.now() : p.mudou).toISOString(),
		atendente: quem && { id: quem.id, nome: quem.nome.slice(0, 80) },
		motivo: p.motivo,
		canal: p.canal && { id: p.canal, url: `https://discord.com/channels/${p.guild}/${p.canal}` },
	};
	rodar('INSERT INTO saida (guild, pedido, dados) VALUES (?, ?, ?)', p.guild, p.id, JSON.stringify(aviso));
}
export const proximoAviso = (guildId: string) => um<{ n: number; pedido: string; dados: string }>('SELECT n, pedido, dados FROM saida WHERE guild = ? ORDER BY n LIMIT 1', guildId);
export const tirarDaSaida = (n: number) => rodar('DELETE FROM saida WHERE n = ?', n);
export const quantosNaSaida = (guildId: string) => um<{ n: number }>('SELECT COUNT(*) AS n FROM saida WHERE guild = ?', guildId)?.n ?? 0;

// ---------- O que falta fazer ----------

/** Os que têm algo para acertar no Discord: o canal, quem vê, a mensagem. Do mais antigo para o mais novo. */
export const paraArrumar = (guildId: string) => varios(`guild = ? AND versao <> feito AND proxima <= ? AND (canal IS NOT NULL OR ${DA_FILA}) ORDER BY aprovado LIMIT 25`, guildId, Date.now());
/** Os terminados cujo canal já pode ser arquivado ou apagado. */
export const paraGuardar = (guildId: string) => varios(`guild = ? AND canal IS NOT NULL AND NOT ${DA_FILA} AND proxima <= ? AND (guardar <= ? OR apagar <= ?) ORDER BY encerrado LIMIT 10`, guildId, Date.now(), Date.now(), Date.now());
export const comCanal = (guildId: string) => varios('guild = ? AND canal IS NOT NULL', guildId);
export const osDeTeste = (guildId: string) => varios('guild = ? AND teste = 1', guildId);
/** Os servidores com algo no banco: mesmo com a fila desligada, o que está aberto continua funcionando. */
export const servidoresComPedidos = () => todos<{ guild: string }>('SELECT DISTINCT guild FROM pedidos').map((x) => x.guild);

// ---------- A fila, para a equipe ----------

export const FILTROS = {
	fila: { nome: 'Todos os pendentes', onde: `${DA_FILA} ORDER BY aprovado` },
	aguardando: { nome: 'Aguardando entrega', onde: "situacao = 'aguardando' ORDER BY aprovado" },
	andamento: { nome: 'Em andamento', onde: "situacao IN ('em_atendimento', 'em_entrega') ORDER BY aprovado" },
	problema: { nome: 'Com problema', onde: "situacao = 'problema' ORDER BY aprovado" },
	entregues: { nome: 'Entregues', onde: "situacao = 'entregue' ORDER BY encerrado DESC" },
	cancelados: { nome: 'Cancelados', onde: "situacao = 'cancelado' ORDER BY encerrado DESC" },
} as const;
export type Filtro = keyof typeof FILTROS;
export const ehFiltro = (v: string): v is Filtro => Object.hasOwn(FILTROS, v);
export const NA_PAGINA = 8;
export const listar = (guildId: string, filtro: Filtro, pagina: number, quantos = NA_PAGINA) => ({
	total: um<{ n: number }>(`SELECT COUNT(*) AS n FROM pedidos WHERE guild = ? AND ${FILTROS[filtro].onde}`, guildId)?.n ?? 0,
	itens: varios(`guild = ? AND ${FILTROS[filtro].onde} LIMIT ? OFFSET ?`, guildId, quantos, pagina * quantos),
});
/** Pelo ID inteiro ou por um pedaço dele, com "#", "_" ou "-" (como no nome do canal). */
export function procurar(guildId: string, termo: string): PedidoNitro[] {
	const t = termo.trim().replace(/^#/, '').replace(/_/g, '-');
	return /^[\w-]{3,60}$/.test(t) ? varios("guild = ? AND REPLACE(id, '_', '-') LIKE '%' || ? || '%' ORDER BY aprovado DESC LIMIT 25", guildId, t) : [];
}

export interface Contas extends Record<Situacao, number> {
	/** Os entregues nos últimos 30 dias, e quanto eles esperaram em média (ms). */
	recentes: number;
	media: number | null;
	/** Quando foi aprovado o pendente mais antigo. */
	maisAntigo: number | null;
	comErro: number;
}
/** Os números da fila. Pedidos de teste não contam. */
export function contar(guildId: string): Contas {
	const contas: Contas = { aguardando: 0, em_atendimento: 0, em_entrega: 0, problema: 0, entregue: 0, cancelado: 0, recentes: 0, media: null, maisAntigo: null, comErro: 0 };
	for (const l of todos<{ situacao: Situacao; n: number }>('SELECT situacao, COUNT(*) AS n FROM pedidos WHERE guild = ? AND teste = 0 GROUP BY situacao', guildId)) contas[l.situacao] = l.n;
	const media = um<{ n: number; ms: number | null }>("SELECT COUNT(*) AS n, AVG(encerrado - aprovado) AS ms FROM pedidos WHERE guild = ? AND situacao = 'entregue' AND teste = 0 AND encerrado > ?", guildId, Date.now() - 30 * DIA);
	const fila = um<{ antigo: number | null }>(`SELECT MIN(aprovado) AS antigo FROM pedidos WHERE guild = ? AND ${DA_FILA} AND teste = 0`, guildId);
	const erros = um<{ n: number }>('SELECT COUNT(*) AS n FROM pedidos WHERE guild = ? AND erro IS NOT NULL', guildId);
	return { ...contas, recentes: media?.n ?? 0, media: media?.ms ?? null, maisAntigo: fila?.antigo ?? null, comErro: erros?.n ?? 0 };
}

// ---------- Em texto ----------

/** "AM_b25b4a1b-2dc4-…" → "AM-b25b4a1b": o começo do ID, para o nome do canal e as listas. */
export function idCurto(id: string): string {
	const [, letras, resto] = /^([a-z]{1,8})[_-]+(.+)$/i.exec(id) ?? [];
	const primeiro = (resto ?? id).split(/[_-]/)[0].slice(0, 20);
	return letras ? `${letras}-${primeiro}` : primeiro;
}
/** "1x DISCORD NITRO - 1 MÊS", uma linha por item. */
export const linhasDosItens = (p: Pick<PedidoNitro, 'itens'>) => p.itens.map((x) => `${x.quantidade}x ${x.produto}${x.opcao ? ` - ${x.opcao}` : ''}`);
export const valorDe = (p: Pick<PedidoNitro, 'total' | 'moeda'>) => (p.total === null ? null : formatarPreco(p.total, p.moeda));
/** Há quanto tempo espera; o que já terminou mostra quanto esperou. */
export const esperaDe = (p: Pick<PedidoNitro, 'aprovado' | 'encerrado'>) => quantoTempo(Math.max(0, (p.encerrado ?? Date.now()) - p.aprovado));
