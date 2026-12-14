import fs from 'node:fs';
import type { Client } from 'discord.js';
import { naPastaDeDados } from '../armazenamento';
import { decodificarEntidades, textoDaDescricao } from '../loja/descricao';
import { buscarCatalogo, buscarLoja, buscarPostsDoBlog, disponivel, formatarPreco, lojaConfigurada, type Catalogo, type Loja } from '../loja/ereemby';

/**
 * A base de conhecimento da IA: o que está no site da loja. Os produtos (nome, preço, se tem,
 * descrição curta e link), as categorias, os posts do blog e as páginas públicas do site
 * (perguntas frequentes, termos, garantia, entrega, contato...). Tudo vira um texto só, guardado
 * em data/ia-base.json e atualizado a cada 6 horas (ou quando a equipe pede).
 *
 * Só leitura: a API da loja (a mesma chave dos Produtos) e as páginas públicas do site, como um
 * visitante. Nunca o estoque (as contas e códigos entregues), pedidos ou clientes.
 */

const VALIDADE = 6 * 60 * 60_000;
const OLHAR_A_CADA = 30 * 60_000;
/** O texto inteiro (cerca de 35 mil tokens): o resto fica de fora. */
export const MAX_BASE = 140_000;
const MAX_PRODUTOS = 80_000;
const MAX_BLOG = 15_000;
const MAX_PAGINAS = 10;
const MAX_POR_PAGINA = 7_000;
const MAX_TEXTO_DAS_PAGINAS = 40_000;
const MAX_HTML = 2 * 1024 * 1024;
const TEMPO_LIMITE = 15_000;
const AGENTE = 'BotDeAtendimento/1.0 (assistente da loja no Discord)';

/** As páginas que costumam ter o que o cliente pergunta. */
const PAGINAS_UTEIS =
	/(faq|duvida|pergunta|ajuda|help|suporte|support|termo|terms|politica|policy|privacidade|privacy|reembolso|refund|garantia|warranty|troca|devolu|entrega|deliver|envio|como-comprar|how-to|tutorial|sobre|about|contato|contact|regra|rules|pagamento|payment)/i;

export interface FonteDaBase {
	tipo: 'loja' | 'produtos' | 'blog' | 'pagina';
	titulo: string;
	url: string | null;
	caracteres: number;
}

export interface BaseDoSite {
	atualizadoEm: number;
	texto: string;
	fontes: FonteDaBase[];
	/** O que não deu para ler (aparece no painel). */
	avisos: string[];
	produtos: number;
	posts: number;
	paginas: number;
}

const arquivo = () => naPastaDeDados('ia-base.json');
let base: BaseDoSite | null | undefined;
let atualizando: Promise<BaseDoSite> | undefined;

/** A base guardada (null se ainda não foi montada). */
export function baseDoSite(): BaseDoSite | null {
	if (base === undefined) {
		try {
			const b = JSON.parse(fs.readFileSync(arquivo(), 'utf8')) as BaseDoSite;
			base = typeof b?.texto === 'string' && typeof b.atualizadoEm === 'number' ? b : null;
		} catch {
			base = null;
		}
	}
	return base;
}

function guardar(b: BaseDoSite) {
	base = b;
	const destino = arquivo();
	fs.mkdirSync(naPastaDeDados(), { recursive: true });
	fs.writeFileSync(`${destino}.tmp`, JSON.stringify(b));
	fs.renameSync(`${destino}.tmp`, destino);
}

/** Monta a base de novo (só uma vez ao mesmo tempo). */
export function atualizarBase(): Promise<BaseDoSite> {
	atualizando ??= montarBase()
		.then((b) => {
			guardar(b);
			return b;
		})
		.finally(() => {
			atualizando = undefined;
		});
	return atualizando;
}

export const baseAtualizando = () => atualizando !== undefined;

// ---------- Montagem ----------

const FUSO = 'America/Sao_Paulo';
const quando = (ms: number) => new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms));

