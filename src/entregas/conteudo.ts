import { AttachmentBuilder, FileBuilder } from 'discord.js';
import { separador, texto, type ItemDoContainer } from '../util/ui';

/** O conteúdo entregue num bloco de código quando cabe; senão, num arquivo. */
export function conteudoDaEntrega(conteudos: string[]): { itens: ItemDoContainer[]; files: AttachmentBuilder[] } {
	const blocos = conteudos.map((c, k) => `${conteudos.length > 1 ? `**Unidade ${k + 1}**\n` : ''}\`\`\`\n${c}\n\`\`\``).join('\n');
	if (blocos.length <= 3000 && !conteudos.some((c) => c.includes('```'))) return { itens: [separador(), texto(blocos)], files: [] };
	const arquivo = new AttachmentBuilder(Buffer.from(conteudos.join('\n'), 'utf8'), { name: 'entrega.txt' });
	return { itens: [separador(), texto('Sua entrega está no arquivo abaixo.'), new FileBuilder().setURL('attachment://entrega.txt')], files: [arquivo] };
}
