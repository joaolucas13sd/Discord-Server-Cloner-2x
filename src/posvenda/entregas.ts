import type { Client, Guild } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { chamarSite, dataDe, escrita, idDoSite, objeto, objetos, pessoaDe } from '../pedidos/site';
import { codigoDe } from '../util/discord';
import { MOTIVO_NO_SITE, mandarDm } from '../util/dm';
import { buscarUsuario } from '../util/membros';
import { emPartes } from '../util/texto';
import { emCodigo } from '../util/ui';
import { dadosDaLoja } from '../vendas/catalogo';
import { lerEntregas, mudarEntrega, mudarMemoria, verEntrega, verMemoria } from './dados';
import { formatoDe } from './formatos';
import { dmDaEntrega, linkDoPedido, marcaDaEntrega } from './mensagens';
import { avisarEntregas } from './registros';
import { opcaoDoAtendimento } from './ticket';

/**
 * O Sistema de Entregas: o site reserva as entregas prontas (compra paga, Discord ligado e conferido, conteúdo
 * disponível), o bot manda cada uma na DM de quem comprou, e em nenhum outro lugar, e conta o resultado. O conteúdo
 * vai do site para a DM sem passar pelo disco nem pelos registros.
 */

/** Os testes encurtam. */
export const ritmo = { rodada: 15_000, feedback: 60_000, pausa: 1500 };
/** O máximo que o site reserva de uma vez. */
const POR_VEZ = 4;
const LOTES = 5;
const MAX_SEGUIDAS = 3;
/** A reserva dura 3 minutos: perto do fim não começo outra DM, porque o site pode devolver a entrega para a fila. */
const RESERVA = 150_000;
/** Depois destas tentativas o site para de repetir sozinho. */
const TENTATIVAS_DO_SITE = 12;
export const pausar = () => new Promise((pronto) => setTimeout(pronto, ritmo.pausa));

interface Recebida {
	id: string;
	pessoa: string | null;
	pedidoId: string | null;
	numero: string;
	compradoEm: number | null;
	produto: string;
	categoria: string | null;
	quantidade: number;
	formato: string | null;
	conteudos: string[];
	instrucoes: string | null;
	link: string | null;
	tentativa: number;
}

/** Confere o que veio do site. null = não dá nem para responder (sem um ID). */
function ler(x: Record<string, unknown>): Recebida | null {
	const id = idDoSite(x.id);
	if (!id || (x.tipo !== undefined && x.tipo !== 'ORDER_DELIVERY')) return null;
	const [pedido, produto, entrega] = [objeto(x.pedido), objeto(x.produto), objeto(x.entrega)];
	return {
		id,
		pessoa: pessoaDe(x.discord_id),
		pedidoId: idDoSite(pedido.id),
		numero: escrita(60, pedido.numero, pedido.id) ?? 'sem número',
		compradoEm: dataDe(pedido.comprado_em),
		produto: escrita(200, produto.nome) ?? 'Produto',
		categoria: escrita(100, produto.categoria),
		quantidade: typeof produto.quantidade === 'number' && produto.quantidade > 0 ? Math.floor(produto.quantidade) : 1,
		formato: escrita(40, entrega.formato),
		conteudos: Array.isArray(entrega.conteudos) ? entrega.conteudos.filter((c): c is string => typeof c === 'string' && !!c.trim()) : [],
		instrucoes: escrita(2000, entrega.instrucoes),
		link: escrita(512, entrega.link),
		tentativa: typeof x.tentativa === 'number' ? x.tentativa : 1,
	};
}

