import type { Guild } from 'discord.js';
import { buscarFicha, ID_VALIDO } from '../clientes/api';
import { integracaoAqui } from '../clientes/dados';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { buscarCompraDetalhada, comprasAlteradas, type CompraDetalhada } from '../loja/ereemby';
import { nomeDoPagamento } from '../identificacao/pedido';
import { IDADE_MAXIMA, contarAoSite, entregaAberta, feedbackAberto, lerEntregas, lerFeedback, listarPedidos, mudarFila, mudarPedido, servidorDasEntregas, servidorDoFeedback, verFila, verPedido, type PedidoGuardado } from './dados';
import { perguntarAoSite, type NoSite } from './site';

/**
 * Os pedidos na loja: quais foram pagos, quais já têm entrega e de quem são. A hospedagem do bot não recebe
 * requisições, então ele pergunta à loja (com a chave da API) o que mudou, e reconfere cada pedido que ainda espera
 * alguma coisa. Nada do que o cliente escreve decide para quem vai uma entrega.
 */

const PAGINAS = 5;
/** Pedidos reconferidos por rodada. */
const POR_VEZ = 20;
const MINUTO = 60_000;
/** Releio o último minuto: dois pedidos podem mudar no mesmo instante, e guardar de novo não muda nada. */
const SOBRA = MINUTO;

export const avisarEntregas = (guild: Guild, tipo: string, r: Parameters<typeof registrarEvento>[2]) => void registrarEvento(guild, `entregas_dm.${tipo}`, r);
export const avisarFeedback = (guild: Guild, tipo: string, r: Parameters<typeof registrarEvento>[2]) => void registrarEvento(guild, `feedback_dm.${tipo}`, r);

/** Desde quando cada sistema ligado conta as compras (null = desligado). */
function desdeQuando() {
	const e = servidorDasEntregas();
	const f = servidorDoFeedback();
	return { entregas: e ? lerEntregas(e).desde : null, feedback: f ? lerFeedback(f).desde : null };
}

/** Guarda ou atualiza o pedido. Só compras de depois que o sistema foi ligado entram: as antigas nunca recebem nada. */
function guardar(c: CompraDetalhada) {
	const agora = Date.now();
	const dados = { pagamento: c.pagamento, entregue: c.entrega === 'fulfilled', itens: c.itens.map((i) => ({ produtoId: i.produtoId, nome: i.nome.slice(0, 150), quantidade: i.quantidade })) };
	const antes = verPedido(c.id);
	if (antes) {
		if (antes.pagamento === dados.pagamento && antes.entregue === dados.entregue) return;
		// A entrega acabou de aparecer: não espero a próxima conferência marcada
		return mudarPedido(c.id, (p) => void Object.assign(p, dados, { olharEm: 0 }));
	}
	const { entregas, feedback } = desdeQuando();
	const entrega = entregas !== null && c.criadaEm >= entregas;
	const querFeedback = feedback !== null && c.criadaEm >= feedback;
	if (c.pagamento !== 'paid' || agora - c.criadaEm > IDADE_MAXIMA || !(entrega || querFeedback)) return;
	mudarFila((d) => {
		d.pedidos[c.id] = { id: c.id, pagoEm: c.criadaEm, vistoEm: agora, pessoa: null, ...dados, olharEm: 0, olhadas: 0, entrega: entrega ? { estado: 'esperando', falhas: 0, quando: 0, reenvios: 0 } : null, querFeedback, feedback: null };
	});
}

/** O que mudou na loja desde a última leitura. */
export async function lerLoja(): Promise<void> {
	const { entregas, feedback } = desdeQuando();
	const inicio = Math.min(entregas ?? Infinity, feedback ?? Infinity);
	if (!Number.isFinite(inicio)) return;
	const depois = new Date(Date.parse(verFila().marca ?? '') - SOBRA || inicio).toISOString();
	let cursor: string | null = null;
	for (let n = 0; n < PAGINAS; n++) {
		const { itens, proxima }: Awaited<ReturnType<typeof comprasAlteradas>> = await comprasAlteradas(depois, cursor);
		for (const x of itens) guardar(x.compra);
		const ultima = itens.at(-1)?.alteradaEm;
		if (ultima) mudarFila((d) => void (d.marca = ultima));
		if (!proxima) return;
		cursor = proxima;
	}
}

// ---------- De quem é ----------

/**
 * O Discord de quem comprou: o que o cliente ligou à conta da loja, confirmado pelo site. Se os dois discordam, ninguém
 * recebe. Lança quando a loja ou o site não respondeu: sem certeza, espero.
 */
export async function donoDoPedido(guild: Guild, c: CompraDetalhada, noSite: NoSite | undefined): Promise<{ pessoa: string } | { motivo: string }> {
	const daLoja = c.discordId && ID_VALIDO.test(c.discordId) ? c.discordId : null;
	const doSite = noSite?.discordId;
	if (doSite && daLoja && doSite !== daLoja) return { motivo: 'a loja e o site ligam este pedido a contas diferentes do Discord' };
	if (doSite) return { pessoa: doSite };
	const conferir = lerEntregas(guild.id).conferirNoSite;
	if (!daLoja || (doSite === null && conferir)) return { motivo: 'o cliente ainda não ligou o Discord à conta dele' };
	if (conferir && integracaoAqui(guild.id)) {
		const f = await buscarFicha(guild, daLoja, { fresco: true });
		if (!f.cliente) return { motivo: 'esse Discord ainda não está conectado na conta do site' };
		if (!f.pedidos.some((p) => p.id === c.id)) return { motivo: 'o site não mostra este pedido na conta desse Discord' };
	}
	return { pessoa: daLoja };
}

