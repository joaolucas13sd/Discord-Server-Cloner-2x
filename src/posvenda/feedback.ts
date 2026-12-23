import type { Client, Guild } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { buscarDoWebhook, webhookConfigurado } from '../avaliacoes/webhook';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { buscarPedidoParaPontos } from '../loja/ereemby';
import { ErroDosPedidos } from '../pedidos/api';
import { chamarSite, dataDe, escrita, idDoSite, objeto, objetos, pessoaDe } from '../pedidos/site';
import { apiDoSite } from '../pontos/vinculos';
import { codigoDe, esperaDaTentativa } from '../util/discord';
import { MOTIVO_NO_SITE, mandarDm } from '../util/dm';
import { buscarUsuario } from '../util/membros';
import { emPartes, plural } from '../util/texto';
import { emCodigo } from '../util/ui';
import { dadosDaLoja, linkDaLoja } from '../vendas/catalogo';
import { lerFeedback, listarCiclos, mudarCiclo, mudarMemoria, verCiclo, verMemoria, type CicloDeFeedback, type StatusDoFeedback } from './dados';
import { pausar } from './entregas';
import { dmDoFeedback, marcaDoFeedback } from './mensagens';
import { avisarFeedback } from './registros';

/**
 * O Sistema de Feedback: o site libera a avaliação de cada item depois que a DM da entrega chegou; o bot pede e lembra
 * até ele dizer que o cliente avaliou. Antes de cada DM o site confirma que ainda pode. Tudo fica no disco, com a data
 * da próxima mensagem.
 */

const HORA = 3_600_000;
/** Lembretes por rodada: as entregas de quem acabou de comprar não esperam uma fila longa. */
const POR_VEZ = 10;
const NOVIDADES = 50;
const MAX_PAGINAS = 10;
/** O site recebe até 5 avaliações por vez, e precisa ouvir o bot ao menos uma vez por hora, mesmo sem nenhuma. */
const AVALIACOES_POR_VEZ = 5;
const SINAL = 30 * 60_000;

let aviso: string | null = null;
/** O que o site diz que falta para liberar os pedidos de avaliação. */
export const avisoDoSite = () => aviso;

// ---------- As avaliações que o bot já recebe ----------

let ultimoSinal = 0;
export const esquecerSinal = () => {
	ultimoSinal = 0;
	aviso = null;
};

/** O pedido da avaliação com o mesmo ID da API da loja (o evento pode mandar em outro formato). */
async function pedidoDaAvaliacao(id: string): Promise<string> {
	return /^ord_[A-Za-z0-9]+$/.test(id) ? id : ((await buscarPedidoParaPontos(id, true))?.id ?? id);
}

/** Repassa ao site as avaliações que a loja manda para o bot: é assim que ele sabe quando parar. */
export async function repassarAvaliacoes(): Promise<void> {
	const api = apiDoSite();
	if (!api || !webhookConfigurado()) return;
	const d = verMemoria();
	if (d.seq === null || d.apiDasAvaliacoes !== api.url) {
		const { ultimo } = await buscarDoWebhook({ ultimas: 1 });
		mudarMemoria((x) => void Object.assign(x, { seq: ultimo, apiDasAvaliacoes: api.url }));
	}
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const seq = verMemoria().seq!;
		const { itens, ultimo } = await buscarDoWebhook({ depois: seq, limite: 100 });
		const ate = itens.length ? itens.at(-1)!.seq : Math.max(seq, ultimo);
		for (const parte of emPartes(itens.filter((a) => a.pedidoId), AVALIACOES_POR_VEZ)) {
			const avaliacoes = await Promise.all(parte.map(async (a) => ({ id: a.id.replace(/^wh_/, ''), pedido_id: await pedidoDaAvaliacao(a.pedidoId!), produto_id: a.produtoId, variante_id: a.varianteId, criada_em: new Date(a.criadaEm).toISOString() })));
			await chamarSite((l) => l.feedbackAvaliacoes(avaliacoes));
			ultimoSinal = Date.now();
			// Já chegaram: se a próxima parte falhar, continuo daqui
			mudarMemoria((x) => void (x.seq = parte.at(-1)!.seq));
		}
		if (ate !== verMemoria().seq) mudarMemoria((x) => void (x.seq = ate));
		if (!itens.length || ate >= ultimo) break;
	}
	if (Date.now() - ultimoSinal < SINAL) return;
	await chamarSite((l) => l.feedbackAvaliacoes([]));
	ultimoSinal = Date.now();
}

// ---------- As novidades do site ----------

