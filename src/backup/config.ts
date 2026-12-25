import { lerModulo, mudarModulo, verModulo } from '../armazenamento';

export const MODULO_BACKUP = 'backup';

export interface ConfigBackup {
	/** Um backup por hora (e logo depois de uma mudança no servidor), com o servidor sendo acompanhado. */
	automatico: boolean;
	/** Recriar sozinho os canais e as categorias que sumirem. */
	recuperar: boolean;
	/** Até quando não recrio nada: a equipe está arrumando o servidor. */
	pausadoAte: number | null;
}
const padrao = (): ConfigBackup => ({ automatico: false, recuperar: true, pausadoAte: null });

export const lerConfigDoBackup = (guildId: string): ConfigBackup => lerModulo<ConfigBackup>(guildId, MODULO_BACKUP, padrao);
export const mudarConfigDoBackup = (guildId: string, mudar: (c: ConfigBackup) => void) => mudarModulo(guildId, MODULO_BACKUP, padrao, mudar);
export const automaticoLigado = (guildId: string): boolean => !!verModulo<ConfigBackup>(guildId, MODULO_BACKUP)?.automatico;
export const estaPausado = (c: ConfigBackup) => (c.pausadoAte ?? 0) > Date.now();
