import type { Client, Guild } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { buscarDoWebhook, webhookConfigurado } from '../avaliacoes/webhook';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { buscarCompraDetalhada, buscarPedidoParaPontos } from '../loja/ereemby';
import { apiDoSite } from '../pontos/vinculos';
import { codigoDe, esperaDaTentativa } from '../util/discord';
import { buscarUsuario } from '../util/membros';
import { plural } from '../util/texto';
import { dadosDaLoja } from '../vendas/catalogo';
import { DIA, contarAoSite, entregaAberta, feedbackAberto, lerFeedback, listarPedidos, mudarFila, mudarPedido, servidorDasEntregas, verFila, verPedido, type ConfigFeedback, type PedidoGuardado } from './dados';
import { mandarDm } from './dm';
import { dmDoFeedback, linkDaAvaliacao, marcaDoFeedback } from './mensagens';
import { avisarFeedback, cancelar, donoDoPedido } from './pedidos';
import { pausar } from './entregas';
import { perguntarAoSite, situacaoDoSite } from './site';

/**
 * O Sistema de Feedback: uma DM quando a compra é entregue e lembretes até a avaliação chegar. A avaliação vem da
 * própria loja (o evento feedback_create, que chega na API do Kiro com o pedido) ou da resposta do site. Antes de cada
 * DM confiro as duas coisas e o pedido: sem resposta, não mando. Tudo fica no disco, com a data da próxima DM.
 */

const HORA = 3_600_000;
/** Lembretes por rodada: as entregas de quem acabou de comprar não esperam uma fila longa. */
const POR_VEZ = 10;
const POR_PAGINA = 100;
const MAX_PAGINAS = 10;
const MAX_RECUSADAS = 5;
/** Um ciclo que não manda mais nada (DM fechada ou no máximo) ainda espera a avaliação por este tempo. */
const ESPERAR_CALADO = 90 * DIA;

/** Sem uma fonte que diga quem já avaliou, os lembretes nunca parariam: aí não ligo. */
export const sabeQuemAvaliou = (guildId: string) => webhookConfigurado() || situacaoDoSite(guildId) === 'ok';

// ---------- As avaliações que chegaram ----------

/** O pedido da avaliação com o mesmo ID da API da loja (o evento pode mandar em outro formato). */
async function pedidoDaAvaliacao(id: string): Promise<string | null> {
	const direto = [id, `ord_${id}`].find((x) => verPedido(x));
	if (direto) return direto;
	if (/^ord_[A-Za-z0-9]+$/.test(id)) return id;
	return (await buscarPedidoParaPontos(id, true))?.id ?? null;
}

/** Lê a fila das avaliações a partir de onde parei. Lança se a API não respondeu. */
export async function lerAvaliacoes(guild: Guild): Promise<void> {
	const api = apiDoSite();
	if (!api) return;
	const d = verFila();
	if (d.seq === null || d.apiDasAvaliacoes !== api.url) {
		const { ultimo } = await buscarDoWebhook({ ultimas: 1 });
		return mudarFila((x) => void Object.assign(x, { seq: ultimo, apiDasAvaliacoes: api.url }));
	}
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const seq = verFila().seq!;
		const { itens, ultimo } = await buscarDoWebhook({ depois: seq, limite: POR_PAGINA });
		const novas: [string, number][] = [];
		let semPedido = 0;
		for (const a of itens) {
			const pedido = a.pedidoId ? await pedidoDaAvaliacao(a.pedidoId) : null;
			if (pedido) novas.push([pedido, a.criadaEm]);
			else semPedido++;
		}
		const ate = itens.length ? itens.at(-1)!.seq : Math.max(seq, ultimo);
		if (ate !== seq) {
			mudarFila((x) => {
				x.seq = ate;
				for (const [pedido, em] of novas) x.avaliados[pedido] ??= em;
			});
		}
		if (semPedido) avisarFeedback(guild, 'integracao', { titulo: 'Avaliação sem o pedido', cor: COR_DO_LOG.atencao, linhas: [['Quantas', semPedido], ['O que acontece', 'Não sei de qual compra elas são: os lembretes dessas compras continuam.']] });
		if (!itens.length || ate >= ultimo) return;
	}
}

function concluir(guild: Guild, p: Readonly<PedidoGuardado>, em: number) {
	const agora = Date.now();
	mudarPedido(p.id, (x) => {
		x.feedback = { ...(x.feedback ?? { abertoEm: agora, primeiroEm: null, ultimoEm: null, enviados: 0, falhas: 0 }), status: 'concluido', proximoEm: null, terminouEm: em, motivo: undefined };
		delete x.feedback.tentando;
	});
	contarAoSite({ id: `${p.id}:feedback`, tipo: 'feedback', pedido: p.id, discord_id: p.pessoa, mensagem_id: null, status: 'concluido', motivo: null, em: agora });
	avisarFeedback(guild, 'avaliou', { cor: COR_DO_LOG.bom, linhas: [['Pedido', `\`${p.id}\``], ['Cliente', p.pessoa && `<@${p.pessoa}> (\`${p.pessoa}\`)`], ['DMs enviadas', p.feedback?.enviados ?? 0]] });
}

