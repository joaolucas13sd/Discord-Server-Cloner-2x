import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { naPastaDeDados } from '../armazenamento';

/**
 * O cofre: cifra (AES-256-GCM) o que não pode ficar legível no dados.json, como a autorização das
 * caixas de e-mail e o contato de quem fez uma encomenda. Assim, uma cópia do dados.json sozinha
 * não revela nada.
 *
 * A chave vem de COFRE_CHAVE (.env); sem ela, é sorteada uma vez e fica em data/cofre.chave. Perder
 * a chave só obriga a conectar as caixas de novo: nada é aberto sem ela.
 */

const VERSAO = 'v1';
const arquivoDaChave = () => naPastaDeDados('cofre.chave');

let guardada: { origem: string; chave: Buffer } | null = null;

function lerChaveDoArquivo(): Buffer {
	const arquivo = arquivoDaChave();
	try {
		const chave = Buffer.from(fs.readFileSync(arquivo, 'utf8').trim(), 'hex');
		if (chave.length === 32) return chave;
		// Um arquivo estragado não é trocado por outro em silêncio: o que ele cifrou se perderia
		throw new Error('o arquivo data/cofre.chave está estragado: volte a cópia dele ou apague o arquivo e conecte as caixas de novo');
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
	}
	const nova = randomBytes(32);
	fs.mkdirSync(naPastaDeDados(), { recursive: true });
	fs.writeFileSync(arquivo, nova.toString('hex'), { mode: 0o600, flag: 'wx' });
	return nova;
}

function chave(): Buffer {
	const doEnv = process.env.COFRE_CHAVE?.trim() ?? '';
	const origem = doEnv ? createHash('sha256').update(doEnv).digest('hex') : 'arquivo';
	if (guardada?.origem === origem) return guardada.chave;
	const c = doEnv ? Buffer.from(hkdfSync('sha256', doEnv, 'kiro-cofre', 'aes-256-gcm', 32)) : lerChaveDoArquivo();
	guardada = { origem, chave: c };
	return c;
}

/** Cifra um texto. `uso` prende o resultado a um lugar ("caixa:ab12"): ele não abre em outro. */
export function cifrar(valor: string, uso: string): string {
	const iv = randomBytes(12);
	const c = createCipheriv('aes-256-gcm', chave(), iv).setAAD(Buffer.from(uso));
	const dados = Buffer.concat([c.update(valor, 'utf8'), c.final()]);
	return [VERSAO, iv.toString('base64url'), c.getAuthTag().toString('base64url'), dados.toString('base64url')].join('.');
}

/** Abre o que `cifrar` fez; null se a chave mudou, o texto foi mexido ou é de outro lugar. */
export function decifrar(cifrado: string | null | undefined, uso: string): string | null {
	const [versao, iv, tag, dados] = (cifrado ?? '').split('.');
	if (versao !== VERSAO || !iv || !tag || dados === undefined) return null;
	try {
		const d = createDecipheriv('aes-256-gcm', chave(), Buffer.from(iv, 'base64url'), { authTagLength: 16 }).setAAD(Buffer.from(uso));
		d.setAuthTag(Buffer.from(tag, 'base64url'));
		return Buffer.concat([d.update(Buffer.from(dados, 'base64url')), d.final()]).toString('utf8');
	} catch {
		return null;
	}
}

/** Para os testes. */
export const _esquecerCofre = () => void (guardada = null);
