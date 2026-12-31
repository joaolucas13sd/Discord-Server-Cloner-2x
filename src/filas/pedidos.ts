import { randomUUID } from 'node:crypto';
import { formatarPreco } from '../loja/ereemby';
import type { Valor } from '../util/banco';
import { plural, quantoTempo } from '../util/texto';
import { bancoDa } from './banco';
import { DIA, MINUTO, esperaAntesDeGuardar, guardarCanais, lerConfig } from './dados';
import type { Fila, Item } from './fila';
import { nomeNoSite } from './todas';

/**
 * Os pedidos de uma fila no banco dela: um por linha, com a situação, o canal, o que já aconteceu com ele e os avisos que ainda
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
	itens: Item[];
	/** Em centavos. */
	total: number | null;
	moeda: string;
	/** O convite do servidor do cliente, e quantos impulsos são. Só nas filas que entregam num servidor. */
	servidor?: string | null;
	impulsos?: number | null;
	/** Como a entrega está no painel do site, e quando ele disse. */
	entrega?: { situacao: Situacao; em: number } | null;
}
/** Como sei de quem é uma compra que o site mandou sem o Discord: o cliente confirmou o e-mail dela, ou o site disse que é dele. */
export type Prova = 'email' | 'site';
export interface Pedido extends Omit<PedidoDoSite, 'motivo' | 'entrega' | 'servidor' | 'impulsos'> {
	/** A fila dele. */
	fila: Fila;
	guild: string;
	situacao: Situacao;
	/** O problema, ou por que foi cancelado. */
	motivo: string | null;
	criado: number;
	mudou: number;
	encerrado: number | null;
	/** Quem cuida (ou cuidou) da entrega. */
	entregador: string | null;
	/** Quem começou a entrega, e quando. */
	iniciador: string | null;
	iniciado: number | null;
	servidor: string | null;
	/** O primeiro convite que o site mandou: ele pode mudar depois. */
	servidorNaCompra: string | null;
	impulsos: number | null;
	/** A última mudança feita no Discord, e a situação que o site conhece. */
	mexido: number;
	noSite: Situacao | null;
	noSiteEm: number;
	canal: string | null;
	mensagem: string | null;
	/** O que a mensagem mostra agora, resumido: igual, não preciso editar. */
	cartao: string | null;
	/** O cliente já vê o canal? 'fora' = ele não está no servidor. */
	acesso: 'falta' | 'tem' | 'fora';
	/** O cliente foi achado aqui, e não veio no aviso da compra (null = veio, ou ainda não sei quem é). */
	achado: Prova | null;
	/** Quem perde o acesso: o cliente que trocou de conta no site, ou o presenteador. Mais de um, com vírgula. */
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
	/** O ID do presente no site (null = compra comum). Num presente, `pessoa` é o presenteador até ele dizer quem recebeu. */
	presente: string | null;
	/** O número da compra, quando não é o do pedido: a mesma compra com mais de um presente. */
	compra: string | null;
	/** "<produto>/<opção>": falta conferir na loja se a entrega é mesmo manual. */
	conferir: string | null;
	presenteador: string | null;
	presenteadorNome: string | null;
	presenteado: string | null;
	presenteadoNome: string | null;
	/** Quando o atendimento passou para o presenteado, e quem fez. */
	transferido: number | null;
	transferidoPor: string | null;
	/** A entrega (ou a volta dela) ainda não está na Central de entregas. */
	registrar: boolean;
	/** A mensagem no canal da equipe, o canal dela, o que ela mostra e as falhas seguidas. */
	quadro: string | null;
	quadroCanal: string | null;
	quadroCartao: string | null;
	quadroFeito: string | null;
	quadroVezes: number;
	quadroProxima: number;
}

type Linha = Omit<Pedido, 'fila' | 'itens' | 'cargos' | 'pago' | 'arquivado' | 'teste' | 'registrar'> & { itens: string; cargos: string; pago: number; arquivado: number; teste: number; registrar: number };
const abrirLinha = (f: Fila, l: Linha): Pedido => ({ ...l, fila: f, itens: JSON.parse(l.itens) as Item[], cargos: JSON.parse(l.cargos) as string[], pago: !!l.pago, arquivado: !!l.arquivado, teste: !!l.teste, registrar: !!l.registrar });
const varios = (f: Fila, onde: string, ...v: Valor[]) => bancoDa(f).todos<Linha>(`SELECT * FROM pedidos WHERE ${onde}`, ...v).map((l) => abrirLinha(f, l));
const DA_FILA = `situacao IN (${NA_FILA.map((s) => `'${s}'`).join(', ')})`;

export const verPedido = (f: Fila, guildId: string, id: string): Pedido | null => varios(f, 'guild = ? AND id = ?', guildId, id)[0] ?? null;
export const pedidoDoCanal = (f: Fila, guildId: string, canalId: string): Pedido | null => varios(f, 'guild = ? AND canal = ?', guildId, canalId)[0] ?? null;