function terminar(guild: Guild, c: Readonly<CicloDeFeedback>, status: Exclude<StatusDoFeedback, 'pendente'>, motivo?: string, encerrar?: string) {
	mudarCiclo(c.id, (x) => {
		Object.assign(x, { status, motivo, proximoEm: null, terminouEm: Date.now(), encerrar });
		delete x.tentando;
	});
	const linhas: [string, string | number | null][] = [['Pedido', emCodigo(c.numero, 60)], ['Produto', escrito(c.produto, 200)], ['Cliente', `<@${c.pessoa}> (\`${c.pessoa}\`)`]];
	if (status === 'concluido') avisarFeedback(guild, 'avaliou', { cor: COR_DO_LOG.bom, linhas: [...linhas, ['DMs enviadas', c.enviados]] });
	else avisarFeedback(guild, status === 'erro' ? 'falha' : 'encerrado', { cor: status === 'erro' ? COR_DO_LOG.ruim : COR_DO_LOG.atencao, linhas: [...linhas, ['Motivo', motivo ? escrito(motivo, 300) : null]] });
}

/** Guarda o que mudou no site e só depois confirma. */
export async function lerNovidades(guild: Guild): Promise<void> {
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const r = objeto(await chamarSite((l) => l.feedbackPegar(NOVIDADES)));
		aviso = escrita(300, r.aviso, objeto(r.aviso).mensagem);
		const eventos = objetos(r.eventos);
		const vistos: string[] = [];
		const cfg = lerFeedback(guild.id);
		for (const e of eventos) {
			const f = objeto(e.feedback);
			const [evento, id, pessoa] = [idDoSite(e.id), idDoSite(f.id), pessoaDe(f.discord_id)];
			if (!evento || !id) continue;
			vistos.push(evento);
			const c = verCiclo(id);
			if (e.tipo === 'FEEDBACK_LIBERADO') {
				const liberado = dataDe(f.liberado_em, f.entregue_em, e.criado_em, f.criado_em);
				if (c || !pessoa || (cfg.desde && liberado && liberado < cfg.desde)) continue;
				const agora = Date.now();
				const novo: CicloDeFeedback = { id, numero: escrita(60, objeto(f.pedido).numero, objeto(f.pedido).id) ?? 'sem número', produto: escrita(200, objeto(f.produto).nome) ?? 'Sua compra', pessoa, status: 'pendente', abertoEm: agora, ultimoEm: null, proximoEm: cfg.primeira ? agora : agora + cfg.intervalo * HORA, enviados: 0, falhas: 0 };
				mudarMemoria((d) => void (d.feedbacks[id] = novo));
			} else if (c && e.tipo === 'FEEDBACK_CONCLUIDO') {
				if (c.status !== 'concluido') terminar(guild, c, 'concluido');
			} else if (c?.status === 'pendente' && e.tipo === 'FEEDBACK_CANCELADO') terminar(guild, c, 'cancelado', 'o site cancelou (pedido devolvido ou cancelado)');
		}
		if (eventos.length && problemaAoSalvar()) throw new Error('não consigo gravar no disco: não confirmo as novidades do site, para não perder nenhuma');
		if (vistos.length) await chamarSite((l) => l.feedbackConfirmar(vistos));
		if (eventos.length && !vistos.length) throw new Error('o site mandou novidades de avaliação num formato que não entendi');
		if (eventos.length < NOVIDADES) return;
	}
}

/** Conta ao site os ciclos que o bot encerrou. */
export async function contarEncerrados(): Promise<void> {
	for (const c of listarCiclos().filter((x) => x.encerrar)) {
		try {
			await chamarSite((l) => l.feedbackEncerrar(c.id, c.encerrar!));
		} catch (e) {
			// O site não tem mais este: não há o que contar
			if (!(e instanceof ErroDosPedidos && e.status === 404)) throw e;
		}
		mudarCiclo(c.id, (x) => void delete x.encerrar);
	}
}

/** Mudaram o intervalo: os ciclos abertos seguem a regra nova. */
export function reagendar(guildId: string): void {
	const cfg = lerFeedback(guildId);
	mudarMemoria((d) => {
		for (const c of Object.values(d.feedbacks)) if (c.status === 'pendente' && c.ultimoEm) c.proximoEm = c.ultimoEm + cfg.intervalo * HORA;
	});
}

/** O cliente tocou em "Parar os lembretes". */
export async function pararCiclo(guild: Guild, c: Readonly<CicloDeFeedback>): Promise<void> {
	terminar(guild, c, 'cancelado', 'o cliente pediu para parar', 'cliente_recusou');
	// Se o site não responder agora, a próxima rodada conta
	await contarEncerrados().catch(() => undefined);
}

// ---------- As DMs ----------

