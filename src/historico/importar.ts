import type { Client, Guild, Message } from 'discord.js';
import { dadosDoServidor } from '../armazenamento';
import { canaisDosLogs } from '../logs/dados';
import { modulosDeclarados } from '../registro/registro';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { guardarArquivo, guardarNoHistorico, lerImportacao, salvarImportacao, textoDaMensagem, type Guardado } from './arquivo';

/**
 * O histórico começou a ser guardado a partir de uma atualização: o que o bot já tinha registrado antes está só nos
 * canais. Leio uma vez, devagar, as mensagens que ele mesmo mandou nos canais de registros, para elas não se perderem
 * se o canal for apagado.
 */

/** Módulos com canais privados (dados de clientes, links, chaves): o que está neles não sai de lá. */
const PRIVADOS = ['kiro', 'presentes', 'robux', 'afiliados', 'niveis', 'streamings', 'entregas', 'entregas_dm', 'premios', 'emails', 'pedidos', 'encomendas', 'restock', 'olho', 'clientes', 'identificacao', 'nitro', 'decoracoes', 'impulsos'];
const PAGINA = 100;
const MAX_PAGINAS = 100;
let ESPERA = 1500;
export const _mudarEsperaDaImportacao = (ms: number) => void (ESPERA = ms);

function canaisParaLer(guild: Guild): string[] {
	const guardado = dadosDoServidor(guild.id).modulos;
	const privados = JSON.stringify(Object.entries(guardado).filter(([nome]) => PRIVADOS.some((p) => nome.startsWith(p))));
	const ids = modulosDeclarados()
		.filter((m) => !PRIVADOS.includes(m.id))
		.flatMap((m) => canaisDosLogs(guild, m).flatMap((c) => [...c.ids, ...(c.enquantoIsso ? [c.enquantoIsso] : [])]));
	return [...new Set(ids)].filter((id) => !privados.includes(id));
}

/** O transcript que acompanhava o registro de um ticket fechado. */
async function guardarTranscript(guildId: string, m: Message): Promise<string | null> {
	const a = m.attachments.find((x) => x.name.endsWith('.html') && x.size <= 8 * 1024 * 1024);
	if (!a) return null;
	try {
		const r = await fetch(a.url, { signal: AbortSignal.timeout(30_000) });
		return r.ok ? guardarArquivo(guildId, `${m.id}-${a.name}`, Buffer.from(await r.arrayBuffer())) : null;
	} catch {
		return null;
	}
}

export async function importarDosCanais(guild: Guild): Promise<number> {
	const estado = lerImportacao(guild.id);
	let total = 0;
	for (const id of canaisParaLer(guild)) {
		const canal = canalDeTexto(guild, id);
		if (!canal || estado.canais.includes(id)) continue;
		let antes = estado.lendo?.canalId === id ? estado.lendo.antes : undefined;
		for (let p = 0; p < MAX_PAGINAS; p++) {
			const lote = await canal.messages.fetch({ limit: PAGINA, before: antes, cache: false });
			const minhas = [...lote.values()].filter((m) => m.author.id === guild.client.user.id && m.createdTimestamp < estado.inicio);
			const novos: Guardado[] = [];
			for (const m of minhas) {
				const texto = textoDaMensagem(m as unknown as Parameters<typeof textoDaMensagem>[0]);
				const arquivo = await guardarTranscript(guild.id, m);
				if (texto) novos.push({ em: m.createdTimestamp, evento: 'importado.mensagem', texto, canalId: id, canal: canal.name, mensagemId: m.id, ...(arquivo ? { arquivo } : {}) });
			}
			guardarNoHistorico(guild.id, ...novos);
			total += novos.length;
			antes = lote.lastKey();
			if (lote.size < PAGINA || !antes) break;
			estado.lendo = { canalId: id, antes };
			salvarImportacao(guild.id, estado);
			await new Promise((r) => setTimeout(r, ESPERA));
		}
		estado.canais.push(id);
		delete estado.lendo;
		salvarImportacao(guild.id, estado);
	}
	return total;
}

let relogio: NodeJS.Timeout | undefined;
export function iniciarHistorico(client: Client<true>) {
	pararHistorico();
	// A data de início é anotada já: o que vier depois entra no histórico sozinho
	for (const g of client.guilds.cache.values()) lerImportacao(g.id);
	relogio = setTimeout(async () => {
		for (const guild of client.guilds.cache.values()) {
			try {
				const n = await importarDosCanais(guild);
				if (n) console.log(`🗂️ Histórico: guardei ${n} registro(s) antigo(s) de "${guild.name}".`);
			} catch (e) {
				console.warn(`Histórico: não terminei de ler os registros antigos de "${guild.name}" (${explicarErro(e)}). Continuo quando o bot ligar de novo.`);
			}
		}
	}, 3 * 60_000);
	relogio.unref();
}
export function pararHistorico() {
	clearTimeout(relogio);
	relogio = undefined;
}
