import { mudarModulo, verModulo } from '../armazenamento';

/**
 * O cargo 👑 Cliente: o que o bot sabe de cada pessoa (as compras que dão direito, se já ganhou, o que falta) e o
 * histórico. Fica no disco: uma pendência não se perde num reinício. O e-mail só entra mascarado.
 */

export const MODULO_CARGO = 'cargo_cliente';

/**
 * com_cargo: está com ele. fora: tem direito, mas não está no servidor (ou não aceitou as regras). falta: ainda não deu
 * certo ou não foi conferido. sem_direito: as compras foram canceladas ou reembolsadas.
 */
export type Situacao = 'com_cargo' | 'fora' | 'falta' | 'sem_direito';

export interface CompraConhecida {
	/** null = ainda não conferi. */
	valida: boolean | null;
	pagoEm: number | null;
}
export interface PessoaComCompra {
	compras: Record<string, CompraConhecida>;
	situacao: Situacao;
	motivo: string | null;
	vezes: number;
	/** Quando confiro de novo (null = não preciso). */
	proxima: number | null;
	em: number;
}

export type Acao = 'dado' | 'tirado' | 'pendente' | 'falha';
export interface Lance {
	em: number;
	acao: Acao;
	/** null = a compra não tem dono no Discord. */
	pessoa: string | null;
	nome: string | null;
	/** Mascarado. */
	email: string | null;
	compra: string | null;
	pagoEm: number | null;
	cargoId: string | null;
	motivo: string | null;
	/** Quem pediu, no comando; null = o próprio bot. */
	por: string | null;
}

interface Dados {
	pessoas: Record<string, PessoaComCompra>;
	/** Compras pagas sem Discord na loja: pergunto ao site de quem são. */
	semDono: Record<string, { pagoEm: number; vezes: number; proxima: number }>;
	historico: Lance[];
	/** Até onde já li os cancelamentos da loja. */
	marca: string | null;
}
const padrao = (): Dados => ({ pessoas: {}, semDono: {}, historico: [], marca: null });
const VAZIO = padrao();
export const verCargo = (guildId: string): Readonly<Dados> => verModulo<Dados>(guildId, MODULO_CARGO) ?? VAZIO;
export const mudarCargo = (guildId: string, f: (d: Dados) => void) => void mudarModulo(guildId, MODULO_CARGO, padrao, f, { logo: false });

export const verPessoa = (guildId: string, id: string): Readonly<PessoaComCompra> | undefined => {
	const { pessoas } = verCargo(guildId);
	return Object.hasOwn(pessoas, id) ? pessoas[id] : undefined;
};
const MAX_COMPRAS = 30;
const MAX_HISTORICO = 1000;

export const mudarPessoa = (guildId: string, id: string, f: (p: PessoaComCompra) => void) =>
	mudarCargo(guildId, (d) => {
		const p = Object.hasOwn(d.pessoas, id) ? d.pessoas[id] : { compras: {}, situacao: 'falta' as const, motivo: null, vezes: 0, proxima: null, em: 0 };
		f(p);
		p.em = Date.now();
		// As que valem ficam: são elas que seguram o cargo
		const ids = Object.keys(p.compras);
		if (ids.length > MAX_COMPRAS) {
			const ordem = ids.sort((a, b) => Number(p.compras[b].valida !== false) - Number(p.compras[a].valida !== false) || (p.compras[b].pagoEm ?? 0) - (p.compras[a].pagoEm ?? 0));
			for (const velha of ordem.slice(MAX_COMPRAS)) delete p.compras[velha];
		}
		d.pessoas[id] = p;
	});
export const esquecerPessoa = (guildId: string, id: string) => mudarCargo(guildId, (d) => void delete d.pessoas[id]);

/** Anota para conferir na próxima volta. Nada aqui dá ou tira o cargo: quem decide é a conferência. */
export function marcarParaConferir(guildId: string, id: string, compra?: { id: string; pagoEm?: number | null }) {
	mudarPessoa(guildId, id, (p) => {
		if (compra) p.compras[compra.id] = { valida: null, pagoEm: compra.pagoEm ?? p.compras[compra.id]?.pagoEm ?? null };
		Object.assign(p, { proxima: Date.now(), vezes: 0 });
	});
}

export const anotarLance = (guildId: string, l: Omit<Lance, 'em'>) => mudarCargo(guildId, (d) => (d.historico = [...d.historico, { ...l, em: Date.now() }].slice(-MAX_HISTORICO)));
/** Do mais novo para o mais antigo. */
export const historicoDe = (guildId: string, pessoa?: string): Lance[] => verCargo(guildId).historico.filter((l) => !pessoa || l.pessoa === pessoa).reverse();
