/** Estado do bot que os painéis precisam saber. */
export const estado = {
	/** false quando a intent "Server Members" não está ativada no Developer Portal. */
	intentMembros: true,
	/** false quando a intent "Message Content" não está ativada no Developer Portal. */
	intentConteudo: true,
};

/** A página "Bot" do aplicativo no Developer Portal, onde ficam as intents privilegiadas. */
export const portalDoBot = (appId: string) => `https://discord.com/developers/applications/${appId}/bot`;