/** Uma DM de avaliação. Devolve false quando o Discord não respondeu. */
async function lembrar(client: Client<true>, guild: Guild, id: string): Promise<boolean> {
	const cfg = lerFeedback(guild.id);
	const antes = verCiclo(id);
	if (antes?.status !== 'pendente') return true;
	if (cfg.maximo && antes.enviados >= cfg.maximo) return terminar(guild, antes, 'cancelado', `chegou ao máximo de ${plural(cfg.maximo, 'mensagem', 'mensagens')}`, 'limite'), true;
	const r = objeto(
		await chamarSite((l) => l.feedbackLembrete(id)).catch((e: unknown) => {
			if (e instanceof ErroDosPedidos && e.status === 404) return { pode: false, porque: 'o site não tem mais este pedido de avaliação' };
			throw e;
		}),
	);
	const f = objeto(r.feedback);
	const c = verCiclo(id);
	// O cliente pode ter parado enquanto o site respondia
	if (c?.status !== 'pendente') return true;
	if (r.pode !== true) {
		const porque = escrita(200, r.porque) ?? 'o site não liberou';
		if (porque === 'recente') mudarCiclo(id, (x) => void (x.proximoEm = Date.now() + HORA));
		else if (/avaliou|avaliad|conclu/i.test(`${porque} ${escrita(60, f.status) ?? ''}`)) terminar(guild, c, 'concluido');
		else terminar(guild, c, 'cancelado', porque);
		return true;
	}
	const pessoa = pessoaDe(f.discord_id) ?? c.pessoa;
	const link = escrita(512, f.link);
	if (!link || !(await linkDaLoja(link))) {
		mudarCiclo(id, (x) => void Object.assign(x, { proximoEm: Date.now() + HORA, motivo: 'o link de avaliação que veio do site não é da loja' }));
		throw new Error('o site mandou um link de avaliação que não é da loja: não mandei o pedido');
	}
	const [loja, usuario] = await Promise.all([dadosDaLoja(), buscarUsuario(client, pessoa).catch(() => null)]);
	const dm = dmDoFeedback(cfg, { id, pedido: c.numero, produto: c.produto, usuario: { displayName: usuario?.displayName ?? 'cliente' }, loja, link });

	const desde = c.tentando;
	const tentando = desde ?? Date.now();
	mudarCiclo(id, (x) => void Object.assign(x, { pessoa, tentando }));
	if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não mando nenhum lembrete assim, para não repetir depois');
	const foi = await mandarDm(client, guild, pessoa, dm, { codigo: codigoDe('feedback-dm', id, c.enviados), marca: marcaDoFeedback(id), desde });

	const agora = Date.now();
	if (foi.ok) {
		mudarCiclo(id, (x) => {
			// O cliente pode ter parado enquanto a DM saía
			Object.assign(x, { enviados: x.enviados + 1, ultimoEm: agora, falhas: 0, ...(x.status === 'pendente' ? { proximoEm: agora + lerFeedback(guild.id).intervalo * HORA, motivo: undefined } : {}) });
			delete x.tentando;
		});
		avisarFeedback(guild, 'enviada', { linhas: [['Pedido', emCodigo(c.numero, 60)], ['Produto', escrito(c.produto, 200)], ['Cliente', `<@${pessoa}> (\`${pessoa}\`)`], ['Qual', c.enviados ? `${c.enviados}º lembrete` : 'primeira mensagem']] });
		return true;
	}
	const motivoDoSite = MOTIVO_NO_SITE[foi.tipo];
	const agoraEle = verCiclo(id);
	if (agoraEle?.status !== 'pendente') return true;
	if (motivoDoSite !== 'temporario') return terminar(guild, agoraEle, 'erro', foi.motivo, motivoDoSite), true;
	mudarCiclo(id, (x) => {
		x.falhas++;
		x.motivo = foi.motivo;
		if (foi.tipo !== 'passageira') delete x.tentando;
		x.proximoEm = agora + (foi.tipo === 'passageira' ? esperaDaTentativa(x.falhas) : cfg.intervalo * HORA);
	});
	return foi.tipo !== 'passageira';
}

export async function mandarLembretes(client: Client<true>, guild: Guild, continua: () => boolean): Promise<void> {
	const agora = Date.now();
	const lista = listarCiclos()
		.filter((c) => c.status === 'pendente' && c.proximoEm !== null && c.proximoEm <= agora)
		.sort((a, b) => a.proximoEm! - b.proximoEm!)
		.slice(0, POR_VEZ);
	let seguidas = 0;
	let falha: unknown = null;
	for (const { id } of lista) {
		if (!continua() || !lerFeedback(guild.id).ativo) return;
		try {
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
