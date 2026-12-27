#!/usr/bin/env node
/**
 * Compila o bot: src/ → lib/ (npm run build).
 *
 * Depois do TypeScript, tira de lib/ o que não existe mais em src/ e escreve lib/arquivos.json, a lista desta versão.
 * Atualizar na hospedagem só põe os arquivos novos por cima: um módulo que mudou de pasta deixa a cópia antiga para trás,
 * e é pela lista que o bot não lê essa cópia (src/util/pastas.ts).
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const LISTA = 'arquivos.json';

/** Os arquivos de uma pasta, com o caminho a partir dela: "filas/canais.ts". */
function listar(raiz, dentro = '') {
	return fs.readdirSync(path.join(raiz, dentro), { withFileTypes: true }).flatMap((x) => {
		const caminho = path.posix.join(dentro, x.name);
		return x.isDirectory() ? listar(raiz, caminho) : [caminho];
	});
}

/** Copia o que o TypeScript não compila, tira o que sobrou de outra versão e escreve a lista. Devolve o que tirou. */
function arrumar(src, lib) {
	const daVersao = new Set();
	for (const arquivo of listar(src)) {
		const compilado = arquivo.replace(/\.ts$/, '.js');
		if (compilado === arquivo) {
			fs.mkdirSync(path.dirname(path.join(lib, arquivo)), { recursive: true });
			fs.copyFileSync(path.join(src, arquivo), path.join(lib, arquivo));
		}
		daVersao.add(compilado);
	}
	const sobras = listar(lib).filter((x) => x !== LISTA && !daVersao.has(x));
	for (const x of sobras) {
		fs.rmSync(path.join(lib, x));
		for (let pasta = path.dirname(x); pasta !== '.' && !fs.readdirSync(path.join(lib, pasta)).length; pasta = path.dirname(pasta)) fs.rmdirSync(path.join(lib, pasta));
	}
	fs.writeFileSync(path.join(lib, LISTA), JSON.stringify([...daVersao].sort()));
	return sobras;
}

module.exports = { arrumar };

if (require.main === module) {
	const raiz = path.join(__dirname, '..');
	const { status } = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', raiz], { stdio: 'inherit' });
	if (status !== 0) process.exit(status ?? 1);
	const sobras = arrumar(path.join(raiz, 'src'), path.join(raiz, 'lib'));
	if (sobras.length) console.log(`Tirei de lib/ ${sobras.length} arquivo(s) que não existem mais em src/.`);
}
