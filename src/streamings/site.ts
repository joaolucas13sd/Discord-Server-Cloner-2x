import type { Guild } from 'discord.js';
import { problemaAoSalvar, salvarPendencias } from '../armazenamento';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { ErroDosPedidos } from '../pedidos/api';
import { chamarRota, dataDe, escrita, faltaDoSite, idDoSite, lerTotais, objeto, objetos, pessoaDe, total } from '../pedidos/site';
import { esperaDaTentativa } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { aplicarPedido, type ItemDoPedido, type PedidoDeStreaming } from './assinaturas';
import { DIAS_PADRAO, DIA, LIMITES, mudarDados } from './dados';

/** Os avisos de compra que o site manda, pela conexão assinada dos Pedidos do site. O contrato está em docs/streamings-site.md. */

/** Os testes encurtam. */
export const ritmo = { avisos: 60_000, semRota: 10 * 60_000, saude: 5 * 60_000 };
const POR_VEZ = 10;
const MAX_VEZES = 20;

type Recusa = 'formato' | 'pedido_invalido' | 'pagamento_invalido' | 'discord_invalido' | 'item_invalido';
const VALEM = new Set(['pago', 'reembolso_parcial']);
const NAO_VALEM: Record<string, string> = { reembolsado: 'compra reembolsada', cancelado: 'compra cancelada', pago_apos_cancelar: 'compra cancelada' };

const inteiroEntre = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function lerItem(v: Record<string, unknown>): ItemDoPedido | null {
	const id = idDoSite(v.id);
	const produtoId = idDoSite(v.produto_id);
	const produto = typeof v.produto === 'string' ? escrita(100, v.produto) : null;
	const dias = v.duracao_dias ?? DIAS_PADRAO;
	if (!id || !produtoId || !produto || !inteiroEntre(v.quantidade, 1, 20) || !inteiroEntre(dias, ...LIMITES.dias)) return null;
	return { id, produtoId, produto, opcao: escrita(80, v.opcao), quantidade: v.quantidade as number, dias: dias as number };
}

/** Confere cada campo do aviso: o que não serve volta para o site com o motivo. */
export function lerAviso(e: Record<string, unknown>): PedidoDeStreaming | Recusa {
	const [pedido, cliente] = [objeto(e.pedido), objeto(e.cliente)];
	if (!Object.keys(pedido).length || !Object.keys(cliente).length || !Array.isArray(e.itens) || !e.itens.length || e.itens.length > 50 || objetos(e.itens).length !== e.itens.length) return 'formato';
	const id = idDoSite(pedido.id);
	if (!id || !inteiroEntre(e.sequencia, 0, Number.MAX_SAFE_INTEGER)) return 'pedido_invalido';
	const pagamento = String(pedido.pagamento);
	const vale = VALEM.has(pagamento);
	const aprovadoEm = dataDe(pedido.aprovado_em);
	if ((!vale && !Object.hasOwn(NAO_VALEM, pagamento)) || (vale && (!aprovadoEm || aprovadoEm > Date.now() + DIA))) return 'pagamento_invalido';
	const pessoa = pessoaDe(cliente.discord_id);
	if ((cliente.discord_id ?? null) !== null && !pessoa) return 'discord_invalido';
	const itens = objetos(e.itens).map(lerItem);
	if (itens.some((x) => !x)) return 'item_invalido';
	return {
		id,
		sequencia: e.sequencia as number,
		vale,
		motivo: NAO_VALEM[pagamento] ?? '',
		aprovadoEm: aprovadoEm ?? 0,
		pessoa: cliente.vinculado === false ? null : pessoa,
		cliente: { nome: escrita(80, cliente.nome), email: escrita(120, cliente.email) },
		itens: itens as ItemDoPedido[],
	};
}

// ---------- A busca ----------

