import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { cifrar, decifrar } from '../util/cofre';
import { FUSO_BRASILIA, escreverData, hojeNoFuso } from '../util/tempo';

/**
 * As assinaturas de streaming. O período sai das compras que valem: uma devolvida some da conta sozinha, e a ordem em
 * que elas chegam não muda o resultado. O nome e o e-mail do cliente ficam cifrados.
 */

export const MODULO_STREAMINGS = 'streamings';
export const MODULO_ASSINATURAS = 'streamings_dados';
export const DIA = 86_400_000;
/** Começo a avisar quando faltam estes dias. */
export const DIAS_DE_AVISO = 7;
export const LIMITES = { hora: [0, 22], dias: [1, 400] } as const;
export const DIAS_PADRAO = 30;

/** Os que a equipe pode adicionar à mão. As compras trazem o produto pelo aviso do site, que decide quais entram. */
export const PRODUTOS: readonly { id: string; nome: string }[] = [
	{ id: 'prod_178693887580184319350851395', nome: 'Netflix' },
	{ id: 'prod_1786938888344551404784185285540265', nome: 'Disney' },
	{ id: 'prod_17869389010397019644963103589', nome: 'HBO Max' },
	{ id: 'prod_178693893878836241993320447581', nome: 'Prime Video' },
	{ id: 'prod_17869389164978458915450885589980', nome: 'Crunchyroll' },
	{ id: 'prod_1797214295447949479529059080', nome: 'Premiere' },
];
export const OPCOES = ['Conta completa', 'Perfil privado', 'Perfil público'] as const;

// ---------- Configuração ----------

export interface ConfigStreamings {
	ativo: boolean;
	canalId: string | null;
	/** A hora de Brasília em que os avisos do dia começam a sair. */
	hora: number;
	/** O assunto do ticket de renovação; null = o bot escolhe. */
	ticket: { painelId: string; opcaoId: string } | null;
	erroDoCanal: { em: number; motivo: string } | null;
}
const padrao = (): ConfigStreamings => ({ ativo: false, canalId: null, hora: 10, ticket: null, erroDoCanal: null });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_STREAMINGS, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigStreamings) => void) => mudarModulo(guildId, MODULO_STREAMINGS, padrao, mudar);
export const servidoresComStreamings = () => servidoresComModulo(MODULO_STREAMINGS).filter((id) => lerConfig(id).ativo);

// ---------- Assinaturas ----------

export interface Compra {
	/** O pedido na loja; null quando foi a equipe que renovou. */
	pedido: string | null;
	item: string | null;
	em: number;
	dias: number;
	/** Conta completa ou perfil. A equipe, ao renovar, não muda. */
	opcao?: string | null;
	/** Os dados do cliente antes desta renovação (cifrados), para desfazer. */
	clienteAntes?: string | null;
	/** Devolvida ou cancelada na loja: não conta mais. */
	desfeita?: true;
	/** Já estava aqui quando a equipe escolheu a data: ela vale no lugar destes dias. */
	antes?: true;
	por?: string;
}
export interface Aviso {
	em: number;
	/** De qual vencimento era: depois de uma renovação, os avisos recomeçam. */
	venc: number;
	dias: number;
	ok: boolean;
	motivo: string | null;
}
export interface Assinatura {
	n: number;
	produtoId: string;
	produto: string;
	/** Conta completa, perfil privado ou perfil público. */
	opcao: string | null;
	pessoa: string | null;
	/** A equipe escolheu o Discord: o site não troca. */
	pessoaPor: string | null;
	/** { nome, email }, cifrado. */
	cliente: string | null;
	compras: Compra[];
	/** O vencimento que a equipe escolheu: vale por cima das compras feitas até ali. */
	ajuste: number | null;
	inicio: number;
	venc: number;
	renovadaEm: number | null;
	cancelada: { em: number; motivo: string; por: string | null } | null;
	/** O fim deste período já foi registrado. */
	venceu: boolean;
	pediuEm: number | null;
	avisos: Aviso[];
	/** O aviso que está saindo: gravado antes de mandar, para um reinício não repetir. */
	envio: { venc: number; dias: number; desde: number; vezes: number; proxima: number } | null;
}

export type TipoDeRegistro = 'nova' | 'renovada' | 'vencida' | 'falha' | 'cancelada' | 'alterada' | 'pedido' | 'reativada';
/** O que falta escrever no canal da equipe. */
export interface Registro {
	id: string;
	tipo: TipoDeRegistro;
	n: number;
	em: number;
	motivo?: string;
	por?: string;
	pedido?: string;
	link?: string;
}
export interface DadosDasAssinaturas {
	contador: number;
	lista: Record<string, Assinatura>;
	fila: Registro[];
	/** A última sequência de cada pedido: um aviso velho não desfaz um novo. */
	pedidos: Record<string, number>;
}
const vazio = (): DadosDasAssinaturas => ({ contador: 0, lista: {}, fila: [], pedidos: {} });
const VAZIO = vazio();
export const verDados = (guildId: string): Readonly<DadosDasAssinaturas> => verModulo<DadosDasAssinaturas>(guildId, MODULO_ASSINATURAS) ?? VAZIO;
export const mudarDados = (guildId: string, mudar: (d: DadosDasAssinaturas) => void) => mudarModulo(guildId, MODULO_ASSINATURAS, vazio, mudar);
export const verAssinatura = (guildId: string, n: number): Readonly<Assinatura> | undefined => verDados(guildId).lista[n];
export const listar = (guildId: string): Readonly<Assinatura>[] => Object.values(verDados(guildId).lista);

