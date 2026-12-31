import { ButtonStyle, CheckboxBuilder, ModalBuilder, escapeMarkdown, type ModalSubmitInteraction } from 'discord.js';
import type { ProvaSorteio, RequisitosSorteio, Sorteio } from '../tipos';
import { lerLink } from '../util/links';
import { botao, botaoLink, campo, container, linha, marcado, painel, rotulo, texto, trecho, valorDoCampo, type ItemDoContainer } from '../util/ui';
import { ID_PUBLICO } from './ids';

/**
 * Os requisitos de cada sorteio: o que a pessoa precisa fazer antes de participar, com o link daquele sorteio. O primeiro
 * toque em Participar mostra os requisitos; o segundo pede a confirmação, e só ela inscreve. Confirmar é uma declaração
 * de quem participa: quem confere de verdade é a validação do ganhador (validacao.ts).
 */

export const TITULO_PADRAO = 'Antes de participar!';
export const DESCRICAO_PADRAO = 'Para participar deste sorteio, você precisa cumprir os requisitos estabelecidos pela administração.\n\nClique no botão abaixo para conferir e realizar as etapas necessárias.';
export const BOTAO_PADRAO = 'CUMPRIR REQUISITOS';
const MAX_TITULO = 100;
const MAX_DESCRICAO = 1000;
/** O limite do Discord para o texto de um botão é 80. */
const MAX_BOTAO = 60;
/** O limite do Discord para o link de um botão. */
const MAX_LINK = 512;

export const requisitosDe = (s: Sorteio): RequisitosSorteio | null => (s.requisitos?.ativo && s.requisitos.link ? s.requisitos : null);

/** Quem já viu precisa ver de novo? Só quando muda o que ele precisa fazer. */
export const mudouOPedido = (antes: RequisitosSorteio | null | undefined, depois: RequisitosSorteio | null | undefined) =>
	antes?.link !== depois?.link || antes?.descricao !== depois?.descricao || antes?.titulo !== depois?.titulo;

// ---------- O formulário ----------

export function modalRequisitos(customId: string, r: RequisitosSorteio | null | undefined, diario = false) {
	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle('Requisitos do sorteio')
		.addLabelComponents(
			rotulo('Pedir os requisitos antes de participar', 'Desligado, tocar em Participar já inscreve a pessoa.').setCheckboxComponent(new CheckboxBuilder().setCustomId('ativo').setDefault(r?.ativo ?? true)),
			rotulo('Título').setTextInputComponent(campo('titulo', { max: MAX_TITULO, obrigatorio: false, dica: TITULO_PADRAO, valor: r?.titulo ?? TITULO_PADRAO })),
			rotulo('O que a pessoa precisa fazer', diario ? 'Aceita {premio}, {produto}, {campo}, {preco} e {link}.' : 'Este texto também diz ao ganhador o que o print precisa mostrar.').setTextInputComponent(
				campo('descricao', { longo: true, max: MAX_DESCRICAO, obrigatorio: false, dica: 'Ex: Entre no servidor parceiro e siga o perfil da loja.', valor: r?.descricao ?? '' }),
			),
			rotulo('Link do botão', 'O convite do servidor, o perfil a seguir ou a página. Só vale para este sorteio.').setTextInputComponent(campo('link', { max: MAX_LINK, obrigatorio: false, dica: 'https://…', valor: r?.link })),
			rotulo('Texto do botão').setTextInputComponent(campo('botao', { max: MAX_BOTAO, obrigatorio: false, dica: BOTAO_PADRAO, valor: r?.botao ?? BOTAO_PADRAO })),
		);
}