const estado = {
	/** O site ainda não tem estas rotas. */
	semRota: false,
	falha: null as { em: number; motivo: string } | null,
	lidoEm: null as number | null,
	recusados: 0,
	saude: null as { pendentes: number | null; recusados: number | null } | null,
	vezes: 0,
	proxima: 0,
	proximaSaude: 0,
};
export const estadoDoSite = () => estado as Readonly<typeof estado>;
/** O próximo minuto do relógio busca de qualquer jeito. */
export const buscarJa = () => void Object.assign(estado, { proxima: 0, proximaSaude: 0 });

async function lerAvisos(guild: Guild) {
	for (let n = 0; n < MAX_VEZES; n++) {
		const eventos = objetos(objeto(await chamarRota('POST', 'streamings/eventos/pegar', { limite: POR_VEZ })).eventos);
		if (!eventos.length) return;
		const ids: string[] = [];
		const recusados: { id: string; motivo: Recusa }[] = [];
		const pedidos: PedidoDeStreaming[] = [];
		for (const e of eventos) {
			const id = idDoSite(e.id);
			if (!id) continue;
			const p = lerAviso(e);
			if (typeof p === 'string') recusados.push({ id, motivo: p });
			else {
				ids.push(id);
				pedidos.push(p);
			}
		}
		if (pedidos.length) mudarDados(guild.id, (d) => pedidos.forEach((p) => aplicarPedido(d, p)));
		// O site só esquece o aviso depois que ele está no disco
		salvarPendencias();
		if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não confirmo os avisos');
		if (!ids.length && !recusados.length) throw new Error('o site mandou avisos sem ID');
		await chamarRota('POST', 'streamings/eventos/confirmar', { ids, recusados });
		if (recusados.length) {
			estado.recusados += recusados.length;
			void registrarEvento(guild, 'streamings.integracao', { titulo: 'Avisos do site recusados', cor: COR_DO_LOG.atencao, linhas: [['Quantos', recusados.length], ['Motivo', [...new Set(recusados.map((r) => r.motivo))].join(', ')], ['Avisos', recusados.map((r) => `\`${r.id}\``).join(', ')]] });
		}
		if (eventos.length < POR_VEZ) return;
	}
}

/** Busca os avisos, se já está na hora. Um erro espera cada vez mais, e a equipe fica sabendo uma vez. */
export async function lerDoSite(guild: Guild): Promise<void> {
	const agora = Date.now();
	if (agora < estado.proxima || faltaDoSite(guild.id).length) return;
	try {
		await lerAvisos(guild);
		if (agora >= estado.proximaSaude) {
			estado.proximaSaude = agora + ritmo.saude;
			const t = lerTotais(await chamarRota('GET', 'streamings/saude', {}).catch(() => ({})));
			estado.saude = { pendentes: total(t, 'pendentes'), recusados: total(t, 'recusados') };
		}
		if (estado.falha) void registrarEvento(guild, 'streamings.integracao', { titulo: 'O site voltou a responder', cor: COR_DO_LOG.bom });
		if (estado.semRota || !estado.lidoEm) console.log('📺 Streamings: lendo os avisos do site.');
		Object.assign(estado, { semRota: false, falha: null, vezes: 0, lidoEm: Date.now(), proxima: Date.now() + ritmo.avisos });
	} catch (e) {
		if (e instanceof ErroDosPedidos && e.status === 404) {
			if (!estado.semRota) console.log('📺 Streamings: o site ainda não tem as rotas de streaming. Confiro de novo a cada 10 minutos.');
			Object.assign(estado, { semRota: true, falha: null, vezes: 0, proxima: Date.now() + ritmo.semRota });
			return;
		}
		const motivo = explicarErro(e);
		if (estado.falha?.motivo !== motivo) {
			console.warn(`Streamings: ${motivo}`);
			void registrarEvento(guild, 'streamings.integracao', { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] });
		}
		estado.vezes++;
		Object.assign(estado, { semRota: false, falha: { em: estado.falha?.em ?? Date.now(), motivo }, proxima: Date.now() + esperaDaTentativa(estado.vezes) });
	}
}
