import { maiuscula } from '../util/ui';

/** Os campos de uma compra de Robux: o que aceito em cada um. */

/** Um User ID do Roblox, em número ou texto. */
export function userIdDe(v: unknown): string | null {
	const t = Number.isSafeInteger(v) ? String(v) : v;
	return typeof t === 'string' && /^[1-9]\d{0,17}$/.test(t) ? t : null;
}
/** O perfil é sempre montado com o User ID conferido. Um link que venha pronto nunca é usado. */
export const linkDoPerfil = (userId: string) => `https://www.roblox.com/users/${userId}/profile`;

/** Uma imagem da CDN do Roblox. De outro endereço, não baixo nem publico. */
export function imagemDe(v: unknown): string | null {
	if (typeof v !== 'string' || v.length > 500 || !URL.canParse(v)) return null;
	const u = new URL(v);
	return u.protocol === 'https:' && u.hostname.endsWith('.rbxcdn.com') && !u.port && !u.username && !u.password ? u.href : null;
}

export const centavosDe = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100_000_000 ? (v as number) : null);
export const MAX_ROBUX = 100_000_000;

const VIAS = new Map([['plus', 'Via Plus'], ['grupo', 'Via Grupo'], ['group', 'Via Grupo'], ['comunidade', 'Via Grupo'], ['gamepass', 'Via Gamepass'], ['manual', 'Manual']]);
/** "plus" → "Via Plus". Um jeito de entregar que eu não conheço aparece como veio. */
export const viaDe = (metodo: string | null) => metodo && (VIAS.get(metodo.toLowerCase()) ?? maiuscula(metodo));

// Um número só no nome, colado na palavra Robux: "Pacote 400 + 100 Robux" e "10k Robux" ficam de fora
const NUMERO = String.raw`(\d{1,3}(?:[.,]\d{3})+|\d+)`;
const NO_NOME = [new RegExp(String.raw`^\D*${NUMERO}\s*x?\s*robux\b\D*$`, 'i'), new RegExp(String.raw`^\D*\brobux\W*${NUMERO}\s*$`, 'i')];
/** "1.000 Robux" → 1000. null = o nome não deixa claro: não adivinho, e a mensagem mostra o nome do produto. */
export function robuxDoNome(nome: string | null, quantidade: number): number | null {
	const achado = NO_NOME.map((r) => r.exec(nome ?? '')?.[1]).find(Boolean);
	const n = Number(achado?.replace(/\D/g, '')) * quantidade;
	return n > 0 && n <= MAX_ROBUX ? n : null;
}