type Campos = Partial<Pick<Pedido, 'canal' | 'mensagem' | 'cartao' | 'acesso' | 'sair' | 'cargos' | 'dizer' | 'arquivado' | 'criacoes' | 'feito' | 'vezes' | 'proxima' | 'erro' | 'guardar' | 'apagar' | 'conferir' | 'registrar' | 'quadro' | 'quadroCanal' | 'quadroCartao' | 'quadroFeito' | 'quadroVezes' | 'quadroProxima'>>;
const paraGravar = (v: Campos[keyof Campos]): Valor => (Array.isArray(v) ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : (v ?? null));
/** Grava o que mudou no canal, e devolve o pedido com isso. A situação só muda por `mudarSituacao`. */
export function gravar(p: Pedido, campos: Campos): Pedido {
	const nomes = Object.keys(campos) as (keyof Campos)[];
	bancoDa(p.fila).rodar(`UPDATE pedidos SET ${nomes.map((n) => `${n} = ?`).join(', ')} WHERE guild = ? AND id = ?`, ...nomes.map((n) => paraGravar(campos[n])), p.guild, p.id);
	if ('canal' in campos) atualizarCanais(p.fila, p.guild);
	return { ...p, ...campos };
}
export const atualizarCanais = (f: Fila, guildId: string) => guardarCanais(f, guildId, bancoDa(f).todos<{ canal: string }>('SELECT canal FROM pedidos WHERE guild = ? AND canal IS NOT NULL ORDER BY criado', guildId).map((x) => x.canal));

const REFAZER = 'versao = versao + 1, vezes = 0, proxima = 0, erro = NULL';
/** Os textos ou a cor mudaram: a mensagem de quem ainda espera é refeita. */
export const refazerPendentes = (f: Fila, guildId: string) => bancoDa(f).rodar(`UPDATE pedidos SET ${REFAZER} WHERE guild = ? AND canal IS NOT NULL AND ${DA_FILA}`, guildId);
/** Os canais (também os arquivados) que ainda não estão com estes cargos são acertados. */
export const conferirCargos = (f: Fila, guildId: string, cargos: readonly string[]) => bancoDa(f).rodar(`UPDATE pedidos SET ${REFAZER} WHERE guild = ? AND canal IS NOT NULL AND cargos <> ? AND versao = feito`, guildId, JSON.stringify(cargos));
/** Algo no canal deste pedido precisa ser acertado. */
export const refazer = (p: Pedido) => bancoDa(p.fila).rodar(`UPDATE pedidos SET ${REFAZER} WHERE guild = ? AND id = ?`, p.guild, p.id);
/** A pessoa pediu para criar o canal de novo, mesmo depois de ele ter sido apagado várias vezes. */
export const pedirCanal = (f: Fila, guildId: string, id: string) => bancoDa(f).rodar(`UPDATE pedidos SET criacoes = 0, ${REFAZER} WHERE guild = ? AND id = ?`, guildId, id);
/** Alguém entrou no servidor (ou saiu dele). Devolve os pedidos dela que ainda esperam a entrega. */
export function mudarPresenca(f: Fila, guildId: string, pessoa: string, entrou: boolean): string[] {
	const [de, para] = entrou ? ['fora', 'falta'] : ['tem', 'fora'];
	const quais = varios(f, `guild = ? AND pessoa = ? AND acesso = ? AND ${DA_FILA}`, guildId, pessoa, de).map((p) => p.id);
	for (const id of quais) bancoDa(f).rodar(`UPDATE pedidos SET acesso = ?, ${REFAZER} WHERE guild = ? AND id = ?`, para, guildId, id);
	return quais;
}
/** Os pedidos que esperam a entrega sem ninguém saber de quem são. Num presente, quem diz é o presenteador. */
const SEM_DONO = `pessoa IS NULL AND presente IS NULL AND pago = 1 AND teste = 0 AND ${DA_FILA}`;
export const semDono = (f: Fila, guildId: string): string[] => bancoDa(f).todos<{ id: string }>(`SELECT id FROM pedidos WHERE guild = ? AND ${SEM_DONO}`, guildId).map((x) => x.id);
/** Este pedido é desta pessoa: ela ganha o canal. null = ele já tem dono, ou não espera mais. */
export function darDono(f: Fila, guildId: string, id: string, pessoa: string, prova: Prova): Pedido | null {
	return bancoDa(f).transacao(() => {
		if (!bancoDa(f).rodar(`UPDATE pedidos SET pessoa = ?, achado = ?, acesso = 'falta', mudou = ?, ${REFAZER} WHERE guild = ? AND id = ? AND ${SEM_DONO}`, pessoa, prova, Date.now(), guildId, id)) return null;
		const p = verPedido(f, guildId, id)!;
		anotar(p, 'cliente', prova === 'email' ? `<@${pessoa}> confirmou o e-mail da compra num ticket` : `A conta do site de <@${pessoa}> é a desta compra`);
		return p;
	});
}
/** Os pedidos desta compra que ainda esperam a entrega. */
export const ligadosACompra = (f: Fila, guildId: string, compra: string): Pedido[] => varios(f, `guild = ? AND (id = ? OR compra = ?) AND ${DA_FILA}`, guildId, compra, compra);
/** O canal não existe mais. O pedido continua igual, e o canal é criado de novo se ele ainda espera a entrega. */
export function perderCanal(p: Pedido): Pedido {
	refazer(p);
	return gravar({ ...p, versao: p.versao + 1 }, { canal: null, mensagem: null, cartao: null, cargos: [], arquivado: false, guardar: null, apagar: null, acesso: p.acesso === 'tem' ? 'falta' : p.acesso });
}
/** Alguém apagou a mensagem principal. */
export const perderMensagem = (p: Pedido) => bancoDa(p.fila).rodar(`UPDATE pedidos SET cartao = NULL, ${REFAZER} WHERE guild = ? AND id = ?`, p.guild, p.id);
/**
 * O prazo dos canais arquivados mudou (0 = nunca somem), e vale também para os que já estão lá. Quem já passou dele fica
 * mais um dia: dá tempo de voltar atrás. Devolve quantos são esses.
 */
