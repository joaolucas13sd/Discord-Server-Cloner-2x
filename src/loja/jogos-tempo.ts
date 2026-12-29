import type { Client, Guild } from 'discord.js';
import { servidoresComModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { descreverDuracao } from '../leilao/dados';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import type { ConfigJogosNoTempo } from '../tipos';
import { repetir } from '../util/acompanhar';
import { servidorPronto } from '../util/discord';
import { comTrava } from '../util/trava';
import { explicarErro } from '../util/validacao';
import { ErroDaLoja, buscarCatalogo, lojaConfigurada, lojaNaoRespondeu, type Catalogo } from './ereemby';
import { acharItem, itensDaLoja, temEstoque, type ItemDaLoja } from './itens';
import { MODULO_JOGOS_NO_TEMPO, anotarJogoPostado, lerJogosNoTempo, mudarJogosNoTempo, ordemDosJogos } from './jogos-tempo-dados';
import { lerProdutos, pendenciasDosPosts, postarAgora } from './produtos';

/**
 * Postagem automática de jogos: de tempos em tempos (o intervalo do painel), posta jogos da loja com
 * estoque no canal dos posts de Jogos. Usa o mesmo post, canal, produtos e cargo de lá. A hora da
 * próxima fica guardada: um reinício não adianta nem repete um post.
 */

const MINUTO = 60_000;
export const MIN_INTERVALO = 10;
export const MAX_INTERVALO = 30 * 24 * 60;
export const MAX_POR_POSTAGEM = 5;
const OLHAR_A_CADA = MINUTO;
const PRIMEIRA_OLHADA = 50_000;
/** Depois de um erro, tento de novo nesse tempo (e não só no intervalo inteiro). */
export const DE_NOVO_EM = 15 * MINUTO;
/** Jogos pulados numa vez só (esgotados ou recusados pelo Discord) antes de deixar para a próxima. */
const MAX_PULADOS = 10;

/** "a cada 24 horas", "a cada 1 hora e 30 minutos", "a cada 2 dias". */
export const cadaQuanto = (minutos: number) => `a cada ${minutos <= 48 * 60 && minutos % 60 === 0 ? `${minutos / 60} ${minutos === 60 ? 'hora' : 'horas'}` : descreverDuracao(minutos * MINUTO)}`;

const travar = <T>(guildId: string, fazer: () => Promise<T>) => comTrava(`jgt:${guildId}`, fazer);

/** O que falta para postar (vazio = nada): o canal e os produtos são os dos posts de Jogos. */
export const pendenciasDosJogos = (guild: Guild): string[] => [
	...(lojaConfigurada() ? [] : ['conectar a loja']),
	...pendenciasDosPosts(guild, lerProdutos(guild.id).jogos, 'jogos'),
];

/** Os jogos à venda agora, com estoque. */
export const jogosParaPostar = (guild: Guild, cat: Catalogo): ItemDaLoja[] => itensDaLoja(cat, lerProdutos(guild.id).jogos.produtos).filter(temEstoque);

/** O estoque exato de um jogo (o de uma variação muda sem a loja avisar): ele ainda pode ser postado? */
async function aindaTem(item: ItemDaLoja): Promise<boolean> {
	if (!item.variante || item.qtd === null) return true;
	const agora = acharItem(await buscarCatalogo({ atualizar: true, conferir: [item.produto.id] }), item.id);
	return !!agora && temEstoque(agora);
}

export type ResultadoDosJogos = { postados: { nome: string; url: string }[] } | { erro: string };

/** Posta os próximos jogos da fila. `agendada`: só se já deu a hora, e um erro deixa a próxima tentativa para daqui a pouco. */
export function postarJogosDaVez(guild: Guild, { agendada = false } = {}): Promise<ResultadoDosJogos | null> {
	return travar(guild.id, async () => {
		const cfg = lerJogosNoTempo(guild.id);
		const inicio = Date.now();
		if (agendada && (!cfg.ativo || !cfg.proxima || cfg.proxima > inicio)) return null;
		const intervalo = cfg.intervaloMin * MINUTO;
		// A próxima fica marcada antes de postar: se o bot cair no meio, ele não posta duas vezes seguidas
		if (cfg.ativo) {
			const certa = agendada ? cfg.proxima! + intervalo : 0;
			mudarJogosNoTempo(guild.id, (c) => (c.proxima = certa > inicio ? certa : inicio + intervalo));
		}
		const falhar = (motivo: string, { passageira = false, esperar = false } = {}): ResultadoDosJogos => {
			const vezes = (cfg.ultimoErro?.vezes ?? 0) + 1;
			// A loja ou o Discord fora do ar por um instante só vira registro na terceira falha seguida; sem jogo para postar não é falha
			if (!esperar && (agendada && passageira ? vezes === 3 : cfg.ultimoErro?.motivo !== motivo))
				void registrarEvento(guild, 'posts.erro', { cor: COR_DO_LOG.ruim, linhas: [['Tipo', 'Postagem automática de jogos'], ['Motivo', motivo]] });
			mudarJogosNoTempo(guild.id, (c) => {
				c.ultimoErro = { em: Date.now(), motivo, vezes };
				if (agendada && !esperar && c.ativo) c.proxima = Date.now() + Math.min(DE_NOVO_EM, intervalo);
			});
			return { erro: motivo };
		};
		const falta = pendenciasDosJogos(guild);
		if (falta.length) return falhar(`falta ${falta.join(' e ')}`);

		const postados: { nome: string; url: string }[] = [];
		let problema: { motivo: string; passageira?: boolean } | null = null;
		try {
			const fila = ordemDosJogos(jogosParaPostar(guild, await buscarCatalogo({ atualizar: true })), cfg.postados);
			let pulados = 0;
			for (const item of fila) {
				if (postados.length >= cfg.quantidade || pulados >= MAX_PULADOS) break;
				if (!(await aindaTem(item))) {
					pulados++;
					continue;
				}
				const r = await postarAgora(guild, 'jogos', item.id);
				if ('ok' in r) {
					postados.push({ nome: r.nome, url: r.url });
					continue;
				}
				problema = { motivo: `não consegui postar ${item.nome}: ${r.erro}`, passageira: r.passageira };
				if (!r.recusado) break;
				// O Discord recusa esse post sempre: vai para o fim da fila, e o próximo tenta no lugar dele
				anotarJogoPostado(guild.id, item.id);
				pulados++;
			}
		} catch (e) {
			problema = { motivo: e instanceof ErroDaLoja ? e.message : `não consegui ler a loja (${explicarErro(e)})`, passageira: lojaNaoRespondeu(e) };
		}
		if (!postados.length) return problema ? falhar(problema.motivo, problema) : falhar('nenhum jogo com estoque agora', { esperar: true });
		mudarJogosNoTempo(guild.id, (c) => {
			c.ultima = Date.now();
			c.ultimoErro = null;
		});
		return { postados };
	});
}

/** Liga (e posta a primeira na hora) ou desliga. Se a primeira não sai, continua desligada. */
export async function ligarJogosNoTempo(guild: Guild, ligar: boolean): Promise<ResultadoDosJogos | null> {
	const r = ligar ? await postarJogosDaVez(guild) : null;
	const ativo = !!r && 'postados' in r;
	mudarJogosNoTempo(guild.id, (c) => {
		c.ativo = ativo;
		c.proxima = ativo ? Date.now() + c.intervaloMin * MINUTO : null;
		if (!ligar) c.ultimoErro = null;
	});
	return r;
}

/** Muda de quanto em quanto tempo os jogos saem: conta a partir da última postagem. */
export const mudarIntervaloDosJogos = (guildId: string, minutos: number) =>
	mudarJogosNoTempo(guildId, (c) => {
		c.intervaloMin = minutos;
		if (c.ativo) c.proxima = Math.max(Date.now(), (c.ultima ?? Date.now()) + minutos * MINUTO);
	});

/** A linha no painel de Jogos. */
export function situacaoDosJogosNoTempo(guildId: string): string {
	const c = lerJogosNoTempo(guildId);
	if (!c.ativo) return `${icone('cor_vermelho')} desligada`;
	return `${icone('cor_verde')} ${cadaQuanto(c.intervaloMin)}${c.proxima ? ` · a próxima <t:${Math.floor(c.proxima / 1000)}:R>` : ''}${c.ultimoErro ? ` · ${icone('aviso')} com problema` : ''}`;
}

// ---------- O relógio ----------

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let olhando = false;

/** Posta nos servidores em que já deu a hora. */
export async function verificarJogosNoTempo(client = cliente): Promise<void> {
	if (olhando || !client || !lojaConfigurada()) return;
	olhando = true;
	try {
		for (const id of servidoresComModulo(MODULO_JOGOS_NO_TEMPO)) {
			const c = verModulo<ConfigJogosNoTempo>(id, MODULO_JOGOS_NO_TEMPO);
			if (!c?.ativo || !c.proxima || c.proxima > Date.now()) continue;
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			const r = await postarJogosDaVez(guild, { agendada: true }).catch((e: unknown) => ({ erro: explicarErro(e) }));
			if (r && 'erro' in r) console.warn(`Postagem automática de jogos em "${guild.name}": ${r.erro}`);
		}
	} finally {
		olhando = false;
	}
}

export function iniciarJogosNoTempo(client: Client<true>) {
	pararJogosNoTempo();
	cliente = client;
	primeira = setTimeout(() => void verificarJogosNoTempo(), PRIMEIRA_OLHADA);
	relogio = repetir('Postagem automática de jogos', () => verificarJogosNoTempo(), OLHAR_A_CADA);
}

export function pararJogosNoTempo() {
	clearTimeout(primeira);
	clearInterval(relogio);
	primeira = relogio = undefined;
	cliente = undefined;
}
