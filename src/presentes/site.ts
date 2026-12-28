import { receberPresentes } from '../filas/presentes';
import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { dataDe, escrita, idDoSite, objeto, pessoaDe, type Objeto } from '../pedidos/site';
import { guardar, type Presente } from './dados';

/** Os avisos GIFT_CREATED e GIFT_REDEEMED do site, pela conexão assinada dos Pedidos do site. O contrato está em docs/presentes-site.md. */

type Recusa = 'formato' | 'tipo_invalido' | 'presente_invalido' | 'link_invalido' | 'data_invalida' | 'valor_invalido' | 'discord_invalido';
const TIPOS: Record<string, Presente['tipo']> = { GIFT_CREATED: 'criado', GIFT_REDEEMED: 'resgatado' };
const DIA = 86_400_000;
/** O link leva os dados assinados do cartão: o site promete até 2.200. */
export const MAX_LINK = 2300;
const linkDoPresente = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_LINK && /^https:\/\/[^\s()<>]+$/.test(v) && URL.canParse(v);
const vazio = (v: unknown) => v === null || v === undefined || v === '';
const ehObjeto = (v: unknown) => Object.keys(objeto(v)).length > 0;

/** Confere cada campo do aviso: o que não serve volta para o site com o motivo. */
export function lerAviso(e: Objeto): Presente | Recusa {
	const tipo = typeof e.tipo === 'string' && Object.hasOwn(TIPOS, e.tipo) ? TIPOS[e.tipo] : null;
	if (!tipo) return 'tipo_invalido';
	if (!ehObjeto(e.presente) || [e.criador, e.pedido, e.resgate].some((x) => !vazio(x) && !ehObjeto(x)) || (tipo === 'resgatado' && !ehObjeto(e.resgate))) return 'formato';
	const [presente, criador, pedido, resgate] = [e.presente, e.criador, e.pedido, e.resgate].map(objeto);
	const id = idDoSite(presente.id);
	const produto = typeof presente.produto === 'string' ? escrita(200, presente.produto) : null;
	if (!id || !produto) return 'presente_invalido';
	const link = vazio(presente.link) ? null : presente.link;
	if (link !== null && !linkDoPresente(link)) return 'link_invalido';
	const em = dataDe(tipo === 'criado' ? presente.criado_em : resgate.em);
	if (!em || em > Date.now() + DIA) return 'data_invalida';
	const centavos = vazio(presente.valor_centavos) ? null : presente.valor_centavos;
	const moeda = vazio(presente.moeda) ? 'BRL' : presente.moeda;
	if (centavos !== null && !(Number.isInteger(centavos) && (centavos as number) >= 0 && (centavos as number) <= 100_000_000 && typeof moeda === 'string' && /^[A-Z]{3}$/.test(moeda))) return 'valor_invalido';
	if ([criador.discord_id, resgate.discord_id].some((x) => !vazio(x) && !pessoaDe(x))) return 'discord_invalido';
	const identificado = resgate.identificado === true;
	return {
		tipo,
		id,
		codigo: escrita(40, presente.codigo),
		produto,
		produtoId: idDoSite(presente.produto_id),
		opcaoId: idDoSite(presente.opcao_id),
		link,
		em,
		valor: centavos === null ? null : { centavos: centavos as number, moeda: moeda as string },
		de: escrita(100, presente.de),
		para: escrita(100, presente.para),
		criador: { nome: escrita(100, criador.nome), discord: pessoaDe(criador.discord_id) },
		pedido: idDoSite(pedido.id),
		// Sem conta conectada, só o nome do cartão: nada mais ali é confirmado
		cliente: tipo === 'criado' ? null : { identificado, nome: escrita(100, resgate.nome), email: identificado ? escrita(120, resgate.email) : null, discord: identificado ? pessoaDe(resgate.discord_id) : null },
	};
}

const leitor = criarLeitorDeAvisos<Presente>({ rota: 'presentes', evento: 'presentes.integracao', nome: '🎁 Presentes', ler: lerAviso, guardar: (guild, lista) => {
	guardar(guild.id, lista);
	// Os de entrega manual também abrem um canal na fila do produto
	receberPresentes(guild, lista);
} });
export const { buscar: lerDoSite, estado: estadoDoSite, buscarJa } = leitor;
export const situacaoDoSite = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda os presentes. Confiro de novo a cada 10 minutos');