export function mudarPrazoDosArquivados(f: Fila, guildId: string, dias: number): number {
	const amanha = Date.now() + DIA;
	bancoDa(f).rodar('UPDATE pedidos SET apagar = CASE WHEN ? = 0 THEN NULL ELSE MAX(encerrado + ?, ?) END WHERE guild = ? AND arquivado = 1 AND canal IS NOT NULL', dias, dias * DIA, amanha, guildId);
	return bancoDa(f).um<{ n: number }>('SELECT COUNT(*) AS n FROM pedidos WHERE guild = ? AND apagar = ?', guildId, amanha)?.n ?? 0;
}
/** Um pedido de teste não deixa nada para trás. */
export const esquecerTeste = (p: Pedido) => void (p.teste && esquecer(p));
/** Some com o pedido e o histórico dele: um de teste, ou um presente que não é desta fila. */
export function esquecer(p: Pedido) {
	const { rodar, transacao } = bancoDa(p.fila);
	transacao(() => {
		rodar('DELETE FROM pedidos WHERE guild = ? AND id = ?', p.guild, p.id);
		rodar('DELETE FROM historico WHERE guild = ? AND pedido = ?', p.guild, p.id);
	});
	atualizarCanais(p.fila, p.guild);
}

// ---------- O histórico ----------

const TIPOS = { recebido: 'pedido', canal: 'canal', situacao: 'editar', notificacao: 'notificar', cliente: 'usuario', presente: 'presente', site: 'link', falha: 'aviso' } as const;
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
export const anotar = (p: Pick<Pedido, 'fila' | 'guild' | 'id'>, tipo: TipoDoHistorico, texto: string, por: string | null = null) =>
	void bancoDa(p.fila).rodar('INSERT INTO historico (guild, pedido, em, tipo, por, texto) VALUES (?, ?, ?, ?, ?, ?)', p.guild, p.id, Date.now(), tipo, por, texto.slice(0, 1500));
export const NO_HISTORICO = 8;
/** Do mais novo para o mais velho. */
export const historicoDe = (p: Pick<Pedido, 'fila' | 'guild' | 'id'>, pagina: number) => ({
	total: bancoDa(p.fila).um<{ n: number }>('SELECT COUNT(*) AS n FROM historico WHERE guild = ? AND pedido = ?', p.guild, p.id)?.n ?? 0,
	itens: bancoDa(p.fila).todos<NoHistorico>('SELECT n, em, tipo, por, texto FROM historico WHERE guild = ? AND pedido = ? ORDER BY n DESC LIMIT ? OFFSET ?', p.guild, p.id, NO_HISTORICO, pagina * NO_HISTORICO),
});

// ---------- Mudar a situação ----------

const EM_ANDAMENTO: readonly Situacao[] = ['em_atendimento', 'em_entrega'];
const emAndamento = (s: Situacao) => EM_ANDAMENTO.includes(s);

/** Para onde um pedido pode ir. O que já terminou só volta com quem cuida da fila (src/filas/equipe.ts). */
const DESTINOS: Record<Situacao, readonly Situacao[]> = {
	aguardando: ['em_atendimento', 'em_entrega', 'problema', 'entregue', 'cancelado'],
	em_atendimento: ['em_entrega', 'problema', 'aguardando', 'entregue', 'cancelado'],
	em_entrega: ['em_atendimento', 'problema', 'aguardando', 'entregue', 'cancelado'],
	problema: ['em_atendimento', 'em_entrega', 'aguardando', 'entregue', 'cancelado'],
	entregue: ['aguardando', 'problema'],
	cancelado: ['aguardando'],
};
/** Se o pagamento voltou para o cliente, o pedido não volta para a fila. */
export const destinosDe = (p: Pedido): readonly Situacao[] => (p.pago ? DESTINOS[p.situacao] : []);

