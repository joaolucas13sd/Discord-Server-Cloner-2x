#!/usr/bin/env node
/**
 * Gera o fundo da arte de feedback (assets/feedback/) a partir do modelo.html.
 *
 *   node tools/arte-feedback/gerar.js
 *
 * Só é preciso rodar ao mudar o desenho. Precisa do Playwright com o Chromium instalado no computador
 * (ele não é uma dependência do bot). O nome, a data, o produto, o comentário e a nota ficam de fora:
 * quem escreve é o bot, em src/avaliacoes/arte.ts.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const saida = path.join(__dirname, '..', '..', 'assets', 'feedback');
/** Onde ficam as estrelas: as mesmas medidas de ESTRELAS em src/avaliacoes/arte.ts. */
const ESTRELAS = { x: 80, y: 490, width: 760, height: 164 };

(async () => {
	fs.mkdirSync(saida, { recursive: true });
	const navegador = await chromium.launch();
	for (const [nome, hash, clip] of [
		['fundo.png', '', undefined],
		['estrelas-vazias.png', '#vazias', ESTRELAS],
	]) {
		const pagina = await navegador.newPage({ viewport: { width: 1400, height: 1116 } });
		await pagina.goto(`file://${path.join(__dirname, 'modelo.html')}${hash}`);
		await pagina.waitForFunction(() => document.title.startsWith('ok'));
		await pagina.evaluate(() => document.fonts.ready);
		await pagina.waitForTimeout(500);
		await pagina.screenshot({ path: path.join(saida, nome), clip });
		await pagina.close();
	}
	await navegador.close();
})();
