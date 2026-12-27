import fs from 'node:fs';
import path from 'node:path';

/**
 * O arquivo que cada pasta do bot pode ter com o mesmo nome (dependencias, ferramentas), achado sozinho: um módulo novo não
 * mexe em mais nada.
 */

const RAIZ = path.join(__dirname, '..');

/**
 * Os arquivos desta versão, pela lista que o build escreve (scripts/compilar.js). Atualizar na hospedagem não apaga o que
 * saiu do bot: sem a lista, um módulo que mudou de pasta seria lido duas vezes. Direto do TypeScript não há lista: leio tudo.
 */
function daVersao(raiz: string): Set<string> | null {
	try {
		return new Set<string>(JSON.parse(fs.readFileSync(path.join(raiz, 'arquivos.json'), 'utf8')));
	} catch {
		return null;
	}
}

/** Lê o arquivo `nome` de cada pasta que tiver um. O que der erro não impede os outros: vai para `aoFalhar`. */
export function lerDeCadaPasta(nome: string, aoFalhar: (pasta: string, erro: unknown) => void, raiz = RAIZ) {
	const versao = daVersao(raiz);
	const arquivo = `${nome}${path.extname(__filename)}`;
	for (const pasta of fs.readdirSync(raiz, { withFileTypes: true })) {
		const caminho = path.join(raiz, pasta.name, arquivo);
		if (!pasta.isDirectory() || !fs.existsSync(caminho)) continue;
		if (versao && !versao.has(`${pasta.name}/${arquivo}`)) continue;
		try {
			require(caminho);
		} catch (e) {
			aoFalhar(pasta.name, e);
		}
	}
}