/** `noPainel` = a equipe mudou pelo painel do site: não sei quem foi. */
function situar(p: Pedido, para: Situacao, motivo: string | null, texto: string, por: string | null = null, noPainel = false) {
	const agora = Date.now();
	const comecou = por !== null && EM_ANDAMENTO.includes(para) && p.iniciador !== por;
	const fim = !naFila(para);
	const dados: Record<string, Valor> = {
		situacao: para,
		motivo,
		mudou: agora,
		encerrado: fim ? agora : null,
		guardar: fim ? agora + esperaAntesDeGuardar(lerConfig(p.fila, p.guild)) * MINUTO : null,
		apagar: null,
		dizer: para === 'entregue' ? 'entregue' : null,
		registrar: Number(!p.teste && (p.registrar || para === 'entregue' || p.situacao === 'entregue')),
		// Quem mexeu por último cuida; devolver para a fila deixa sem ninguém. O site não cuida de nada
		entregador: para === 'aguardando' || (noPainel && para === 'entregue') ? null : (por ?? p.entregador),
		iniciador: para === 'aguardando' ? null : comecou ? por : p.iniciador,
		iniciado: para === 'aguardando' ? null : comecou ? agora : p.iniciado,
		mexido: por ? agora : p.mexido,
		// Um canal que volta dos finalizados: o cliente precisa voltar a escrever nele
		acesso: !fim && p.arquivado && p.acesso === 'tem' ? 'falta' : p.acesso,
	};
	const nomes = Object.keys(dados);
	bancoDa(p.fila).rodar(`UPDATE pedidos SET ${nomes.map((n) => `${n} = ?`).join(', ')}, ${REFAZER} WHERE guild = ? AND id = ?`, ...Object.values(dados), p.guild, p.id);
	anotar(p, 'situacao', texto, por);
}

/** A equipe muda a situação. Grava junto o histórico e o aviso para o site. */
export function mudarSituacao(f: Fila, guildId: string, id: string, para: Situacao, quem: { id: string; nome: string }, motivo: string | null = null): { pedido: Pedido; antes: Pedido } | { erro: string } {
	return bancoDa(f).transacao(() => {
		const antes = verPedido(f, guildId, id);
		if (!antes) return { erro: 'esse pedido não está mais guardado' };
		if (antes.situacao === para) return { erro: `esse pedido já está como **${SITUACOES[para].nome}**${antes.entregador ? `, com <@${antes.entregador}>` : ''}, desde <t:${Math.floor((antes.encerrado ?? antes.mudou) / 1000)}:f>` };
		if (!antes.pago) return { erro: 'o site avisou que esse pagamento foi devolvido: o pedido não volta para a fila' };
		if (!destinosDe(antes).includes(para)) return { erro: `um pedido **${SITUACOES[antes.situacao].nome}** não muda para **${SITUACOES[para].nome}**` };
		situar(antes, para, motivo, `${SITUACOES[antes.situacao].nome} → ${SITUACOES[para].nome}${motivo ? `: ${motivo}` : ''}`, quem.id);
		const pedido = verPedido(f, guildId, id)!;
		avisarSite(pedido, antes.situacao, quem);
		return { pedido, antes };
	});
}

// ---------- O que o site manda ----------

export type Recebido = 'novo' | 'mudou' | 'cancelado' | 'depois' | 'situacao' | 'repetido';
/**
 * Guarda o que o site mandou. Um aviso repetido não muda nada, e um pedido não pago nunca entra na fila. 'cancelado' = o
 * pagamento voltou; 'depois' = voltou, mas o pedido já estava entregue; 'situacao' = a equipe mudou pelo painel do site.
 */
export function receber(f: Fila, guildId: string, x: PedidoDoSite, teste = false): Recebido {
	return bancoDa(f).transacao(() => {
		const r = guardarDoSite(f, guildId, x, teste);
		const p = r !== 'repetido' && x.entrega ? verPedido(f, guildId, x.id) : null;
		return p && mudouNoPainel(p, x.entrega!) ? 'situacao' : r;
	});
}

const mesmaSituacao = (a: Situacao | null, b: Situacao) => a === b || (!!a && emAndamento(a) && emAndamento(b));
/**
 * O aviso traz a situação do painel do site. Só vale como mudança se for outra que a última que o site conhecia, e se ninguém
 * mexeu aqui depois dela: a daqui ainda vai chegar lá, e o site também fica com a mais nova.
 */
function mudouNoPainel(p: Pedido, { situacao, em }: NonNullable<PedidoDoSite['entrega']>): boolean {
	if (em < p.mexido) return false;
	// A mesma de antes não é uma mudança, nem deixa mais velha a daqui que o site ainda vai receber
	if (mesmaSituacao(p.noSite, situacao)) return false;
	bancoDa(p.fila).rodar('UPDATE pedidos SET noSite = ?, noSiteEm = ? WHERE guild = ? AND id = ?', situacao, em, p.guild, p.id);
	if (!p.pago || mesmaSituacao(p.situacao, situacao)) return false;
	const motivo = situacao === 'problema' ? 'informado no painel do site' : situacao === 'cancelado' ? 'cancelado no painel do site' : null;
	situar(p, situacao, motivo, `${SITUACOES[p.situacao].nome} → ${SITUACOES[situacao].nome}, pelo painel do site`, null, true);
	return true;
}

