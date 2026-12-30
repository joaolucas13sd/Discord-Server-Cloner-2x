import { ErroDosPedidos } from '../pedidos/api';
import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { chamarRota, dataDe, escrita, idDoSite, objeto, objetos, pessoaDe, type Objeto } from '../pedidos/site';
import { MAX_NIVEIS, MAX_NOME, type Nivel } from './dados';
import { guardarAvisos, type AvisoDeVenda } from './vendas';

/**
 * O que o site diz dos afiliados, pela conexão assinada dos Pedidos do site: os avisos de venda e os números oficiais de
 * cada um. As respostas também vêm assinadas. O contrato está em docs/afiliados-site.md.
 */

export const ROTA = 'afiliados';
export const DIA = 86_400_000;
/** R$ 1 bilhão: passou disso, é engano. */
const MAX_VALOR = 100_000_000_000;

export const vazio = (v: unknown) => v === null || v === undefined || v === '';
export const centavos = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_VALOR ? (v as number) : null);
export const moedaDe = (v: unknown): string | null => (vazio(v) ? 'BRL' : typeof v === 'string' && /^[A-Z]{3}$/.test(v) ? v : null);

// ---------- Os avisos ----------

const TIPOS: Record<string, AvisoDeVenda['tipo']> = { 'affiliate.sale.approved': 'aprovada', 'affiliate.sale.reversed': 'estornada' };
type Recusa = 'tipo_invalido' | 'afiliado_invalido' | 'discord_invalido' | 'venda_invalida' | 'valor_invalido' | 'data_invalida';

/** Confere cada campo do aviso: o que não serve volta para o site com o motivo. */
export function lerAviso(e: Objeto): AvisoDeVenda | Recusa {
	const tipo = typeof e.tipo === 'string' && Object.hasOwn(TIPOS, e.tipo) ? TIPOS[e.tipo] : null;
	if (!tipo) return 'tipo_invalido';
	const [a, v] = [objeto(e.afiliado), objeto(e.venda)];
	const [id, venda] = [idDoSite(a.id), idDoSite(v.id)];
	if (!id) return 'afiliado_invalido';
	if (!vazio(a.discord_id) && !pessoaDe(a.discord_id)) return 'discord_invalido';
	if (!venda) return 'venda_invalida';
	const [valor, comissao, moeda] = [centavos(v.valor_centavos), centavos(v.comissao_centavos), moedaDe(v.moeda)];
	if (comissao === null || !moeda || (!vazio(v.valor_centavos) && valor === null)) return 'valor_invalido';
	const em = dataDe(tipo === 'aprovada' ? v.aprovada_em : v.estornada_em);
	if (!em || em > Date.now() + DIA) return 'data_invalida';
	return { tipo, venda, afiliado: { id, nome: escrita(80, a.nome), pessoa: pessoaDe(a.discord_id) }, valor, comissao, moeda, produto: escrita(150, v.produto), em };
}

const leitor = criarLeitorDeAvisos<AvisoDeVenda>({ rota: ROTA, evento: 'afiliados.integracao', nome: '🤝 Afiliados', ritmo: { avisos: 30_000 }, respostaAssinada: true, ler: lerAviso, guardar: guardarAvisos });
export const { buscar: lerDoSite, estado: estadoDoSite, buscarJa } = leitor;
export const situacaoDoSite = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda as vendas dos afiliados. Confiro de novo a cada 10 minutos');

// ---------- Os números de um afiliado ----------

