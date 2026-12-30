import type { Guild } from 'discord.js';
import { COR_DO_LOG, type Registro } from '../logs/registrar';
import { ErroDosPedidos } from '../pedidos/api';
import { criarLeitoresDeAvisos, ritmo } from '../pedidos/avisos-do-site';
import { servidorDosPedidos } from '../pedidos/dados';
import { chamarRota, dataDe, escrita, faltaDoSite, idDoSite, objeto, objetos, pessoaDe } from '../pedidos/site';
import { esperaDaTentativa } from '../util/discord';
import { plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { bancoDa } from './banco';
import { DIA, lerConfig } from './dados';
import type { Fila, Item } from './fila';
import { SITUACOES, anotar, ehSituacao, proximoAviso, quantosNaSaida, receber, siteSabe, tirarDaSaida, verPedido, type PedidoDoSite, type Situacao } from './pedidos';
import { linhasDoTipo, registrar, registrarNaFila } from './registros';
import { FILAS, paraCadaFila } from './todas';

/**
 * A conversa com o site, pela conexão assinada dos Pedidos do site: os pedidos que ele manda para cada fila e as mudanças que o
 * bot conta de volta. As respostas também são assinadas. As rotas são as mesmas para todas, e as filas ligadas vão numa busca
 * só; cada uma só aceita os próprios eventos, e um problema numa não para a outra. Os contratos estão em
 * docs/fila-de-nitro-site.md, docs/fila-de-decoracoes-site.md e docs/fila-de-impulsos-site.md.
 */

/** A de Nitro veio primeiro, e as rotas ficaram com o nome dela. */
const ROTA = 'nitro';

/** Os testes encurtam. */
export const ritmoDaFila = { avisos: 10_000 };

// ---------- O que o site manda ----------

const PAGOS = ['pago', 'reembolso_parcial'];
const DEVOLVIDOS: Record<string, string> = { reembolsado: 'pagamento reembolsado', cancelado: 'pedido cancelado', pago_apos_cancelar: 'pedido cancelado' };
/** Cada evento só vale com o pagamento que combina com ele: "NITRO_ORDER_PAID", "PROFILE_DECORATION_ORDER_PAID"… */
const EVENTOS = { PAID: ['pago'], UPDATED: [...PAGOS, ...Object.keys(DEVOLVIDOS)], CANCELLED: Object.keys(DEVOLVIDOS) } as const satisfies Record<string, readonly string[]>;
const pagamentosDo = (f: Fila, tipo: unknown): readonly string[] | undefined => Object.entries(EVENTOS).find(([fim]) => tipo === `${f.site.evento}_${fim}`)?.[1];
/** Quanto antes de a fila ser ligada um pedido pode ter sido aprovado e ainda estar esperando. */
const FOLGA = 7 * DIA;
const MAX_CENTAVOS = 100_000_000;
const inteiroEntre = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function lerItem(v: Record<string, unknown>): Item | null {
	const produto = typeof v.produto === 'string' ? escrita(100, v.produto) : null;
	if (!produto || !inteiroEntre(v.quantidade, 1, 100)) return null;
	// Texto do cliente: numa linha só, porque vai também no assunto do canal
	const decoracao = typeof v.decoracao === 'string' ? escrita(120, v.decoracao.replace(/\s+/g, ' ')) : null;
	return { produto, opcao: escrita(80, v.opcao), quantidade: v.quantidade, ...(decoracao && { decoracao }) };
}

/** Só um convite do Discord vira link na mensagem; qualquer outra coisa conta como não informado. */
function lerConvite(v: unknown): string | null {
	const codigo = typeof v === 'string' ? /^https:\/\/discord\.gg\/([\w-]{2,64})$/i.exec(v.trim())?.[1] : null;
	return codigo ? `https://discord.gg/${codigo}` : null;
}
const MAX_IMPULSOS = 100_000;

/** O que só as filas de um servidor e as que mudam no painel do site trazem. */
function lerExtras(f: Fila, e: Record<string, unknown>): Pick<PedidoDoSite, 'servidor' | 'impulsos' | 'entrega'> {
	const situacao = String(objeto(e.entrega).situacao);
	return {
		...(f.servidor && { servidor: lerConvite(e.servidor), impulsos: inteiroEntre(e.impulsos, 1, MAX_IMPULSOS) ? e.impulsos : null }),
		...(f.site.mudaLa && { entrega: ehSituacao(situacao) ? { situacao, em: dataDe(e.criado_em) ?? Date.now() } : null }),
	};
}

/** Confere cada campo do aviso. O que não serve para esta fila volta para o site com o motivo (um texto), e nunca abre um canal. */
export function lerAviso(f: Fila, e: Record<string, unknown>): PedidoDoSite | string {
	const combina = pagamentosDo(f, e.tipo);
	if (!combina) return 'tipo_invalido';
	const [pedido, cliente] = [objeto(e.pedido), objeto(e.cliente)];
	if (!Object.keys(pedido).length || !Object.keys(cliente).length || !Array.isArray(e.itens) || !e.itens.length || e.itens.length > 50 || objetos(e.itens).length !== e.itens.length) return 'formato';
	const id = idDoSite(pedido.id);
	if (!id || !inteiroEntre(e.sequencia, 0, Number.MAX_SAFE_INTEGER)) return 'pedido_invalido';
	const pagamento = String(pedido.pagamento);
	const pago = PAGOS.includes(pagamento);
	const aprovado = dataDe(pedido.aprovado_em);
	if (!combina.includes(pagamento) || (pago && (!aprovado || aprovado > Date.now() + DIA))) return 'pagamento_invalido';
	const { desde } = lerConfig(f, servidorDosPedidos() ?? '');
	if (pago && desde && aprovado! < desde - FOLGA) return 'pedido_antigo';
	const pessoa = pessoaDe(cliente.discord_id);
	if ((cliente.discord_id ?? null) !== null && !pessoa) return 'discord_invalido';
	const destaFila = objetos(e.itens).filter((x) => x.tipo === f.site.tipo);
	if (!destaFila.length) return f.site.recusa;
	const itens = destaFila.map(lerItem);
	if (itens.some((x) => !x)) return 'item_invalido';
	const total = pedido.total_centavos ?? null;
	const moeda = pedido.moeda ?? 'BRL';
	if ((total !== null && !inteiroEntre(total, 0, MAX_CENTAVOS)) || typeof moeda !== 'string' || !/^[A-Z]{3}$/.test(moeda)) return 'valor_invalido';
	return {
		id,
		sequencia: e.sequencia,
		pago,
		motivo: DEVOLVIDOS[pagamento] ?? null,
		aprovado: aprovado ?? 0,
		// Só a conta que o site conferiu. Um ID que o cliente digitou não abre canal para ninguém
		pessoa: cliente.vinculado === false ? null : pessoa,
		cliente: escrita(80, cliente.nome, cliente.discord_usuario),
		itens: itens as Item[],
		total,
		moeda,
		...lerExtras(f, e),
	};
}

function guardar(f: Fila, guild: Guild, pedidos: PedidoDoSite[]) {
	const recebidos = bancoDa(f).transacao(() => pedidos.map((x) => ({ x, r: receber(f, guild.id, x) })));
	for (const { x, r } of recebidos) {
		const p = ['cancelado', 'depois', 'situacao'].includes(r) ? verPedido(f, guild.id, x.id) : null;
		if (p && r === 'situacao') void registrar(guild, p.situacao === 'entregue' ? 'entregue' : 'status', p, { titulo: 'Mudou pelo painel do site', linhas: [['Situação', `**${SITUACOES[p.situacao].nome}**`]] });
		else if (p) void registrar(guild, 'status', p, { titulo: r === 'depois' ? 'Devolvido depois da entrega' : 'Cancelado pelo site', cor: COR_DO_LOG.ruim, linhas: [['Motivo', x.motivo]] });
	}
}

const leitores = criarLeitoresDeAvisos<PedidoDoSite>(
	{ rota: ROTA, ritmo: ritmoDaFila, respostaAssinada: true },
	FILAS.map((f) => ({
		fila: f.site.tipo,
		evento: `${f.id}.integracao`,
		linhas: linhasDoTipo(f),
		nome: `${f.emoji} ${f.nome}`,
		// Desligada ou sem o banco, os avisos dela esperam no site
		pronta: (guildId) => lerConfig(f, guildId).ativo && !bancoDa(f).problema(),
		ler: (e) => lerAviso(f, e),
		guardar: (guild, pedidos) => guardar(f, guild, pedidos),
	})),
);
const leitorDa = (f: Fila) => leitores[FILAS.indexOf(f)];
/** Busca os pedidos desta fila, e os das outras que estão ligadas na mesma chamada. */
export const lerDoSite = (f: Fila, guild: Guild) => leitorDa(f).buscar(guild);
export const estadoDoSite = (f: Fila) => leitorDa(f).estado();

// ---------- O que conto para o site ----------

const saidas = paraCadaFila(() => ({ mandando: false, vezes: 0, proxima: 0, falha: null as { em: number; motivo: string } | null }));
export const falhaDosAvisos = (f: Fila) => saidas[f.id].falha;

/** O site ainda não recebe as mudanças: não tem a rota, ou não conhece esta fila. */
const naoRecebe = (e: unknown) => e instanceof ErroDosPedidos && (e.codigo === 'fila_invalida' || (e.status === 404 && e.codigo !== 'pedido_nao_encontrado'));
/** O site entendeu e não aceitou: mandar igual de novo dá no mesmo. */
const recusou = (e: unknown): e is ErroDosPedidos => e instanceof ErroDosPedidos && !naoRecebe(e) && (e.codigo === 'pedido_nao_encontrado' || [400, 409, 410, 422].includes(e.status ?? 0));

/** Manda as mudanças que faltam, na ordem em que aconteceram. O que não chegar continua na fila, com o mesmo ID. */
export async function mandarAvisos(f: Fila, guild: Guild): Promise<void> {
	const saida = saidas[f.id];
	if (saida.mandando || Date.now() < saida.proxima || faltaDoSite(guild.id).length) return;
	// Um site que só conhece a primeira fila procuraria nela o pedido de outra, e a mesma compra pode estar nas duas: espero ele conhecer
	if (f !== FILAS[0] && estadoDoSite(f).semRota) return;
	saida.mandando = true;
	const log = (r: Registro) => void registrarNaFila(f, guild, 'integracao', r);
	try {
		for (let a = proximoAviso(f, guild.id); a; a = proximoAviso(f, guild.id)) {
			const dados = JSON.parse(a.dados) as Record<string, unknown>;
			try {
				await chamarRota('POST', `${ROTA}/status`, dados, { respostaAssinada: true });
				siteSabe(f, guild.id, a.pedido, dados.situacao as Situacao, Date.parse(String(dados.em)));
			} catch (e) {
				if (!recusou(e)) throw e;
				const qual = SITUACOES[dados.situacao as Situacao].nome;
				anotar({ fila: f, guild: guild.id, id: a.pedido }, 'falha', `O site recusou o aviso “${qual}”: ${e.message}`);
				log({ titulo: 'O site recusou uma mudança', cor: COR_DO_LOG.ruim, linhas: [['Pedido', `\`#${a.pedido}\``], ['Situação', qual], ['Motivo', trecho(e.message, 300)]] });
			}
			tirarDaSaida(f, a.n);
		}
		if (saida.falha) log({ titulo: 'O site voltou a receber as mudanças', cor: COR_DO_LOG.bom });
		Object.assign(saida, { vezes: 0, proxima: 0, falha: null });
	} catch (e) {
		const semRota = naoRecebe(e);
		const motivo = semRota ? 'o site ainda não recebe as mudanças dos pedidos' : explicarErro(e);
		if (saida.falha?.motivo !== motivo) {
			console.warn(`${f.emoji} ${f.nome}: ${motivo.replace(/\.$/, '')}. As mudanças esperam aqui.`);
			if (!semRota) log({ titulo: 'Não consegui contar uma mudança ao site', cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo], ['Esperando', plural(quantosNaSaida(f, guild.id), 'mudança', 'mudanças')]] });
		}
		saida.vezes++;
		Object.assign(saida, { proxima: Date.now() + (semRota ? ritmo.semRota : esperaDaTentativa(saida.vezes)), falha: { em: saida.falha?.em ?? Date.now(), motivo } });
	} finally {
		saida.mandando = false;
	}
}

/** A próxima volta do relógio fala com o site de qualquer jeito. */
export function buscarJa(f: Fila) {
	leitorDa(f).buscarJa();
	saidas[f.id].proxima = 0;
}

/** O que o site está respondendo, numa frase. */
export function situacaoDoSite(f: Fila, guildId: string): { bom: boolean; texto: string } {
	const leitor = leitorDa(f);
	const saida = saidas[f.id];
	const leitura = leitor.situacao(guildId, `o site ainda não manda os ${f.pedidos}. Confiro de novo a cada 10 minutos`);
	const n = bancoDa(f).problema() ? 0 : quantosNaSaida(f, guildId);
	const { semRota, falha } = leitor.estado();
	// Sem conseguir nem ler, o motivo é o mesmo
	if (semRota || falha || faltaDoSite(guildId).length || !saida.falha || !n) return leitura;
	return { bom: false, texto: `${leitura.texto}\n-# ${plural(n, 'mudança espera', 'mudanças esperam')} o site: ${trecho(saida.falha.motivo, 200)} · <t:${segundos(saida.falha.em)}:R>` };
}
