import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ComponentType, MessageFlags, type Message } from 'discord.js';
import { SUFIXO_PARCIAL, naPastaDeDados } from '../armazenamento';
import { trocarIds } from '../backup/dados';
import { gravarAte } from '../util/baixar';
import type { ArquivoGuardado } from './banco';

/**
 * A cópia de uma mensagem que já está no canal: o que o Discord devolve, limpo do que só vale para aquela mensagem, e os
 * arquivos dela em data/permanentes/ (os endereços do Discord vencem, e somem com a mensagem).
 */

type Json = Record<string, unknown>;
export interface Conteudo {
	content: string;
	embeds: Json[];
	components: Json[];
	flags: number;
}

/** O que uma mensagem mostra e que dá para mandar de novo. */
const FLAGS = MessageFlags.IsComponentsV2 | MessageFlags.SuppressEmbeds;
/** O Discord não aceita um arquivo maior que isso num servidor sem impulsos altos. */
const MAX_DO_ARQUIVO = 25 * 1024 * 1024;
/** Tudo o que cabe em data/permanentes/: o disco da hospedagem é pequeno. */
const MAX_DA_PASTA = 150 * 1024 * 1024;

const pasta = (...partes: string[]) => naPastaDeDados('permanentes', ...partes);
export const caminhoDoArquivo = (guardado: string) => pasta(path.basename(guardado));
const ehObjeto = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** O nome de um arquivo que está no Discord (null = é de outro site, e o endereço continua valendo). */
function nomeNoDiscord(link: string): string | null {
	try {
		const url = new URL(link);
		return /^(?:cdn\.discordapp\.com|media\.discordapp\.net)$/.test(url.hostname) && url.pathname.includes('attachments/') ? decodeURIComponent(url.pathname.split('/').at(-1) ?? '') || 'arquivo' : null;
	} catch {
		return null;
	}
}

/** Os componentes sem o que o Discord acrescenta: o número de cada um, o tamanho e o endereço provisório das imagens. */
function limpar(v: unknown): unknown {
	if (Array.isArray(v)) return v.map(limpar);
	if (!ehObjeto(v)) return v;
	const r: Json = {};
	for (const [k, x] of Object.entries(v)) {
		if (x === null || x === undefined || (k === 'id' && typeof x === 'number')) continue;
		r[k] = (k === 'media' || k === 'file') && ehObjeto(x) ? { url: x.url } : limpar(x);
	}
	return r;
}

/** Só as embeds que o bot escreveu: a prévia de um link o Discord faz de novo. */
function limparEmbed(e: Json): Json {
	const r: Json = {};
	for (const k of ['title', 'description', 'url', 'color', 'timestamp', 'fields']) if (e[k] !== null && e[k] !== undefined) r[k] = e[k];
	if (ehObjeto(e.author)) r.author = { name: e.author.name, ...(e.author.url ? { url: e.author.url } : {}), ...(e.author.icon_url ? { icon_url: e.author.icon_url } : {}) };
	if (ehObjeto(e.footer)) r.footer = { text: e.footer.text, ...(e.footer.icon_url ? { icon_url: e.footer.icon_url } : {}) };
	for (const k of ['image', 'thumbnail']) if (ehObjeto(e[k]) && e[k].url) r[k] = { url: e[k].url };
	return r;
}

/** Cada lugar da mensagem que mostra um endereço de imagem ou arquivo. */
function* enderecos(v: unknown): Generator<{ onde: Json; campo: string }> {
	if (Array.isArray(v)) for (const x of v) yield* enderecos(x);
	else if (ehObjeto(v))
		for (const [k, x] of Object.entries(v)) {
			if (['media', 'file', 'image', 'thumbnail'].includes(k) && ehObjeto(x) && typeof x.url === 'string') yield { onde: x, campo: 'url' };
			else if (k === 'icon_url' && typeof x === 'string') yield { onde: v, campo: k };
			else yield* enderecos(x);
		}
}

interface Origem {
	link: string;
	nome: string;
	tipo: string;
	tamanho: number;
}