export interface PerfilDoSite {
	afiliado: string;
	pessoa: string | null;
	nome: string | null;
	moeda: string;
	total: number;
	vendas: number;
	maior: number | null;
	rank: number | null;
	rankMes: number | null;
	totalMes: number;
	/** O cargo que o site diz que ele tem; sem isto, vale o do faturamento. */
	nivel: string | null;
}
export interface RespostaDoPerfil {
	/** null = essa pessoa não é afiliada no site. */
	perfil: PerfilDoSite | null;
	/** A lista de cargos do site; null = ele não manda uma, e vale a do painel. */
	niveis: Omit<Nivel, 'cargoId'>[] | null;
	/** As recompensas do site, em centavos; null = ele não manda, e valem as de fábrica. undefined = veio algo que não entendi: fica como estava. */
	metas?: number[] | null;
}
const naoEntendi = () => new ErroDosPedidos('o site mandou os números do afiliado de um jeito que não entendi', 'resposta');
const posicao = (v: unknown): number | null => {
	if (vazio(v)) return null;
	if (!Number.isInteger(v) || (v as number) < 1) throw naoEntendi();
	return v as number;
};

function lerNiveis(v: unknown): RespostaDoPerfil['niveis'] {
	if (vazio(v)) return null;
	const lista = objetos(v).flatMap((n) => {
		const [id, nome, minimo] = [idDoSite(n.id), escrita(MAX_NOME, n.nome), centavos(n.minimo_centavos)];
		return id && nome && minimo !== null ? [{ id, nome, minimo }] : [];
	});
	// Uma lista pela metade tiraria o cargo de alguém
	if (!Array.isArray(v) || lista.length !== v.length || !lista.length || lista.length > MAX_NIVEIS || new Set(lista.map((n) => n.id)).size !== lista.length) throw naoEntendi();
	return lista;
}

const MAX_METAS = 24;
/** Um campo a mais do site: se vier errado, os números dele continuam valendo. */
function lerMetas(v: unknown): number[] | null | undefined {
	if (vazio(v)) return null;
	const metas = objetos(v).map((r) => centavos(r.meta_centavos) ?? 0).sort((a, b) => a - b);
	const certa = Array.isArray(v) && metas.length === v.length && metas.length > 0 && metas.length <= MAX_METAS && metas[0] > 0 && new Set(metas).size === metas.length;
	if (!certa) console.warn('🤝 Afiliados: não entendi a lista de recompensas do site, e fiquei com a de antes.');
	return certa ? metas : undefined;
}

/** Os números de agora, direto do site. Sempre de um afiliado só, e só valem se a resposta for mesmo dele. */
export async function consultarPerfil(quem: { pessoa: string } | { afiliado: string }): Promise<RespostaDoPerfil> {
	const r = objeto(await chamarRota('GET', `${ROTA}/perfil`, 'pessoa' in quem ? { discord_id: quem.pessoa } : { afiliado_id: quem.afiliado }, { respostaAssinada: true }));
	const niveis = lerNiveis(r.niveis);
	if (r.perfil === null) return { perfil: null, niveis };
	const p = objeto(r.perfil);
	const [afiliado, pessoa, moeda] = [idDoSite(p.afiliado_id), pessoaDe(p.discord_id), moedaDe(p.moeda)];
	const [total, totalMes, maior] = [centavos(p.faturamento_total_centavos), centavos(p.faturamento_mes_centavos), centavos(p.maior_comissao_centavos)];
	const vendas = Number.isInteger(p.vendas_total) && (p.vendas_total as number) >= 0 ? (p.vendas_total as number) : null;
	if (!afiliado || !moeda || total === null || totalMes === null || vendas === null || (!vazio(p.maior_comissao_centavos) && maior === null) || (!vazio(p.discord_id) && !pessoa)) throw naoEntendi();
	// Os números de outra pessoa nunca aparecem para esta
	if ('pessoa' in quem ? pessoa !== quem.pessoa : afiliado !== quem.afiliado) throw new ErroDosPedidos('o site respondeu com os números de outro afiliado, e não usei nada deles', 'resposta');
	return { perfil: { afiliado, pessoa, nome: escrita(80, p.nome), moeda, total, vendas, maior, rank: posicao(p.posicao_geral), rankMes: posicao(p.posicao_mensal), totalMes, nivel: idDoSite(p.nivel_id) }, niveis, metas: lerMetas(p.recompensas) };
}
