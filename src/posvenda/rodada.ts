import type { Client, Guild } from 'discord.js';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { ErroDaLoja } from '../loja/ereemby';
import { servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { limparFila, mudarFila, servidorDasEntregas, servidorDoFeedback } from './dados';
import { mandarEntregas, ritmo } from './entregas';
import { abrirCiclos, consultarPendentes, lerAvaliacoes, mandarLembretes, pararQuemAvaliou } from './feedback';
import { avisarEntregas, avisarFeedback, lerLoja, olharPedidos } from './pedidos';
import { esquecerSite, mandarResultados } from './site';

/**
 * O relógio do depois da compra. Uma rodada de cada vez, com passos que falham cada um por si: a loja fora do ar não
 * impede de contar os resultados ao site, e um lembrete com problema não segura uma entrega.
 */

export type Passo = 'loja' | 'entregas' | 'avaliacoes' | 'site';
const NOME: Record<Passo, string> = { loja: 'A leitura da loja', entregas: 'O envio das entregas', avaliacoes: 'O envio dos pedidos de avaliação', site: 'A conversa com o site' };
const falhas = new Map<Passo, { vezes: number; em: number; motivo: string }>();
export const falhaDaPosVenda = (...passos: Passo[]) => passos.map((p) => falhas.get(p)).find((f) => !!f) ?? null;

let cliente: Client<true> | null = null;
let relogio: NodeJS.Timeout | undefined;
/** Muda quando o serviço para: a rodada antiga percebe e não manda mais nada. */
let geracao = 0;
let andando: Promise<void> | null = null;

async function passo(qual: Passo, avisar: ((titulo: string, cor: number, motivo?: string) => void)[], fazer: () => Promise<void>) {
	const antes = falhas.get(qual)?.vezes ?? 0;
	try {
		await fazer();
		falhas.delete(qual);
		if (antes >= 3) for (const f of avisar) f(`${NOME[qual]} voltou ao normal`, COR_DO_LOG.bom);
	} catch (e) {
		const motivo = e instanceof ErroDaLoja ? e.message : explicarErro(e);
		falhas.set(qual, { vezes: antes + 1, em: Date.now(), motivo });
		// Uma falha passageira não vira registro: só na terceira seguida
		if (antes === 2) for (const f of avisar) f(`${NOME[qual]} está com problema`, COR_DO_LOG.ruim, motivo);
	}
}

async function rodar(client: Client<true>): Promise<void> {
	const daEntrega = servidorPronto(client, servidorDasEntregas());
	const doFeedback = servidorPronto(client, servidorDoFeedback());
	const guild = daEntrega ?? doFeedback;
	if (!guild) return;
	const vez = geracao;
	const continua = () => vez === geracao;
	const para = (g: Guild | undefined, f: typeof avisarEntregas) => (g ? [(titulo: string, cor: number, motivo?: string) => f(g, 'integracao', { titulo, cor, linhas: motivo ? [['Motivo', escrito(motivo)], ['O que acontece', 'Continuo tentando: nada se perde.']] : [] })] : []);
	const [a, b] = [para(daEntrega, avisarEntregas), para(doFeedback, avisarFeedback)];
	await passo('loja', a.length ? a : b, async () => {
		await lerLoja();
		await olharPedidos(guild);
	});
	if (daEntrega && continua()) await passo('entregas', a, () => mandarEntregas(client, daEntrega, continua));
	if (doFeedback && continua())
		await passo('avaliacoes', b, async () => {
			// Sem saber quem já avaliou, nenhuma DM sai: um erro aqui para o passo inteiro
			await lerAvaliacoes(doFeedback);
			pararQuemAvaliou(doFeedback);
			await consultarPendentes(doFeedback);
			abrirCiclos(doFeedback);
			await mandarLembretes(client, doFeedback, continua);
		});
	if (continua()) await passo('site', a.length ? a : b, () => mandarResultados(guild.id));
	limparFila();
}

/** Duas rodadas nunca andam juntas: é o que impede dois envios do mesmo pedido. */
export function rodadaDaPosVenda(client = cliente): Promise<void> {
	if (!client) return Promise.resolve();
	return (andando ??= rodar(client)
		.catch((e) => console.error('Depois da compra:', explicarErro(e)))
		.finally(() => void (andando = null)));
}

/** Chamado antes de ligar um dos dois: procuro as rotas do site de novo e, se nenhum estava ligado, a leitura da loja começa agora. */
export function comecarDeAgora() {
	falhas.clear();
	esquecerSite();
	mudarFila((d) => void (d.siteResponde = false));
	if (servidorDasEntregas() || servidorDoFeedback()) return;
	// As avaliações eu continuo de onde parei: quem avaliou enquanto estava desligado não recebe lembrete
	mudarFila((d) => void (d.marca = new Date(Date.now()).toISOString()));
}

export function iniciarPosVenda(client: Client<true>) {
	pararPosVenda();
	cliente = client;
	relogio = setInterval(() => void rodadaDaPosVenda(), ritmo.rodada);
	relogio.unref();
}
export function pararPosVenda() {
	geracao++;
	clearInterval(relogio);
	relogio = undefined;
	cliente = null;
}