async function montarBase(): Promise<BaseDoSite> {
	const partes: string[] = [];
	const fontes: FonteDaBase[] = [];
	const avisos: string[] = [];
	let produtos = 0;
	let posts = 0;
	let paginas = 0;
	let loja: Loja | null = null;

	if (lojaConfigurada()) {
		try {
			loja = await buscarLoja();
			const t = [`# A loja`, `Nome: ${loja.name}`, `Site: ${loja.url}`, `Moeda: ${loja.currency}`].join('\n');
			partes.push(t);
			fontes.push({ tipo: 'loja', titulo: loja.name, url: loja.url, caracteres: t.length });
		} catch (e) {
			avisos.push(`loja: ${mensagemDe(e)}`);
		}
		try {
			const cat = await buscarCatalogo();
			const s = secaoDosProdutos(cat);
			produtos = s.produtos;
			if (s.texto) {
				partes.push(s.texto);
				fontes.push({ tipo: 'produtos', titulo: `${s.produtos} produtos`, url: loja?.url ?? null, caracteres: s.texto.length });
			}
		} catch (e) {
			avisos.push(`produtos: ${mensagemDe(e)}`);
		}
		try {
			const lista = await buscarPostsDoBlog();
			const s = secaoDoBlog(lista);
			posts = s.posts;
			if (s.texto) {
				partes.push(s.texto);
				fontes.push({ tipo: 'blog', titulo: `${s.posts} posts do blog`, url: null, caracteres: s.texto.length });
			}
		} catch (e) {
			// O blog é opcional (a chave pode não ter a permissão blog:read)
			avisos.push(`blog: ${mensagemDe(e)}`);
		}
	} else avisos.push('a loja não está conectada (só uso o que a equipe ensinou)');

	const site = loja?.url ? linkDoSite(loja.url) : null;
	if (site) {
		try {
			const lidas = await lerSite(site);
			for (const p of lidas.paginas) fontes.push({ tipo: 'pagina', titulo: p.titulo, url: p.url, caracteres: p.texto.length });
			paginas = lidas.paginas.length;
			if (lidas.paginas.length) partes.push(['# Páginas do site', ...lidas.paginas.map((p) => `## ${p.titulo} (${p.url})\n${p.texto}`)].join('\n\n'));
			avisos.push(...lidas.avisos);
		} catch (e) {
			avisos.push(`site: ${mensagemDe(e)}`);
		}
	}

	const agora = Date.now();
	let texto = partes.length ? `Informações do site da loja (lidas em ${quando(agora)}).\n\n${partes.join('\n\n')}` : '';
	if (texto.length > MAX_BASE) texto = `${texto.slice(0, MAX_BASE)}\n(… o resto não coube)`;
	return { atualizadoEm: agora, texto, fontes, avisos, produtos, posts, paginas };
}

const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

function linkDoSite(url: string): URL | null {
	try {
		const u = new URL(url);
		return u.protocol === 'https:' || u.protocol === 'http:' ? new URL(u.origin) : null;
	} catch {
		return null;
	}
}

const cortar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/** Os produtos ativos por categoria, com preço, se tem, link e o começo da descrição. */
export function secaoDosProdutos(cat: Catalogo, max = MAX_PRODUTOS): { texto: string; produtos: number } {
	const ativos = cat.produtos.filter((p) => p.active);
	if (!ativos.length) return { texto: '', produtos: 0 };
	const nomeDaCategoria = (id: string | null) => (id ? (cat.categorias.get(id) ?? 'Outros') : 'Outros');
	const ordenados = [...ativos].sort((a, b) => nomeDaCategoria(a.category_id).localeCompare(nomeDaCategoria(b.category_id), 'pt-BR') || a.name.localeCompare(b.name, 'pt-BR'));
	const montar = (tamanhoDaDescricao: number) => {
		const linhas: string[] = ['# Produtos (preços e disponibilidade de agora)'];
		let categoria: string | null = null;
		for (const p of ordenados) {
			const c = nomeDaCategoria(p.category_id);
			if (c !== categoria) {
				linhas.push(`## ${c}`);
				categoria = c;
			}
			const variantes = (cat.porProduto.get(p.id) ?? []).filter((v) => v.active);
			const tem = p.has_variants && variantes.length ? variantes.some(disponivel) : disponivel(p);
			const precos = p.has_variants && variantes.length ? variantes.map((v) => v.unit_amount) : [p.unit_amount];
			const menor = Math.min(...precos);
			const maior = Math.max(...precos);
			const preco = menor === maior ? formatarPreco(menor, p.currency) : `${formatarPreco(menor, p.currency)} a ${formatarPreco(maior, p.currency)}`;
			linhas.push(`- ${p.name} — ${preco} — ${tem ? 'disponível' : 'esgotado'} — ${p.url}`);
			if (p.has_variants && variantes.length > 1) {
				const lista = variantes.slice(0, 12).map((v) => `${v.name} (${formatarPreco(v.unit_amount, v.currency)}${disponivel(v) ? '' : ', esgotada'})`);
				linhas.push(`  Opções: ${lista.join('; ')}${variantes.length > 12 ? `; e mais ${variantes.length - 12}` : ''}`);
			}
			const descricao = (p.resumo?.texto ?? '').replace(/\s+/g, ' ').trim();
			if (tamanhoDaDescricao && descricao) linhas.push(`  ${cortar(descricao, tamanhoDaDescricao)}`);
		}
		return linhas.join('\n');
	};
	for (const tamanho of [500, 250, 100, 0]) {
		const t = montar(tamanho);
		if (t.length <= max) return { texto: t, produtos: ativos.length };
	}
	const t = montar(0);
	const corte = t.lastIndexOf('\n', max - 60);
	const cabem = t.slice(0, corte).split('\n').filter((l) => l.startsWith('- ')).length;
	return { texto: `${t.slice(0, corte)}\n(e mais ${ativos.length - cabem} produtos no site)`, produtos: ativos.length };
}

