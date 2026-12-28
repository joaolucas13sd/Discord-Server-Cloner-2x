import { centavosDe, imagemDe, robuxDe } from '../robux/campos';

/**
 * O que a loja manda (contrato dos pedidos, versão 1): os eventos e os pedidos. Tudo é conferido e
 * cortado aqui. A chave Pix completa (`pix.chave`) fica só no evento, para o aviso no canal da Raspadinha: o
 * pedido leva só a escondida, e no painel quem paga pede por `api.pix`.
 */

export const CATEGORIAS = ['robux', 'gamepass', 'roleta', 'raspadinha'] as const;
export type Categoria = (typeof CATEGORIAS)[number];
export const ehCategoria = (v: unknown): v is Categoria => CATEGORIAS.includes(v as Categoria);
/** Os canais: um por categoria, e o das entregas. */
export const CANAIS = [...CATEGORIAS, 'entregas'] as const;
export type CanalDePedido = (typeof CANAIS)[number];

const TIPO_DO_EVENTO = /^(?:(?:ROBUX|GAMEPASS|ROULETTE|SCRATCHCARD)_(?:PURCHASE_CREATED|PAYMENT_APPROVED)|(?:ROULETTE|SCRATCHCARD)_RESULT_GENERATED|GAMEPASS_TICKET_OPENED|(?:ROBUX|GAMEPASS)_DELIVERY_UPDATED|ROULETTE_PRIZE_DELIVERY_UPDATED|SCRATCHCARD_PRIZE_PAYMENT_UPDATED)$/;
const CATEGORIA_DO_TIPO: Record<string, Categoria> = { ROBUX: 'robux', GAMEPASS: 'gamepass', ROULETTE: 'roleta', SCRATCHCARD: 'raspadinha' };
const CATEGORIA_DO_NUMERO: Record<string, Categoria> = { ROBLOX: 'robux', ROBUX: 'robux', GAMEPASS: 'gamepass', ROLETA: 'roleta', RASPADINHA: 'raspadinha' };
export const categoriaDoNumero = (numero: string): Categoria | undefined => CATEGORIA_DO_NUMERO[numero.split('-')[0]];
/** Uma compra de Robux para várias contas tem um pedido por conta: ROBLOX-0012-1, ROBLOX-0012-2... O número da compra é ROBLOX-0012. */
export const numeroDaCompra = (numero: string): string => (categoriaDoNumero(numero) === 'robux' && /^(\w+-\d+)-\d{1,2}$/.exec(numero)?.[1]) || numero;
/** Vai no customId dos botões: curto e sem ":". */
export const numeroValido = (n: unknown): n is string => typeof n === 'string' && /^[A-Z][A-Z0-9]{0,19}(?:-[A-Z0-9]{1,20}){1,2}$/.test(n);

export interface Pedido {
	numero: string;
	categoria: Categoria;
	idLoja: string | null;
	sequencia: number;
	status: string;
	statusTexto: string;
	pagamento: string | null;
	criadoEm: number | null;
	pagoEm: number | null;
	entregueEm: number | null;
	cliente: { nome: string | null; email: string | null; discordId: string | null };
	/** `exibicao` é o Display Name. `avatar` (o personagem inteiro) e `rosto` são imagens da CDN do Roblox, e vencem. */
	roblox: { usuario: string | null; id: string | null; exibicao: string | null; avatar: string | null; rosto: string | null };
	/** Loja de Robux: quantos esta conta recebe, qual delas ela é ("conta 1 de 2") e a soma da compra. */
	robux: { quantidade: number | null; conta: number; contas: number; total: number | null } | null;
	/** Loja de Robux: como a compra foi paga ("PIX", "SALDO + PIX") e o total, em centavos. Só vem no aviso do pagamento. */
	compra: { metodo: string | null; total: number | null } | null;
	/** `metodo` = como a loja entrega: "plus", "manual". */
	produto: { nome: string | null; quantidade: number; metodo: string | null };
	valor: string | null;
	/** O mesmo valor em números. */
	centavos: number | null;
	moeda: string | null;
	gamepass: { jogo: string | null; nome: string | null; link: string | null; observacoes: string | null } | null;
	/** Roleta e raspadinha: o código usado e o prêmio (Robux ou centavos). */
	premio: { codigoFinal: string | null; codigoId: string | null; valor: number | null; texto: string | null } | null;
	/** Sempre escondida. */
	pix: { mascarada: string | null; tipo: string | null } | null;
	atendimento: { atendenteId: string | null; comprovante: string | null; ticketId: string | null };
}

