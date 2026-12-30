import { randomBytes } from 'node:crypto';
import { GLOBAL, lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';

/**
 * Alertas de estoque esgotado. O estoque é da loja: aqui fica só a última quantidade que vi de cada item (para saber
 * quando ela chega a zero), os avisos da loja que já tratei e os alertas de cada servidor. O conteúdo das unidades
 * nunca passa por aqui.
 */

export const MODULO_ESGOTADOS = 'esgotados';
export const MODULO_ALERTAS = 'esgotados_alertas';
const MODULO_ESTOQUES = 'esgotados_estoques';

export interface ConfigEsgotados {
	ativo: boolean;
	/** Desde quando está ligado: vendas e avisos de antes disso ficam de fora. */
	desde: number | null;
	canalId: string | null;
	/** Marca @everyone: num canal privado, só chega a quem vê o canal. */
	todos: boolean;
	cargoId: string | null;
	/** Os produtos que não geram alerta. */
	fora: string[];
	erroDoCanal: { em: number; motivo: string } | null;
}
const padrao = (): ConfigEsgotados => ({ ativo: false, desde: null, canalId: null, todos: true, cargoId: null, fora: [], erroDoCanal: null });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_ESGOTADOS, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigEsgotados) => void) => mudarModulo(guildId, MODULO_ESGOTADOS, padrao, mudar);
export const servidoresComAlertas = () => servidoresComModulo(MODULO_ESGOTADOS).filter((id) => lerConfig(id).ativo);

// ---------- O que sei do estoque da loja (vale para todos os servidores) ----------

export interface ItemVigiado {
	/** A última quantidade que vi. */
	qtd: number;
	/** Desde quando está em zero (null = tem estoque). */
	zerado: number | null;
}
/** Um item para ler de novo daqui a pouco, e o motivo. */
export interface ParaRever {
	quando: number;
	/** Quando foi a venda ou o aviso que me fez olhar (null = conferência geral). */
	em: number | null;
}
export interface Estoques {
	itens: Record<string, ItemVigiado>;
	/** Os avisos da loja que já tratei: id → quando foi. */
	eventos: Record<string, number>;
	/** Até onde li os avisos da loja. */
	lidoAte: number | null;
	rever: Record<string, ParaRever>;
}
const vazio = (): Estoques => ({ itens: {}, eventos: {}, lidoAte: null, rever: {} });
export const verEstoques = (): Readonly<Estoques> => verModulo<Estoques>(GLOBAL, MODULO_ESTOQUES) ?? vazio();
export const mudarEstoques = (mudar: (e: Estoques) => void) => void mudarModulo(GLOBAL, MODULO_ESTOQUES, vazio, mudar, { logo: false });

// ---------- Os alertas de cada servidor ----------

export interface Alerta {
	id: string;
	/** O id da variação, ou o do produto que não tem variações. */
	item: string;
	produto: string;
	/** A variação, como aparece no alerta (null = produto sem variações). */
	campo: string | null;
	/** null = não vi a quantidade de antes. */
	antes: number | null;
	em: number;
	/** Quando comecei a mandar: se caí no meio, procuro no canal antes de repetir. */
	desde?: number;
	mensagem?: { canal: string; id: string };
	/** Quando voltou a ter estoque. `qtd` null = já foi reposto e acabou de novo (há um alerta mais novo). */
	reposto?: { em: number; qtd: number | null; por: string | null };
	/** A mensagem ainda não mostra a reposição. */
	atualizar?: true;
}
interface AlertasDoServidor {
	lista: Alerta[];
	total: number;
}
/** Os mais antigos saem daqui, mas o botão deles continua valendo: ele leva o id do item. */
const MAX_GUARDADOS = 300;
const semAlertas = (): AlertasDoServidor => ({ lista: [], total: 0 });
export const verAlertas = (guildId: string): Readonly<AlertasDoServidor> => verModulo<AlertasDoServidor>(guildId, MODULO_ALERTAS) ?? semAlertas();
const mudarAlertas = (guildId: string, mudar: (d: AlertasDoServidor) => void) => mudarModulo(guildId, MODULO_ALERTAS, semAlertas, mudar);

export const novoAlerta = (guildId: string, a: Omit<Alerta, 'id'>) =>
	mudarAlertas(guildId, (d) => {
		d.total++;
		d.lista.push({ id: randomBytes(6).toString('hex'), ...a });
		while (d.lista.length > MAX_GUARDADOS) {
			const antigo = d.lista.findIndex((x) => x.mensagem);
			if (antigo < 0) break;
			d.lista.splice(antigo, 1);
		}
	});
export const mudarAlerta = (guildId: string, id: string, mudar: (a: Alerta) => void) =>
	mudarAlertas(guildId, (d) => {
		const a = d.lista.find((x) => x.id === id);
		if (a) mudar(a);
	});
/** Os que ainda não saíram ficam velhos com os alertas desligados: não saem depois. */
export const descartarFila = (guildId: string) => mudarAlertas(guildId, (d) => void (d.lista = d.lista.filter((x) => x.mensagem)));
/** O item voltou a ter estoque: fecha os alertas abertos dele. */
export function fecharAlertas(guildId: string, item: string, reposto: NonNullable<Alerta['reposto']>) {
	if (!verAlertas(guildId).lista.some((a) => a.item === item && !a.reposto)) return;
	mudarAlertas(guildId, (d) => {
		for (const a of d.lista) if (a.item === item && !a.reposto) Object.assign(a, { reposto, atualizar: true });
	});
}
