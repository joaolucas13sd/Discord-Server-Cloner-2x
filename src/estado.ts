/** Estado do bot que os painéis precisam saber. */
export const estado = {
	/** false quando a intent "Server Members" não está ativada no Developer Portal. */
	intentMembros: true,
	/** false quando a intent "Message Content" não está ativada no Developer Portal. */
	intentConteudo: true,
	/** O que o bot faz sozinho e não ligou, com o motivo (veja servicos.ts). */
	servicosParados: [] as { nome: string; motivo: string }[],
};

/** A página "Bot" do aplicativo no Developer Portal, onde ficam as intents privilegiadas. */
export const portalDoBot = (appId: string) => `https://discord.com/developers/applications/${appId}/bot`;
