import { ModalBuilder } from 'discord.js';
import { emailCadastrado } from '../identificacao/dados';
import { icone } from '../emojis';
import { botao, campo, responder, rotulo, segurar, valorDoCampo, type Interacao } from '../util/ui';
import { regraLigada, verEmails } from './dados';
import { acharDireito, anotarConsulta, separarEmails } from './direito';
import { botaoEquipe, donoDoTicket, procurar, recado, telaDeEscolha } from './entrega';
import { ID_COD } from './ids';

/** O botão "Pegar código" para quem ainda não tem conta ligada: dois e-mails, e o código aparece só para a pessoa. */

const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,24}$/;

const modalDosEmails = (guildId: string, clienteId: string) =>
	new ModalBuilder()
		.setCustomId(ID_COD.modal)
		.setTitle('Pegar código')
		.addLabelComponents(
			rotulo('E-mail da compra', 'O que você usou para comprar no site.').setTextInputComponent(campo('compra', { max: 100, obrigatorio: true, dica: 'voce@email.com', valor: emailCadastrado(guildId, clienteId) ?? undefined })),
			rotulo('E-mail da conta', 'O da conta que você recebeu, onde o código chega.').setTextInputComponent(campo('conta', { max: 100, obrigatorio: true, dica: 'conta@email.com' })),
		);

const deNovo = () => botao(ID_COD.emails, 'Tentar de novo', { emoji: icone('repetir') });

/** "cod:emails" (abre o formulário) e o envio dele. */
export async function tratarFormulario(i: Interacao): Promise<boolean> {
	if (i.isModalSubmit() ? i.customId !== ID_COD.modal : i.customId !== ID_COD.emails) return false;
	const q = await donoDoTicket(i);
	if (!q) return true;
	const guildId = i.guildId;
	if (!i.isModalSubmit()) {
		if (regraLigada(verEmails(guildId), 'sozinho')) await i.showModal(modalDosEmails(guildId, q.clienteId));
		else await responder(i, recado(`${icone('info')} A equipe confere o seu pedido e libera o código aqui no ticket.`, botaoEquipe()));
		return true;
	}
	const [compra, conta] = ['compra', 'conta'].map((c) => valorDoCampo(i, c).trim().toLowerCase());
	if (!EMAIL.test(compra) || !EMAIL.test(conta)) {
		await responder(i, recado(`${icone('aviso')} Um dos e-mails não parece certo. Confira e escreva de novo.`, deNovo()));
		return true;
	}
	await segurar(i);
	const direito = await acharDireito(q.guild, q.ticket, [compra, conta], null);
	if ('vinculo' in direito) {
		await procurar(i, q, direito.vinculo);
		return true;
	}
	if ('escolher' in direito) {
		await responder(i, telaDeEscolha(guildId, direito.vinculos));
		return true;
	}
	const fora = 'lojaFora' in direito;
	const falado = separarEmails(verEmails(guildId), [compra, conta]).conta ?? conta;
	anotarConsulta(q.guild, q.ticket, falado, fora ? 'a loja não respondeu para conferir a compra' : `não confirmei que a conta é do cliente: ${'semDireito' in direito ? direito.semDireito : 'os e-mails não bastaram'}`, { servicoId: null });
	await responder(
		i,
		fora
			? recado(`${icone('relogio')} A loja não respondeu agora. Tente de novo daqui a um minuto.`, deNovo(), botaoEquipe())
			: recado(`## ${icone('aviso')} Não achei uma compra com esses e-mails\nConfira os dois: o **da compra** é o que você usou no site, e o **da conta** é o que você recebeu.`, deNovo(), botaoEquipe()),
	);
	return true;
}
