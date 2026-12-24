import { mudarModulo, verModulo } from '../armazenamento';

/**
 * O cargo 👑 Cliente: o que o bot sabe de cada pessoa e o histórico. Quem decide é o site; aqui fica no disco a última
 * decisão tratada e quem recebeu o cargo do bot (só desses ele tira). Nunca guarda o e-mail.
 */

export const MODULO_CARGO = 'cargo_cliente';

/**
 * com_cargo: está com ele. fora: tem direito, mas não está no servidor (ou não aceitou as regras). falta: ainda não deu
 * certo. sem_direito: o site diz que não é cliente.
 */
export type Situacao = 'com_cargo' | 'fora' | 'falta' | 'sem_direito';
export interface CompraDoCargo {
	id: string;
	pagoEm: number | null;
}
export interface PessoaDoCargo {
	/** A última decisão do site que tratei. */
	sequencia: number | null;
	/** O cargo que o bot deu (null = nenhum, ou foi a equipe). */
	cargoDado: string | null;
	compra: CompraDoCargo | null;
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
	pessoa: string | null;
	nome: string | null;
	compra: string | null;
	pagoEm: number | null;
	cargoId: string | null;
	motivo: string | null;
	/** Quem pediu, no comando; null = o próprio bot. */
	por: string | null;
}

interface Dados {
	/** O site decide e o bot obedece. Desligado, só a compra que a loja mostra dá o cargo, e nada tira. */
	automatico: boolean;
	pessoas: Record<string, PessoaDoCargo>;
	historico: Lance[];
	/** A última vez que li a lista inteira de clientes do site (null = ler agora). */
	varridoEm: number | null;
}
const padrao = (): Dados => ({ automatico: true, pessoas: {}, historico: [], varridoEm: null });
const VAZIO = padrao();
export const verCargo = (guildId: string): Readonly<Dados> => verModulo<Dados>(guildId, MODULO_CARGO) ?? VAZIO;
export const mudarCargo = (guildId: string, f: (d: Dados) => void) => void mudarModulo(guildId, MODULO_CARGO, padrao, f, { logo: false });

export const verPessoa = (guildId: string, id: string): Readonly<PessoaDoCargo> | undefined => {
	const { pessoas } = verCargo(guildId);
	return Object.hasOwn(pessoas, id) ? pessoas[id] : undefined;
};
const nova = (): PessoaDoCargo => ({ sequencia: null, cargoDado: null, compra: null, situacao: 'falta', motivo: null, vezes: 0, proxima: null, em: 0 });
export const mudarPessoa = (guildId: string, id: string, mudanca: Partial<PessoaDoCargo>) =>
	mudarCargo(guildId, (d) => void (d.pessoas[id] = { ...(Object.hasOwn(d.pessoas, id) ? d.pessoas[id] : nova()), ...mudanca, em: Date.now() }));

const MAX_HISTORICO = 1000;
export const anotarLance = (guildId: string, l: Omit<Lance, 'em'>) => mudarCargo(guildId, (d) => (d.historico = [...d.historico, { ...l, em: Date.now() }].slice(-MAX_HISTORICO)));
/** Do mais novo para o mais antigo. */
export const historicoDe = (guildId: string, pessoa?: string): Lance[] => verCargo(guildId).historico.filter((l) => !pessoa || l.pessoa === pessoa).reverse();

/** Os dados da primeira versão, em que o bot somava as compras: guardo só quem ele deu o cargo, e apago o e-mail. */
export function arrumarDadosAntigos(guildId: string) {
	const velho = verModulo<{ semDono?: unknown }>(guildId, MODULO_CARGO);
	if (!velho || !('semDono' in velho)) return;
	mudarCargo(guildId, (d) => {
		const antigo = d as Dados & { semDono?: unknown; marca?: unknown };
		delete antigo.semDono;
		delete antigo.marca;
		for (const l of d.historico) delete (l as Lance & { email?: unknown }).email;
		for (const [id, p] of Object.entries(d.pessoas)) {
			const ultimo = d.historico.filter((l) => l.pessoa === id && (l.acao === 'dado' || l.acao === 'tirado')).at(-1);
			const cargoDado = p.situacao === 'com_cargo' && ultimo?.acao === 'dado' ? ultimo.cargoId : null;
			const compra = ultimo?.compra ? { id: ultimo.compra, pagoEm: ultimo.pagoEm } : null;
			d.pessoas[id] = { ...nova(), cargoDado, compra, situacao: p.situacao, motivo: p.motivo, em: p.em };
		}
	});
}
