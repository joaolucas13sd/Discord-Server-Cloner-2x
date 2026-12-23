import { textoDaDescricao } from './descricao';
import { lerPaginasDoTema, temaConectado } from './tema';

/**
 * Os termos oficiais da loja, lidos do tema do site (só leitura): as páginas de regras, termos, reembolso e
 * garantia. É a fonte que a IA usa para responder e para analisar reembolsos e garantias.
 */

/** As páginas do tema que podem ter regras de compra (a de privacidade não interessa aqui). */
const PAGINA_DE_TERMOS = /^pages\/(?!.*(privac|cookie))[^/]*(regra|termo|terms|reembolso|refund|garantia|warranty|troca|devolu|politica|policy)[^/]*\.liquid$/i;
/** Menos que isso é só um aviso com um link para os termos de verdade. */
const MINIMO = 1000;
export const MAX_DOS_TERMOS = 30_000;

export interface TermosLidos {
	texto: string;
	/** Os arquivos do tema de onde vieram. */
	paginas: string[];
}

/** O texto de uma página de termos: cada seção começa com "## ". Sem scripts, índice, menus nem o código do tema. */
export function textoDosTermos(liquid: string): string {
	const emLinha = (t: string) => t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
	const html = liquid
		.replace(/\{%-?\s*comment\b[\s\S]*?endcomment\s*-?%\}/gi, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<(script|style|svg|nav|form|template|iframe)\b[\s\S]*?<\/\1>/gi, '')
		// O índice: um <details> só com links para a própria página
		.replace(/<details\b[\s\S]*?<\/details>/gi, (d) => (/href="#/.test(d) ? '' : d))
		.replace(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/g, '')
		.replace(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/gi, (_, t: string) => `<p>## ${emLinha(t).replace(/^(\d+)\s+/, '$1. ')}</p>`)
		.replace(/<\/dt>\s*<dd\b[^>]*>/gi, ': ')
		.replace(/<li\b[^>]*>/gi, '- ');
	return textoDaDescricao(html.replace(/<\/(dd|summary|blockquote|header|ul|ol|dl)>/gi, '$&<br>'));
}

export interface Secao {
	titulo: string;
	texto: string;
}
/** Os termos separados por seção (o que vem antes do primeiro título fica em "Início"). */
export function secoesDosTermos(texto: string): Secao[] {
	const secoes: Secao[] = [];
	for (const linha of texto.split('\n')) {
		const titulo = /^##\s+(.+)$/.exec(linha)?.[1];
		if (titulo) secoes.push({ titulo: titulo.trim(), texto: '' });
		else {
			if (!secoes.length) secoes.push({ titulo: 'Início', texto: '' });
			secoes[secoes.length - 1].texto += `${linha}\n`;
		}
	}
	return secoes.map((s) => ({ ...s, texto: s.texto.trim() })).filter((s) => s.texto);
}

/** Lê os termos no tema do site. null = o tema não está conectado ou não tem uma página de termos. Lança se a Ereemby não responder. */
export async function lerTermosDoSite(): Promise<TermosLidos | null> {
	if (!temaConectado()) return null;
	const paginas = (await lerPaginasDoTema(PAGINA_DE_TERMOS))
		.map((p) => ({ arquivo: p.arquivo, texto: textoDosTermos(p.conteudo) }))
		.filter((p) => p.texto.length >= MINIMO)
		.sort((a, b) => b.texto.length - a.texto.length);
	if (!paginas.length) return null;
	return { texto: paginas.map((p) => p.texto).join('\n\n').slice(0, MAX_DOS_TERMOS), paginas: paginas.map((p) => p.arquivo) };
}
