import { AttachmentBuilder, ButtonStyle, FileBuilder, MessageFlags, escapeMarkdown, type MessageCreateOptions, type User } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { buscarCatalogo } from '../loja/ereemby';
import { segundos } from '../util/texto';
import { botao, botaoLink, container, encurtar, linha, separador, texto, type ItemDoContainer } from '../util/ui';
import { linkValido, nomeSeguro, type DadosDaLoja } from '../vendas/catalogo';
import { comImagem } from '../vendas/mensagens';
import type { ConfigEntregas, ConfigFeedback, DestinoDaAvaliacao } from './dados';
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

/** O texto que só a DM deste pedido tem: é por ele que acho a mensagem se o bot cair no meio do envio. */
export const marcaDaEntrega = (pedido: string) => `Entrega do pedido ${pedido}`;
export const marcaDoFeedback = (pedido: string) => `Avaliação do pedido ${pedido}`;

/** Onde o cliente avalia: o pedido em Minhas compras ou a página do produto. Os dois levam o ID do pedido. */
export async function linkDaAvaliacao(site: string | null, pedido: string, produtoId: string | null, destino: DestinoDaAvaliacao): Promise<string | null> {
	if (!site) return null;
	const comPedido = (endereco: string, ancora = '') => {
		const u = new URL(endereco);
		u.searchParams.set('pedido', pedido);
		u.hash = ancora;
		return u.href.length <= 512 ? u.href : null;
	};
	if (destino === 'produto' && produtoId) {
		const url = (await buscarCatalogo()).produtos.find((p) => p.id === produtoId)?.url;
		// O produto pode ter saído da loja: aí o pedido em Minhas compras continua valendo
		if (linkValido(url)) return comPedido(url, 'avaliacoes');
	}
	return comPedido(new URL('/account/my_purchases', site).href);
}

// ---------- A entrega ----------

export interface ItemEntregue {
	nome: string;
	quantidade: number;
	formato: FormatoId;
	conteudos: string[];
}
export interface ParaEntregar {
	pedido: string;
	pagoEm: number;
	itens: ItemEntregue[];
	usuario: Pick<User, 'displayName'>;
	loja: DadosDaLoja;
	avaliar: string | null;
	/** Dá para abrir um ticket por aqui? */
	atende: boolean;
}

const MAX_CONTEUDO = 1500;
const MAX_LINKS = 5;

/** O produto na mensagem: em blocos quando cabe; senão, num arquivo. Os links também viram botões. */
function produtoEntregue(itens: ItemEntregue[]): { itens: ItemDoContainer[]; files: AttachmentBuilder[] } {
	const varios = itens.length > 1;
	const titulo = (i: ItemEntregue) => `${icone(FORMATOS[i.formato].icone)} **${nomeSeguro(i.nome, 100)}**${i.quantidade > 1 ? ` · ${i.quantidade} unidades` : ''}`;
	const tudo = itens.flatMap((i) => i.conteudos);
	const blocos = itens.map((i) => [...(varios ? [titulo(i)] : []), ...i.conteudos.map((c) => `\`\`\`\n${c.trim()}\n\`\`\``)].join('\n')).join('\n');
	const cabe = blocos.length <= MAX_CONTEUDO && !tudo.some((c) => c.includes('```'));
	const links = [...new Set(tudo.flatMap((c) => linkDaEntrega(c) ?? []))].slice(0, MAX_LINKS);
	const botoes = links.length ? [linha(...links.map((l, n) => botaoLink(links.length > 1 ? `Abrir o link ${n + 1}` : 'Abrir o link', l)))] : [];
	if (cabe) return { itens: [texto(blocos), ...botoes], files: [] };
	const escrito = itens.map((i) => `${varios ? `${i.nome}\n${'-'.repeat(20)}\n` : ''}${i.conteudos.join('\n')}`).join('\n\n');
	return { itens: [texto('Seu produto está no arquivo abaixo.'), new FileBuilder().setURL('attachment://entrega.txt'), ...botoes], files: [new AttachmentBuilder(Buffer.from(escrito, 'utf8'), { name: 'entrega.txt' })] };
}

/** As instruções de cada formato desta entrega, uma vez cada. */
export const instrucoesDe = (cfg: Pick<ConfigEntregas, 'instrucoes'>, f: FormatoId) => cfg.instrucoes[f] ?? FORMATOS[f].instrucoes;

export function dmDaEntrega(cfg: ConfigEntregas, e: ParaEntregar, { teste = false } = {}) {
	const principal = e.itens[0]?.nome ?? 'Produto';
	const v: Valores = { usuario: e.usuario.displayName, produto: principal, pedido: e.pedido, loja: e.loja.loja };
	const nomes = e.itens.slice(0, 3).map((i) => `${i.quantidade > 1 ? `${i.quantidade}× ` : ''}${nomeSeguro(i.nome, 80)}`);
	if (e.itens.length > 3) nomes.push(`e mais ${e.itens.length - 3}`);
	const dados = ['### INFORMAÇÕES DO PEDIDO', `📦 **Produto:** ${nomes.join(', ')}`, `🧾 **Pedido:** \`${e.pedido}\``, `📅 **Data:** <t:${segundos(e.pagoEm)}:f>`].join('\n');
	const instrucoes = encurtarLinhas([...new Set(e.itens.map((i) => instrucoesDe(cfg, i.formato)))].filter(Boolean).map((t) => preencher(t, v, 700)), 750);
	const { botoes: b } = cfg;
	const acoes = [
		...(b.avaliar.ligado && e.avaliar ? [botaoLink(b.avaliar.texto, e.avaliar)] : []),
		...(b.ticket.ligado && e.atende ? [botao(`${ID_PVDM.ticket}:${e.pedido}`, b.ticket.texto, { desativado: teste })] : []),
		...(b.pedido.ligado ? [botao(`${ID_PVDM.pedido}:${e.pedido}`, b.pedido.texto, { desativado: teste })] : []),
	];
	const montar = (rico: boolean) => {
		const topo = `## ${preencher(cfg.titulo, v, 200, true)}\n${preencher(cfg.abertura, v, 500)}`;
		const produto = produtoEntregue(e.itens);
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
				texto(teste ? '-# Isto é só um teste do painel, com dados de exemplo: nenhum cliente recebeu.' : `-# ${marcaDaEntrega(e.pedido)} · Não passe estes dados para ninguém.`),
			],
			produto.files,
		);
	};
	return { completa: montar(true), simples: () => montar(false) };
}

/** Junta as linhas que cabem inteiras. */
function encurtarLinhas(linhas: string[], max: number): string {
	let t = '';
	for (const l of linhas) if (t.length + l.length + 1 <= max) t += `${t ? '\n' : ''}${l}`;
	return t;
}

// ---------- O feedback ----------

export interface ParaAvaliar {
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
			texto(`📦 **Produto:** ${nomeSeguro(e.produto, 120)}`),
			linha(botaoLink(cfg.botao, e.link), ...(cfg.parar ? [botao(`${ID_PVDM.parar}:${e.pedido}`, 'Parar os lembretes', { estilo: ButtonStyle.Secondary, desativado: teste })] : [])),
			texto(teste ? '-# Isto é só um teste do painel: nenhum cliente recebeu.' : `-# ${marcaDoFeedback(e.pedido)}`),
		]);
	};
	return { completa: montar(true), simples: () => montar(false) };
}
