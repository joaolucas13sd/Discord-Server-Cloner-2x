import { ButtonStyle, MessageFlags, escapeMarkdown, type Client, type User } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { mascararEmail } from '../identificacao/verificacao';
import { buscarUsuario } from '../util/membros';
import { FUSO_BRASILIA, escreverData } from '../util/tempo';
import { botao, botaoLink, container, emCodigo, linha, encurtar, separador, texto } from '../util/ui';
import { linkDaLoja } from '../vendas/catalogo';
import type { Inscricao } from './dados';
import { ID_LDE } from './ids';

/** O aviso "NOVA INSCRIÇÃO NA LISTA DE ESPERA", no canal dos administradores. */

/** O texto que só este aviso tem: é por ele que acho a mensagem se o bot cair no meio do envio. */
export const marcaDaInscricao = (id: string) => `Inscrição ${id}`;

/** Um texto que veio de fora: sem formatação nem link disfarçado ([texto](link)). */
export const cru = (t: string, max: number) => escapeMarkdown(encurtar(t, max), { maskedLink: true });
export const nomeDoProduto = (p: Inscricao['produto']) => cru(p.opcao && !p.nome.includes(p.opcao) ? `${p.nome} (${p.opcao})` : p.nome, 250);
/** O link só vira botão se for mesmo da loja. */
export const linkDoProduto = async (x: Inscricao) => (x.produto.link && (await linkDaLoja(x.produto.link).catch(() => false)) ? x.produto.link : null);

/** Quem é, pelo Discord: o nome e o @ mudam, o ID não. */
export function linhasDoCliente(x: Inscricao, u: User | null): string[] {
	const doSite = x.nome ? [`**Nome no site:** ${cru(x.nome, 80)}`] : [];
	if (!x.pessoa) return ['⚠️ **Sem conta do Discord vinculada**', ...doSite];
	if (!u) return [`**Nome:** o Discord não informou`, `**ID:** \`${x.pessoa}\``, ...doSite];
	return [`**Nome:** ${cru(u.displayName, 80)}`, `**Usuário:** @${cru(u.username, 40)}`, `**ID:** \`${x.pessoa}\``];
}
/** Inteiro só na tela que um administrador abre; no canal, mascarado. */
export const linhaDoEmail = (x: Inscricao, inteiro: boolean) => `**E-mail:** ${!x.email ? 'o site não informou' : emCodigo(inteiro ? x.email : mascararEmail(x.email), 254)}`;
export const linhasDaData = (em: number) => [`**Data:** ${escreverData(em, 'data', FUSO_BRASILIA)}`, `**Horário:** ${escreverData(em, 'horaCompleta', FUSO_BRASILIA)}`];

export async function mensagemDaInscricao(client: Client, x: Inscricao, { teste = false, fim = null as string | null } = {}) {
	const [u, link] = await Promise.all([x.pessoa ? buscarUsuario(client, x.pessoa).catch(() => null) : null, linkDoProduto(x)]);
	const montar = (rico: boolean) => {
		const emoji = (nome: Parameters<typeof icone>[0]) => (rico ? icone(nome) : undefined);
		const alvo = teste ? 'exemplo' : x.id;
		return {
			components: [
				container(
					[
						texto(`## 📥 NOVA INSCRIÇÃO NA LISTA DE ESPERA${fim ? `\n${fim}` : ''}`),
						separador(),
						texto(['### 👤 CLIENTE', ...linhasDoCliente(x, u), linhaDoEmail(x, false)].join('\n')),
						texto(`### 🛒 PRODUTO DESEJADO\n**Produto:** ${nomeDoProduto(x.produto)}\n**ID:** \`${x.produto.id}\``),
						texto(['### 📅 DATA E HORÁRIO', ...linhasDaData(x.em), '**Fuso horário:** Brasília (GMT-3)'].join('\n')),
						texto(`### 📊 LISTA DE ESPERA\n**Posição:** ${x.posicao ? `${x.posicao.toLocaleString('pt-BR')}º` : 'sem ordem definida'}\n**Interessados neste produto:** ${x.interessados?.toLocaleString('pt-BR') ?? 'o site não informou'}`),
						separador(),
						linha(
							...(link ? [botaoLink('Ver produto', link, emoji('link'))] : []),
							botao(`${ID_LDE.lista}:${alvo}:0`, 'Ver lista de espera', { emoji: emoji('usuarios') }),
							botao(`${ID_LDE.cliente}:${alvo}`, 'Ver cliente', { emoji: emoji('usuario') }),
							botao(`${ID_LDE.remover}:${alvo}`, 'Remover da lista', { estilo: ButtonStyle.Danger, emoji: emoji('lixeira'), desativado: !!fim }),
						),
						texto(teste ? '-# Isto é só um teste do painel, com dados de exemplo.' : `-# ${marcaDaInscricao(x.id)}`),
					],
					corDoTema(),
				),
			],
			flags: MessageFlags.IsComponentsV2 as const,
			allowedMentions: { parse: [] as never[] },
		};
	};
	return { completa: montar(true), simples: () => montar(false) };
}
