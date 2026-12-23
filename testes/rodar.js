#!/usr/bin/env node
/**
 * Roda as conferências do bot, sem token e sem internet: um Discord e uma loja de mentira, com o código de verdade.
 *
 *   npm test                    todas
 *   npm test -- tickets lock    só as que têm esses nomes
 *
 * Cada arquivo de testes/ roda num processo separado, com uma pasta de dados vazia só dele. A pasta data/ do bot e
 * as chaves do .env nunca são lidas.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PRAZO = 5 * 60_000;
const escolhidas = process.argv.slice(2);
const suites = fs
	.readdirSync(__dirname)
	.filter((n) => n.endsWith('.teste.ts'))
	.map((n) => n.replace('.teste.ts', ''))
	.filter((n) => !escolhidas.length || escolhidas.some((e) => n.includes(e)));

/** Só o que o Node precisa: nenhuma chave do computador chega aos testes. */
const ambiente = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'LANG'].filter((n) => process.env[n]).map((n) => [n, process.env[n]]));

function rodar(nome) {
	const pasta = fs.mkdtempSync(path.join(os.tmpdir(), `teste-${nome}-`));
	const inicio = Date.now();
	return new Promise((pronto) => {
		const filho = spawn(process.execPath, ['--import', 'tsx', path.join(__dirname, `${nome}.teste.ts`)], {
			cwd: path.join(__dirname, '..'),
			env: { ...ambiente, NODE_NO_WARNINGS: '1', DATA_DIR: pasta, BOT_EM_TESTE: '1' },
		});
		let saida = '';
		filho.stdout.on('data', (d) => (saida += d));
		filho.stderr.on('data', (d) => (saida += d));
		const relogio = setTimeout(() => filho.kill('SIGKILL'), PRAZO);
		filho.on('close', (codigo) => {
			clearTimeout(relogio);
			fs.rmSync(pasta, { recursive: true, force: true });
			const linhas = saida.trimEnd().split('\n');
			// O resumo pode não ser a última linha: os avisos do bot saem por outro caminho
			const resumo = linhas.findLast((l) => /\d+ conferências/.test(l));
			// Sem o resumo, ela parou no meio: não vale como certa, mesmo que o código diga que sim
			const certo = codigo === 0 && !!resumo;
			console.log(`${certo ? '✅' : '❌'} ${resumo ? (/^\p{L}/u.test(resumo) ? resumo : `${nome}: ${resumo.trim().replace(/^\((.*)\)$/, '$1')}`) : `${nome}: parou no meio`} (${((Date.now() - inicio) / 1000).toFixed(1)} s)`);
			if (!certo) {
				// As falhas, cada uma com a linha que explica
				linhas.forEach((l, k) => {
					if (l.includes('❌') && k < linhas.length - 1) console.log(`   ${l.trim()}${linhas[k + 1]?.includes('→') ? `\n   ${linhas[k + 1].trim()}` : ''}`);
				});
				if (codigo === null) console.log(`   passou de ${PRAZO / 60_000} minutos`);
				else if (!linhas.some((l) => l.includes('❌'))) console.log(linhas.slice(-15).join('\n'));
			}
			pronto(certo);
		});
	});
}

(async () => {
	if (!suites.length) {
		console.error('Nenhuma conferência com esse nome em testes/.');
		process.exit(1);
	}
	const inicio = Date.now();
	const fila = [...suites];
	const resultados = [];
	const aoMesmoTempo = Math.max(1, Math.min(os.availableParallelism(), 8));
	await Promise.all(
		Array.from({ length: aoMesmoTempo }, async () => {
			while (fila.length) resultados.push(await rodar(fila.shift()));
		}),
	);
	const erradas = resultados.filter((r) => !r).length;
	console.log(`\n${erradas ? `❌ ${erradas} de ${suites.length} com falha` : `✅ ${suites.length} ${suites.length === 1 ? 'conferência certa' : 'conferências certas'}`}, em ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
	process.exit(erradas ? 1 : 0);
})();