const MAX_NA_FILA = 1000;
export function anotar(d: DadosDasAssinaturas, tipo: TipoDeRegistro, a: Assinatura, mais: Partial<Registro> = {}) {
	d.fila.push({ id: `${a.n}-${tipo}-${Date.now().toString(36)}-${d.fila.length}`, tipo, n: a.n, em: Date.now(), ...mais });
	if (d.fila.length > MAX_NA_FILA) d.fila = d.fila.slice(-MAX_NA_FILA);
}

export const codigoDa = (n: number) => `ST-${String(n).padStart(4, '0')}`;
/** "ST-0012", "st12" ou "12" → 12 */
export function lerCodigo(t: string): number | null {
	const m = /^(?:st)?[-\s]*0*(\d{1,7})$/i.exec(t.trim());
	return m ? Number(m[1]) : null;
}

export interface DadosDoCliente {
	nome: string | null;
	email: string | null;
}
const uso = (n: number) => `streaming:${n}`;
export const guardarCliente = (n: number, c: DadosDoCliente) => (c.nome || c.email ? cifrar(JSON.stringify(c), uso(n)) : null);
export function clienteDa(a: Pick<Assinatura, 'n' | 'cliente'>): DadosDoCliente {
	const aberto = decifrar(a.cliente, uso(a.n));
	return aberto ? (JSON.parse(aberto) as DadosDoCliente) : { nome: null, email: null };
}
export const nomeDa = (a: Pick<Assinatura, 'produto' | 'opcao'>) => (a.opcao ? `${a.produto} (${a.opcao})` : a.produto);

// ---------- O período ----------

/** Refaz o início e o vencimento com as compras que valem. Devolve false se não sobrou nenhuma. */
export function recalcular(a: Assinatura): boolean {
	const valem = a.compras.filter((c) => !c.desfeita).sort((x, y) => x.em - y.em);
	if (!valem.length) return false;
	const antes = a.ajuste === null ? undefined : valem.find((c) => c.antes);
	let inicio = (antes ?? valem[0]).em;
	// Uma compra devolvida depois da data escolhida leva os dias dela
	let venc: number | null = antes ? a.ajuste! - a.compras.reduce((n, c) => n + (c.antes && c.desfeita ? c.dias * DIA : 0), 0) : null;
	for (const c of valem) {
		if (antes && c.antes) continue;
		// Renovou antes de vencer: os dias somam. Depois: o período recomeça na compra
		if (venc === null || venc <= c.em) [inicio, venc] = [c.em, c.em];
		venc += c.dias * DIA;
	}
	if (a.venc !== venc) Object.assign(a, { venc, venceu: false, envio: null });
	a.inicio = inicio;
	// O plano é o da última compra que vale
	const comOpcao = valem.filter((c) => c.opcao !== undefined).at(-1);
	if (comOpcao) a.opcao = comOpcao.opcao!;
	if (valem.length < 2) a.renovadaEm = null;
	return true;
}

/** Quantos dias faltam no calendário de Brasília: no dia do vencimento é 0. */
export function diasRestantes(venc: number, agora = Date.now()): number {
	const dia = (ms: number) => {
		const d = hojeNoFuso(ms, FUSO_BRASILIA);
		return Date.UTC(d.ano, d.mes - 1, d.dia);
	};
	return Math.round((dia(venc) - dia(agora)) / DIA);
}
export const emData = (ms: number) => escreverData(ms, 'data', FUSO_BRASILIA);

export type Situacao = 'ativa' | 'proxima' | 'vencida' | 'renovada' | 'cancelada';
export const SITUACOES: Record<Situacao, string> = { ativa: '🟢 ATIVA', proxima: '🟡 PRÓXIMA DO VENCIMENTO', vencida: '🔴 VENCIDA', renovada: '🔵 RENOVADA', cancelada: '⚫ CANCELADA' };
export function situacaoDa(a: Readonly<Assinatura>, agora = Date.now()): Situacao {
	if (a.cancelada) return 'cancelada';
	if (a.venc <= agora) return 'vencida';
	if (diasRestantes(a.venc, agora) <= DIAS_DE_AVISO) return 'proxima';
	return a.renovadaEm ? 'renovada' : 'ativa';
}
