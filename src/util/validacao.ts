import { inspect } from 'node:util';
import { DiscordAPIError, HTTPError, RESTJSONErrorCodes, type Guild } from 'discord.js';
import { ehIcone, emojiPorNome } from '../emojis';

// ---------- Emojis ----------

const EMOJI_SERVIDOR = /^<a?:\w{2,32}:\d{17,20}>$/;
const EMOJI_POR_NOME = /^:?(\w{2,32}):?$/;
const EMOJI_UNICODE = (() => {
	try {
		return new RegExp('^\\p{RGI_Emoji}$', 'v');
	} catch {
		return /^\p{Extended_Pictographic}️?$/u;
	}
})();

/**
 * Lê o emoji de um botão: 🛒, <:nome:id>, :nome: ou só o nome. Ícones do bot ficam guardados
 * como :nome: (continuam valendo se o ícone for atualizado); os outros viram <:nome:id>.
 * `naoAchou` indica que vale buscar os emojis do aplicativo de novo e tentar outra vez.
 */
export function lerEmoji(texto: string, guild: Guild): { emoji: string } | { erro: string; naoAchou?: true } {
	const t = texto.trim();
	if (EMOJI_SERVIDOR.test(t)) return { emoji: t };
	if (EMOJI_UNICODE.test(t) || /^\p{Extended_Pictographic}️?$/u.test(t)) return { emoji: t };
	const porNome = EMOJI_POR_NOME.exec(t);
	if (porNome) {
		const nome = porNome[1];
		if (ehIcone(nome.toLowerCase())) return { emoji: `:${nome.toLowerCase()}:` };
		const emoji = emojiPorNome(nome, guild);
		return emoji
			? { emoji }
			: { erro: `não achei o emoji :${nome}: (veja os nomes dos ícones no botão Ícones)`, naoAchou: true };
	}
	return { erro: 'o emoji precisa ser um só, como :loja: (um ícone do bot), o nome de um emoji do servidor ou um emoji comum' };
}

// ---------- Cores ----------

export function lerCorHex(texto: string): number | null {
	const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(texto.trim());
	if (!m) return null;
	const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
	return parseInt(hex, 16);
}

export const corHex = (cor: number) => `#${cor.toString(16).padStart(6, '0').toUpperCase()}`;

// ---------- Tempo ----------

export const MAX_DURACAO = 24 * 60 * 60; // 24 horas

/** "5", "5s", "2m", "1h", "90 segundos"... em segundos. */
export function lerDuracao(texto: string): number | null {
	const m = /^(\d{1,6})\s*(s|seg|segs|segundos?|m|min|mins|minutos?|h|hr|hrs|horas?)?$/i.exec(texto.trim());
	if (!m) return null;
	const unidade = (m[2] ?? 's').toLowerCase();
	return Number(m[1]) * (unidade.startsWith('h') ? 3600 : unidade.startsWith('m') ? 60 : 1);
}

export function formatarDuracao(segundos: number): string {
	const h = Math.floor(segundos / 3600);
	const m = Math.floor((segundos % 3600) / 60);
	const s = segundos % 60;
	const partes: string[] = [];
	if (h) partes.push(`${h} ${h === 1 ? 'hora' : 'horas'}`);
	if (m) partes.push(`${m} ${m === 1 ? 'minuto' : 'minutos'}`);
	if (s) partes.push(`${s} ${s === 1 ? 'segundo' : 'segundos'}`);
	return partes.join(' e ') || '0 segundos';
}

// ---------- Erros ----------

/** Erro com uma mensagem pronta para mostrar a quem usa o bot. */
export class ErroDeUsuario extends Error {}

/** O token de uma interação ou de um webhook vai no endereço do pedido. */
const semToken = (url: string) => url.replace(/\b(webhooks|interactions)\/(\d+)\/[^/?]+/g, '$1/$2/…');
// Um erro do Discord no console traz onde foi e o código, sem o corpo do pedido, que pode ter dados de um cliente
for (const Erro of [DiscordAPIError, HTTPError])
	Object.defineProperty(Erro.prototype, inspect.custom, {
		configurable: true,
		value(this: DiscordAPIError | HTTPError) {
			return `${this.stack ?? this.message}\n    ${this.method} ${semToken(this.url)} (${this.status})`;
		},
	});

const ARQUIVO_GRANDE = 'o arquivo é grande demais para o limite de envio deste servidor';

/** Traduz erros comuns do Discord para uma frase curta. */
export function explicarErro(e: unknown): string {
	if (e instanceof HTTPError && e.status === 413) return ARQUIVO_GRANDE;
	if (e instanceof DiscordAPIError) {
		switch (e.code) {
			case RESTJSONErrorCodes.RequestEntityTooLarge:
				return ARQUIVO_GRANDE;
			case RESTJSONErrorCodes.MissingPermissions:
				return 'estou sem permissão nesse canal';
			case RESTJSONErrorCodes.MissingAccess:
				return 'não consigo acessar esse canal';
			case RESTJSONErrorCodes.UnknownChannel:
				return 'o canal não existe mais';
			case RESTJSONErrorCodes.CannotSendMessagesToThisUser:
				return 'a pessoa não aceita mensagens na DM (ou não está em nenhum servidor comigo)';
			case RESTJSONErrorCodes.InvalidFormBodyOrContentType: {
				const detalhes = e.message.split('\n').slice(1).join('; ').slice(0, 300);
				return `o Discord recusou o conteúdo${detalhes ? ` (${detalhes})` : ''}`;
			}
		}
		return e.message.slice(0, 300);
	}
	if (e instanceof Error && e.name === 'TimeoutError') return 'demorou demais para responder';
	return e instanceof Error ? e.message.slice(0, 300) : String(e);
}