/** Uma entrega. Devolve false quando o Discord não respondeu. */
async function entregar(client: Client<true>, guild: Guild, r: Recebida): Promise<boolean> {
	const antes = verEntrega(r.id);
	// Já mandei e o site não soube: só confirmo de novo
	if (antes?.estado === 'enviada') return mudarEntrega(r.id, (e) => void (e.contar = true)), true;
	const base = { id: r.id, pedidoId: r.pedidoId, numero: r.numero, produto: r.produto, pessoa: r.pessoa ?? '', em: Date.now() };
	const linhas: [string, string | null][] = [['Pedido', emCodigo(r.numero, 60)], ['Produto', escrito(r.produto, 200)], ['Cliente', r.pessoa && `<@${r.pessoa}> (\`${r.pessoa}\`)`], ['Entrega', `\`${r.id}\``]];
	const falhou = (motivo: string, motivoDoSite: string, codigo?: number, tentando?: number) => {
		mudarMemoria((d) => void (d.entregas[r.id] = { ...base, em: Date.now(), estado: 'falhou', motivo, motivoDoSite, codigo, contar: true, ...(tentando ? { tentando } : {}) }));
		const temporario = motivoDoSite === 'temporario';
		// O site repete sozinho uma falha passageira: a equipe só precisa saber quando ele desiste
		if (temporario && r.tentativa < TENTATIVAS_DO_SITE) return;
		const fazer = motivoDoSite === 'dm_fechada' ? 'Peça ao cliente para abrir a DM para o servidor e toque em **Reenviar** no Sistema de Entregas.' : motivoDoSite === 'fora_do_servidor' ? 'Peça ao cliente para entrar no servidor e toque em **Reenviar** no Sistema de Entregas.' : 'Veja o motivo e toque em **Reenviar** no Sistema de Entregas.';
		avisarEntregas(guild, 'falha', { cor: COR_DO_LOG.ruim, linhas: [...linhas, ['Motivo', escrito(motivo, 300)], ['O que fazer', `${fazer} O produto continua guardado no site.`]] });
	};
	if (!r.pessoa) return falhou('o site não mandou um Discord válido', 'temporario'), true;
	if (!r.conteudos.length && !r.instrucoes && !r.link && r.formato !== 'confirmacao') return falhou('a entrega veio do site sem o conteúdo', 'temporario'), true;

	const [loja, usuario] = await Promise.all([dadosDaLoja(), buscarUsuario(client, r.pessoa).catch(() => null)]);
	const cfg = lerEntregas(guild.id);
	const formato = formatoDe({ nome: r.produto, categoria: r.categoria, conteudos: r.conteudos }, r.formato);
	const dm = dmDaEntrega(cfg, { id: r.id, pedido: r.numero, compradoEm: r.compradoEm, nome: r.produto, quantidade: r.quantidade, formato, conteudos: r.conteudos, instrucoes: r.instrucoes, link: r.link, usuario: { displayName: usuario?.displayName ?? 'cliente' }, loja, avaliar: linkDoPedido(loja.site, r.pedidoId), atende: !!opcaoDoAtendimento(guild) });

	// Anoto antes de mandar: se o bot cair agora, a próxima vez procura a mensagem na DM antes de repetir
	const desde = antes?.tentando;
	const tentando = desde ?? Date.now();
	mudarMemoria((d) => void (d.entregas[r.id] = { ...base, estado: 'mandando', tentando }));
	if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não mando nenhuma entrega assim, para não repetir depois');
	const foi = await mandarDm(client, guild, r.pessoa, dm, { codigo: codigoDe('entrega-dm', r.id), marca: marcaDaEntrega(r.id), desde });
	if (foi.ok) {
		mudarMemoria((d) => void (d.entregas[r.id] = { ...base, em: Date.now(), estado: 'enviada', mensagemId: foi.mensagemId, canalId: foi.canalId, contar: true }));
		avisarEntregas(guild, 'enviada', { cor: COR_DO_LOG.bom, linhas: [...linhas, ['Mensagem', `\`${foi.mensagemId}\``]] });
		return true;
	}
	// O Discord recusou: tenho certeza de que não chegou. Sem resposta, ainda procuro antes de repetir
	falhou(foi.motivo, MOTIVO_NO_SITE[foi.tipo], foi.codigo, foi.tipo === 'passageira' ? tentando : undefined);
	return foi.tipo !== 'passageira';
}

/** Conta ao site o que aconteceu. O que ele não recebeu fica no disco para a próxima rodada. */
export async function contarEntregas(guild: Guild): Promise<void> {
	const falta = Object.values(verMemoria().entregas).filter((e) => e.contar);
	for (const parte of emPartes(falta, POR_VEZ)) {
		const r = await chamarSite((l) =>
			l.entregaResultado(parte.map((e) => (e.estado === 'enviada' ? { id: e.id, ok: true, discord_id: e.pessoa, mensagem_id: e.mensagemId, canal_id: e.canalId } : { id: e.id, ok: false, motivo: e.motivoDoSite, codigo: e.codigo }))),
		);
		mudarMemoria((d) => {
			for (const e of parte) delete d.entregas[e.id]?.contar;
		});
		// Repetir a mesma resposta não muda nada: a equipe confere
		if (r.recusados?.length) {
			const ids = r.recusados.map((x) => escrita(60, x, objeto(x).id) ?? '?').slice(0, 5);
			avisarEntregas(guild, 'integracao', { titulo: 'O site não aceitou uma confirmação', cor: COR_DO_LOG.atencao, linhas: [['Entregas', ids.map((id) => emCodigo(id, 60)).join(', ')], ['Motivo', escrito(escrita(200, objeto(r.recusados[0]).motivo, objeto(r.recusados[0]).erro) ?? 'o site não disse', 200)]] });
		}
	}
}

export async function mandarEntregas(client: Client<true>, guild: Guild, continua: () => boolean): Promise<void> {
	let seguidas = 0;
	for (let n = 0; n < LOTES; n++) {
		if (!continua() || !lerEntregas(guild.id).ativo) return;
		const pegueiEm = Date.now();
		const lista = objetos(await chamarSite((l) => l.entregaPegar(POR_VEZ)));
		let falha: unknown = null;
		for (const x of lista) {
			// O que sobrar volta sozinho para a fila do site quando a reserva acabar
			if (!continua() || !lerEntregas(guild.id).ativo || Date.now() - pegueiEm > RESERVA || seguidas >= MAX_SEGUIDAS) break;
			const r = ler(x);
			if (!r) {
				falha ??= new Error('o site mandou uma entrega num formato que não entendi');
				continue;
			}
			try {
				seguidas = (await entregar(client, guild, r)) ? 0 : seguidas + 1;
			} catch (e) {
				falha ??= e;
			}
			await pausar();
		}
		await contarEntregas(guild);
		if (falha) throw falha;
		if (lista.length < POR_VEZ || seguidas >= MAX_SEGUIDAS) return;
	}
}
