import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import type { ItemDaFila } from '../site/fila';
import { cifrar, decifrar } from '../util/cofre';

/**
 * As encomendas do formulário "Sob encomenda" do site. O nome, o WhatsApp e o que o cliente escreveu
 * ficam cifrados e são apagados quando passa o prazo; o número, a data e a situação ficam.
 */

export const MODULO_ENCOMENDAS = 'encomendas';
export const MAX_ENCOMENDAS = 2000;
const DIA = 86_400_000;

export const SITUACOES = ['aguardando', 'atendendo', 'concluida', 'cancelada'] as const;
export type Situacao = (typeof SITUACOES)[number];
export const ehSituacao = (t: string): t is Situacao => (SITUACOES as readonly string[]).includes(t);

export interface DadosDoCliente {
	jogo: string;
	descricao: string;
	orcamento: string;
	nome: string | null;
	/** Só os números, com DDD. */
	whatsapp: string;
}

export interface Encomenda {
	/** O id que veio da fila do site. */
	id: string;
	numero: number;
	recebidaEm: number;
	/** Cifrado; null depois do prazo. */
	dados: string | null;
	situacao: Situacao;
	/** Quem mudou a situação por último. */
	por: string | null;
	mudouEm: number | null;
	/** O aviso no canal. */
	mensagemId: string | null;
	canalId: string | null;
	/** A equipe já soube pela webhook de reserva: não posto de novo. */
	avisada: boolean;
}

export interface DadosDasEncomendas {
	/** Avisar no canal. Desligado, os pedidos esperam na fila do site ou guardados aqui. */
	ativo: boolean;
	canalId: string | null;
	proximo: number;
	/** Por quantos dias guardo os dados do cliente. */
	dias: number;
	lista: Encomenda[];
	/** Os ids das que já saíram da lista (para não entrarem de novo). */
	antigas: string[];
	/** Avisos no canal que ainda mostram dados de cliente que eu já apaguei daqui: volto neles até conseguir limpar. */
	porLimpar?: Encomenda[];
	ultimoErro: { em: number; motivo: string } | null;
}

const padrao = (): DadosDasEncomendas => ({ ativo: false, canalId: null, proximo: 1, dias: 90, lista: [], antigas: [], ultimoErro: null });
export const lerEncomendas = (guildId: string) => lerModulo(guildId, MODULO_ENCOMENDAS, padrao);
export const verEncomendas = (guildId: string) => verModulo<DadosDasEncomendas>(guildId, MODULO_ENCOMENDAS);
export const mudarEncomendas = (guildId: string, mudar: (d: DadosDasEncomendas) => void) => mudarModulo(guildId, MODULO_ENCOMENDAS, padrao, mudar);
export const servidoresComEncomendas = () => servidoresComModulo(MODULO_ENCOMENDAS);

export const codigoDaEncomenda = (numero: number) => `#ENCOMENDA-${String(numero).padStart(4, '0')}`;

const usoDos = (id: string) => `encomenda:${id}`;
export function clienteDa(e: Readonly<Encomenda>): DadosDoCliente | null {
	const aberto = decifrar(e.dados, usoDos(e.id));
	return aberto ? (JSON.parse(aberto) as DadosDoCliente) : null;
}

/** Confere o que veio do site: nada aqui confia no Worker. null = não dá para usar. */
export function lerDoSite(dados: Record<string, unknown>): DadosDoCliente | null {
	const t = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
	const whatsapp = t(dados.whatsapp, 20);
	let descricao = t(dados.descricao, 1000);
	let jogo = t(dados.jogo, 60);
	// Com "Outro", o formulário escreve o nome do jogo na primeira linha da descrição
	const outro = jogo === 'Outro' ? /^Jogo: ([^\n]{1,60})\n+([\s\S]+)$/.exec(descricao) : null;
	if (outro) [jogo, descricao] = [outro[1].trim(), outro[2].trim()];
	if (!jogo || !descricao || !/^\d{10,11}$/.test(whatsapp)) return null;
	return { jogo, descricao, orcamento: t(dados.orcamento, 60) || 'Prefiro não dizer', nome: t(dados.nome, 60) || null, whatsapp };
}

/** Guarda a encomenda uma vez só, com o próximo número. Devolve null se já estava aqui. */
export function guardarEncomenda(guildId: string, item: ItemDaFila, cliente: DadosDoCliente): Encomenda | null {
	const atual = lerEncomendas(guildId);
	if (atual.lista.some((e) => e.id === item.id) || atual.antigas.includes(item.id)) return null;
	const dados = cifrar(JSON.stringify(cliente), usoDos(item.id));
	let nova!: Encomenda;
	mudarEncomendas(guildId, (d) => {
		nova = { id: item.id, numero: d.proximo++, recebidaEm: item.em, dados, situacao: 'aguardando', por: null, mudouEm: null, mensagemId: null, canalId: null, avisada: item.avisado };
		d.lista.push(nova);
		while (d.lista.length > MAX_ENCOMENDAS) {
			const velha = d.lista.shift()!;
			d.antigas.push(velha.id);
			limparDepois(d, velha);
		}
		d.antigas = d.antigas.slice(-500);
	});
	return nova;
}

/** O aviso no canal ainda tem os dados do cliente: fica na fila da limpeza. */
function limparDepois(d: DadosDasEncomendas, e: Encomenda) {
	if (e.mensagemId && e.dados) (d.porLimpar ??= []).push({ ...e, dados: null });
}

/** Passou do prazo: os dados do cliente saem daqui; o número, a data e a situação ficam. Devolve os avisos que falta limpar no canal. */
export function apagarDadosVencidos(guildId: string, agora = Date.now()): Encomenda[] {
	const d = verEncomendas(guildId);
	if (!d) return [];
	const vence = (e: Readonly<Encomenda>) => !!e.dados && agora - e.recebidaEm > d.dias * DIA;
	if (d.lista.some(vence)) {
		mudarEncomendas(guildId, (x) => {
			for (const e of x.lista.filter(vence)) {
				limparDepois(x, e);
				e.dados = null;
			}
		});
	}
	return lerEncomendas(guildId).porLimpar ?? [];
}