/** Lê o formulário. `erro` = nada pode mudar, e `valores` guarda o que a pessoa escreveu. */
export function lerRequisitos(i: ModalSubmitInteraction): { valores: RequisitosSorteio; erro?: string } {
	const valores: RequisitosSorteio = {
		ativo: marcado(i, 'ativo'),
		titulo: valorDoCampo(i, 'titulo').replace(/\s+/g, ' ').trim() || TITULO_PADRAO,
		descricao: valorDoCampo(i, 'descricao').trim(),
		link: valorDoCampo(i, 'link').trim(),
		botao: valorDoCampo(i, 'botao').replace(/\s+/g, ' ').trim() || BOTAO_PADRAO,
	};
	if (!valores.link) return valores.ativo ? { valores, erro: 'com os requisitos ligados, o link é obrigatório' } : { valores };
	const url = lerLink(valores.link);
	if (!url || url.username || url.password || !url.hostname.includes('.')) return { valores, erro: 'esse link não é válido: ele precisa começar com https:// e levar a um site' };
	if (url.href.length > MAX_LINK) return { valores, erro: `o link passa de ${MAX_LINK} caracteres` };
	return { valores: { ...valores, link: url.href } };
}

export function modalProva(customId: string, p: ProvaSorteio | null | undefined) {
	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle('Prova do ganhador')
		.addTextDisplayComponents(texto('Quem ganhar manda um print na minha DM, e **nenhum prêmio sai sem a aprovação** do administrador principal.'))
		.addLabelComponents(
			rotulo('Pedir um print ao ganhador', 'Desligado, não peço a imagem, mas o prêmio continua esperando a aprovação.').setCheckboxComponent(new CheckboxBuilder().setCustomId('pedir').setDefault(p?.pedir ?? true)),
			rotulo('O que o print precisa mostrar', 'Vazio, uso o texto dos requisitos deste sorteio.').setTextInputComponent(campo('texto', { longo: true, max: 1000, obrigatorio: false, dica: 'Ex: O seu perfil seguindo a loja, com o nome de usuário aparecendo.', valor: p?.texto })),
		);
}
export const lerProvaDoFormulario = (i: ModalSubmitInteraction): ProvaSorteio => ({ pedir: marcado(i, 'pedir'), texto: valorDoCampo(i, 'texto').trim() });

/** Como está, em uma linha, para os painéis. */
export const resumoDosRequisitos = (r: RequisitosSorteio | null | undefined) => (r?.ativo ? `ligados · [${trecho(r.titulo, 50)}](${r.link})` : 'desligados');
export const resumoDaProva = (p: ProvaSorteio | null | undefined) => (p?.pedir === false ? 'não pede print, só a aprovação' : p?.texto ? 'print, com um pedido próprio' : 'print dos requisitos');

// ---------- O que quem participa vê ----------

const TRACO = '━━━━━━━━━━━━━━━━━━━━';
const premioDe = (s: Sorteio) => `🎁 **Prêmio:** ${escapeMarkdown(s.produto?.nome ?? s.titulo)}`;
const botaoDosRequisitos = (r: RequisitosSorteio) => botaoLink(r.botao, r.link, '🔗');

/** Primeiro toque: o que falta fazer. Ainda não participa. */
export function telaDosRequisitos(s: Sorteio, r: RequisitosSorteio, mudaram = false) {
	const itens: ItemDoContainer[] = [
		texto([`### 📋 ${escapeMarkdown(r.titulo)}`, ...(mudaram ? ['Os requisitos mudaram: confira de novo.'] : []), r.descricao || DESCRICAO_PADRAO].join('\n')),
		texto(`${premioDe(s)}\n${TRACO}`),
		linha(botaoDosRequisitos(r)),
		texto('-# Você ainda **não** está participando. Depois de cumprir, toque em **Participar** de novo para confirmar.'),
	];
	return painel(container(itens));
}

/** Segundo toque: a pessoa declara que cumpriu. */
export function telaDeConfirmar(s: Sorteio, r: RequisitosSorteio) {
	return painel(
		container([
			texto('### ✅ VOCÊ JÁ CUMPRIU OS REQUISITOS?\nSe estiver tudo certo, confirme sua participação no sorteio.'),
			texto(`${premioDe(s)}\n${TRACO}`),
			linha(botao(`${ID_PUBLICO.confirmar}:${s.id}`, 'CONFIRMAR PARTICIPAÇÃO', { estilo: ButtonStyle.Success, emoji: '🎉' }), botaoDosRequisitos(r)),
			texto('-# Se você ganhar, a administração pede um print antes de liberar o prêmio.'),
		]),
	);
}
