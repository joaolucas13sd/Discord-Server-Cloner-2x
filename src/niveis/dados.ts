import { lerModulo, mudarModulo, servidoresComModulo } from '../armazenamento';

/** Os sete níveis de cliente e os ajustes deles. Os números e o histórico de cada cliente ficam no banco (banco.ts). */

export const MODULO_NIVEIS = 'niveis';

export interface Nivel {
	/** Fixo: também escolhe o emblema da imagem. */
	id: string;
	nome: string;
	/** O total gasto que abre este nível, em centavos. */
	minimo: number;
	/** O cargo do Discord que ele dá; null = só aparece no perfil. */
	cargoId: string | null;
}
export interface ConfigNiveis {
	/** Desligado, ninguém ganha cargo nem DM; a imagem do perfil continua funcionando. */
	ativo: boolean;
	/** Os sete, do menor valor para o maior. */
	niveis: Nivel[];
	/** A última vez que li a lista inteira de clientes do site. */
	varridoEm: number | null;
}

const DE_FABRICA: readonly (readonly [string, string, number])[] = [
	['bronze', 'Cliente Bronze', 100],
	['platina', 'Cliente Platina', 250],
	['ouro', 'Cliente Ouro', 500],
	['esmeralda', 'Cliente Esmeralda', 750],
	['safira', 'Cliente Safira', 1_000],
	['rubi', 'Cliente Rubi', 1_500],
	['diamante', 'Cliente Diamante', 2_000],
];
/** A cor de cada um, na ordem: a da imagem e a do cargo que o painel cria. */
export const CORES_DOS_NIVEIS: readonly (readonly [number, number, number])[] = [[232, 130, 62], [196, 210, 236], [250, 204, 21], [52, 222, 140], [84, 146, 255], [255, 70, 92], [140, 225, 255]];
export const MAX_NOME = 40;

const padrao = (): ConfigNiveis => ({ ativo: false, niveis: DE_FABRICA.map(([id, nome, reais]) => ({ id, nome, minimo: reais * 100, cargoId: null })), varridoEm: null });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_NIVEIS, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigNiveis) => void) => mudarModulo(guildId, MODULO_NIVEIS, padrao, mudar);
export const servidoresComNiveis = () => servidoresComModulo(MODULO_NIVEIS).filter((id) => lerConfig(id).ativo);

/** O nível de quem gastou isto: o mais alto que já abriu. */
export const nivelDe = (niveis: readonly Nivel[], total: number): Nivel | null => niveis.filter((n) => n.minimo <= total).at(-1) ?? null;
/** A posição dele na lista (0 = o primeiro), ou -1. */
export const alturaDo = (niveis: readonly Nivel[], id: string | null) => niveis.findIndex((n) => n.id === id);
export const nivelPorId = (guildId: string, id: string | null) => lerConfig(guildId).niveis.find((n) => n.id === id) ?? null;
export const cargosDosNiveis = (guildId: string) => lerConfig(guildId).niveis.flatMap((n) => (n.cargoId ? [n.cargoId] : []));
