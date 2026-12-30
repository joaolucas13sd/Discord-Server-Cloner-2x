import fs from 'node:fs';

/**
 * Quanta memória o bot usa, do jeito que a hospedagem conta. O número do Node (RSS) soma também os arquivos do próprio
 * programa que o sistema deixou abertos na memória: eles saem sozinhos quando falta espaço, e a hospedagem não os cobra.
 */

const PASTA = '/sys/fs/cgroup';
/** Acima disto não é o limite de um plano, e sim a memória da máquina inteira. */
export const MAX_PLANO = 16 * 1024 ** 3;

export type LerArquivo = (caminho: string) => string | null;
const doDisco: LerArquivo = (caminho) => {
	try {
		return fs.readFileSync(caminho, 'utf8');
	} catch {
		return null;
	}
};
const numero = (t: string | null) => (t && /^\d+\s*$/.test(t) ? Number(t) : null);
const campo = (t: string | null, nome: string) => Number(new RegExp(`^${nome}:?\\s+(\\d+)`, 'm').exec(t ?? '')?.[1] ?? NaN);

/** O que o contêiner usa, sem o cache de arquivos parado: a mesma conta do "docker stats". */
function doConteiner(ler: LerArquivo): number | null {
	for (const [limite, uso, estado, cache] of [
		['memory.max', 'memory.current', 'memory.stat', 'inactive_file'],
		['memory/memory.limit_in_bytes', 'memory/memory.usage_in_bytes', 'memory/memory.stat', 'total_inactive_file'],
	]) {
		const max = numero(ler(`${PASTA}/${limite}`));
		const total = numero(ler(`${PASTA}/${uso}`));
		if (!max || max > MAX_PLANO || total === null) continue;
		return Math.max(0, total - (campo(ler(`${PASTA}/${estado}`), cache) || 0));
	}
	return null;
}

export function memoriaEmUso(ler: LerArquivo = doDisco): number {
	const conteiner = doConteiner(ler);
	if (conteiner !== null) return conteiner;
	const status = ler('/proc/self/status');
	const [propria, dividida] = [campo(status, 'RssAnon'), campo(status, 'RssShmem')];
	return Number.isFinite(propria) ? (propria + (dividida || 0)) * 1024 : process.memoryUsage.rss();
}