/** O convite chegou, ou é outro. */
function anotarServidor(antes: Pedido, novo: string | null | undefined) {
	if (novo && novo !== antes.servidor) anotar(antes, 'cliente', antes.servidor ? `O convite do servidor mudou: ${antes.servidor} → ${novo}` : `O convite do servidor chegou: ${novo}`);
}

function guardarDoSite(f: Fila, guildId: string, x: PedidoDoSite, teste: boolean): Recebido {
	const { rodar } = bancoDa(f);
	const agora = Date.now();
	const antes = verPedido(f, guildId, x.id);
	const itens = JSON.stringify(x.itens);
	if (!antes) {
		// Um cancelamento que chega antes da compra também fica: a compra atrasada (sequência menor) não abre nada
		const dados: Record<string, Valor> = {
			guild: guildId, id: x.id, sequencia: x.sequencia, situacao: x.pago ? 'aguardando' : 'cancelado', motivo: x.pago ? null : x.motivo, pago: Number(x.pago), pessoa: x.pessoa, cliente: x.cliente,
			itens, total: x.total, moeda: x.moeda, aprovado: x.aprovado, criado: agora, mudou: agora, encerrado: x.pago ? null : agora, teste: Number(teste),
			servidor: x.servidor ?? null, servidorNaCompra: x.servidor ?? null, impulsos: x.impulsos ?? null,
		};
		const nomes = Object.keys(dados);
		rodar(`INSERT INTO pedidos (${nomes.join(', ')}) VALUES (${nomes.map(() => '?').join(', ')})`, ...Object.values(dados));
		anotar({ fila: f, guild: guildId, id: x.id }, 'recebido', !x.pago ? `O site avisou antes da compra: ${x.motivo}` : teste ? 'Pedido de teste criado' : ['Pagamento aprovado: o site mandou o pedido', x.impulsos && plural(x.impulsos, 'impulso', 'impulsos'), x.servidor].filter(Boolean).join(' · '));
		return x.pago ? 'novo' : 'repetido';
	}
	if (x.sequencia <= antes.sequencia) return 'repetido';
	// Num presente, quem comprou é o presenteador: o atendimento que já passou para o presenteado não volta
	const { presente, transferido } = antes;
	// Quem achei aqui continua enquanto o site não disser outro: para ele, a compra segue sem Discord
	const dono = transferido ? antes.pessoa : (x.pessoa ?? (presente || antes.achado ? antes.pessoa : null));
	const trocou = dono !== antes.pessoa;
	const comprador = presente ? (x.pessoa ?? antes.presenteador) : null;
	rodar(
		`UPDATE pedidos SET sequencia = ?, pago = ?, pessoa = ?, achado = ?, sair = ?, acesso = ?, cliente = ?, itens = ?, total = ?, moeda = ?, aprovado = ?, mudou = ?, presenteador = ?, presenteadorNome = ?, conferir = NULL, servidor = COALESCE(?, servidor), servidorNaCompra = COALESCE(servidorNaCompra, ?), impulsos = COALESCE(?, impulsos), ${REFAZER} WHERE guild = ? AND id = ?`,
		x.sequencia, Number(x.pago), dono, x.pessoa ? null : antes.achado, trocou ? comMais(antes.sair, antes.pessoa) : antes.sair, trocou ? 'falta' : antes.acesso, transferido ? antes.cliente : x.cliente, itens, x.total, x.moeda, x.aprovado || antes.aprovado, agora,
		comprador, presente ? (x.cliente ?? antes.presenteadorNome) : null, x.servidor ?? null, x.servidor ?? null, x.impulsos ?? null, guildId, x.id,
	);
	anotarServidor(antes, x.servidor);
	// O presente chegou antes do pedido: só agora o site conhece este, e precisa saber como ele está
	if (antes.sequencia < 0) avisarSite(verPedido(f, guildId, x.id)!, 'aguardando');
	if (comprador !== antes.presenteador) anotar(antes, 'presente', `O Discord do presenteador no site agora é <@${comprador}>`);
	else if (trocou) anotar(antes, 'cliente', x.pessoa ? `O Discord do cliente no site agora é <@${x.pessoa}>` : 'O cliente desconectou o Discord no site');
	if (x.pago === antes.pago) return 'mudou';
	const depois = verPedido(f, guildId, x.id)!;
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
}

// ---------- Presentes ----------

/** Quem ainda precisa perder o acesso, com mais um. */
const comMais = (sair: string | null, pessoa: string | null) => [...new Set([...(sair?.split(',') ?? []), ...(pessoa ? [pessoa] : [])])].join(',') || null;

export interface PresenteDaFila {
	id: string;
	/** A compra, se o site disse qual é. */
	pedido: string | null;
	item: Item;
	/** "<produto>/<opção>" no site. */
	produto: string;
	em: number;
	valor: { centavos: number; moeda: string } | null;
	comprador: { nome: string | null; discord: string | null };
}
/**
 * Um presente que alguém comprou. Se a compra já está na fila, ela vira o presente, no mesmo canal; senão entra agora, e o aviso
 * da compra que chegar depois encontra este pedido. O mesmo presente de novo não muda nada.
 */
