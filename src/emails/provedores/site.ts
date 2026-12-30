import { htmlParaTexto } from '../leitor';
import { ErroDoEmail, destinosDe, pedirCru, textoDe, type MensagemLida, type Provedor } from './comum';

/**
 * Caixas que o fornecedor da conta mostra por um link, no site dele, sem senha nem autorização do
 * Google ou da Microsoft. O link é a chave da caixa: fica cifrado e não volta para a tela.
 *
 * Só sites daqui: o bot nunca abre outro endereço que alguém digitar. Site novo precisa de uma ficha
 * nova, porque cada um responde de um jeito. Aqui o bot só lista e lê (abrir por esse caminho não
 * marca a mensagem como lida).
 */

const SITE = 'hdbsoftware.com.br';
export const EXEMPLO_DE_LINK = `https://${SITE}/email/nome-da-conta`;
/** Quantas páginas de 25 mensagens eu olho por leitura. */
const MAX_PAGINAS = 4;

/** O link arrumado, se é de um site que eu sei ler. */
export function lerLinkDoSite(colado: string): { link: string } | { erro: string } {
	const t = colado.trim();
	let u: URL;
	try {
		u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`);
	} catch {
		return { erro: `isso não parece um link: ele é assim: ${EXEMPLO_DE_LINK}` };
	}
	if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password || u.hostname.replace(/^www\./, '') !== SITE) return { erro: `por enquanto só sei ler caixas do site ${SITE}` };
	const conta = /^\/email\/([\w-]{1,80})\/?$/.exec(u.pathname)?.[1];
	return conta ? { link: `https://${SITE}/email/${conta}` } : { erro: `falta o nome da conta no link: ele é assim: ${EXEMPLO_DE_LINK}` };
}

export interface ItemDaLista {
	endereco: string;
	/** null = não achei o link deste e-mail, ou a linha tem mais de um e-mail para o mesmo link. */
	link: string | null;
}

/**
 * Uma lista colada de `e-mail:link`: um por linha, ou vários na mesma linha separados por espaço.
 * O que vier entre o e-mail e o link (a senha, em algumas listas) é ignorado e nunca volta para a tela.
 */
export function lerListaDeLinks(colada: string): { itens: ItemDaLista[]; linksSemEmail: number; sobrou: boolean } {
	const itens: ItemDaLista[] = [];
	let linksSemEmail = 0;
	let sobrou = false;
	/** O e-mail que veio sozinho na linha: o link pode estar na de baixo. */
	let sozinho: string | null = null;
	const soltar = () => {
		if (sozinho) itens.push({ endereco: sozinho, link: null });
		sozinho = null;
	};
	const emails = (t: string) => [...t.matchAll(/[^\s@<>",;|:/]+@[\w.-]+\.[a-z]{2,24}/gi)];
	for (const linha of colada.split(/\r?\n/)) {
		let lido = 0;
		for (const l of linha.matchAll(/(?:https?:\/\/|(?:www\.)?hdbsoftware\.com\.br\/)[^\s,;|]+/gi)) {
			const antes = linha.slice(lido, l.index);
			lido = l.index + l[0].length;
			const achados = emails(antes);
			if (achados.length) {
				soltar();
				const [e] = achados;
				itens.push({ endereco: e[0].toLowerCase(), link: achados.length === 1 ? l[0] : null });
				if (/[\p{L}\d]/u.test(antes.slice(e.index + e[0].length))) sobrou = true;
			} else if (sozinho) {
				itens.push({ endereco: sozinho, link: l[0] });
				sozinho = null;
			} else linksSemEmail++;
		}
		const resto = emails(linha.slice(lido));
		if (!resto.length) continue;
		soltar();
		sozinho = resto[0][0].toLowerCase();
	}
	soltar();
	return { itens, linksSemEmail, sobrou };
}

async function pedir(link: string, rota: string): Promise<Record<string, unknown> | null> {
	const lido = lerLinkDoSite(link);
	if ('erro' in lido) throw new ErroDoEmail('o link desta caixa não vale mais', 'reconectar');
	const r = await pedirCru(lido.link.replace('/email/', '/api/email/') + rota, { headers: { Accept: 'application/json' } });
	if (r.status === 200) return r.corpo;
	// Com a explicação do site: a conta não existe. Sem ela, o site pode só estar sendo atualizado
	if (r.status === 404) {
		if (textoDe(r.corpo.error)) return null;
		throw new ErroDoEmail('o site da caixa não achou a página', 'rede', r.esperar, 404);
	}
	if (r.status === 429) throw new ErroDoEmail('o site da caixa pediu para esperar', 'limite', r.esperar, 429);
	throw new ErroDoEmail(`o site da caixa respondeu com o erro ${r.status}`, r.status >= 500 ? 'rede' : 'outro', r.esperar);
}

interface Resumida {
	id: string;
	de: string;
	em: number;
}

async function pagina(link: string, pular: number): Promise<{ mensagens: Resumida[]; temMais: boolean }> {
	const r = await pedir(link, `/mensagens?skip=${pular}`);
	if (!r) throw new ErroDoEmail('o site não achou esta caixa: confira o link com o fornecedor', 'reconectar');
	if (!Array.isArray(r.mensagens)) throw new ErroDoEmail('o site da caixa mudou o jeito de responder', 'outro');
	const mensagens = r.mensagens.flatMap((x) => {
		const m = (x ?? {}) as Record<string, unknown>;
		const id = textoDe(m.id);
		const em = Date.parse(textoDe(m.receivedAt) ?? '');
		return id && Number.isFinite(em) ? [{ id, de: textoDe(m.fromAddress) ?? '', em }] : [];
	});
	return { mensagens, temMais: r.hasMore === true && r.mensagens.length > 0 };
}

export function lerDoSite(m: Record<string, unknown>): MensagemLida | null {
	const id = textoDe(m.id);
	const recebidaEm = Date.parse(textoDe(m.receivedAt) ?? '');
	const corpo = typeof m.body === 'string' ? m.body.slice(0, 500_000) : null;
	if (!id || !Number.isFinite(recebidaEm) || corpo === null) return null;
	const listados = [m.to, m.cc].flatMap((l) => (Array.isArray(l) ? l : [])).map((x) => textoDe((x as { address?: unknown } | null)?.address)).filter((e): e is string => !!e);
	return {
		id,
		de: textoDe(m.fromAddress) ?? '',
		para: destinosDe([], listados),
		assunto: textoDe(m.subject) ?? '',
		recebidaEm,
		corpos: [m.bodyType === 'text' ? corpo : htmlParaTexto(corpo)].filter((c) => c.trim()),
		autenticacao: null,
	};
}

/** As mensagens mais novas da caixa: serve para conferir o link antes de guardar. */
export const olharSite = async (link: string) => (await pagina(link, 0)).mensagens;

export const site: Provedor = {
	id: 'site',
	nome: 'Link do fornecedor',
	semAplicativo: true,
	semConferencia: true,
	ritmo: 3,
	async listar(link, desde) {
		const achadas: Resumida[] = [];
		for (let p = 0, pular = 0; p < MAX_PAGINAS; p++) {
			const { mensagens, temMais } = await pagina(link, pular);
			achadas.push(...mensagens);
			pular += mensagens.length;
			// Vêm da mais nova para a mais velha
			if (!temMais || mensagens.some((m) => m.em < desde)) break;
		}
		return achadas.filter((m) => m.em >= desde).map(({ id, de }) => ({ id, de }));
	},
	async ler(link, id) {
		const r = await pedir(link, `/leitura?${new URLSearchParams({ id })}`);
		if (!r) return null;
		const m = lerDoSite(r);
		if (!m) throw new ErroDoEmail('o site da caixa não abriu uma mensagem', 'rede');
		return m;
	},
	async renovar() {
		throw new ErroDoEmail('o link não se renova', 'reconectar');
	},
};
