import { ButtonStyle, MessageFlags, escapeMarkdown, type Client, type User } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { mascararEmail } from '../identificacao/verificacao';
import { buscarUsuario } from '../util/membros';
import { FUSO_BRASILIA, escreverData } from '../util/tempo';
import { segundos } from '../util/texto';
import { botao, botaoLink, container, emCodigo, linha, encurtar, separador, texto } from '../util/ui';
import { linkDaLoja } from '../vendas/catalogo';
import type { Inscricao } from './dados';
import { ID_LDE } from './ids';
import { conversaCom, formatarNumero } from './whatsapp';

/** O aviso "NOVA INSCRIÇÃO NA LISTA DE ESPERA", no canal dos administradores. */

/** O texto que só este aviso tem: é por ele que acho a mensagem se o bot cair no meio do envio. */
export const marcaDaInscricao = (id: string) => `Inscrição ${id}`;

/** Um texto que veio de fora: sem formatação nem link disfarçado ([texto](link)). */
export const cru = (t: string, max: number) => escapeMarkdown(encurtar(t, max), { maskedLink: true });
export const nomeDoProduto = (p: Inscricao['produto']) => cru(p.opcao && !p.nome.includes(p.opcao) ? `${p.nome} (${p.opcao})` : p.nome, 250);
/** O aviso de que o produto voltou e falta chamar a pessoa. */
export const marcaDaChamada = (id: string) => `Chamada ${id}`;
/** O link só vira botão se for mesmo da loja. */
export const linkDoProduto = async (x: Inscricao) => (x.produto.link && (await linkDaLoja(x.produto.link).catch(() => false)) ? x.produto.link : null);

/** Quem é, pelo Discord: o nome e o @ mudam, o ID não. */
export function linhasDoCliente(x: Inscricao, u: User | null): string[] {
	const doSite = x.nome ? [`**Nome no site:** ${cru(x.nome, 80)}`] : [];
	if (!x.pessoa && x.whatsapp) return ['**Inscrição pelo WhatsApp**', ...doSite];
	if (!x.pessoa) return ['⚠️ **Sem conta do Discord vinculada**', ...doSite];
	if (!u) return [`**Nome:** o Discord não informou`, `**ID:** \`${x.pessoa}\``, ...doSite];
	return [`**Nome:** ${cru(u.displayName, 80)}`, `**Usuário:** @${cru(u.username, 40)}`, `**ID:** \`${x.pessoa}\``];
}
/** O número inteiro enquanto a inscrição vale; depois, só o final. */
export const numeroDe = (x: Inscricao): string | null => (x.ativa && x.whatsapp?.numero ? formatarNumero(x.whatsapp.numero) : (x.whatsapp?.mascarado ?? null));
export const linhasDoWhatsapp = (x: Inscricao) =>
	x.whatsapp ? [`**Número:** ${emCodigo(numeroDe(x) ?? (x.ativa ? 'o site não informou' : 'apagado'), 40)}`, `**Autorização:** ${x.whatsapp.autorizado ? 'Confirmada' : 'não confirmada: não chame esta pessoa'}`] : [];
/** Só enquanto a inscrição vale, e só para quem autorizou: o link tem o número. */
export const botaoDoWhatsapp = ({ ativa, whatsapp: w }: Inscricao) => (ativa && w?.autorizado && w.numero ? [botaoLink('Abrir WhatsApp', conversaCom(w.numero))] : []);
/** Inteiro só na tela que um administrador abre; no canal, mascarado. Pelo WhatsApp, só aparece se houver. */
export const linhaDoEmail = (x: Inscricao, inteiro: boolean) => (x.whatsapp && !x.email ? [] : [`**E-mail:** ${!x.email ? 'o site não informou' : emCodigo(inteiro ? x.email : mascararEmail(x.email), 254)}`]);
export const linhasDaData = (em: number) => [`**Data:** ${escreverData(em, 'data', FUSO_BRASILIA)}`, `**Horário:** ${escreverData(em, 'horaCompleta', FUSO_BRASILIA)}`];

export async function mensagemDaInscricao(client: Client, x: Inscricao, { teste = false, fim = undefined as string | undefined } = {}) {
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
						texto(['### 👤 CLIENTE', ...linhasDoCliente(x, u), ...linhaDoEmail(x, false)].join('\n')),
						...(x.whatsapp ? [texto(['### 📱 WHATSAPP', ...linhasDoWhatsapp(x)].join('\n'))] : []),
						texto(`### 🛒 PRODUTO DESEJADO\n**Produto:** ${nomeDoProduto(x.produto)}\n**ID:** \`${x.produto.id}\``),
						texto(['### 📅 DATA E HORÁRIO', ...linhasDaData(x.em), '**Fuso horário:** Brasília (GMT-3)'].join('\n')),
						texto(`### 📊 LISTA DE ESPERA\n**Posição:** ${x.posicao ? `${x.posicao.toLocaleString('pt-BR')}º` : 'sem ordem definida'}\n**Interessados neste produto:** ${x.interessados?.toLocaleString('pt-BR') ?? 'o site não informou'}`),
						separador(),
						linha(
							...(fim ? [] : botaoDoWhatsapp(x)),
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

/** "Produto voltou": quem chama é a equipe, com a mensagem já escrita. Sem os botões e sem o número depois do fim. */
export function mensagemDaChamada(id: string, x: Inscricao, { link, fim }: { link: string | null; fim?: string }) {
	const numero = (fim ? x.whatsapp?.mascarado : numeroDe(x)) ?? 'apagado';
	const montar = (rico: boolean) => {
		const emoji = (nome: Parameters<typeof icone>[0]) => (rico ? icone(nome) : undefined);
		return {
			components: [
				container(
					[
						texto(`## 🔔 PRODUTO VOLTOU: AVISAR NO WHATSAPP${fim ? `\n${fim}` : ''}`),
						separador(),
						texto([`🛒 **Produto:** ${nomeDoProduto(x.produto)}`, `📱 **Número:** ${emCodigo(numero, 40)}`, `⏳ **Esperando desde:** <t:${segundos(x.em)}:f> (<t:${segundos(x.em)}:R>)`].join('\n')),
						...(fim
							? []
							: [
									separador(),
									linha(
										...(link ? [botaoLink('Abrir conversa', link, emoji('link'))] : []),
										botao(`${ID_LDE.avisei}:${id}`, 'Já avisei', { estilo: ButtonStyle.Success, emoji: emoji('check') }),
										botao(`${ID_LDE.semWhatsapp}:${id}`, 'Número sem WhatsApp', { emoji: emoji('fechar') }),
									),
								]),
						texto(`-# ${marcaDaChamada(id)}`),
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
