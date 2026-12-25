import type { Client, Guild } from 'discord.js';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { conexaoDosPedidos, servidorDosPedidos } from '../pedidos/dados';
import { servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { limparMemoria, listarCiclos, servidorDasEntregas, servidorDoFeedback, verMemoria } from './dados';
import { contarEntregas, mandarEntregas, ritmo } from './entregas';
import { contarEncerrados, esquecerSinal, lerNovidades, mandarLembretes, repassarAvaliacoes } from './feedback';
import { avisarEntregas, avisarFeedback } from './registros';
import { repetir } from '../util/acompanhar';

/** O relógio do depois da compra. Uma rodada de cada vez; um lembrete com problema não segura uma entrega. */

export type Passo = 'entregas' | 'avaliacoes';
const NOME: Record<Passo, string> = { entregas: 'O envio das entregas', avaliacoes: 'O envio dos pedidos de avaliação' };
const falhas = new Map<Passo, { vezes: number; em: number; motivo: string }>();
export const falhaDaPosVenda = (p: Passo) => falhas.get(p) ?? null;

let cliente: Client<true> | null = null;
let relogio: NodeJS.Timeout | undefined;
/** Muda quando o serviço para: a rodada antiga percebe e não manda mais nada. */
let geracao = 0;
let andando: Promise<void> | null = null;
let proximoFeedback = 0;

async function passo(guild: Guild, qual: Passo, fazer: () => Promise<void>) {
	const avisar = qual === 'entregas' ? avisarEntregas : avisarFeedback;
	const antes = falhas.get(qual)?.vezes ?? 0;
	try {
		await fazer();
		falhas.delete(qual);
		if (antes >= 3) avisar(guild, 'integracao', { titulo: `${NOME[qual]} voltou ao normal`, cor: COR_DO_LOG.bom });
	} catch (e) {
		const motivo = explicarErro(e);
		falhas.set(qual, { vezes: antes + 1, em: Date.now(), motivo });
		// Uma falha passageira não vira registro: só na terceira seguida
		if (antes === 2) avisar(guild, 'integracao', { titulo: `${NOME[qual]} está com problema`, cor: COR_DO_LOG.ruim, linhas: [['Motivo', escrito(motivo)], ['O que acontece', 'Continuo tentando: nada se perde.']] });
	}
}

async function rodar(client: Client<true>): Promise<void> {
	const guild = conexaoDosPedidos() ? servidorPronto(client, servidorDosPedidos()) : undefined;
	if (!guild) return;
	const vez = geracao;
	const continua = () => vez === geracao;
	// Mesmo desligado, o que já saiu precisa ser contado: senão o site acha que não chegou
	if (servidorDasEntregas() || Object.values(verMemoria().entregas).some((e) => e.contar))
		await passo(guild, 'entregas', async () => {
			await contarEntregas(guild);
			if (servidorDasEntregas()) await mandarEntregas(client, guild, continua);
		});
	if (!continua() || Date.now() < proximoFeedback) return;
	proximoFeedback = Date.now() + ritmo.feedback;
	if (servidorDoFeedback() || listarCiclos().some((c) => c.encerrar))
		await passo(guild, 'avaliacoes', async () => {
			await contarEncerrados();
			if (!servidorDoFeedback()) return;
			// Primeiro o site fica sabendo de quem já avaliou; um erro aqui para o passo inteiro, e nenhuma DM sai
			await repassarAvaliacoes();
			await lerNovidades(guild);
			await mandarLembretes(client, guild, continua);
			await contarEncerrados();
		});
	limparMemoria();
}

/** Duas rodadas nunca andam juntas: é o que impede dois envios da mesma entrega. */
export function rodadaDaPosVenda(client = cliente): Promise<void> {
	if (!client) return Promise.resolve();
	return (andando ??= rodar(client)
		.catch((e) => console.error('Depois da compra:', explicarErro(e)))
		.finally(() => void (andando = null)));
}

/** Ligaram um dos dois: o que falhou antes não conta mais, e as avaliações rodam já. */
export function comecarDeAgora() {
	falhas.clear();
	esquecerSinal();
	proximoFeedback = 0;
}

export function iniciarPosVenda(client: Client<true>) {
	pararPosVenda();
	comecarDeAgora();
	cliente = client;
	relogio = repetir('Entregas e avaliações por DM', () => rodadaDaPosVenda(), ritmo.rodada);
	relogio.unref();
}
export function pararPosVenda() {
	geracao++;
	clearInterval(relogio);
	relogio = undefined;
	cliente = null;
}