export interface Evento {
	id: string;
	tipo: string;
	em: number;
	teste: boolean;
	/** O número provisório que este pedido substitui. O próprio número = o mesmo pedido de novo, com os dados de agora. */
	substitui: string | null;
	/** A chave Pix completa. Só o aviso no canal da Raspadinha mostra; nunca vai para registro nem console, e no disco só cifrada. */
	chavePix: string | null;
	pedido: Pedido;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
// eslint-disable-next-line no-control-regex
const limpo = (v: string) => v.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
/** Um texto do site, sem os caracteres que não aparecem. null = não veio, ou não é texto. */
export const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && limpo(v) ? limpo(v).slice(0, max) : null);
const data = (v: unknown): number | null => {
	const n = typeof v === 'string' ? Date.parse(v) : NaN;
	return Number.isFinite(n) && n > 0 ? n : null;
};
const inteiro = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);
const idDoDiscord = (v: unknown) => (typeof v === 'string' && /^\d{15,21}$/.test(v) ? v : null);

const MAX_CONTAS = 99;
function lerRobux(o: Obj): Pedido['robux'] {
	const quantidade = robuxDe(o.quantidade);
	const [conta, contas] = [inteiro(o.conta) || 1, inteiro(o.contas) || 1];
	const certas = conta <= contas && contas <= MAX_CONTAS;
	return quantidade || (certas && contas > 1) ? { quantidade, conta: certas ? conta : 1, contas: certas ? contas : 1, total: robuxDe(o.total_da_compra) } : null;
}
/** A compra inteira. Dela só uso o que o pedido não diz, e só se ela for mesmo a deste pedido. */
const lerCompra = (o: Obj, numero: string): Pedido['compra'] =>
	o.order_id === numeroDaCompra(numero) ? { metodo: txt(o.payment_method, 40), total: typeof o.total_price === 'number' ? centavosDe(Math.round(o.total_price * 100)) : null } : null;

/** Um pedido, no formato dos eventos (`{ pedido: {...}, cliente: {...} }`) ou com os campos do pedido na raiz. null = não dá para usar. */
export function lerPedido(bruto: unknown): Pedido | null {
	const o = obj(bruto);
	const p = 'pedido' in o ? obj(o.pedido) : o;
	const numero = p.numero;
	const status = txt(p.status, 40);
	if (!numeroValido(numero) || !status) return null;
	const categoria = ehCategoria(o.categoria) ? o.categoria : ehCategoria(p.categoria) ? p.categoria : categoriaDoNumero(numero);
	if (!categoria) return null;
	const cliente = obj(o.cliente);
	const roblox = obj(o.roblox);
	const produto = obj(o.produto);
	const valor = obj(o.valor);
	const g = obj(o.gamepass);
	const premio = obj(categoria === 'roleta' ? o.roleta : o.raspadinha);
	const pix = obj(o.pix);
	const a = obj(o.atendimento);
	return {
		numero,
		categoria,
		idLoja: txt(p.id_loja, 80),
		sequencia: inteiro(p.sequencia) ?? 0,
		status,
		statusTexto: txt(p.status_texto, 120) ?? status.replace(/_/g, ' '),
		pagamento: txt(p.pagamento, 30),
		criadoEm: data(p.criado_em),
		pagoEm: data(p.pago_em),
		entregueEm: data(p.entregue_em),
		cliente: { nome: txt(cliente.nome, 80), email: emailEscondido(txt(cliente.email_mascarado, 80)), discordId: idDoDiscord(cliente.discord_id) },
		roblox: { usuario: txt(roblox.usuario, 40), id: typeof roblox.id === 'string' && /^\d{1,20}$/.test(roblox.id) ? roblox.id : null, exibicao: txt(roblox.nome_exibicao, 40), avatar: imagemDe(roblox.avatar_url), rosto: imagemDe(roblox.rosto_url) },
		robux: categoria === 'robux' ? lerRobux(obj(o.robux)) : null,
		compra: categoria === 'robux' ? lerCompra(obj(o.compra), numero) : null,
		produto: { nome: txt(produto.nome), quantidade: inteiro(produto.quantidade) || 1, metodo: txt(produto.metodo_entrega, 40) },
		valor: txt(valor.texto, 30),
		centavos: inteiro(valor.centavos),
		moeda: typeof valor.moeda === 'string' && /^[A-Z]{3}$/.test(valor.moeda) ? valor.moeda : null,
		gamepass: categoria === 'gamepass' ? { jogo: txt(g.jogo), nome: txt(g.nome), link: txt(g.link, 300), observacoes: txt(g.observacoes, 500) } : null,
		premio:
			categoria === 'roleta' || categoria === 'raspadinha'
				? { codigoFinal: txt(premio.codigo_final, 8), codigoId: txt(premio.codigo_id, 40), valor: inteiro(categoria === 'roleta' ? premio.resultado_robux : premio.premio_centavos), texto: txt(premio.premio_texto, 30) }
				: null,
		pix: categoria === 'raspadinha' ? { mascarada: pixEscondida(pix), tipo: txt(pix.tipo, 20) } : null,
		atendimento: { atendenteId: idDoDiscord(a.atendente_id), comprovante: txt(a.comprovante, 300), ticketId: txt(a.ticket_id, 30) },
	};
}

