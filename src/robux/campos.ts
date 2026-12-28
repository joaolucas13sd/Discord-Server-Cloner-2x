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

const inteiroEntre = (menor: number, v: unknown, maior: number): number | null => (Number.isInteger(v) && (v as number) >= menor && (v as number) <= maior ? (v as number) : null);
export const centavosDe = (v: unknown): number | null => inteiroEntre(0, v, 100_000_000);
export const robuxDe = (v: unknown): number | null => inteiroEntre(1, v, 100_000_000);
/** "1.000 Robux" */
export const emRobux = (n: number) => `${n.toLocaleString('pt-BR')} Robux`;

const VIAS = new Map([['plus', 'Via Plus'], ['grupo', 'Via Grupo'], ['group', 'Via Grupo'], ['comunidade', 'Via Grupo'], ['gamepass', 'Via Gamepass'], ['manual', 'Manual']]);
/** "plus" → "Via Plus". Um jeito de entregar que eu não conheço aparece como veio. */
export const viaDe = (metodo: string | null) => metodo && (VIAS.get(metodo.toLowerCase()) ?? maiuscula(metodo));

/** O site põe a conta no nome do produto: "1.000 Robux (conta 1 de 2)" é o produto "1.000 Robux". */
export const semAConta = (nome: string) => nome.replace(/\s*\(conta \d+ de \d+\)\s*$/i, '');

// Um número só no nome, colado na palavra Robux: "Pacote 400 + 100 Robux" e "10k Robux" ficam de fora
const NUMERO = String.raw`(\d{1,3}(?:[.,]\d{3})+|\d+)`;
const NO_NOME = [new RegExp(String.raw`^\D*${NUMERO}\s*x?\s*robux\b\D*$`, 'i'), new RegExp(String.raw`^\D*\brobux\W*${NUMERO}\s*$`, 'i')];
/** "1.000 Robux" → 1000. null = o nome não deixa claro: não adivinho, e a mensagem mostra o nome do produto. */
export function robuxDoNome(nome: string | null, quantidade: number): number | null {
	const achado = NO_NOME.map((r) => r.exec(nome ?? '')?.[1]).find(Boolean);
	return robuxDe(Number(achado?.replace(/\D/g, '')) * quantidade);
}
