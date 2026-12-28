import { canalDeRegistros } from '../painel/canal-de-registros';
import type { CanalAutomatico } from '../registro/registro';
import { MODULO_NIVEIS } from './dados';

/** O canal privado dos registros: quanto cada cliente gastou, só para a administração. */
export const CANAL: CanalAutomatico = { nome: 'logs-clientes', emoji: '🏆', quemVe: 'administradores', funcao: 'niveis' };
export const { atual: canalDosRegistros, preparar: prepararCanal } = canalDeRegistros(MODULO_NIVEIS, CANAL);