/** Um pedido devolvido ou cancelado para tudo o que ainda ia sair. */
export function encerrarCancelado(p: Readonly<PedidoGuardado>, motivo = nomeDoPagamento(p.pagamento).toLowerCase()) {
	const { entrega, feedback } = { entrega: entregaAberta(p), feedback: feedbackAberto(p) };
	if (!entrega && !feedback && !p.querFeedback) return;
	mudarPedido(p.id, (x) => {
		if (entrega) Object.assign(x.entrega!, { estado: 'cancelada', motivo });
		if (feedback) Object.assign(x.feedback!, { status: 'cancelado', motivo, proximoEm: null, terminouEm: Date.now() });
		x.querFeedback = false;
	});
	const base = { pedido: p.id, discord_id: p.pessoa, mensagem_id: null, status: 'cancelado', motivo, em: Date.now() };
	if (entrega) contarAoSite({ ...base, id: `${p.id}:entrega:${p.entrega!.reenvios}`, tipo: 'entrega' });
	if (feedback) contarAoSite({ ...base, id: `${p.id}:feedback`, tipo: 'feedback' });
	return { entrega, feedback };
}
export function cancelar(client: Guild['client'], p: Readonly<PedidoGuardado>, motivo?: string) {
	const foi = encerrarCancelado(p, motivo);
	const linhas: [string, string][] = [['Pedido', `\`${p.id}\``], ['Motivo', motivo ?? nomeDoPagamento(p.pagamento)]];
	const de = (id: string | null) => (id ? client.guilds.cache.get(id) : undefined);
	const daEntrega = foi?.entrega ? de(servidorDasEntregas()) : undefined;
	const doFeedback = foi?.feedback ? de(servidorDoFeedback()) : undefined;
	if (daEntrega) avisarEntregas(daEntrega, 'cancelada', { cor: COR_DO_LOG.atencao, linhas });
	if (doFeedback) avisarFeedback(doFeedback, 'encerrado', { cor: COR_DO_LOG.atencao, linhas });
}

// ---------- Reconferir quem espera ----------

const faltaAlgo = (p: Readonly<PedidoGuardado>) => p.entrega?.estado === 'esperando' || p.entrega?.estado === 'sem_vinculo' || (p.querFeedback && !p.feedback && (!p.entregue || !p.pessoa || !!p.segurado));
/** 1, 2, 4… até 60 minutos; depois de três dias, a cada 6 horas. */
export const proximaOlhada = (p: Readonly<PedidoGuardado>, agora: number) => agora + (agora - p.pagoEm > 3 * 86_400_000 ? 360 : Math.min(60, 2 ** Math.min(p.olhadas, 6))) * MINUTO;

/** Os pedidos que esperam a entrega, a liberação do site ou o Discord do cliente. */
export async function olharPedidos(guild: Guild): Promise<void> {
	const agora = Date.now();
	for (const p of listarPedidos()) if (p.pagamento !== 'paid') cancelar(guild.client, p);
	const lista = listarPedidos()
		.filter((p) => p.pagamento === 'paid' && faltaAlgo(p) && p.olharEm <= agora)
		.sort((a, b) => a.olharEm - b.olharEm || a.pagoEm - b.pagoEm)
		.slice(0, POR_VEZ);
	if (!lista.length) return;
	const noSite = await perguntarAoSite(guild.id, lista.map((p) => p.id));
	let falha: unknown = null;
	for (const { id } of lista) {
		try {
			const c = await buscarCompraDetalhada(id);
			if (c) guardar(c);
			const p = verPedido(id);
			if (!p) continue;
			if (!c || p.pagamento !== 'paid') {
				cancelar(guild.client, p, c ? undefined : 'a loja não tem mais este pedido');
				continue;
			}
			if (agora - p.pagoEm > IDADE_MAXIMA) {
				cancelar(guild.client, p, `passaram 60 dias sem ${p.entregue ? 'o Discord do cliente' : 'a entrega'}`);
				continue;
			}
			const dono = await donoDoPedido(guild, c, noSite.get(id));
			mudarPedido(id, (x) => {
				x.olhadas++;
				x.olharEm = proximaOlhada(x, agora);
				x.pessoa = 'pessoa' in dono ? dono.pessoa : null;
				x.semDono = 'motivo' in dono ? dono.motivo : undefined;
				x.segurado = noSite.get(id)?.liberado === false || undefined;
				if (!x.entrega || !entregaAberta(x)) return;
				if (!x.entregue || x.segurado) Object.assign(x.entrega, { estado: 'esperando', motivo: x.segurado ? 'o site ainda não liberou esta entrega' : 'a loja ainda não registrou a entrega' });
				else if (!x.pessoa) Object.assign(x.entrega, { estado: 'sem_vinculo', motivo: x.semDono });
				else Object.assign(x.entrega, { estado: 'pendente', motivo: undefined });
			});
			const depois = verPedido(id)!;
			// Uma vez por pedido: a equipe fica sabendo que esse cliente não vai receber sozinho
			if (depois.entrega?.estado === 'sem_vinculo' && p.entrega?.estado !== 'sem_vinculo') avisarEntregas(guild, 'sem_discord', { cor: COR_DO_LOG.atencao, linhas: [['Pedido', `\`${id}\``], ['Motivo', depois.semDono ?? null], ['O que acontece', 'O produto continua disponível no site. Se o cliente ligar o Discord, eu entrego sozinho.']] });
		} catch (e) {
			falha ??= e;
			mudarPedido(id, (x) => void (x.olharEm = agora + 2 * MINUTO));
		}
	}
	if (falha) throw falha;
}
