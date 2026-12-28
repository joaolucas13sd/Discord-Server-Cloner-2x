import { AttachmentBuilder, type Guild, type NewsChannel, type TextChannel } from 'discord.js';
import { lerAte } from '../util/baixar';
import { permissoesFaltando } from '../util/canais';
import { naFilaDeImagens } from '../util/fila-de-imagens';
import { lerPngReduzido } from '../util/png';
import { Tela, elipse, type Cor, type Pixels } from '../util/tela';
import { explicarErro } from '../util/validacao';
import type { Conta, Imagem } from './compras';
import type { ConfigRobux } from './dados';
import { comLimite, imagemOficial } from './roblox';

/**
 * A skin do cliente na mensagem: o personagem inteiro, ou só o rosto quando ele não carrega. Primeiro a imagem que o site
 * mandou, depois a de hoje na API do Roblox. Sem nenhuma, a mensagem sai assim mesmo.
 */

const MAX_BYTES = 4 * 1024 * 1024;

export interface Skin {
	tipo: Imagem;
	/** De onde veio: o endereço na CDN do Roblox. */
	url: string;
	nome: string;
	bytes: Buffer;
}
type Fonte = Pick<Conta, 'userId' | 'avatar' | 'rosto'>;

/** O formato, pelo começo do arquivo: o tipo que o servidor diz pode estar errado. */
function formatoDe(b: Buffer): 'png' | 'jpg' | 'webp' | null {
	if (b.length < 64) return null;
	if (b.readUInt32BE(0) === 0x89504e47) return 'png';
	if (b.readUInt16BE(0) === 0xffd8) return 'jpg';
	return b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
}

async function baixar(url: string, limite: AbortSignal): Promise<Buffer | null> {
	try {
		const r = await fetch(url, { redirect: 'error', signal: comLimite(limite) });
		const bytes = r.ok ? await lerAte(r, MAX_BYTES) : null;
		return bytes && formatoDe(bytes) ? bytes : null;
	} catch {
		return null;
	}
}

// ---------- O desenho ----------

const TAMANHOS: Record<ConfigRobux['skin'], [number, number]> = { lado: [420, 420], grande: [960, 440] };
const VERDE: Cor = [87, 242, 135];

/** A parte da imagem que não é transparente. */
function semBordas({ width, height, data }: Pixels): [number, number, number, number] {
	let [x0, y0, x1, y1] = [width, height, -1, -1];
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			if (data[(y * width + x) * 4 + 3] < 16) continue;
			x0 = Math.min(x0, x);
			x1 = Math.max(x1, x);
			y0 = Math.min(y0, y);
			y1 = y;
		}
	return x1 < 0 ? [0, 0, width, height] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

/** O personagem num fundo escuro, com uma luz verde atrás. null = não é um PNG que dá para ler. */
async function desenhar(bytes: Buffer, tipo: Imagem, formato: ConfigRobux['skin']): Promise<Buffer | null> {
	const [w, h] = TAMANHOS[formato];
	const img = await lerPngReduzido(bytes, 420, 420);
	if (!img) return null;
	const recorte = semBordas(img);
	const t = new Tela(w, h, [16, 18, 22]);
	t.retangulo(0, 0, w, h, { linear: [0, 0, 0, h], paradas: [[0, [30, 34, 41]], [1, [13, 15, 18]]] });
	t.retangulo(0, 0, w, h, { radial: [w / 2, h * 0.5, w * 0.62, h * 0.62], paradas: [[0, VERDE, 0.34], [0.55, VERDE, 0.1], [1, VERDE, 0]] });
	const por = (altura: number, base: number, largura = w) => {
		const s = Math.min(altura / recorte[3], largura / recorte[2]);
		t.imagem(img, (w - recorte[2] * s) / 2, base - recorte[3] * s, recorte[2] * s, recorte[3] * s, { recorte });
	};
	if (tipo === 'rosto') por(h * 0.96, h);
	else {
		t.preencher([elipse(w / 2, h * 0.945, h * 0.3, h * 0.03)], { radial: [w / 2, h * 0.945, h * 0.3, h * 0.03], paradas: [[0, [0, 0, 0], 0.6], [1, [0, 0, 0], 0]] });
		por(h * 0.91, h * 0.955, w * 0.94);
	}
	return t.jpeg(90);
}

// ---------- A escolha ----------

/** A imagem vai anexada, porque o endereço no Roblox vence. Sem permissão para anexar, vai o endereço. */
export function comoAnexo(guild: Guild, canal: TextChannel | NewsChannel, skin: Skin | null): { url: string | null; files: AttachmentBuilder[] } {
	if (!skin || permissoesFaltando(guild, canal, ['AttachFiles']).length) return { url: skin?.url ?? null, files: [] };
	return { url: `attachment://${skin.nome}`, files: [new AttachmentBuilder(skin.bytes, { name: skin.nome })] };
}

/** As imagens que o site mandou têm o tipo no endereço: um rosto no lugar do personagem inteiro vale como rosto. */
const ehRosto = (url: string | null) => !!url && /headshot|avatarbust/i.test(url);

/** A melhor imagem que carregar dentro do limite. */
export async function skinDa(conta: Fonte, formato: ConfigRobux['skin'], limite: AbortSignal): Promise<Skin | null> {
	const { userId } = conta;
	const doSite = ehRosto(conta.avatar) ? { avatar: null, rosto: conta.rosto ?? conta.avatar } : conta;
	for (const tipo of ['avatar', 'rosto'] as const) {
		for (const achar of [async () => doSite[tipo], async () => userId && imagemOficial(userId, tipo, limite)]) {
			const url = await achar();
			const bytes = url ? await baixar(url, limite) : null;
			if (!url || !bytes) continue;
			const pronta = await naFilaDeImagens(`robux:${formato}:${url}`, () => desenhar(bytes, tipo, formato), (e) => console.warn('Compras de Robux: não desenhei a skin, e mando a imagem como veio:', explicarErro(e)));
			return { tipo, url, nome: pronta ? 'skin.jpg' : `skin.${formatoDe(bytes)}`, bytes: pronta ?? bytes };
		}
	}
	return null;
}

const PRAZO_DA_FOTO = 5_000;
let semFotoAte = 0;
/** O rosto para o cartão do pedido, como veio. Com o Roblox parado, os cartões seguintes nem esperam por ele. */
export async function fotoDa({ userId, avatar, rosto }: Fonte): Promise<Skin | null> {
	if (Date.now() < semFotoAte) return null;
	const limite = AbortSignal.timeout(PRAZO_DA_FOTO);
	for (const [tipo, achar] of [['rosto', async () => rosto], ['avatar', async () => avatar], ['rosto', async () => userId && imagemOficial(userId, 'rosto', limite)]] as const) {
		const url = await achar();
		const bytes = url ? await baixar(url, limite) : null;
		if (url && bytes) return { tipo, url, nome: `skin.${formatoDe(bytes)}`, bytes };
	}
	if (limite.aborted) semFotoAte = Date.now() + 60_000;
	return null;
}
