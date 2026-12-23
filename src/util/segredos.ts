import { GLOBAL, mudarModulo, verModulo } from '../armazenamento';
import { cifrar, decifrar } from './cofre';
import { explicarErro } from './validacao';

/**
 * As chaves que o dono do bot cola no painel (loja, tema, IA, Brawl Stars, segundo bot). No dados.json elas ficam
 * cifradas pelo cofre: uma cópia do arquivo sozinha não revela nenhuma. As que versões antigas guardaram em texto
 * puro continuam valendo e são cifradas quando o bot liga.
 */

/** Cada módulo com uma chave, e o campo em que ela fica. */
const CAMPO = { loja: 'chave', loja_publica: 'chave', tema: 'token', 'brawl-chave': 'chave', 'dm-bot': 'token', 'ia-chave': 'chave', 'ia-groq': 'chave' } as const;
export type ModuloComSegredo = keyof typeof CAMPO;

const uso = (modulo: ModuloComSegredo) => `segredo:${modulo}`;
const jaCifrado = (t: string) => /^v1\.[\w-]{16}\.[\w-]{22}\.[\w-]*$/.test(t);
/** A última que abri de cada módulo: a chave é lida a cada consulta. */
const abertas = new Map<ModuloComSegredo, { guardado: string; valor: string }>();

/** A chave guardada pelo painel ('' = nenhuma, ou o cofre não abre mais ela). */
export function lerSegredo(modulo: ModuloComSegredo): string {
	const guardado = verModulo<Record<string, unknown>>(GLOBAL, modulo)?.[CAMPO[modulo]];
	if (typeof guardado !== 'string') return '';
	if (!jaCifrado(guardado)) return guardado.trim();
	const aberta = abertas.get(modulo);
	if (aberta?.guardado === guardado) return aberta.valor;
	const valor = decifrar(guardado, uso(modulo));
	if (valor !== null) abertas.set(modulo, { guardado, valor });
	return valor ?? '';
}

/** Como a chave vai para o disco. */
export const guardarSegredo = (modulo: ModuloComSegredo, valor: string | null): string | null => (valor ? cifrar(valor, uso(modulo)) : null);

/** Ao ligar: cifra as chaves que ainda estão em texto puro. Se o cofre não funcionar, elas continuam como estão. */
export function cifrarSegredosAntigos(): number {
	let feitas = 0;
	for (const modulo of Object.keys(CAMPO) as ModuloComSegredo[]) {
		const campo = CAMPO[modulo];
		const guardado = verModulo<Record<string, unknown>>(GLOBAL, modulo)?.[campo];
		if (typeof guardado !== 'string' || !guardado.trim()) continue;
		if (jaCifrado(guardado)) {
			if (!lerSegredo(modulo)) console.warn(`🔐 Não consigo abrir a chave guardada em "${modulo}": a chave do cofre (data/cofre.chave ou COFRE_CHAVE) mudou. Conecte de novo pelo painel.`);
			continue;
		}
		try {
			const cifrado = guardarSegredo(modulo, guardado.trim())!;
			// Só troco depois de provar que ela abre
			if (decifrar(cifrado, uso(modulo)) !== guardado.trim()) continue;
			mudarModulo<Record<string, unknown>>(GLOBAL, modulo, () => ({}), (m) => void (m[campo] = cifrado));
			feitas++;
		} catch (e) {
			console.warn(`🔐 Não consegui cifrar a chave de "${modulo}" (ela continua funcionando):`, explicarErro(e));
		}
	}
	return feitas;
}
