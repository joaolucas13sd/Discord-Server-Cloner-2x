import { DECORACOES } from './decoracoes';
import type { Fila } from './fila';
import { NITRO } from './nitro';

/** Todas as filas, na ordem das telas. */
export const FILAS: readonly Fila[] = [NITRO, DECORACOES];

/** Uma coisa para cada fila (o banco, a leitura do site, o relógio): o que uma guarda, a outra não vê. */
export const paraCadaFila = <T>(criar: (f: Fila) => T) => Object.fromEntries(FILAS.map((f) => [f.id, criar(f)])) as Record<Fila['id'], T>;
