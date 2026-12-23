import { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MessageFlags, escapeMarkdown, type User } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { linkValido, nomeSeguro, type DadosDaLoja } from '../vendas/catalogo';
import { comImagem } from '../vendas/mensagens';
import { saudacao } from '../util/tempo';
import { encurtar, linha, separador, texto, container, trecho, type ItemDoContainer } from '../util/ui';
import type { ConfigRestock } from './dados';

/** A DM de reabastecimento: o texto é de quem cuida da loja; a disponibilidade, a quantidade e o link são do produto. */

export const VARIAVEIS = ['{SAUDACAO}', '{USUARIO}', '{NOME_DO_PRODUTO}', '{QUANTIDADE}'] as const;

const emQuantidade = (n: number | null) => (n === null ? 'Disponível' : n.toLocaleString('pt-BR'));

export interface ProdutoDoAviso {
	nome: string;
	imagem: string | null;
	link: string;
	/** null = o site não disse quantos. */
	quantidade: number | null;
}
/** O texto que só este aviso tem: é por ele que acho a mensagem se o bot cair no meio do envio. */
export const marcaDoAviso = (id: string) => `Aviso ${id.replace(/^[a-z]+_/, '').slice(0, 12)}`;

function preencher(t: string, usuario: string, p: ProdutoDoAviso): string {
	const valores: Record<string, string> = { '{SAUDACAO}': saudacao(), '{USUARIO}': usuario, '{NOME_DO_PRODUTO}': nomeSeguro(p.nome, 120), '{QUANTIDADE}': emQuantidade(p.quantidade) };
	// Uma passada só: um nome com "{QUANTIDADE}" escrito dentro não vira outra coisa
	return t.replace(/\{[A-Z_]+\}/g, (v) => valores[v] ?? v);
}

export function dmDeRestock(cfg: Pick<ConfigRestock, 'titulo' | 'texto' | 'botao' | 'imagens'>, p: ProdutoDoAviso, usuario: Pick<User, 'displayName'>, loja: DadosDaLoja, { id = null as string | null } = {}) {
	const nome = escapeMarkdown(encurtar(usuario.displayName, 32));
	const corpo = `## ${preencher(cfg.titulo, nome, p)}\n${preencher(cfg.texto, nome, p)}`;
	const comprar = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(cfg.botao).setURL(p.link).setEmoji(icone('check'));
	const montar = (rico: boolean) => {
		const itens: ItemDoContainer[] = [rico ? comImagem(corpo, loja.icone) : texto(corpo)];
		if (rico && cfg.imagens && linkValido(p.imagem)) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL(p.imagem!).setDescription(encurtar(p.nome, 100))));
		itens.push(
			separador(),
			texto(`**Disponibilidade:** 🟢 Em estoque\n**Quantidade disponível:** ${emQuantidade(p.quantidade)}`),
			separador(),
			linha(rico ? comprar : new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(cfg.botao).setURL(p.link)),
			texto(id ? `-# ${trecho(loja.loja, 60)} · Você pediu este aviso no nosso site. Ele vale uma vez: para ser avisado de novo, peça outra vez. · ${marcaDoAviso(id)}` : '-# Isto é só um teste do painel: nenhum cliente recebeu.'),
		);
		return { components: [container(itens, corDoTema())], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
	};
	return { completa: montar(true), simples: () => montar(false) };
}
