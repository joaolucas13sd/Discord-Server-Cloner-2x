import type { Client, Guild } from 'discord.js';
import { problemaAoSalvar, salvarPendencias } from '../armazenamento';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { servidorPronto } from '../util/discord';
import { ErroDosPedidos, api } from './api';
import { _zerarAvisos, postarAvisos } from './canal';
import { refazerCartoes } from './cartoes';
import { anotarEventos } from './central';
import { cuidarDasEntregas } from './entregue';
import { conexaoDosPedidos, estaLigado, guardarEventos, premiosCuidam, receberNesteServidor, servidorDosPedidos } from './dados';
import { canalDo, lerEvento, type Evento } from './evento';
import { cuidarDosTickets } from './ticket';
import { receberDaLoja } from '../robux/loja';
import { repetir } from '../util/acompanhar';
import { explicarErro } from '../util/validacao';

/**
 * A leitura dos eventos. A hospedagem do bot não recebe requisições de fora, então ele busca na loja a
 * cada 15 segundos e só confirma o que já está gravado no disco: o que não foi confirmado volta.
 */

const POR_PAGINA = 25;
const MAX_PAGINAS = 8;
/** O ritmo da leitura e a maior espera quando a loja não responde (os testes encurtam). */
export const ritmo = { normal: 15_000, maior: 5 * 60_000 };

let ultima: { em: number; /** null = deu certo. */ motivo: string | null } | null = null;
let falhas = 0;
let proxima = 0;
let avisou = false;
let lendo: Promise<void> | null = null;
export const leituraDosPedidos = () => ultima;

export function esquecerLeitura() {
	ultima = null;
	falhas = 0;
	proxima = 0;
}

const idDe = (bruto: unknown): string | null => {
	const id = (bruto as { id?: unknown } | null)?.id;
	return typeof id === 'string' && id.length > 0 && id.length <= 200 ? id : null;
};

async function lerPaginas(guild: Guild) {
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const c = conexaoDosPedidos();
		if (!c || servidorDosPedidos() !== guild.id) return;
		const brutos = await api.eventos(c, POR_PAGINA);
		// Trocaram a conexão enquanto a resposta vinha: ela não é mais daqui
		if (conexaoDosPedidos()?.url !== c.url || servidorDosPedidos() !== guild.id) return;
		const eventos: Evento[] = [];
		let estranhos = 0;
		for (const bruto of brutos) {
			const e = lerEvento(bruto);
			if (e) eventos.push(e);
			else estranhos++;
		}
		if (estranhos) {
			console.warn(`Pedidos da loja: ${estranhos} evento(s) que não conheço; deixei de lado.`);
			void registrarEvento(guild, 'pedidos.falha', { cor: COR_DO_LOG.ruim, linhas: [['O que falhou', 'a loja mandou eventos que não conheço'], ['Quantos', String(estranhos)]] });
		}
		const novos = guardarEventos(eventos, (e) => {
			const canal = canalDo(e);
			return canal && estaLigado(guild.id, canal) && !premiosCuidam(e.pedido.categoria) ? canal : null;
		});
		receberDaLoja(guild.id, eventos);
		// O aviso já está guardado: um problema aqui não faz a loja mandar tudo de novo
		await anotarEventos(guild, novos).catch((e) => console.error(`📦 Central de entregas: não anotei os avisos do site: ${explicarErro(e)}`));
		const ids = brutos.flatMap((b) => idDe(b) ?? []);
		if (ids.length) {
			salvarPendencias();
			if (problemaAoSalvar()) throw new ErroDosPedidos('não consegui gravar os pedidos no disco; a loja vai mandar de novo', 'disco');
			await api.confirmar(c, ids);
		}
		if (brutos.length < POR_PAGINA) return;
	}
}

/** Lê agora. Duas leituras nunca andam juntas. */
export function lerPedidosDaLoja(client: Client<true>): Promise<void> {
	lendo ??= (async () => {
		const guild = servidorPronto(client, servidorDosPedidos());
		if (!conexaoDosPedidos() || !guild) return;
		try {
			await lerPaginas(guild);
			falhas = 0;
			proxima = 0;
			ultima = { em: Date.now(), motivo: null };
		} catch (e) {
			const conhecido = e instanceof ErroDosPedidos;
			if (!conhecido) console.error('Pedidos da loja: erro inesperado:', e instanceof Error ? e.message : String(e));
			falhas++;
			proxima = Date.now() + Math.min(ritmo.maior, ritmo.normal * 2 ** Math.min(falhas - 1, 6));
			ultima = { em: Date.now(), motivo: conhecido ? e.message : 'erro inesperado ao ler os pedidos' };
		}
		// Uma falha passageira não vira aviso: só na terceira seguida
		const avisar = (motivo: string | null) =>
			registrarEvento(guild, 'pedidos.falha', { cor: motivo ? COR_DO_LOG.ruim : COR_DO_LOG.bom, linhas: [['O que mudou', motivo ? 'não consigo ler os pedidos da loja' : 'voltei a ler os pedidos da loja'], ['Motivo', motivo && escrito(motivo, 300)]] });
		if (falhas === 3) void avisar(ultima.motivo);
		if (!falhas && avisou) void avisar(null);
		avisou = falhas >= 3;
	})().finally(() => void (lendo = null));
	return lendo;
}

/** Uma volta do relógio: ler, postar o que falta e cuidar dos tickets. */
export async function rodadaDosPedidos(client: Client<true>) {
	const guild = servidorPronto(client, servidorDosPedidos());
	if (!guild || !conexaoDosPedidos()) return;
	if (Date.now() >= proxima) await lerPedidosDaLoja(client);
	await postarAvisos(guild);
	if (falhas) return;
	await cuidarDosTickets(guild);
	await cuidarDasEntregas(guild);
	await refazerCartoes(guild);
}

let relogio: NodeJS.Timeout | null = null;
export function iniciarPedidos(client: Client<true>) {
	pararPedidos();
	// Segredo nas variáveis de ambiente e um servidor só: não há o que escolher
	if (conexaoDosPedidos()?.origem === 'env' && !servidorDosPedidos() && client.guilds.cache.size === 1) receberNesteServidor(client.guilds.cache.first()!.id);
	const rodar = () => rodadaDosPedidos(client).catch((e) => console.error('Pedidos da loja:', e instanceof Error ? e.message : String(e)));
	relogio = repetir('Pedidos do site', rodar, ritmo.normal);
	relogio.unref();
	void rodar();
}
export function pararPedidos() {
	if (relogio) clearInterval(relogio);
	relogio = null;
	avisou = false;
	esquecerLeitura();
	_zerarAvisos();
}
