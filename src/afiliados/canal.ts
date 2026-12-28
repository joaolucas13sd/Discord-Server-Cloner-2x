import { canalDeRegistros } from '../painel/canal-de-registros';
import type { CanalAutomatico } from '../registro/registro';
import { MODULO_AFILIADOS } from './dados';

/** O canal privado dos registros: comissões e faturamento de cada afiliado, só para a administração. */
export const CANAL: CanalAutomatico = { nome: 'logs-afiliados', emoji: '🏆', quemVe: 'administradores', funcao: 'afiliados' };
export const { atual: canalDosRegistros, preparar: prepararCanal } = canalDeRegistros(MODULO_AFILIADOS, CANAL);
