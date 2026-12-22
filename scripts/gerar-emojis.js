#!/usr/bin/env node
/**
 * Gera os ícones de emojis/ a partir da Lucide (https://lucide.dev, licença ISC).
 * Os PNGs já vêm prontos no projeto: só rode de novo para mudar a cor ou acrescentar
 * ícones (a lista fica em src/emojis.ts).
 *
 *   npm run build
 *   npm install --no-save lucide-static @resvg/resvg-js
 *   node scripts/gerar-emojis.js                     (branco)
 *   COR_ICONES=#B5BAC1 node scripts/gerar-emojis.js  (outra cor)
 *
 * Depois reinicie o bot: ele envia sozinho os ícones que mudaram.
 */
const fs = require('node:fs');
const path = require('node:path');

let Resvg;
let pastaLucide;
try {
	({ Resvg } = require('@resvg/resvg-js'));
	pastaLucide = path.join(path.dirname(require.resolve('lucide-static/package.json')), 'icons');
} catch {
	console.error('Instale antes: npm install --no-save lucide-static @resvg/resvg-js');
	process.exit(1);
}

const raiz = path.join(__dirname, '..');
let ICONES;
try {
	({ ICONES } = require(path.join(raiz, 'lib', 'emojis.js')));
} catch {
	console.error('Não achei lib/emojis.js. Rode "npm run build" antes.');
	process.exit(1);
}

const COR = process.env.COR_ICONES || '#FFFFFF';
const ESPESSURA = Number(process.env.ESPESSURA_ICONES || 2);
const TAMANHO = 128; // tamanho recomendado pelo Discord para emojis
const pasta = path.join(raiz, 'emojis');
fs.mkdirSync(pasta, { recursive: true });

function luminancia(hex) {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function svgDaLucide(nome) {
	return fs
		.readFileSync(path.join(pastaLucide, `${nome}.svg`), 'utf8')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace('stroke="currentColor"', `stroke="${COR}"`)
		.replace('stroke-width="2"', `stroke-width="${ESPESSURA}"`);
}

function svgDoPonto(nome, cor) {
	const raio = nome === 'ponto' ? 3 : 6.5;
	// Bolinhas muito claras ou muito escuras ganham um contorno para aparecer nos temas claro e escuro
	const l = luminancia(cor);
	const contorno =
		nome === 'ponto'
			? ''
			: l > 0.8
				? ' stroke="#000000" stroke-opacity="0.25" stroke-width="1.2"'
				: l < 0.05
					? ' stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1.2"'
					: '';
	return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="${raio}" fill="${cor}"${contorno}/></svg>`;
}

function svgProprio(desenho) {
	return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${COR}" stroke-width="${ESPESSURA}" stroke-linecap="round" stroke-linejoin="round">${desenho.replaceAll('fill="cor"', `fill="${COR}"`)}</svg>`;
}

/** Um desenho com as próprias cores. */
const svgDaArte = (arte) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${arte}</svg>`;

let gerados = 0;
for (const [nome, icone] of Object.entries(ICONES)) {
	const svg = icone.lucide ? svgDaLucide(icone.lucide) : icone.desenho ? svgProprio(icone.desenho) : icone.arte ? svgDaArte(icone.arte) : icone.ponto ? svgDoPonto(nome, icone.ponto) : null;
	if (!svg) continue;
	const png = new Resvg(svg, { fitTo: { mode: 'width', value: TAMANHO } }).render().asPng();
	fs.writeFileSync(path.join(pasta, `${nome}.png`), png);
	gerados++;
}
fs.copyFileSync(path.join(pastaLucide, '..', 'LICENSE'), path.join(pasta, 'LICENSE-lucide.txt'));
console.log(`✅ ${gerados} ícones gerados em emojis/ (cor ${COR}, traço ${ESPESSURA}).`);