export function secaoDoBlog(lista: { titulo: string; resumo: string | null; texto: string }[], max = MAX_BLOG): { texto: string; posts: number } {
	if (!lista.length) return { texto: '', posts: 0 };
	const partes: string[] = ['# Blog da loja'];
	let tamanho = partes[0].length;
	let posts = 0;
	for (const p of lista) {
		const corpo = cortar((p.texto || p.resumo || '').trim(), 2500);
		const bloco = `## ${p.titulo}\n${corpo}`;
		if (tamanho + bloco.length > max) break;
		partes.push(bloco);
		tamanho += bloco.length + 2;
		posts++;
	}
	return { texto: posts ? partes.join('\n\n') : '', posts };
}

// ---------- Páginas do site ----------

interface PaginaLida {
	titulo: string;
	url: string;
	texto: string;
}

/** Lê a página inicial e as páginas úteis ligadas a ela (só do mesmo site), respeitando o robots.txt. */
export async function lerSite(inicio: URL, baixar: (url: URL) => Promise<string | null> = baixarPagina): Promise<{ paginas: PaginaLida[]; avisos: string[] }> {
	const avisos: string[] = [];
	const proibidos = await caminhosProibidos(inicio, baixar).catch(() => [] as string[]);
	const permitido = (u: URL) => !proibidos.some((p) => u.pathname.startsWith(p));
	const vistas = new Set<string>();
	const paginas: PaginaLida[] = [];
	const linhasVistas = new Set<string>();
	let total = 0;

	const ler = async (u: URL): Promise<string | null> => {
		const chave = u.origin + u.pathname.replace(/\/+$/, '');
		if (vistas.has(chave) || !permitido(u)) return null;
		vistas.add(chave);
		try {
			return await baixar(u);
		} catch (e) {
			avisos.push(`${u.pathname || '/'}: ${mensagemDe(e)}`);
			return null;
		}
	};
	const guardarPagina = (u: URL, html: string) => {
		const titulo = tituloDaPagina(html) || u.pathname;
		// As linhas repetidas em todas as páginas (menu, rodapé) entram uma vez só
		const linhas = textoDaPagina(html)
			.split('\n')
			.filter((l) => {
				if (linhasVistas.has(l)) return false;
				linhasVistas.add(l);
				return true;
			});
		const texto = cortar(linhas.join('\n'), MAX_POR_PAGINA);
		if (texto.length < 40 || total >= MAX_TEXTO_DAS_PAGINAS) return;
		const cabe = cortar(texto, MAX_TEXTO_DAS_PAGINAS - total);
		total += cabe.length;
		paginas.push({ titulo: cortar(titulo, 120), url: u.href, texto: cabe });
	};

	const home = await ler(inicio);
	if (home === null) {
		if (!avisos.length) avisos.push('não consegui ler a página inicial do site');
		return { paginas, avisos };
	}
	guardarPagina(inicio, home);
	const links = linksUteis(home, inicio).filter(permitido).slice(0, MAX_PAGINAS - 1);
	for (const u of links) {
		const html = await ler(u);
		if (html) guardarPagina(u, html);
		if (total >= MAX_TEXTO_DAS_PAGINAS) break;
	}
	return { paginas, avisos };
}

