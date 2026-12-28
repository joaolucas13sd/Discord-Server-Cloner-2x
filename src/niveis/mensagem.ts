import path from 'node:path';
import { AttachmentBuilder, ButtonStyle, MessageFlags, SectionBuilder, ThumbnailBuilder, type MessageCreateOptions } from 'discord.js';
import { icone } from '../emojis';
import { escrito } from '../logs/registrar';
import { botao, container, emCodigo, linha, separador, texto } from '../util/ui';
import { reais } from './clientes';
import { ID_NVDM } from './ids';

/** A DM de quem subiu de nível. */

type Mensagem = { completa: MessageCreateOptions; simples: () => MessageCreateOptions };

/** Um texto que só esta DM tem: é por ele que acho a que já chegou. */
export const marcaDoNivel = (n: number) => `Conquista ${emCodigo(`NC-${String(n).padStart(4, '0')}`, 20)}`;

const EMBLEMA = 'emblema.png';
/** O emblema do nível, na posição dele na lista. Quadrado: o Discord corta a miniatura que não é. */
const emblema = (altura: number) => path.join(__dirname, '..', '..', 'assets', 'clientes', `nivel-${altura + 1}-dm.png`);

export function dmDoNivel(guildId: string, d: { nivel: string; altura: number; total: number; moeda: string; marca: string; teste?: boolean }): Mensagem {
	const montar = (comEmblema: boolean): MessageCreateOptions => {
		const titulo = `## 🏆 PARABÉNS! VOCÊ SUBIU DE NÍVEL!\n-# ${d.marca}\nVocê acaba de desbloquear um novo cargo na **Rei Dos Nitros**!`;
		const numeros = `💎 **Novo cargo:** ${escrito(d.nivel, 60)}\n💰 **Total gasto:** ${reais(d.total, d.moeda)}`;
		return {
			flags: MessageFlags.IsComponentsV2,
			allowedMentions: { parse: [] },
			components: [
				...(d.teste ? [texto(`-# ${icone('teste')} Teste pedido no painel: nenhum nível mudou.`)] : []),
				container([
					comEmblema
						? new SectionBuilder().addTextDisplayComponents(texto(titulo), texto(numeros)).setThumbnailAccessory(new ThumbnailBuilder().setURL(`attachment://${EMBLEMA}`).setDescription(`Emblema do nível ${d.nivel}`.slice(0, 100)))
						: texto(`${titulo}\n\n${numeros}`),
					texto('Continue aproveitando nossos produtos e desbloqueando novas conquistas!'),
					separador(),
					linha(botao(`${ID_NVDM}:${guildId}`, 'VER MEU PERFIL', { emoji: '👤', estilo: ButtonStyle.Secondary })),
				]),
			],
			...(comEmblema && { files: [new AttachmentBuilder(emblema(d.altura), { name: EMBLEMA })] }),
		};
	};
	return { completa: montar(true), simples: () => montar(false) };
}
