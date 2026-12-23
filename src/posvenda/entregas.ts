import type { Client, Guild } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { buscarCatalogo, buscarCompraComConteudo } from '../loja/ereemby';
import { codigoDe } from '../util/discord';
import { buscarUsuario } from '../util/membros';
import { dadosDaLoja } from '../vendas/catalogo';
import { contarAoSite, lerEntregas, lerFeedback, listarPedidos, mudarPedido, verPedido, type PedidoGuardado } from './dados';
import { mandarDm } from './dm';
import { formatoDe } from './formatos';
import { dmDaEntrega, linkDaAvaliacao, marcaDaEntrega, type ItemEntregue } from './mensagens';
import { avisarEntregas, cancelar, donoDoPedido, proximaOlhada } from './pedidos';
import { perguntarAoSite } from './site';
import { opcaoDoAtendimento } from './ticket';

/**
 * O Sistema de Entregas: o produto na DM de quem comprou, e em nenhum outro lugar. Na hora de mandar, o pedido, a
 * liberação e o dono são conferidos de novo; o conteúdo vai da loja para a DM sem passar pelo disco nem pelos registros.
 */

/** Os testes encurtam. */
export const ritmo = { rodada: 30_000, pausa: 2000 };
const MINUTO = 60_000;
const POR_VEZ = 30;
const TENTATIVAS = 10;
const MAX_SEGUIDAS = 3;
export const pausar = () => new Promise((pronto) => setTimeout(pronto, ritmo.pausa));

/** A categoria de cada produto, para reconhecer o formato. Sem o catálogo, o nome e o conteúdo bastam. */
async function categorias(): Promise<(produtoId: string | null) => string | null> {
	try {
		const cat = await buscarCatalogo();
		return (id) => cat.categorias.get(cat.produtos.find((p) => p.id === id)?.category_id ?? '') ?? null;
	} catch {
		return () => null;
	}
}

const CODIGO_DO_MOTIVO = { fechada: 'dm_fechada', sumiu: 'usuario_inexistente', recusada: 'recusada', passageira: 'temporario' } as const;