/** A mensagem pronta para guardar, com a lista do que ela tem de arquivo. null = não há nada nela que eu saiba repetir. */
export function lerConteudo(m: Message): { conteudo: Conteudo; arquivos: Origem[] } | null {
	const conteudo: Conteudo = {
		content: m.content ?? '',
		embeds: (m.embeds ?? []).map((e) => e.toJSON() as unknown as Json).filter((e) => (e.type ?? 'rich') === 'rich').map(limparEmbed),
		components: (m.components ?? []).map((c) => limpar(c.toJSON()) as Json),
		flags: (m.flags?.bitfield ?? 0) & FLAGS,
	};
	const porEndereco = new Map<string, Origem>();
	const nomes = new Set<string>();
	const juntar = (link: string, nome: string, tipo = 'application/octet-stream', tamanho = 0): string => {
		const onde = new URL(link).pathname;
		const ja = porEndereco.get(onde);
		if (ja) return ja.nome;
		const unico = nomes.has(nome) ? `${nomes.size}-${nome}` : nome;
		nomes.add(unico);
		porEndereco.set(onde, { link, nome: unico, tipo, tamanho });
		return unico;
	};
	for (const a of m.attachments?.values() ?? []) juntar(a.url, a.name, a.contentType ?? undefined, a.size);
	for (const { onde, campo } of enderecos([conteudo.embeds, conteudo.components])) {
		const link = onde[campo] as string;
		const nome = nomeNoDiscord(link);
		if (nome) onde[campo] = `attachment://${juntar(link, nome)}`;
	}
	const arquivos = [...porEndereco.values()];
	return conteudo.content || conteudo.embeds.length || conteudo.components.length || arquivos.length ? { conteudo, arquivos } : null;
}

/** Quanto a pasta ocupa agora. */
const ocupado = (): number => (fs.existsSync(pasta()) ? fs.readdirSync(pasta()).reduce((n, f) => n + (fs.statSync(pasta(f), { throwIfNoEntry: false })?.size ?? 0), 0) : 0);

/** Baixa os arquivos da mensagem. O nome no disco é o próprio conteúdo: a mesma imagem em dez mensagens ocupa o lugar de uma. */
export async function guardarArquivos(arquivos: readonly Origem[]): Promise<ArquivoGuardado[]> {
	const r: ArquivoGuardado[] = [];
	for (const a of arquivos) {
		const resta = MAX_DA_PASTA - ocupado();
		const provisorio = pasta(`baixando-${randomBytes(6).toString('hex')}`);
		const falhou = () => r.push({ guardado: null, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho });
		const max = Math.min(MAX_DO_ARQUIVO, resta);
		if (max <= 0) {
			falhou();
			continue;
		}
		const resposta = await fetch(a.link, { signal: AbortSignal.timeout(60_000) });
		// O Discord fora do ar não é o mesmo que o arquivo não existir: a cópia inteira espera a próxima vez
		if (resposta.status >= 500 || resposta.status === 429) throw new Error(`o Discord respondeu ${resposta.status} para um arquivo`);
		if (!resposta.ok) {
			falhou();
			continue;
		}
		let grande = false;
		try {
			const tamanho = await gravarAte(resposta, provisorio, max, () => ((grande = true), new Error('o arquivo é grande demais')));
			const guardado = `${await resumoDe(provisorio)}${path.extname(a.nome).replace(/[^.\w]/g, '').slice(0, 10)}`;
			fs.renameSync(provisorio, pasta(guardado));
			r.push({ guardado, nome: a.nome, tipo: resposta.headers.get('content-type')?.split(';')[0] ?? a.tipo, tamanho });
		} catch (e) {
			fs.rmSync(provisorio, { force: true });
			if (!grande) throw e;
			falhou();
		}
	}
	return r;
}

async function resumoDe(arquivo: string): Promise<string> {
	const h = createHash('sha256');
	for await (const pedaco of fs.createReadStream(arquivo)) h.update(pedaco as Buffer);
	return h.digest('hex');
}