/** Quem já avaliou não recebe mais nada, nem a primeira DM. */
export function pararQuemAvaliou(guild: Guild): void {
	const { avaliados } = verFila();
	for (const p of listarPedidos()) {
		if (!Object.hasOwn(avaliados, p.id)) continue;
		if (p.feedback ? p.feedback.status === 'pendente' || p.feedback.status === 'erro' : p.querFeedback) concluir(guild, p, avaliados[p.id]);
	}
}

const CONSULTAR = 15 * 60_000;
let consultarEm = 0;
/** De tempos em tempos pergunto ao site por todos os pendentes, até os que não recebem mais DM. */
export async function consultarPendentes(guild: Guild): Promise<void> {
	if (Date.now() < consultarEm) return;
	const pendentes = listarPedidos().filter(feedbackAberto);
	if (!pendentes.length) return;
	const noSite = await perguntarAoSite(guild.id, pendentes.map((p) => p.id));
	consultarEm = Date.now() + CONSULTAR;
	for (const p of pendentes) if (noSite.get(p.id)?.avaliado) concluir(guild, p, Date.now());
}

// ---------- Os ciclos ----------

/** Um ciclo por pedido, quando a entrega terminou (com o Sistema de Entregas ligado, depois da DM do produto). */
export function abrirCiclos(guild: Guild): void {
	const cfg = lerFeedback(guild.id);
	const agora = Date.now();
	const esperaADm = !!servidorDasEntregas();
	for (const p of listarPedidos()) {
		if (p.feedback || !p.querFeedback || !p.entregue || p.segurado || !p.pessoa || p.pagamento !== 'paid' || (esperaADm && entregaAberta(p))) continue;
		mudarPedido(p.id, (x) => void (x.feedback = { status: 'pendente', abertoEm: agora, primeiroEm: null, ultimoEm: null, proximoEm: cfg.primeira ? agora : agora + cfg.intervalo * HORA, enviados: 0, falhas: 0 }));
	}
	for (const p of listarPedidos()) {
		const f = p.feedback;
		if (f?.status === 'pendente' && f.proximoEm === null && agora - (f.ultimoEm ?? f.abertoEm) > ESPERAR_CALADO) mudarPedido(p.id, (x) => void Object.assign(x.feedback!, { status: 'cancelado', motivo: '90 dias sem avaliação', terminouEm: agora }));
	}
}

const proxima = (cfg: ConfigFeedback, enviados: number, ultimoEm: number) => (cfg.maximo && enviados >= cfg.maximo ? null : ultimoEm + cfg.intervalo * HORA);

/** Mudaram o intervalo ou o máximo: os ciclos abertos seguem a regra nova. */
export function reagendar(guildId: string): void {
	const cfg = lerFeedback(guildId);
	mudarFila((d) => {
		for (const { feedback: f } of Object.values(d.pedidos)) if (f?.status === 'pendente' && f.ultimoEm && !f.dmFechada) f.proximoEm = proxima(cfg, f.enviados, f.ultimoEm);
	});
}

/** O cliente tocou em "Parar os lembretes". */
export function pararCiclo(guild: Guild | undefined, p: Readonly<PedidoGuardado>): void {
	mudarPedido(p.id, (x) => void Object.assign(x.feedback!, { status: 'cancelado', motivo: 'o cliente pediu para parar', proximoEm: null, terminouEm: Date.now() }));
	contarAoSite({ id: `${p.id}:feedback`, tipo: 'feedback', pedido: p.id, discord_id: p.pessoa, mensagem_id: null, status: 'cancelado', motivo: 'pedido_do_cliente', em: Date.now() });
	if (guild) avisarFeedback(guild, 'encerrado', { cor: COR_DO_LOG.atencao, linhas: [['Pedido', `\`${p.id}\``], ['Motivo', 'O cliente pediu para parar os lembretes.']] });
}

// ---------- As DMs ----------

