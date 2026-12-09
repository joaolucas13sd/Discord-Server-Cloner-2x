import fs from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { SUFIXO_PARCIAL, novoVideo } from '../armazenamento';
import type { VideoDoYoutube } from '../tipos';
import { ErroDeUsuario } from '../util/validacao';

const MB = 1024 * 1024;

/** O maior limite de envio do Discord (servidores com nível 3 de impulso). */
export const LIMITE_VIDEO_MAXIMO = 100 * MB;
/** Usado quando o Discord não informa o limite do servidor. */
const LIMITE_VIDEO_PADRAO = 10 * MB;

/** "12,3 MB" */
export const formatarTamanho = (bytes: number) =>
	`${(bytes / MB).toLocaleString('pt-BR', { maximumFractionDigits: bytes < 10 * MB ? 1 : 0 })} MB`;

/**
 * Até quantos bytes o vídeo pode ter: o limite de envio do servidor, que o Discord informa em cada
 * interação (ele cresce com o nível de impulso do servidor).
 */
export function limiteDeVideo(i: { attachmentSizeLimit?: number | null }): number {
	const doDiscord = i.attachmentSizeLimit && i.attachmentSizeLimit > 0 ? i.attachmentSizeLimit : LIMITE_VIDEO_PADRAO;
	return Math.min(doDiscord, LIMITE_VIDEO_MAXIMO);
}

const TIPOS_VIDEO: Record<string, string> = {
	'video/mp4': 'mp4',
	'video/x-m4v': 'mp4',
	'video/quicktime': 'mov',
	'video/webm': 'webm',
};
const EXTENSOES_VIDEO: Record<string, string> = { mp4: 'mp4', m4v: 'mp4', mov: 'mov', webm: 'webm' };
export const TIPO_DA_EXTENSAO: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

/** A extensão do vídeo (mp4, mov ou webm) pelo tipo do arquivo ou, se o tipo for genérico, pelo nome. */
export function tipoDeVideo(contentType: string | null | undefined, nome: string | null | undefined): string | null {
	const tipo = (contentType ?? '').split(';')[0].trim().toLowerCase();
	if (TIPOS_VIDEO[tipo]) return TIPOS_VIDEO[tipo];
	// Um tipo conhecido que não é vídeo (uma página, uma imagem...) não serve
	if (tipo && tipo !== 'application/octet-stream' && tipo !== 'binary/octet-stream') return null;
	const extensao = /\.([a-z0-9]{2,5})$/i.exec(nome ?? '')?.[1]?.toLowerCase();
	return (extensao && EXTENSOES_VIDEO[extensao]) || null;
}

// ---------- YouTube ----------

const HOSTS_YOUTUBE = ['youtube.com', 'youtube-nocookie.com', 'youtu.be'];
const hostSemPrefixo = (url: URL) => url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');

export const ehLinkDoYoutube = (url: URL) => HOSTS_YOUTUBE.includes(hostSemPrefixo(url));

/** "90", "90s", "1m30s", "1h2m3s" em segundos. */
function lerInicio(t: string | null): number {
	const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i.exec(t ?? '');
	if (!m) return 0;
	return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** Lê links de vídeo do YouTube: watch?v=, youtu.be, shorts, live e embed. */
export function lerYoutube(url: URL): { id: string; link: string } | null {
	if (!ehLinkDoYoutube(url)) return null;
	let id: string | null = null;
	if (hostSemPrefixo(url) === 'youtu.be') id = url.pathname.split('/')[1] ?? null;
	else if (url.pathname === '/watch') id = url.searchParams.get('v');
	else id = /^\/(?:shorts|live|embed|v)\/([^/]+)/.exec(url.pathname)?.[1] ?? null;
	if (!id || !/^[\w-]{11}$/.test(id)) return null;
	const inicio = lerInicio(url.searchParams.get('t') ?? url.searchParams.get('start'));
	return { id, link: `https://www.youtube.com/watch?v=${id}${inicio ? `&t=${inicio}s` : ''}` };
}

/**
 * Busca o título e a melhor capa do vídeo. Se o YouTube não responder, segue sem o título e com a
 * capa que todo vídeo tem; só recusa quando o YouTube diz que o vídeo não existe.
 */
export async function dadosDoYoutube(video: { id: string; link: string }): Promise<VideoDoYoutube> {
	const capaGrande = `https://i.ytimg.com/vi/${video.id}/maxresdefault.jpg`;
	const capaComum = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
	const pagina = `https://www.youtube.com/watch?v=${video.id}`;
	const [oembed, capa] = await Promise.allSettled([
		fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(pagina)}`, { signal: AbortSignal.timeout(8000) }),
		fetch(capaGrande, { method: 'HEAD', signal: AbortSignal.timeout(8000) }),
	]);

	let titulo: string | undefined;
	if (oembed.status === 'fulfilled') {
		const res = oembed.value;
		if (res.status === 400 || res.status === 404) {
			await res.body?.cancel();
			throw new ErroDeUsuario('não achei esse vídeo no YouTube; confira o link');
		}
		if (res.ok) {
			const dados = (await res.json().catch(() => null)) as { title?: unknown } | null;
			if (typeof dados?.title === 'string' && dados.title.trim()) titulo = dados.title.trim().slice(0, 200);
		} else await res.body?.cancel();
	}
	const temCapaGrande = capa.status === 'fulfilled' && capa.value.ok;
	return { ...video, ...(titulo ? { titulo } : {}), capa: temCapaGrande ? capaGrande : capaComum };
}

// ---------- Baixar e guardar ----------

/**
 * Baixa o vídeo direto para data/videos, aos poucos (sem carregar tudo na memória), e devolve o nome
 * do arquivo guardado. Para no meio se passar do limite.
 */
export async function baixarVideo(url: string, limite: number): Promise<{ arquivo: string; tamanho: number }> {
	const res = await fetch(url, { signal: AbortSignal.timeout(5 * 60_000) });
	if (!res.ok || !res.body) {
		await res.body?.cancel();
		throw new ErroDeUsuario(`o endereço do vídeo respondeu com erro ${res.status}`);
	}
	const extensao = tipoDeVideo(res.headers.get('content-type'), new URL(res.url || url).pathname);
	const declarado = Number(res.headers.get('content-length') ?? 0);
	if (!extensao || declarado > limite) {
		await res.body.cancel();
		throw new ErroDeUsuario(
			!extensao
				? 'o link não é de um vídeo MP4, MOV ou WEBM (use um link direto para o arquivo ou um link do YouTube)'
				: `o vídeo tem ${formatarTamanho(declarado)} e o limite de envio deste servidor é ${formatarTamanho(limite)}`,
		);
	}

	const { nome, caminho } = novoVideo(extensao);
	const parcial = `${caminho}${SUFIXO_PARCIAL}`;
	let tamanho = 0;
	try {
		await pipeline(
			Readable.fromWeb(res.body as WebReadableStream<Uint8Array>),
			new Transform({
				transform(pedaco: Buffer, _codificacao, pronto) {
					tamanho += pedaco.length;
					if (tamanho > limite) pronto(new ErroDeUsuario(`o vídeo passa do limite de envio deste servidor (${formatarTamanho(limite)})`));
					else pronto(null, pedaco);
				},
			}),
			fs.createWriteStream(parcial),
		);
		if (tamanho === 0) throw new ErroDeUsuario('o vídeo veio vazio');
		fs.renameSync(parcial, caminho);
	} catch (e) {
		fs.rmSync(parcial, { force: true });
		throw e;
	}
	return { arquivo: nome, tamanho };
}
