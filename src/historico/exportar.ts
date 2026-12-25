import { AttachmentBuilder, FileBuilder, MessageFlags, type GuildTextBasedChannel } from 'discord.js';
import { icone } from '../emojis';
import { acharEvento } from '../logs/dados';
import { mandar } from '../util/discord';
import { escreverData } from '../util/tempo';
import { plural } from '../util/texto';
import { container, texto } from '../util/ui';
import { lerHistorico, type FiltroDoHistorico, type Guardado } from './arquivo';

/** O histórico guardado, num arquivo de texto que dá para ler. */

/** O Discord aceita arquivos de até 10 MB: isto fica bem abaixo. */
const MAX_REGISTROS = 5000;
const MAX_BYTES = 7 * 1024 * 1024;

/** "Tickets › Ticket fechado" */
export function nomeDoRegistro(evento: string): string {
	const a = acharEvento(evento);
	return a ? `${a.modulo.nome} › ${a.evento.nome}` : evento === 'importado.mensagem' ? 'Mensagem antiga do canal' : evento;
}

/** Um texto do Discord, sem negrito nem marcas, com as datas por extenso. */
export const semMarcacao = (t: string) => t.replace(/^#{1,3} |^-# /gm, '').replace(/\*\*/g, '').replace(/\\([*_`~|<>[\]()#.!-])/g, '$1').replace(/<t:(\d+)(?::\w)?>/g, (_, s: string) => escreverData(Number(s) * 1000, 'dataEHora'));

const linhas = (g: Guardado) => `[${escreverData(g.em, 'dataEHora')}] ${nomeDoRegistro(g.evento)}${g.canal || g.canalId ? ` · #${g.canal ?? '?'} (${g.canalId})` : ''}${g.arquivo ? ` · arquivo: ${g.arquivo}` : ''}\n${semMarcacao(g.texto).split('\n').map((l) => `    ${l}`).join('\n')}\n`;

/** Os registros (do mais novo para o mais antigo) que cabem num arquivo, na ordem em que aconteceram. */
export function emArquivo(registros: readonly Guardado[]): { arquivo: Buffer; quantos: number } | null {
	const partes: string[] = [];
	let bytes = 0;
	for (const g of registros) {
		const t = linhas(g);
		bytes += Buffer.byteLength(t) + 1;
		if (bytes > MAX_BYTES) break;
		partes.push(t);
	}
	return partes.length ? { arquivo: Buffer.from(partes.reverse().join('\n'), 'utf8'), quantos: partes.length } : null;
}
export const exportarHistorico = (guildIds: readonly string[], filtro: FiltroDoHistorico = {}) => emArquivo(lerHistorico(guildIds, { limite: MAX_REGISTROS, ...filtro }));

/**
 * Num canal de registros recriado: conto o que aconteceu e ponho junto o que estava guardado dele. As mensagens
 * antigas o Discord não devolve, e não finjo que voltaram.
 */
export async function avisarHistoricoNoCanal(canal: GuildTextBasedChannel, guildIds: readonly string[], canalIds: readonly string[]): Promise<number> {
	const h = exportarHistorico([...new Set(guildIds)], { canais: canalIds });
	if (!h) return 0;
	const nome = 'historico-do-canal.txt';
	await mandar(canal, {
		components: [
			container(
				[
					texto(
						`### ${icone('historico')} Este canal foi recriado\nO canal antigo foi apagado, e o Discord não devolve as mensagens dele. O que eu tinha guardado está no arquivo: **${plural(h.quantos, 'registro', 'registros')}**.\n-# O histórico completo continua guardado no bot: \`/backup historico\`.`,
					),
					new FileBuilder().setURL(`attachment://${nome}`),
				],
				0x5865f2,
			),
		],
		files: [new AttachmentBuilder(h.arquivo, { name: nome })],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	});
	return h.quantos;
}
