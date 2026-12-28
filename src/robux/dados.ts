import { lerModulo, mudarModulo, servidoresComModulo } from '../armazenamento';

/** Os ajustes das Compras de Robux. As compras ficam no banco (banco.ts). */

export const MODULO_ROBUX = 'robux';

export interface ConfigRobux {
	/** Aviso no canal? Desligado, as compras continuam sendo guardadas, sem mensagem. */
	ativo: boolean;
	/** Quando foi ligado pela primeira vez. Antes disso nada é lido, e os avisos esperam no site. */
	desde: number | null;
	canalId: string | null;
	erroDoCanal: { em: number; motivo: string } | null;
	/** Onde a skin aparece: ao lado do título, ou grande embaixo dele. */
	skin: 'lado' | 'grande';
}
const padrao = (): ConfigRobux => ({ ativo: false, desde: null, canalId: null, erroDoCanal: null, skin: 'lado' });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_ROBUX, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigRobux) => void) => mudarModulo(guildId, MODULO_ROBUX, padrao, mudar);
export const servidoresComRobux = () => servidoresComModulo(MODULO_ROBUX).filter((id) => lerConfig(id).desde !== null);

export const MINUTO = 60_000;
export const DIA = 24 * 60 * MINUTO;
/** Uma compra aprovada há mais tempo que isto só é guardada: um acúmulo antigo não enche o canal. */
export const DIAS_DO_AVISO = 3;

/** O que fazer com a mensagem de uma compra que acabou de chegar. */
export const avisoInicial = (guildId: string, aprovado: number): 'esperando' | 'sem_aviso' => (lerConfig(guildId).ativo && aprovado > Date.now() - DIAS_DO_AVISO * DIA ? 'esperando' : 'sem_aviso');
