import { lerAte } from './baixar';
import { lerPngReduzido } from './png';
import type { Pixels } from './tela';

const MAX = 2 * 1024 * 1024;

/** O avatar do Discord (em PNG), já no tamanho do desenho. null se não veio: a imagem sai sem ele. */
export async function baixarAvatar(url: string | null, lado: number): Promise<Pixels | null> {
	if (!url?.startsWith('https://cdn.discordapp.com/')) return null;
	try {
		const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
		const bytes = r.ok ? await lerAte(r, MAX) : null;
		return bytes && (await lerPngReduzido(bytes, lado, lado, true));
	} catch {
		return null;
	}
}
