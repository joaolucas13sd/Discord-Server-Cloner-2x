import v8 from 'node:v8';
import vm from 'node:vm';

let coletar: (() => void) | null | undefined;

/**
 * Roda a coleta de lixo do JavaScript na hora, se der. Depois de montar uma imagem grande, o que
 * já não serve sai logo da memória, em vez de esperar o V8 decidir (até lá ele pode juntar
 * dezenas de MB). O bot liga com --expose-gc (veja memoria-inicial.ts); se não ligou, tenta
 * ligar aqui.
 */
export function coletarLixo(): void {
	if (coletar === undefined) {
		const gc = (globalThis as { gc?: unknown }).gc;
		if (typeof gc === 'function') coletar = gc as () => void;
		else {
			try {
				v8.setFlagsFromString('--expose-gc');
				const doContexto: unknown = vm.runInNewContext('gc');
				coletar = typeof doContexto === 'function' ? (doContexto as () => void) : null;
			} catch {
				coletar = null;
			}
		}
	}
	coletar?.();
}