/** Baixa uma página HTML (até 2 MB). Bloqueios (Cloudflare, login) contam como erro, sem tentar contornar. */
async function baixarPagina(url: URL): Promise<string | null> {
	const r = await fetch(url, { headers: { 'User-Agent': AGENTE, Accept: 'text/html,text/plain' }, redirect: 'follow', signal: AbortSignal.timeout(TEMPO_LIMITE) });
	if (r.status === 403 || r.status === 503) throw new Error('o site bloqueou a leitura automática');
	if (!r.ok) throw new Error(`erro ${r.status}`);
	// Um redirecionamento para outro site não vale
	if (new URL(r.url || url.href).hostname !== url.hostname) return null;
	const tipo = r.headers.get('content-type') ?? '';
	if (!/text\/(html|plain)/i.test(tipo)) return null;
	const dados = await r.arrayBuffer();
	return Buffer.from(dados.byteLength > MAX_HTML ? dados.slice(0, MAX_HTML) : dados).toString('utf8');
}

/** Os caminhos que o robots.txt proíbe para todos os robôs. */
async function caminhosProibidos(site: URL, baixar: (url: URL) => Promise<string | null>): Promise<string[]> {
	const txt = await baixar(new URL('/robots.txt', site));
	if (!txt) return [];
	const proibidos: string[] = [];
	let valeParaTodos = false;
	for (const bruta of txt.split(/\r?\n/)) {
		const linha = bruta.replace(/#.*/, '').trim();
		const m = /^([\w-]+)\s*:\s*(.*)$/.exec(linha);
		if (!m) continue;
		const [, campo, valor] = m;
		if (/^user-agent$/i.test(campo)) valeParaTodos = valor.trim() === '*';
		else if (valeParaTodos && /^disallow$/i.test(campo) && valor.trim()) proibidos.push(valor.trim());
	}
	return proibidos;
}

export function tituloDaPagina(html: string): string {
	const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) ?? /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
	return m ? decodificarEntidades(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() : '';
}

/** O texto que um visitante lê (sem scripts, estilos, menus e cabeçalho). */
export function textoDaPagina(html: string): string {
	const limpo = html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<(script|style|noscript|svg|template|iframe|head|nav|header|form|button|select)\b[\s\S]*?<\/\1>/gi, '')
		.replace(/<\/(summary|dt|button|label|span)>/gi, '$&\n');
	return textoDaDescricao(limpo)
		.split('\n')
		.map((l) => l.trim())
		.filter((l) => l.length > 1)
		.join('\n');
}

/** Links do mesmo site para as páginas que costumam ter perguntas frequentes, termos, garantia... */
export function linksUteis(html: string, base: URL): URL[] {
	const achados = new Map<string, URL>();
	for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
		let u: URL;
		try {
			u = new URL(decodificarEntidades(m[1]), base);
		} catch {
			continue;
		}
		if (u.hostname !== base.hostname || !/^https?:$/.test(u.protocol)) continue;
		const rotulo = m[2].replace(/<[^>]+>/g, ' ');
		if (!PAGINAS_UTEIS.test(u.pathname) && !PAGINAS_UTEIS.test(rotulo)) continue;
		if (/\.(png|jpe?g|gif|webp|svg|pdf|zip|mp4|css|js)$/i.test(u.pathname)) continue;
		// Páginas de produto e carrinho não interessam aqui (os produtos vêm da API)
		if (/\/(p|produto|product|products|cart|carrinho|checkout|login|conta|account)(\/|$)/i.test(u.pathname)) continue;
		u.hash = '';
		u.search = '';
		achados.set(u.href, u);
	}
	return [...achados.values()];
}

// ---------- Relógio ----------

let relogio: NodeJS.Timeout | undefined;

/** Atualiza a base a cada 6 horas, enquanto algum servidor usa a IA. */
export function iniciarBase(_client: Client<true>, usada: () => boolean) {
	pararBase();
	const olhar = () => {
		const b = baseDoSite();
		if (!usada() || (b && Date.now() - b.atualizadoEm < VALIDADE)) return;
		atualizarBase().catch((e) => console.warn('⚠️ Não consegui atualizar a base da IA:', mensagemDe(e)));
	};
	relogio = setInterval(olhar, OLHAR_A_CADA);
	setTimeout(olhar, 60_000).unref();
}

export function pararBase() {
	if (relogio) clearInterval(relogio);
	relogio = undefined;
}

/** Só para os testes. */
export function _esquecerBase() {
	base = undefined;
	atualizando = undefined;
}