export function receberPresente(f: Fila, guildId: string, x: PresenteDaFila, teste = false): { r: 'novo' | 'virou' | 'terminado' | 'repetido'; id: string } {
	const { rodar, transacao } = bancoDa(f);
	return transacao(() => {
		const ja = varios(f, 'guild = ? AND presente = ?', guildId, x.id)[0];
		if (ja) return { r: 'repetido', id: ja.id };
		const compra = x.pedido ? verPedido(f, guildId, x.pedido) : null;
		const { nome, discord } = x.comprador;
		if (compra && !compra.presente) {
			if (!naFila(compra.situacao)) {
				const texto = `O site avisou que esta compra é um presente, mas o pedido já estava como ${SITUACOES[compra.situacao].nome}`;
				if (!historicoDe(compra, 0).itens.some((h) => h.texto === texto)) anotar(compra, 'presente', texto);
				return { r: 'terminado', id: compra.id };
			}
			// O canal ganha o nome e o cartão de presente, e o presenteador é avisado
			const quem = compra.pessoa ?? discord;
			rodar(`UPDATE pedidos SET presente = ?, pessoa = ?, presenteador = ?, presenteadorNome = ?, acesso = 'falta', ${REFAZER} WHERE guild = ? AND id = ?`, x.id, quem, quem, compra.cliente ?? nome, guildId, compra.id);
			anotar(compra, 'presente', 'O site avisou que esta compra é um presente: falta dizer quem recebeu');
			return { r: 'virou', id: compra.id };
		}
		const id = x.pedido && !compra ? x.pedido : x.id;
		const agora = Date.now();
		const dados: Record<string, Valor> = {
			// Menor que qualquer sequência do site: o aviso da compra, se vier, completa este pedido
			guild: guildId, id, sequencia: -1, situacao: 'aguardando', pago: 1, pessoa: discord, cliente: nome, itens: JSON.stringify([x.item]), total: x.valor?.centavos ?? null, moeda: x.valor?.moeda ?? 'BRL', aprovado: x.em, criado: agora, mudou: agora,
			teste: Number(teste), presente: x.id, compra: compra ? x.pedido : null, conferir: teste ? null : x.produto, presenteador: discord, presenteadorNome: nome,
		};
		const nomes = Object.keys(dados);
		rodar(`INSERT INTO pedidos (${nomes.join(', ')}) VALUES (${nomes.map(() => '?').join(', ')})`, ...Object.values(dados));
		anotar({ fila: f, guild: guildId, id }, 'recebido', teste ? 'Presente de teste criado' : 'O site avisou de um presente comprado para outra pessoa');
		return { r: 'novo', id };
	});
}
/** Os outros presentes da mesma compra: cada um tem o próprio canal e o próprio presenteado. */
export const outrosDaCompra = (p: Pedido): number =>
	p.presente ? (bancoDa(p.fila).um<{ n: number }>('SELECT COUNT(*) AS n FROM pedidos WHERE guild = ? AND id <> ? AND (compra = ? OR id = ?)', p.guild, p.id, p.compra ?? p.id, p.compra ?? p.id)?.n ?? 0) : 0;

/** O pedido deste presente (null = ele não abriu canal nesta fila). */
export const doPresente = (f: Fila, guildId: string, presente: string): Pedido | null => varios(f, 'guild = ? AND presente = ?', guildId, presente)[0] ?? null;

/** Por que esta pessoa não pode mudar o presenteado agora (null = pode). */
export function impedeTransferir(p: Pedido, cuida: boolean): string | null {
	if (!p.presente) return 'esse pedido não é um presente';
	if (!p.pago) return 'o site avisou que esse pagamento foi devolvido';
	if (!naFila(p.situacao)) return `esse pedido já está como **${SITUACOES[p.situacao].nome}**`;
	return p.transferido && !cuida ? `o presenteado já foi identificado: <@${p.presenteado}>. Se foi engano, peça à equipe para corrigir` : null;
}
/**
 * O atendimento passa do presenteador para o presenteado: ele vira o cliente do pedido, e o canal muda de dono. Uma vez só; quem
 * cuida da fila corrige um engano, e tudo fica no histórico.
 */
