import { AttachmentBuilder, ButtonStyle, FileBuilder, MessageFlags, escapeMarkdown, type MessageCreateOptions, type User } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { segundos } from '../util/texto';
import { botao, botaoLink, container, emCodigo, encurtar, linha, separador, texto, type ItemDoContainer } from '../util/ui';
import { linkValido, nomeSeguro, type DadosDaLoja } from '../vendas/catalogo';
import { comImagem } from '../vendas/mensagens';
import type { ConfigEntregas, ConfigFeedback } from './dados';
import { FORMATOS, linkDaEntrega, type FormatoId } from './formatos';
import { ID_PVDM } from './ids';

/** As DMs do depois da compra. O texto é de quem cuida da loja; os dados são sempre do pedido. */

export const VARIAVEIS = ['{USUARIO}', '{PRODUTO}', '{PEDIDO}', '{LOJA}'] as const;

interface Valores {
	usuario: string;
	produto: string;
	pedido: string;
	loja: string;
}
/** Uma passada só: um nome com "{PEDIDO}" escrito dentro não vira outra coisa. */
function preencher(t: string, v: Valores, max: number, titulo = false): string {
	const loja = escapeMarkdown(encurtar(v.loja, 60));
	const valores: Record<string, string> = { '{USUARIO}': escapeMarkdown(encurtar(v.usuario, 32)), '{PRODUTO}': nomeSeguro(v.produto, 100), '{PEDIDO}': v.pedido, '{LOJA}': titulo ? loja.toUpperCase() : loja };
	return t.replace(/\{[A-Z]+\}/g, (x) => valores[x] ?? x).slice(0, max);
}

const pronta = (itens: ItemDoContainer[], files: AttachmentBuilder[] = []) => ({ components: [container(itens, corDoTema())], files, flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } }) satisfies MessageCreateOptions;

/** O texto que só esta DM tem (um pedido pode ter mais de uma): é por ele que acho a mensagem se o bot cair no meio do envio. */
const curto = (id: string) => id.replace(/^[a-z]+_/, '').slice(0, 12);
export const marcaDaEntrega = (id: string) => `Entrega ${curto(id)}`;
export const marcaDoFeedback = (id: string) => `Avaliação ${curto(id)}`;

/** O pedido em Minhas compras. */
export function linkDoPedido(site: string | null, pedidoId: string | null): string | null {
	if (!site || !pedidoId) return null;
	const u = new URL('/account/my_purchases', site);
	u.searchParams.set('pedido', pedidoId);
	return linkValido(u.href) ? u.href : null;
}

// ---------- A entrega ----------

export interface ParaEntregar {
	/** ent_... */
	id: string;
	/** O número que o cliente vê. */
	pedido: string;
	compradoEm: number | null;
	nome: string;
	quantidade: number;
	formato: FormatoId;
	conteudos: string[];
	/** As instruções e o link que o site mandou para esta entrega. */
	instrucoes: string | null;
	link: string | null;
	usuario: Pick<User, 'displayName'>;
	loja: DadosDaLoja;
	avaliar: string | null;
	/** Dá para abrir um ticket por aqui? */
	atende: boolean;
}

const MAX_CONTEUDO = 1500;
const MAX_LINKS = 5;

/** O produto na mensagem: em blocos quando cabe; senão, num arquivo. Os links também viram botões. */
function produtoEntregue(e: ParaEntregar): { itens: ItemDoContainer[]; files: AttachmentBuilder[] } {
	const links = [...new Set([e.link, ...e.conteudos].flatMap((c) => (c && linkDaEntrega(c)) || []))].slice(0, MAX_LINKS);
	const botoes = links.length ? [linha(...links.map((l, n) => botaoLink(links.length > 1 ? `Abrir o link ${n + 1}` : 'Abrir o link', l)))] : [];
	if (!e.conteudos.length) return { itens: [texto(`${icone('sucesso')} **Entrega concluída.**`), ...botoes], files: [] };
	const blocos = e.conteudos.map((c) => `\`\`\`\n${c.trim()}\n\`\`\``).join('\n');
	if (blocos.length <= MAX_CONTEUDO && !e.conteudos.some((c) => c.includes('```'))) return { itens: [texto(blocos), ...botoes], files: [] };
	return { itens: [texto('Seu produto está no arquivo abaixo.'), new FileBuilder().setURL('attachment://entrega.txt'), ...botoes], files: [new AttachmentBuilder(Buffer.from(e.conteudos.join('\n\n'), 'utf8'), { name: 'entrega.txt' })] };
}

