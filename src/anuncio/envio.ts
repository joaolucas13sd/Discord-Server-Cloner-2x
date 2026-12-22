import fs from 'node:fs';
import { MessageFlags, MessagePayload, Routes, type ButtonInteraction, type NewsChannel, type TextChannel } from 'discord.js';
import { umaVezSo } from '../util/discord';
import type { Anexo, MensagemPronta } from './mensagem';

export interface MensagemEnviada {
	id: string;
	channelId: string;
	url: string;
}

/** O arquivo como Blob ligado ao disco. No Node 18, que não tem fs.openAsBlob, lê o arquivo inteiro. */
async function lerDoDisco(a: Anexo): Promise<Blob> {
	if (typeof fs.openAsBlob === 'function') return fs.openAsBlob(a.caminho, { type: a.tipo });
	return new Blob([await fs.promises.readFile(a.caminho)], { type: a.tipo });
}

/**
 * Corpo multipart com os arquivos lidos do disco aos poucos (fs.openAsBlob). O caminho normal do
 * discord.js copia o arquivo inteiro na memória várias vezes: um vídeo de 25 MB gastaria uns 100 MB
 * a mais e derrubaria o bot em hospedagens com pouca RAM.
 */
async function formulario(corpo: object, arquivos: Anexo[]): Promise<FormData> {
	const form = new FormData();
	for (const [i, a] of arquivos.entries()) form.append(`files[${i}]`, await lerDoDisco(a), a.nome);
	const attachments = arquivos.map((a, i) => ({ id: String(i), filename: a.nome }));
	form.append('payload_json', JSON.stringify({ ...corpo, attachments }));
	return form;
}

/** Envia o anúncio no canal. `codigo`: o mesmo código nos minutos seguintes não posta de novo (veja umaVezSo). */
export async function enviarNoCanal(canal: TextChannel | NewsChannel, m: MensagemPronta, codigo?: string): Promise<MensagemEnviada> {
	const { arquivos, ...resto } = m;
	const opcoes = { ...resto, ...umaVezSo(codigo) };
	let id: string;
	if (!arquivos.length) {
		id = (await canal.send(opcoes)).id;
	} else {
		const { body } = MessagePayload.create(canal, opcoes).resolveBody();
		const resposta = (await canal.client.rest.post(Routes.channelMessages(canal.id), {
			body: await formulario(body ?? {}, arquivos),
			passThroughBody: true,
		})) as { id: string };
		id = resposta.id;
	}
	return { id, channelId: canal.id, url: `https://discord.com/channels/${canal.guildId}/${canal.id}/${id}` };
}

/** Publica a mensagem para os servidores que seguem o canal de anúncios. */
export const publicarMensagem = (canal: TextChannel | NewsChannel, id: string) =>
	canal.client.rest.post(Routes.channelMessageCrosspost(canal.id, id));

/** Mostra a prévia só para quem clicou. */
export async function enviarPrevia(i: ButtonInteraction<'cached'>, m: MensagemPronta) {
	const { arquivos, ...opcoes } = m;
	const flags = (m.flags ?? 0) | MessageFlags.Ephemeral;
	if (!arquivos.length) {
		await i.reply({ ...opcoes, flags });
		return;
	}
	// Com arquivos, o envio pode passar dos 3 segundos que o Discord dá para responder: confirma o
	// clique primeiro e manda a prévia como uma mensagem nova, só para quem clicou
	await i.deferUpdate();
	const { body } = MessagePayload.create(i, { ...opcoes, flags }).resolveBody();
	await i.client.rest.post(Routes.webhook(i.applicationId, i.token), {
		body: await formulario(body ?? {}, arquivos),
		passThroughBody: true,
		auth: false,
	});
}
