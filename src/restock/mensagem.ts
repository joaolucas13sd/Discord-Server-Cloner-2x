import { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MessageFlags, escapeMarkdown, type User } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { linkValido, nomeSeguro, type DadosDaLoja } from '../vendas/catalogo';
import { comImagem } from '../vendas/mensagens';
import { saudacao } from '../util/tempo';
import { encurtar, linha, separador, texto, container, trecho, type ItemDoContainer } from '../util/ui';
import type { ConfigRestock, EventoDeRestock } from './dados';

/** A DM de reabastecimento: o texto é de quem cuida da loja; a disponibilidade, a quantidade e o link são do produto. */

export const VARIAVEIS = ['{SAUDACAO}', '{USUARIO}', '{NOME_DO_PRODUTO}', '{QUANTIDADE}'] as const;

const emQuantidade = (n: number | null) => (n === null ? 'Disponível' : n.toLocaleString('pt-BR'));

type Produto = Pick<EventoDeRestock, 'nome' | 'imagem' | 'link' | 'quantidade'>;

function preencher(t: string, usuario: string, p: Produto): string {
	const valores: Record<string, string> = { '{SAUDACAO}': saudacao(), '{USUARIO}': usuario, '{NOME_DO_PRODUTO}': nomeSeguro(p.nome, 120), '{QUANTIDADE}': emQuantidade(p.quantidade) };
	// Uma passada só: um nome com "{QUANTIDADE}" escrito dentro não vira outra coisa
	return t.replace(/\{[A-Z_]+\}/g, (v) => valores[v] ?? v);
}

export function dmDeRestock(cfg: Pick<ConfigRestock, 'titulo' | 'texto' | 'botao' | 'imagens'>, p: Produto, usuario: Pick<User, 'displayName'>, loja: DadosDaLoja, { teste = false } = {}) {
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
			texto(teste ? '-# Isto é só um teste do painel: nenhum cliente recebeu.' : `-# ${trecho(loja.loja, 60)} · Você pediu este aviso no nosso site. Ele vale uma vez: para ser avisado de novo, peça outra vez.`),
		);
		return { components: [container(itens, corDoTema())], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
	};
	return { completa: montar(true), simples: () => montar(false) };
}