export function transferir(f: Fila, guildId: string, id: string, para: { id: string; nome: string }, quem: { id: string; cuida: boolean }): { pedido: Pedido; antes: Pedido } | { erro: string } {
	const { rodar, transacao } = bancoDa(f);
	return transacao(() => {
		const antes = verPedido(f, guildId, id);
		if (!antes) return { erro: 'esse pedido não está mais guardado' };
		const erro = !quem.cuida && antes.presenteador !== quem.id ? 'só quem comprou o presente diz quem recebeu' : impedeTransferir(antes, quem.cuida);
		if (erro) return { erro };
		if (para.id === antes.presenteador) return { erro: quem.id === para.id ? 'você não pode escolher você mesmo: diga quem recebeu o presente' : 'essa pessoa é quem comprou o presente: escolha quem recebeu' };
		if (para.id === antes.presenteado) return { erro: `<@${para.id}> já é quem recebeu este presente` };
		const agora = Date.now();
		rodar(
			`UPDATE pedidos SET pessoa = ?, cliente = ?, presenteado = ?, presenteadoNome = ?, transferido = ?, transferidoPor = ?, sair = ?, acesso = 'falta', mudou = ?, ${REFAZER} WHERE guild = ? AND id = ?`,
			para.id, para.nome, para.id, para.nome, agora, quem.id, comMais(antes.sair, antes.pessoa), agora, guildId, id,
		);
		anotar(antes, 'presente', antes.transferido ? `Presenteado corrigido: <@${antes.presenteado}> → <@${para.id}>` : `Atendimento transferido: ${antes.presenteador ? `<@${antes.presenteador}>` : (antes.presenteadorNome ?? 'o presenteador')} → <@${para.id}>`, quem.id);
		return { pedido: verPedido(f, guildId, id)!, antes };
	});
}

// ---------- Os avisos para o site ----------

/** Põe na fila o que aconteceu com o pedido: outra situação ou, com a mesma, o canal dele. Um de teste não existe no site. */
export function avisarSite(p: Pedido, anterior: Situacao, quem: { id: string; nome: string } | null = null) {
	// Um presente que o site ainda não mandou para a fila também não: ele fica sabendo quando a compra chegar
	if (p.teste || p.sequencia < 0) return;
	const aviso = {
		id: `ntb_${randomUUID()}`,
		...nomeNoSite(p.fila),
		pedido_id: p.id,
		situacao: p.situacao,
		anterior,
		em: new Date(Date.now()).toISOString(),
		atendente: quem && { id: quem.id, nome: quem.nome.slice(0, 80) },
		motivo: p.motivo,
		canal: p.canal && { id: p.canal, url: `https://discord.com/channels/${p.guild}/${p.canal}` },
	};
	bancoDa(p.fila).rodar('INSERT INTO saida (guild, pedido, dados) VALUES (?, ?, ?)', p.guild, p.id, JSON.stringify(aviso));
}
export const proximoAviso = (f: Fila, guildId: string) => bancoDa(f).um<{ n: number; pedido: string; dados: string }>('SELECT n, pedido, dados FROM saida WHERE guild = ? ORDER BY n LIMIT 1', guildId);
export const tirarDaSaida = (f: Fila, n: number) => bancoDa(f).rodar('DELETE FROM saida WHERE n = ?', n);
/** O site recebeu esta mudança. A que ele já tinha pode ser mais nova. */
export const siteSabe = (f: Fila, guildId: string, id: string, situacao: Situacao, em: number) => void bancoDa(f).rodar('UPDATE pedidos SET noSite = ?, noSiteEm = ? WHERE guild = ? AND id = ? AND noSiteEm <= ?', situacao, em, guildId, id, em);
export const quantosNaSaida = (f: Fila, guildId: string) => bancoDa(f).um<{ n: number }>('SELECT COUNT(*) AS n FROM saida WHERE guild = ?', guildId)?.n ?? 0;

// ---------- O que falta fazer ----------

/** Os que têm algo para acertar no Discord: o canal, quem vê, a mensagem. Do mais antigo para o mais novo. */
export const paraArrumar = (f: Fila, guildId: string) => varios(f, `guild = ? AND versao <> feito AND proxima <= ? AND (canal IS NOT NULL OR ${DA_FILA}) ORDER BY aprovado LIMIT 25`, guildId, Date.now());
/** As entregas que a Central ainda não registrou. */
export const paraRegistrar = (f: Fila, guildId: string) => varios(f, 'guild = ? AND registrar = 1 ORDER BY mudou LIMIT 10', guildId);
/** O que a mensagem no canal da equipe precisa mostrar: a versão do pedido e o canal dele. */
export const versaoNoQuadro = (p: Pick<Pedido, 'versao' | 'canal'>) => `${p.versao}:${p.canal ?? ''}`;
/** Os que faltam no canal da equipe, os que mudaram e os que ficaram num canal antigo. Quem já terminou não entra depois. */
export const paraOQuadro = (f: Fila, guildId: string, canalId: string) =>
	varios(f, `guild = ? AND quadroProxima <= ? AND ((${DA_FILA} AND (quadro IS NULL OR quadroCanal <> ?)) OR (quadro IS NOT NULL AND quadroCanal = ? AND quadroFeito IS NOT versao || ':' || COALESCE(canal, ''))) ORDER BY aprovado LIMIT 10`, guildId, Date.now(), canalId, canalId);
