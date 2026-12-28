import { randomUUID } from 'node:crypto';
import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { cifrar, decifrar } from '../util/cofre';

/**
 * Os presentes criados e resgatados no site. Só fica no disco o que ainda não foi para o canal, cifrado (o link resgata
 * o presente, e o resgate tem o e-mail do cliente), e quais já foram registrados, para nada sair duas vezes.
 */

export const MODULO_PRESENTES = 'presentes';
export const MODULO_REGISTROS = 'presentes_dados';

export interface ConfigPresentes {
	ativo: boolean;
	canalId: string | null;
	erroDoCanal: { em: number; motivo: string } | null;
}
const padrao = (): ConfigPresentes => ({ ativo: false, canalId: null, erroDoCanal: null });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_PRESENTES, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigPresentes) => void) => mudarModulo(guildId, MODULO_PRESENTES, padrao, mudar);
export const servidoresComPresentes = () => servidoresComModulo(MODULO_PRESENTES).filter((id) => lerConfig(id).ativo);

/** O que o site mandou. O que ele não informou é null, e a mensagem não inventa. */
export interface Presente {
	tipo: 'criado' | 'resgatado';
	id: string;
	/** O curto, para a equipe ler: "RDN-Z85J4DUL". */
	codigo: string | null;
	produto: string;
	/** Os IDs dele na loja, quando o site diz. */
	produtoId?: string | null;
	opcaoId?: string | null;
	/** null só em presente antigo. */
	link: string | null;
	/** Quando foi criado ou resgatado. */
	em: number;
	valor: { centavos: number; moeda: string } | null;
	/** Os nomes escritos no cartão. */
	de: string | null;
	para: string | null;
	criador: { nome: string | null; discord: string | null };
	pedido: string | null;
	/** Quem abriu. Sem `identificado`, o nome é só o do cartão. */
	cliente: { identificado: boolean; nome: string | null; email: string | null; discord: string | null } | null;
}

interface NaFila {
	id: string;
	/** O presente, cifrado. */
	dados: string;
	/** Quando comecei a mandar: se caí no meio, procuro no canal antes de repetir. */
	desde?: number;
}
interface DadosDosPresentes {
	/** "criado:<id>" → quando registrei. */
	vistos: Record<string, number>;
	fila: NaFila[];
}
const vazio = (): DadosDosPresentes => ({ vistos: {}, fila: [] });
const mudarDados = (guildId: string, mudar: (d: DadosDosPresentes) => void) => mudarModulo(guildId, MODULO_REGISTROS, vazio, mudar);
const verDados = (guildId: string): Readonly<DadosDosPresentes> => verModulo<DadosDosPresentes>(guildId, MODULO_REGISTROS) ?? vazio();
export const filaDe = (guildId: string): readonly Readonly<NaFila>[] => verDados(guildId).fila;
export const quantosRegistrados = (guildId: string) => Object.keys(verDados(guildId).vistos).length;

const uso = (id: string) => `presente:${id}`;
export function abrir(x: Pick<NaFila, 'id' | 'dados'>): Presente | null {
	const aberto = decifrar(x.dados, uso(x.id));
	return aberto ? (JSON.parse(aberto) as Presente) : null;
}

const chaveDe = (p: Pick<Presente, 'tipo' | 'id'>) => `${p.tipo}:${p.id}`;
/** Põe na fila o que ainda não registrei: um registro de criação e um de resgate por presente. */
export function guardar(guildId: string, presentes: Presente[]) {
	mudarDados(guildId, (d) => {
		for (const p of presentes) {
			const chave = chaveDe(p);
			if (Object.hasOwn(d.vistos, chave)) continue;
			d.vistos[chave] = Date.now();
			const id = randomUUID();
			d.fila.push({ id, dados: cifrar(JSON.stringify(p), uso(id)) });
		}
	});
}
export const comecar = (guildId: string, id: string) =>
	mudarDados(guildId, (d) => {
		const x = d.fila.find((y) => y.id === id);
		if (x) x.desde ??= Date.now();
	});
export const tirarDaFila = (guildId: string, id: string) => mudarDados(guildId, (d) => void (d.fila = d.fila.filter((x) => x.id !== id)));