export const instrucoesDe = (cfg: Pick<ConfigEntregas, 'instrucoes'>, f: FormatoId) => cfg.instrucoes[f] ?? FORMATOS[f].instrucoes;

export function dmDaEntrega(cfg: ConfigEntregas, e: ParaEntregar, { teste = false } = {}) {
	const v: Valores = { usuario: e.usuario.displayName, produto: e.nome, pedido: e.pedido, loja: e.loja.loja };
	const dados = [
		'### INFORMAÇÕES DO PEDIDO',
		`📦 **Produto:** ${e.quantidade > 1 ? `${e.quantidade}× ` : ''}${nomeSeguro(e.nome, 100)}`,
		`🧾 **Pedido:** ${emCodigo(e.pedido, 90)}`,
		...(e.compradoEm ? [`📅 **Data:** <t:${segundos(e.compradoEm)}:f>`] : []),
	].join('\n');
	// As do site são desta entrega; as do painel, do formato
	const instrucoes = e.instrucoes ? encurtar(e.instrucoes, 900) : preencher(instrucoesDe(cfg, e.formato), v, 700);
	const { botoes: b } = cfg;
	const acoes = [
		...(b.avaliar.ligado && e.avaliar ? [botaoLink(b.avaliar.texto, e.avaliar)] : []),
		...(b.ticket.ligado && e.atende ? [botao(`${ID_PVDM.ticket}:${e.id}`, b.ticket.texto, { desativado: teste })] : []),
		...(b.pedido.ligado ? [botao(`${ID_PVDM.pedido}:${e.id}`, b.pedido.texto, { desativado: teste })] : []),
	];
	const montar = (rico: boolean) => {
		const topo = `## ${preencher(cfg.titulo, v, 200, true)}\n${preencher(cfg.abertura, v, 500)}`;
		const produto = produtoEntregue(e);
		return pronta(
			[
				rico ? comImagem(topo, e.loja.icone) : texto(topo),
				separador(),
				texto(dados),
				separador(),
				texto('## 🎁 SEU PRODUTO'),
				...produto.itens,
				...(instrucoes ? [texto(instrucoes)] : []),
				separador(),
				...(cfg.agradecimento ? [texto(preencher(cfg.agradecimento, v, 400))] : []),
				...(acoes.length ? [linha(...acoes)] : []),
				texto(teste ? '-# Isto é só um teste do painel, com dados de exemplo: nenhum cliente recebeu.' : `-# ${marcaDaEntrega(e.id)}${e.conteudos.length ? ' · Não passe estes dados para ninguém.' : ''}`),
			],
			produto.files,
		);
	};
	return { completa: montar(true), simples: () => montar(false) };
}

// ---------- O feedback ----------

export interface ParaAvaliar {
	/** fbk_... */
	id: string;
	pedido: string;
	produto: string;
	usuario: Pick<User, 'displayName'>;
	loja: DadosDaLoja;
	link: string;
}
export function dmDoFeedback(cfg: ConfigFeedback, e: ParaAvaliar, { teste = false } = {}) {
	const v: Valores = { usuario: e.usuario.displayName, produto: e.produto, pedido: e.pedido, loja: e.loja.loja };
	const montar = (rico: boolean) => {
		const corpo = `## ${preencher(cfg.titulo, v, 200, true)}\n${preencher(cfg.texto, v, 2500)}`;
		return pronta([
			rico ? comImagem(corpo, e.loja.icone) : texto(corpo),
			separador(),
			texto(`📦 **Produto:** ${nomeSeguro(e.produto, 120)}\n🧾 **Pedido:** ${emCodigo(e.pedido, 90)}`),
			linha(botaoLink(cfg.botao, e.link), ...(cfg.parar ? [botao(`${ID_PVDM.parar}:${e.id}`, 'Parar os lembretes', { estilo: ButtonStyle.Secondary, desativado: teste })] : [])),
			texto(teste ? '-# Isto é só um teste do painel: nenhum cliente recebeu.' : `-# ${marcaDoFeedback(e.id)}`),
		]);
	};
	return { completa: montar(true), simples: () => montar(false) };
}
