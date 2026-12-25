import fs from 'node:fs';
import path from 'node:path';
import { verKiro } from './dados';
import type { Ferramenta } from './tipos';

/**
 * O registro de ferramentas. Cada módulo conta em src/<pasta>/ferramentas.ts o que o Kiro pode fazer com ele: o arquivo é
 * achado sozinho, como o dependencias.ts (veja docs/modulos.md). Uma ferramenta nova não mexe em mais nada.
 */

export interface FerramentaDeclarada extends Ferramenta {
	/** O módulo de onde ela vem: "Tickets". */
	modulo: string;
}

const ID = /^[a-z][a-z0-9_]{2,31}$/;
const ferramentas = new Map<string, FerramentaDeclarada>();
const naoCarregaram: { pasta: string; motivo: string }[] = [];
let carregado = false;

/** Um erro aqui é de quem escreveu a ferramenta: aparece ao ligar o bot. */
export function declararFerramentas(modulo: string, ...lista: Ferramenta[]) {
	for (const f of lista) {
		if (!ID.test(f.id)) throw new Error(`Kiro: o id "${f.id}" precisa ter de 3 a 32 letras minúsculas, números ou "_".`);
		if (ferramentas.has(f.id)) throw new Error(`Kiro: já existe uma ferramenta "${f.id}".`);
		if (f.categoria !== 'consulta' && !f.mudanca) throw new Error(`Kiro: "${f.id}" muda algo e precisa contar o quê (mudanca) antes da confirmação.`);
		ferramentas.set(f.id, { ...f, modulo });
	}
}

export function carregarFerramentas() {
	if (carregado) return;
	carregado = true;
	const raiz = path.join(__dirname, '..');
	const arquivo = `ferramentas${path.extname(__filename)}`;
	for (const pasta of fs.readdirSync(raiz, { withFileTypes: true })) {
		const caminho = path.join(raiz, pasta.name, arquivo);
		if (!pasta.isDirectory() || !fs.existsSync(caminho)) continue;
		try {
			require(caminho);
		} catch (e) {
			naoCarregaram.push({ pasta: pasta.name, motivo: e instanceof Error ? e.message : String(e) });
			console.error(`❌ Kiro: não consegui ler as ferramentas de "${pasta.name}":`, e);
		}
	}
}

/** Todas, das que mais gente usa para as mais restritas. */
export function ferramentasDeclaradas(): FerramentaDeclarada[] {
	carregarFerramentas();
	return [...ferramentas.values()].sort((a, b) => b.nivel - a.nivel || a.modulo.localeCompare(b.modulo, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function acharFerramenta(id: string): FerramentaDeclarada | undefined {
	carregarFerramentas();
	return ferramentas.get(id);
}

/** Pastas cujas ferramentas não carregaram (vazio = tudo certo). */
export const falhasDasFerramentas = (): readonly { pasta: string; motivo: string }[] => naoCarregaram;

export const estaDesligada = (guildId: string, id: string) => verKiro(guildId).desligadas.includes(id);
