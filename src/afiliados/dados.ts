import { randomBytes } from 'node:crypto';
import { lerModulo, mudarModulo, servidoresComModulo } from '../armazenamento';
import { METAS } from './metas';

/** Os ajustes dos Afiliados e a lista de cargos por faturamento. As vendas e os números ficam no banco (banco.ts). */

export const MODULO_AFILIADOS = 'afiliados';
export const PAGINA_DO_AFILIADO = 'https://www.reidosnitros.com.br/account/affiliate';

export interface Nivel {
	id: string;
	nome: string;
	/** O faturamento total que abre este cargo, em centavos. */
	minimo: number;
	/** O cargo do Discord que ele dá; null = só aparece no perfil. */
	cargoId: string | null;
}
export interface ConfigAfiliados {
	/** Desligado, nada é lido: as vendas esperam no site. */
	ativo: boolean;
	niveis: Nivel[];
	/** A lista de cargos veio do site: os nomes e os valores mudam lá, e aqui só o cargo do Discord. */
	doSite: boolean;
	/** As recompensas do site, em centavos e em ordem; null = ele não mandou, e valem as de fábrica. */
	metas: number[] | null;
	erroDoCargo: { em: number; motivo: string } | null;
	/** Os saques têm o próprio botão de ligar. Desligados, os pedidos esperam no site. */
	saquesAtivo: boolean;
	saquesCanal: string | null;
	/** Os cargos que eu coloquei no canal dos saques: só destes eu tiro o acesso. */
	saquesCargos: string[];
}

const NO_COMECO: readonly (readonly [string, string, number])[] = [
	['bronze', 'Afiliado Bronze', 0],
	['prata', 'Afiliado Prata', 5_000],
	['ouro', 'Afiliado Ouro', 10_000],
	['platina', 'Afiliado Platina', 50_000],
	['diamante', 'Afiliado Diamante', 100_000],
	['elite', 'Afiliado Elite', 1_000_000],
	['lenda', 'Afiliado Lenda', 10_000_000],
];
const padrao = (): ConfigAfiliados => ({ ativo: false, niveis: NO_COMECO.map(([id, nome, reais]) => ({ id, nome, minimo: reais * 100, cargoId: null })), doSite: false, metas: null, erroDoCargo: null, saquesAtivo: false, saquesCanal: null, saquesCargos: [] });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_AFILIADOS, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigAfiliados) => void) => mudarModulo(guildId, MODULO_AFILIADOS, padrao, mudar);
export const servidoresComAfiliados = () => servidoresComModulo(MODULO_AFILIADOS).filter((id) => lerConfig(id).ativo);

// ---------- Os cargos ----------

export const MAX_NIVEIS = 12;
export const MAX_NOME = 40;
export const novoIdDeNivel = () => randomBytes(4).toString('hex');
const emOrdem = (niveis: readonly Nivel[]) => [...niveis].sort((a, b) => a.minimo - b.minimo);

/** O cargo de quem faturou isto: o mais alto que já abriu. */
export const nivelDe = (niveis: readonly Nivel[], total: number): Nivel | null => emOrdem(niveis).filter((n) => n.minimo <= total).at(-1) ?? null;
/** A posição dele na lista (0 = o primeiro), ou -1. */
export const alturaDo = (niveis: readonly Nivel[], id: string | null) => emOrdem(niveis).findIndex((n) => n.id === id);
export const nivelPorId = (guildId: string, id: string | null) => lerConfig(guildId).niveis.find((n) => n.id === id) ?? null;

export const guardarNiveis = (guildId: string, niveis: readonly Nivel[]) => mudarConfig(guildId, (c) => void (c.niveis = emOrdem(niveis)));

/** A lista do site (null = ele não manda uma): os cargos do Discord escolhidos aqui continuam. */
export function receberNiveis(guildId: string, doSite: readonly Omit<Nivel, 'cargoId'>[] | null): void {
	const c = lerConfig(guildId);
	if (!doSite) {
		if (c.doSite) mudarConfig(guildId, (x) => void (x.doSite = false));
		return;
	}
	const niveis = emOrdem(doSite.map((n) => ({ ...n, cargoId: (c.niveis.find((x) => x.id === n.id) ?? c.niveis.find((x) => x.nome === n.nome))?.cargoId ?? null })));
	if (c.doSite && JSON.stringify(c.niveis) === JSON.stringify(niveis)) return;
	mudarConfig(guildId, (x) => Object.assign(x, { niveis, doSite: true }));
}

// ---------- As recompensas ----------

export const metasDe = (guildId: string): readonly number[] => lerConfig(guildId).metas ?? METAS;
/** As recompensas que o site mandou (null = nenhuma lista). */
export function receberMetas(guildId: string, metas: number[] | null): void {
	if (JSON.stringify(lerConfig(guildId).metas) !== JSON.stringify(metas)) mudarConfig(guildId, (c) => void (c.metas = metas));
}