/** Alguém apagou estas mensagens do canal da equipe. Devolve quantos pedidos perderam a deles. */
export const perderNoQuadro = (f: Fila, guildId: string, mensagens: readonly string[]) => bancoDa(f).rodar(`UPDATE pedidos SET quadroCartao = NULL, quadroFeito = NULL WHERE guild = ? AND quadro IN (${mensagens.map(() => '?').join(', ')})`, guildId, ...mensagens);
/** Os terminados cujo canal já pode ser arquivado ou apagado. */
export const paraGuardar = (f: Fila, guildId: string) => varios(f, `guild = ? AND canal IS NOT NULL AND NOT ${DA_FILA} AND proxima <= ? AND (guardar <= ? OR apagar <= ?) ORDER BY encerrado LIMIT 10`, guildId, Date.now(), Date.now(), Date.now());
export const comCanal = (f: Fila, guildId: string) => varios(f, 'guild = ? AND canal IS NOT NULL', guildId);
export const osDeTeste = (f: Fila, guildId: string) => varios(f, 'guild = ? AND teste = 1', guildId);
/** Os servidores com algo no banco: mesmo com a fila desligada, o que está aberto continua funcionando. */
export const servidoresComPedidos = (f: Fila) => bancoDa(f).todos<{ guild: string }>('SELECT DISTINCT guild FROM pedidos').map((x) => x.guild);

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
export const listar = (f: Fila, guildId: string, filtro: Filtro, pagina: number, quantos = NA_PAGINA) => ({
	total: bancoDa(f).um<{ n: number }>(`SELECT COUNT(*) AS n FROM pedidos WHERE guild = ? AND ${FILTROS[filtro].onde}`, guildId)?.n ?? 0,
	itens: varios(f, `guild = ? AND ${FILTROS[filtro].onde} LIMIT ? OFFSET ?`, guildId, quantos, pagina * quantos),
});
/** Pelo ID inteiro ou por um pedaço dele, com "#", "_" ou "-" (como no nome do canal). */
export function procurar(f: Fila, guildId: string, termo: string): Pedido[] {
	const t = termo.trim().replace(/^#/, '').replace(/_/g, '-');
	return /^[\w-]{3,60}$/.test(t) ? varios(f, "guild = ? AND REPLACE(id, '_', '-') LIKE '%' || ? || '%' ORDER BY aprovado DESC LIMIT 25", guildId, t) : [];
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
export function contar(f: Fila, guildId: string): Contas {
	const { todos, um } = bancoDa(f);
	const contas: Contas = { aguardando: 0, em_atendimento: 0, em_entrega: 0, problema: 0, entregue: 0, cancelado: 0, recentes: 0, media: null, maisAntigo: null, comErro: 0 };
	for (const l of todos<{ situacao: Situacao; n: number }>('SELECT situacao, COUNT(*) AS n FROM pedidos WHERE guild = ? AND teste = 0 GROUP BY situacao', guildId)) contas[l.situacao] = l.n;
	const media = um<{ n: number; ms: number | null }>("SELECT COUNT(*) AS n, AVG(encerrado - aprovado) AS ms FROM pedidos WHERE guild = ? AND situacao = 'entregue' AND teste = 0 AND encerrado > ?", guildId, Date.now() - 30 * DIA);
	const fila = um<{ antigo: number | null }>(`SELECT MIN(aprovado) AS antigo FROM pedidos WHERE guild = ? AND ${DA_FILA} AND teste = 0`, guildId);
	const erros = um<{ n: number }>('SELECT COUNT(*) AS n FROM pedidos WHERE guild = ? AND erro IS NOT NULL', guildId);
	return { ...contas, recentes: media?.n ?? 0, media: media?.ms ?? null, maisAntigo: fila?.antigo ?? null, comErro: erros?.n ?? 0 };
}

// ---------- Em texto ----------

/** "AM_b25b4a1b-0000-…" → "AM-b25b4a1b": o começo do ID, para o nome do canal e as listas. */
export function idCurto({ fila, id }: Pick<Pedido, 'fila' | 'id'>): string {
	const [, letras, resto] = /^([a-z]{1,8})[_-]+(.+)$/i.exec(id) ?? [];
	const primeiro = (resto ?? id).split(/[_-]/)[0].slice(0, fila.codigo);
	return letras ? `${letras}-${primeiro}` : primeiro;
}
/** O tipo do produto vem antes do nome, uma vez só: o site pode já ter escrito, como em "Decoração de Perfil: Aurora". */
const nomeDoItem = ({ produto }: Fila, x: Item, doCliente: (t: string) => string) =>
	[produto?.tipo, produto ? x.produto.replace(produto.jaDiz, '') : x.produto, x.opcao, x.decoracao && doCliente(x.decoracao)].filter(Boolean).join(' - ');
/** "1x DISCORD NITRO - 1 MÊS" ou "1x DECORAÇÃO DE PERFIL - AURORA", uma linha por item. `doCliente` cuida do que foi o cliente que escreveu. */
export const linhasDosItens = (p: Pick<Pedido, 'fila' | 'itens'>, doCliente = (t: string) => t) => p.itens.map((x) => `${x.quantidade}x ${nomeDoItem(p.fila, x, doCliente)}`);
export const valorDe = (p: Pick<Pedido, 'total' | 'moeda'>) => (p.total === null ? null : formatarPreco(p.total, p.moeda));
/** Há quanto tempo espera; o que já terminou mostra quanto esperou. */
export const esperaDe = (p: Pick<Pedido, 'aprovado' | 'encerrado'>) => quantoTempo(Math.max(0, (p.encerrado ?? Date.now()) - p.aprovado));
