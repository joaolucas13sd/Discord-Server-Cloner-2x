import { AttachmentBuilder, FileBuilder, type InteractionReplyOptions } from 'discord.js';
import { icone } from '../emojis';
import { ruim } from '../util/texto';
import { FLAGS_PAINEL_NOVO, container, painel, texto } from '../util/ui';

/** As listas do Auth em planilha: abrem no Excel em português e no Google Planilhas. */

const MAX_LINHAS = 50_000;
/** Uma célula que começa assim vira fórmula no Excel e no Google Planilhas, e o nome quem escolhe é a pessoa. */
const celula = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
export const dataDaCelula = (em: number | null) => (em === null ? '' : new Date(em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }));

export interface Planilha {
	csv: string;
	linhas: number;
	/** Eram linhas demais para um arquivo. */
	cortou: boolean;
}
/** A primeira linha é a dos títulos. */
export function planilha(titulos: string[], linhas: Iterable<string[]>): Planilha {
	const r = [titulos];
	let cortou = false;
	for (const l of linhas) {
		if (r.length > MAX_LINHAS) {
			cortou = true;
			break;
		}
		r.push(l);
	}
	// O Excel em português separa por ponto e vírgula e só entende os acentos com esta marca no começo
	return { csv: `\uFEFF${r.map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`, linhas: r.length - 1, cortou };
}

/** A resposta com o arquivo, só para quem pediu. */
export function respostaComPlanilha(o: Planilha & { titulo: string; linha: string; arquivo: string }): InteractionReplyOptions {
	const nome = `${o.arquivo}-${new Date().toISOString().slice(0, 10)}.csv`;
	const p = painel(
		container([
			texto(
				[
					`## ${icone('arquivo')} ${o.titulo}`,
					`${o.linha} Abre no Excel e no Google Planilhas.`,
					...(o.cortou ? [ruim(`são linhas demais para um arquivo: vão as primeiras ${MAX_LINHAS.toLocaleString('pt-BR')}`)] : []),
					'-# São dados de clientes: não publique este arquivo.',
				].join('\n'),
			),
			new FileBuilder().setURL(`attachment://${nome}`),
		]),
	);
	return { ...p, files: [new AttachmentBuilder(Buffer.from(o.csv, 'utf8'), { name: nome })], flags: FLAGS_PAINEL_NOVO };
}