/** Se um dia vier sem esconder, não mostro. */
const emailEscondido = (e: string | null) => (e && e.includes('*') ? e : null);
function pixEscondida(pix: Obj): string | null {
	const m = txt(pix.mascarada, 90);
	return m && m.includes('*') && m !== pix.chave ? m : null;
}

/** null = não é um evento que eu conheça. */
export function lerEvento(bruto: unknown): Evento | null {
	const o = obj(bruto);
	const { id, tipo } = o;
	if (typeof id !== 'string' || !/^[\w-]{8,80}$/.test(id) || typeof tipo !== 'string' || !TIPO_DO_EVENTO.test(tipo)) return null;
	const pedido = lerPedido(o);
	if (!pedido || CATEGORIA_DO_TIPO[tipo.split('_')[0]] !== pedido.categoria) return null;
	return { id, tipo, em: data(o.criado_em) ?? Date.now(), teste: o.teste === true, substitui: numeroValido(o.substitui) ? o.substitui : null, chavePix: pedido.categoria === 'raspadinha' ? txt(obj(o.pix).chave, 100) : null, pedido };
}

export const naoLocalizado = (p: Pedido) => p.pagamento === 'nao_localizado';

/** O canal do evento. null = só guardar, sem mensagem (ainda não foi pago). */
export function canalDo(e: Evento): CanalDePedido | null {
	const p = e.pedido;
	if (e.tipo.endsWith('_PURCHASE_CREATED')) return naoLocalizado(p) ? p.categoria : null;
	if (e.tipo.endsWith('_PAYMENT_APPROVED') || e.tipo.endsWith('_RESULT_GENERATED')) return p.categoria;
	if (p.status === 'cancelado' && ['expirado', 'cancelado', 'pendente'].includes(p.pagamento ?? '')) return null;
	return 'entregas';
}

// ---------- Status que a equipe aplica ----------

/** Os passos da entrega, do primeiro ao último. */
export const CAMINHO: Record<Categoria, readonly string[]> = {
	robux: ['aguardando_entrega', 'em_entrega', 'entregue'],
	gamepass: ['ticket_aberto', 'em_atendimento', 'aguardando_entrega', 'entregue'],
	roleta: ['premio_pendente', 'em_entrega', 'premio_entregue'],
	raspadinha: ['premio_pendente', 'em_entrega', 'premio_entregue'],
};
export const NOME_DO_STATUS: Record<string, string> = {
	aguardando_entrega: 'Aguardando entrega',
	em_entrega: 'Em entrega',
	entregue: 'Entregue',
	ticket_aberto: 'Ticket aberto',
	em_atendimento: 'Em atendimento',
	premio_pendente: 'Prêmio pendente',
	premio_entregue: 'Prêmio entregue',
};
/** Os próximos status possíveis. Pagamento, cancelamento e reembolso só mudam pela loja. */
export function proximosStatus(p: Pick<Pedido, 'categoria' | 'status'>): string[] {
	const caminho = CAMINHO[p.categoria];
	const k = caminho.indexOf(p.status);
	return k < 0 ? [] : caminho.slice(k + 1);
}
/** Concluir exige comprovante. */
export const ehConclusao = (status: string) => status === 'entregue' || status === 'premio_entregue';
export const ehPremio = (c: Categoria) => c === 'roleta' || c === 'raspadinha';
/** Não muda mais (a loja ainda pode reembolsar). */
export const ehFinal = (status: string) => ehConclusao(status) || status === 'cancelado' || status === 'reembolsado';
