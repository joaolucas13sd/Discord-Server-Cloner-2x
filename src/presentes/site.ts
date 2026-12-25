import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { dataDe, escrita, idDoSite, objeto, pessoaDe, type Objeto } from '../pedidos/site';
import { linkValido } from '../vendas/catalogo';
import { guardar, type Presente } from './dados';

/** Os avisos GIFT_CREATED e GIFT_REDEEMED do site, pela conexão assinada dos Pedidos do site. O contrato está em docs/presentes-site.md. */

type Recusa = 'formato' | 'tipo_invalido' | 'presente_invalido' | 'link_invalido' | 'data_invalida' | 'valor_invalido' | 'discord_invalido';
const TIPOS: Record<string, Presente['tipo']> = { GIFT_CREATED: 'criado', GIFT_REDEEMED: 'resgatado' };
const DIA = 86_400_000;
const vazio = (v: unknown) => v === null || v === undefined || v === '';

/** Confere cada campo do aviso: o que não serve volta para o site com o motivo. */
export function lerAviso(e: Objeto): Presente | Recusa {
	const presente = objeto(e.presente);
	if (!Object.keys(presente).length || (!vazio(e.cliente) && !Object.keys(objeto(e.cliente)).length)) return 'formato';
	const tipo = typeof e.tipo === 'string' && Object.hasOwn(TIPOS, e.tipo) ? TIPOS[e.tipo] : null;
	if (!tipo) return 'tipo_invalido';
	const id = idDoSite(presente.id);
	const produto = typeof presente.produto === 'string' ? escrita(200, presente.produto) : null;
	if (!id || !produto) return 'presente_invalido';
	const link = vazio(presente.link) ? null : presente.link;
	// A mensagem da criação tem o botão que abre o presente; no resgate, o link pode faltar
	if (link === null ? tipo === 'criado' : typeof link !== 'string' || !linkValido(link) || !URL.canParse(link) || !link.startsWith('https://')) return 'link_invalido';
	const em = dataDe(tipo === 'criado' ? presente.criado_em : presente.resgatado_em);
	if (!em || em > Date.now() + DIA) return 'data_invalida';
	const valor = vazio(presente.valor_centavos) ? null : presente.valor_centavos;
	if (valor !== null && !(Number.isInteger(valor) && (valor as number) >= 0 && (valor as number) <= 100_000_000)) return 'valor_invalido';
	const cliente = objeto(e.cliente);
	const discord = pessoaDe(cliente.discord_id);
	if (!vazio(cliente.discord_id) && !discord) return 'discord_invalido';
	return {
		tipo,
		id,
		produto,
		link: link as string | null,
		em,
		valor: valor as number | null,
		criadoPor: escrita(100, presente.criado_por),
		cliente: { nome: escrita(100, cliente.nome), email: escrita(120, cliente.email), discord },
	};
}

const leitor = criarLeitorDeAvisos<Presente>({ rota: 'presentes', evento: 'presentes.integracao', nome: '🎁 Presentes', ler: lerAviso, guardar: (guild, lista) => guardar(guild.id, lista) });
export const { buscar: lerDoSite, estado: estadoDoSite, buscarJa } = leitor;
export const situacaoDoSite = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda os presentes. Confiro de novo a cada 10 minutos');
