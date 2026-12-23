/**
 * Junta os arquivos do Worker num só, para colar no editor da Cloudflare:
 *
 *   node tools/worker-pedidos/juntar.mjs worker-para-colar.js
 *
 * Pelo terminal (npx wrangler deploy) isto não é preciso: a própria Cloudflare junta.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PASTA = path.dirname(fileURLToPath(import.meta.url));
/** Quem é usado vem antes de quem usa. */
const ARQUIVOS = ['comum.js', 'pagina.js', 'espera.js', 'restock.js', 'worker.js'];

export function juntar() {
	const nomes = new Map();
	const partes = ARQUIVOS.map((arq) => {
		const corpo = fs
			.readFileSync(path.join(PASTA, arq), 'utf8')
			.replace(/^import \{[^}]*\} from '\.\/[\w-]+\.js';\n/gm, '')
			.replace(/^export (?!default)/gm, '');
		if (/^import /m.test(corpo)) throw new Error(`${arq}: import que não sei juntar`);
		// Dois arquivos com o mesmo nome no primeiro nível: o arquivo junto não funcionaria
		for (const [, nome] of corpo.matchAll(/^(?:async )?(?:const|let|var|function\*?|class) (\w+)/gm)) {
			if (nomes.has(nome)) throw new Error(`"${nome}" existe em ${nomes.get(nome)} e em ${arq}`);
			nomes.set(nome, arq);
		}
		return `// ===== ${arq} =====\n\n${corpo.trim()}\n`;
	});
	return `// Gerado por juntar.mjs: para mudar algo, mude os arquivos de tools/worker-pedidos.\n\n${partes.join('\n')}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const destino = process.argv[2];
	if (!destino) throw new Error('Diga onde salvar: node juntar.mjs worker-para-colar.js');
	fs.writeFileSync(destino, juntar());
	console.log(`Pronto: ${destino}`);
}