/** Apaga o que nenhuma mensagem usa mais (e o que ficou pela metade numa queda). */
export function limparArquivos(emUso: ReadonlySet<string>): void {
	if (!fs.existsSync(pasta())) return;
	for (const f of fs.readdirSync(pasta())) {
		if (emUso.has(f)) continue;
		// O que acabou de chegar pode ser de uma mensagem que ainda estou guardando
		const idade = Date.now() - (fs.statSync(pasta(f), { throwIfNoEntry: false })?.mtimeMs ?? 0);
		if (idade > 60 * 60_000 || f.endsWith(SUFIXO_PARCIAL)) fs.rmSync(pasta(f), { force: true });
	}
}

// ---------- Mandar de novo ----------

const LINK = /(https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/)(\d{15,25})(?:\/(\d{15,25}))?(?:\/(\d{15,25}))?/g;
/** Os IDs antigos pelos novos: as menções de canais e cargos, e os links para outros canais e mensagens. */
export function comIdsNovos(c: Conteudo, trocas: ReadonlyMap<string, string>): Conteudo {
	const naoMexer = new Set(['custom_id', 'type', 'style']);
	const noTexto = (t: string) => t.replace(LINK, (_todo, inicio: string, ...ids: (string | undefined)[]) => `${inicio}${ids.slice(0, 3).filter((id): id is string => !!id).map((id) => trocas.get(id) ?? id).join('/')}`);
	const andar = (v: unknown, campo = ''): unknown => {
		if (typeof v === 'string') return naoMexer.has(campo) ? v : noTexto(trocarIds(v, trocas));
		if (Array.isArray(v)) return v.map((x) => andar(x, campo));
		return ehObjeto(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, andar(x, k)])) : v;
	};
	return andar(c) as Conteudo;
}

/** A mensagem sem os arquivos que se perderam: uma imagem que falta não pode segurar o resto. */
export function semArquivos(c: Conteudo, nomes: ReadonlySet<string>): Conteudo {
	if (!nomes.size) return c;
	const perdido = (x: unknown) => ehObjeto(x) && typeof x.url === 'string' && nomes.has(x.url.replace('attachment://', '')) && x.url.startsWith('attachment://');
	const andar = (lista: Json[]): Json[] =>
		lista.flatMap((x): Json[] => {
			if (x.type === ComponentType.MediaGallery) {
				const items = (x.items as Json[]).filter((i) => !perdido(i.media));
				return items.length ? [{ ...x, items }] : [];
			}
			if (x.type === ComponentType.File) return perdido(x.file) ? [] : [x];
			// Uma seção precisa do que fica do lado: sem a imagem, sobram os textos dela
			if (x.type === ComponentType.Section && ehObjeto(x.accessory) && perdido(x.accessory.media)) return x.components as Json[];
			return [Array.isArray(x.components) ? { ...x, components: andar(x.components as Json[]) } : x];
		});
	const embeds = c.embeds.map((e) => Object.fromEntries(Object.entries(e).filter(([k, v]) => !((k === 'image' || k === 'thumbnail') && perdido(v)))));
	for (const e of embeds) for (const k of ['author', 'footer']) if (ehObjeto(e[k]) && perdido({ url: e[k].icon_url })) e[k] = { ...e[k], icon_url: undefined };
	return { ...c, embeds, components: andar(c.components) };
}

/** Sem os ícones dos botões e das opções: um ícone que não existe mais faz o Discord recusar a mensagem inteira. */
export function semIcones(c: Conteudo): Conteudo {
	const andar = (v: unknown): unknown => (Array.isArray(v) ? v.map(andar) : ehObjeto(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'emoji').map(([k, x]) => [k, andar(x)])) : v);
	return { ...c, components: andar(c.components) as Json[] };
}

/** O customId de cada botão e menu que responde a quem toca (os de link e os apagados não contam). */
export function interativos(v: unknown): string[] {
	if (Array.isArray(v)) return v.flatMap(interativos);
	if (!ehObjeto(v)) return [];
	const meu = typeof v.custom_id === 'string' && !v.disabled ? [v.custom_id] : [];
	return [...meu, ...interativos(v.components), ...interativos(v.accessory)];
}
