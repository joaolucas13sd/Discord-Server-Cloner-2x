import { DiscordAPIError, RESTJSONErrorCodes, Routes, type Client } from 'discord.js';

/** Apaga uma mensagem pelo canal e ID. Se ela (ou o canal) já sumiu, não é erro. */
export async function apagarMensagem(client: Client, canalId: string, mensagemId: string): Promise<void> {
	try {
		await client.rest.delete(Routes.channelMessage(canalId, mensagemId));
	} catch (e) {
		const jaSumiu =
			e instanceof DiscordAPIError &&
			[RESTJSONErrorCodes.UnknownMessage, RESTJSONErrorCodes.UnknownChannel].includes(e.code as RESTJSONErrorCodes);
		if (!jaSumiu) throw e;
	}
}
