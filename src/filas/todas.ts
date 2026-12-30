import { DECORACOES } from './decoracoes';
import type { Fila } from './fila';
import { IMPULSOS } from './impulsos';
import { NITRO } from './nitro';

/** Todas as filas, na ordem das telas. A primeira existia antes das outras: é dela que o site fala quando ninguém diz qual é. */
export const FILAS: readonly Fila[] = [NITRO, DECORACOES, IMPULSOS];

/** A fila que uma chamada ao site precisa dizer qual é (a primeira, não). */
export const nomeNoSite = (f: Fila): { fila?: string } => (f === FILAS[0] ? {} : { fila: f.site.tipo });

/** Uma coisa para cada fila (o banco, a leitura do site, o relógio): o que uma guarda, a outra não vê. */
export const paraCadaFila = <T>(criar: (f: Fila) => T) => Object.fromEntries(FILAS.map((f) => [f.id, criar(f)])) as Record<Fila['id'], T>;
