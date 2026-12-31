import type { Client, Guild } from 'discord.js';
import { lerModulo, mudarModulo } from '../armazenamento';
import { ehDonoDoBot } from '../permissoes';

/** Os ajustes da validação de ganhadores, por servidor. */

export const MODULO_VALIDACAO = 'sorteios_validacao';

export interface ConfigValidacao {
	/** Onde as provas aparecem para a aprovação. Sem escolha, crio um na primeira vez que precisar. */
	canal: string | null;
	/** A equipe tirou o canal de propósito: não crio outro sozinho. */
	semCanal: boolean;
	/** O ID do Discord de quem aprova. null = o dono do servidor. */
	principal: string | null;
	/** Horas para mandar o print. 0 = sem prazo. */
	prazoHoras: number;
	/** Depois de uma rejeição, o ganhador já pode mandar outra imagem. */
	reenvio: boolean;
	/** O que pedir quando o sorteio não diz nada. */
	pedido: string;
}

const padrao = (): ConfigValidacao => ({ canal: null, semCanal: false, principal: null, prazoHoras: 72, reenvio: true, pedido: '' });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_VALIDACAO, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigValidacao) => void) => mudarModulo(guildId, MODULO_VALIDACAO, padrao, mudar);

/** A única pessoa que aprova, rejeita ou pede outra prova. Um cargo de administrador não basta. */
export const principalDe = (guild: Guild): string => lerConfig(guild.id).principal ?? guild.ownerId;

/** Quem escolhe o administrador principal: ele mesmo, o dono do servidor ou o dono do bot. */
export const podeMudarPrincipal = async (client: Client<true>, guild: Guild, pessoa: string): Promise<boolean> =>
	pessoa === guild.ownerId || pessoa === lerConfig(guild.id).principal || (await ehDonoDoBot(client, pessoa));
