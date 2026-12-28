import { txt } from '../pedidos/evento';
import { objeto, objetos, type Objeto } from '../pedidos/site';
import { lerJsonAte } from '../util/baixar';
import { imagemDe, userIdDe } from './campos';
import type { Imagem } from './compras';

/** As consultas à API oficial do Roblox, que não pede login: de quem é um User ID, o ID de um usuário e as imagens do personagem. */

const PRAZO = 8_000;
const MAX_RESPOSTA = 100_000;
/** Quando o Roblox ainda está desenhando a imagem: quanto espero antes de cada nova pergunta (os testes encurtam). */
export const ritmo = { desenhando: [1_500, 3_000] };
/** `limite` vale para tudo o que uma conta precisa: com o Roblox parado, a mensagem não espera por cada pergunta. */
export const comLimite = (limite: AbortSignal): AbortSignal => AbortSignal.any([limite, AbortSignal.timeout(PRAZO)]);

/** null = o Roblox não respondeu direito. Nada disso pode segurar a mensagem da compra. */
async function pedir(url: string, limite: AbortSignal, corpo?: Objeto): Promise<{ status: number; dados: unknown } | null> {
	try {
		const r = await fetch(url, { redirect: 'error', signal: comLimite(limite), ...(corpo && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }) });
		return { status: r.status, dados: await lerJsonAte(r, MAX_RESPOSTA) };
	} catch {
		return null;
	}
}

export interface Perfil {
	userId: string;
	usuario: string;
	exibicao: string | null;
}
function lerPerfil(o: Objeto): Perfil | null {
	const [userId, usuario] = [userIdDe(o.id), txt(o.name, 40)];
	return userId && usuario ? { userId, usuario, exibicao: txt(o.displayName, 40) } : null;
}

/** De quem é este User ID. `false` = o Roblox diz que ele não existe; null = não deu para saber. */
export async function perfilDoId(userId: string, limite: AbortSignal): Promise<Perfil | false | null> {
	const r = await pedir(`https://users.roblox.com/v1/users/${userId}`, limite);
	if (r?.status === 404) return false;
	const p = r?.status === 200 ? lerPerfil(objeto(r.dados)) : null;
	return p?.userId === userId ? p : null;
}

/** De quem é este nome de usuário, também quando a pessoa já trocou de nome. */
export async function perfilDoUsuario(usuario: string, limite: AbortSignal): Promise<Perfil | false | null> {
	if (!/^\w{3,20}$/.test(usuario)) return false;
	const r = await pedir('https://users.roblox.com/v1/usernames/users', limite, { usernames: [usuario], excludeBannedUsers: false });
	const lista = objeto(r?.dados).data;
	if (r?.status !== 200 || !Array.isArray(lista)) return null;
	return lista.length ? lerPerfil(objeto(lista[0])) : false;
}

const ROTAS: Record<Imagem, string> = { avatar: 'avatar', rosto: 'avatar-headshot' };
/** O endereço da imagem de hoje do personagem. null = o Roblox não tem, ou não respondeu. */
export async function imagemOficial(userId: string, qual: Imagem, limite: AbortSignal): Promise<string | null> {
	for (let k = 0; ; k++) {
		const r = await pedir(`https://thumbnails.roblox.com/v1/users/${ROTAS[qual]}?userIds=${userId}&size=420x420&format=Png&isCircular=false`, limite);
		const x = objetos(objeto(r?.dados).data).find((y) => String(y.targetId) === userId);
		if (x?.state === 'Completed') return imagemDe(x.imageUrl);
		if (x?.state !== 'Pending' || k >= ritmo.desenhando.length) return null;
		await new Promise((seguir) => setTimeout(seguir, ritmo.desenhando[k]));
	}
}