/** Uma DM de avaliação. Devolve false quando o Discord não respondeu. */
async function lembrar(client: Client<true>, guild: Guild, id: string): Promise<boolean> {
	const cfg = lerFeedback(guild.id);
	const compra = await buscarCompraDetalhada(id);
	const noSite = (await perguntarAoSite(guild.id, [id])).get(id);
	const p = verPedido(id);
	if (!p || !feedbackAberto(p)) return true;
	const depois = (motivo: string) => mudarPedido(id, (x) => void Object.assign(x.feedback!, { proximoEm: Date.now() + cfg.intervalo * HORA, motivo }));
	if (!compra || compra.pagamento !== 'paid') {
		if (compra) mudarPedido(id, (x) => void (x.pagamento = compra.pagamento));
		cancelar(client, verPedido(id)!, compra ? undefined : 'a loja não tem mais este pedido');
		return true;
	}
	if (noSite?.avaliado) return concluir(guild, p, Date.now()), true;
	if (!webhookConfigurado() && noSite?.avaliado === undefined) return depois('o site não disse se este pedido já foi avaliado'), true;
	if (compra.entrega !== 'fulfilled') return depois('a loja não mostra mais a entrega deste pedido'), true;
	const dono = await donoDoPedido(guild, compra, noSite);
	if ('motivo' in dono) return depois(dono.motivo), true;
	const { pessoa } = dono;
	const loja = await dadosDaLoja();
	const item = compra.itens[0];
	const link = await linkDaAvaliacao(loja.site, id, item?.produtoId ?? null, cfg.destino);
	if (!link) throw new Error('não sei o endereço da loja para montar o botão de avaliar');
	const usuario = await buscarUsuario(client, pessoa);
	const dm = dmDoFeedback(cfg, { pedido: id, produto: item?.nome ?? 'Sua compra', usuario: { displayName: usuario?.displayName ?? 'cliente' }, loja, link });

	const { tentando, enviados } = p.feedback!;
	mudarPedido(id, (x) => {
		x.pessoa = pessoa;
		x.feedback!.tentando = tentando ?? Date.now();
	});
	if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não mando nenhum lembrete assim, para não repetir depois');
	const foi = await mandarDm(client, pessoa, dm, { codigo: codigoDe('feedback-dm', id, enviados), marca: marcaDoFeedback(id), desde: tentando });

	const agora = Date.now();
	const linhas: [string, string | number | null][] = [['Pedido', `\`${id}\``], ['Cliente', `<@${pessoa}> (\`${pessoa}\`)`]];
	mudarPedido(id, (x) => {
		// O cliente pode ter avaliado ou parado enquanto a DM saía
		const f = x.feedback!;
		if (foi.ok) {
			Object.assign(f, { enviados: f.enviados + 1, primeiroEm: f.primeiroEm ?? agora, ultimoEm: agora, falhas: 0, motivo: undefined });
			delete f.tentando;
			if (f.status === 'pendente') f.proximoEm = proxima(lerFeedback(guild.id), f.enviados, agora);
			return;
		}
		if (f.status !== 'pendente') return;
		f.falhas++;
		f.motivo = foi.motivo;
		if (foi.tipo !== 'passageira') delete f.tentando;
		if (foi.tipo === 'fechada') Object.assign(f, { dmFechada: true, proximoEm: null });
		else if (foi.tipo === 'passageira') f.proximoEm = agora + esperaDaTentativa(f.falhas);
		else if (foi.tipo === 'sumiu' || f.falhas >= MAX_RECUSADAS) Object.assign(f, { status: 'erro', proximoEm: null, terminouEm: agora });
		else f.proximoEm = agora + cfg.intervalo * HORA;
	});
	if (foi.ok) {
		const n = verPedido(id)!.feedback!.enviados;
		contarAoSite({ id: `${id}:feedback`, tipo: 'feedback', pedido: id, discord_id: pessoa, mensagem_id: foi.mensagemId, status: 'pendente', motivo: null, em: agora });
		avisarFeedback(guild, 'enviada', { linhas: [...linhas, ['Qual', n === 1 ? 'primeira mensagem' : plural(n - 1, 'lembrete', 'lembretes')]] });
	} else if (foi.tipo !== 'passageira') {
		contarAoSite({ id: `${id}:feedback`, tipo: 'feedback', pedido: id, discord_id: pessoa, mensagem_id: null, status: verPedido(id)!.feedback!.status, motivo: foi.tipo === 'fechada' ? 'dm_fechada' : foi.tipo === 'sumiu' ? 'usuario_inexistente' : 'recusada', em: agora });
		avisarFeedback(guild, 'falha', { cor: COR_DO_LOG.ruim, linhas: [...linhas, ['Motivo', escrito(foi.motivo, 300)], ['O que acontece', foi.tipo === 'fechada' ? 'Não insisto na DM. O feedback continua pendente, e eu continuo vendo se a avaliação chega.' : null]] });
	}
	return foi.ok || foi.tipo !== 'passageira';
}

export async function mandarLembretes(client: Client<true>, guild: Guild, continua: () => boolean): Promise<void> {
	const agora = Date.now();
	const lista = listarPedidos()
		.filter((p) => feedbackAberto(p) && p.feedback!.proximoEm !== null && p.feedback!.proximoEm <= agora)
		.sort((a, b) => a.feedback!.proximoEm! - b.feedback!.proximoEm!)
		.slice(0, POR_VEZ);
	let seguidas = 0;
	let falha: unknown = null;
	for (const { id } of lista) {
		if (!continua() || !lerFeedback(guild.id).ativo) return;
		try {
			// A avaliação pode ter chegado há um instante
			await lerAvaliacoes(guild);
			pararQuemAvaliou(guild);
			if (!feedbackAberto(verPedido(id)!)) continue;
			seguidas = (await lembrar(client, guild, id)) ? 0 : seguidas + 1;
		} catch (e) {
			falha ??= e;
			seguidas++;
		}
		if (seguidas >= 3) break;
		await pausar();
	}
	if (falha) throw falha;
}