/** Uma entrega. Devolve false quando o Discord não respondeu. */
async function entregar(client: Client<true>, guild: Guild, id: string): Promise<boolean> {
	const cfg = lerEntregas(guild.id);
	const r = await buscarCompraComConteudo(id);
	const antes = verPedido(id);
	if (antes?.entrega?.estado !== 'pendente') return true;
	if (!r || r.compra.pagamento !== 'paid') {
		if (r) mudarPedido(id, (p) => void (p.pagamento = r.compra.pagamento));
		cancelar(client, verPedido(id)!, r ? undefined : 'a loja não tem mais este pedido');
		return true;
	}
	const { compra, conteudos } = r;
	const noSite = (await perguntarAoSite(guild.id, [id])).get(id);
	const voltar = (motivo: string, estado: 'esperando' | 'sem_vinculo') => mudarPedido(id, (p) => {
		Object.assign(p.entrega!, { estado, motivo });
		Object.assign(p, { olhadas: p.olhadas + 1, olharEm: proximaOlhada(p, Date.now()), entregue: compra.entrega === 'fulfilled', segurado: noSite?.liberado === false || undefined, ...(estado === 'sem_vinculo' ? { pessoa: null, semDono: motivo } : {}) });
	});
	if (noSite?.liberado === false) return voltar('o site ainda não liberou esta entrega', 'esperando'), true;
	if (compra.entrega !== 'fulfilled' || conteudos.some((c) => !c.length)) return voltar('a loja ainda não registrou a entrega', 'esperando'), true;
	const dono = await donoDoPedido(guild, compra, noSite);
	if ('motivo' in dono) return voltar(dono.motivo, 'sem_vinculo'), true;
	const { pessoa } = dono;
	const [loja, categoria, usuario] = await Promise.all([dadosDaLoja(), categorias(), buscarUsuario(client, pessoa)]);
	const itens: ItemEntregue[] = compra.itens.map((i, n) => ({ nome: i.nome, quantidade: i.quantidade, conteudos: conteudos[n], formato: formatoDe({ produtoId: i.produtoId, nome: i.nome, categoria: categoria(i.produtoId), conteudos: conteudos[n] }, cfg.formatos) }));
	const avaliar = await linkDaAvaliacao(loja.site, id, compra.itens[0]?.produtoId ?? null, lerFeedback(guild.id).destino).catch(() => null);
	const dm = dmDaEntrega(cfg, { pedido: id, pagoEm: compra.criadaEm, itens, usuario: { displayName: usuario?.displayName ?? 'cliente' }, loja, avaliar, atende: !!opcaoDoAtendimento(guild) });

	// Anoto antes de mandar: se o bot cair agora, a próxima vez procura a mensagem na DM antes de repetir
	const { tentando, reenvios } = antes.entrega;
	mudarPedido(id, (p) => {
		p.pessoa = pessoa;
		p.entrega!.tentando = tentando ?? Date.now();
	});
	if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não mando nenhuma entrega assim, para não repetir depois');
	const foi = await mandarDm(client, pessoa, dm, { codigo: codigoDe('entrega-dm', id, reenvios), marca: marcaDaEntrega(id), desde: tentando });

	const agora = Date.now();
	const linhas: [string, string | null][] = [['Pedido', `\`${id}\``], ['Produto', escrito(itens.map((i) => i.nome).join(', '), 200)], ['Cliente', `<@${pessoa}> (\`${pessoa}\`)`]];
	const resultado = { id: `${id}:entrega:${reenvios}`, tipo: 'entrega' as const, pedido: id, discord_id: pessoa, em: agora };
	if (foi.ok) {
		mudarPedido(id, (p) => {
			Object.assign(p.entrega!, { estado: 'enviada', mensagemId: foi.mensagemId, enviadaEm: agora, motivo: undefined });
			delete p.entrega!.tentando;
		});
		contarAoSite({ ...resultado, mensagem_id: foi.mensagemId, status: 'entregue', motivo: null });
		avisarEntregas(guild, 'enviada', { cor: COR_DO_LOG.bom, linhas: [...linhas, ['Mensagem', `\`${foi.mensagemId}\``], ['Reenvio', reenvios ? String(reenvios) : null]] });
		return true;
	}
	const denovo = foi.tipo === 'passageira' && antes.entrega.falhas + 1 < TENTATIVAS;
	mudarPedido(id, (p) => {
		const e = p.entrega!;
		e.falhas++;
		e.motivo = foi.motivo;
		if (denovo) e.quando = agora + Math.min(60, 2 ** (e.falhas - 1)) * MINUTO;
		else {
			e.estado = 'falhou';
			// O Discord recusou: tenho certeza de que não chegou. Sem resposta, ainda procuro antes de repetir
			if (foi.tipo !== 'passageira') delete e.tentando;
		}
	});
	if (denovo) return false;
	contarAoSite({ ...resultado, mensagem_id: null, status: 'falhou', motivo: CODIGO_DO_MOTIVO[foi.tipo] });
	avisarEntregas(guild, 'falha', { cor: COR_DO_LOG.ruim, linhas: [...linhas, ['Motivo', escrito(foi.motivo, 300)], ['O que fazer', foi.tipo === 'fechada' ? 'Peça ao cliente para abrir a DM para o servidor e toque em **Reenviar** no Sistema de Entregas. O produto continua guardado na loja.' : 'Veja o motivo e toque em **Reenviar** no Sistema de Entregas. O produto continua guardado na loja.']] });
	return foi.tipo !== 'passageira';
}

export async function mandarEntregas(client: Client<true>, guild: Guild, continua: () => boolean): Promise<void> {
	const lista = listarPedidos()
		.filter((p) => p.entrega?.estado === 'pendente' && p.entrega.quando <= Date.now())
		.sort((a, b) => a.pagoEm - b.pagoEm)
		.slice(0, POR_VEZ);
	let seguidas = 0;
	let falha: unknown = null;
	for (const { id } of lista) {
		if (!continua() || !lerEntregas(guild.id).ativo) return;
		try {
			seguidas = (await entregar(client, guild, id)) ? 0 : seguidas + 1;
		} catch (e) {
			// A loja ou o site não respondeu: este fica para depois, sem gastar tentativa
			falha ??= e;
			seguidas++;
			mudarPedido(id, (p) => void (p.entrega && (p.entrega.quando = Date.now() + 2 * MINUTO)));
		}
		if (seguidas >= MAX_SEGUIDAS) break;
		await pausar();
	}
	if (falha) throw falha;
}

/** Põe de novo na fila (só quem cuida das entregas chama). Devolve por que não deu, ou null. */
export function reenviar(p: Readonly<PedidoGuardado> | undefined): string | null {
	if (!p?.entrega) return 'esse pedido não está mais nas entregas';
	const { estado } = p.entrega;
	if (estado === 'pendente') return 'essa entrega já está na fila';
	if (estado === 'cancelada') return 'esse pedido foi cancelado ou reembolsado';
	mudarPedido(p.id, (x) => {
		const e = x.entrega!;
		Object.assign(x, { olharEm: 0, olhadas: 0 });
		if (estado === 'esperando' || estado === 'sem_vinculo') return;
		Object.assign(e, { estado: 'pendente', falhas: 0, quando: 0, motivo: undefined });
		// Um reenvio de algo que já chegou é outra mensagem; o que falhou continua sendo a mesma
		if (estado === 'enviada') {
			e.reenvios++;
			delete e.tentando;
		}
	});
	return null;
}
