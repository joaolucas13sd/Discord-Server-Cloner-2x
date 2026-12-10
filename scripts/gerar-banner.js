#!/usr/bin/env node
/**
 * Gera assets/painel.png, o banner que aparece no topo do /painel. O PNG já vem pronto no
 * projeto: só rode de novo para mudar o texto ou as cores.
 *
 *   npm install --no-save lucide-static @resvg/resvg-js
 *   node scripts/gerar-banner.js
 *
 * Usa a fonte Inter (https://rsms.me/inter, licença OFL). Se ela estiver em outra pasta:
 *   PASTA_FONTE=/caminho/da/inter node scripts/gerar-banner.js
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

const TITULO = process.env.TITULO_BANNER || 'Painel de Controle';
const SUBTITULO = process.env.SUBTITULO_BANNER || 'Gerencie o seu servidor de um jeito simples e rápido';
const COR = process.env.COR_BANNER || '#5865F2';
const PASTA_FONTE = process.env.PASTA_FONTE || '/usr/share/fonts/opentype/inter';
const LARGURA = 1200;
const ALTURA = 400;

const fontes = ['Inter-Bold.otf', 'Inter-Medium.otf', 'Inter-Regular.otf'].map((f) => path.join(PASTA_FONTE, f));
const faltando = fontes.filter((f) => !fs.existsSync(f));
if (faltando.length) {
	console.error(`Não achei a fonte Inter em ${PASTA_FONTE} (faltam ${faltando.map((f) => path.basename(f)).join(', ')}).`);
	console.error('Baixe em https://rsms.me/inter e rode com PASTA_FONTE=/pasta/da/fonte.');
	process.exit(1);
}

const escapar = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** O desenho de um ícone da Lucide (24×24), sem a tag <svg>. */
function icone(nome) {
	const svg = fs.readFileSync(path.join(pastaLucide, `${nome}.svg`), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
	return svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>')).trim();
}

/** Um ícone desenhado em (x, y), com o tamanho e a cor pedidos. */
const desenho = (nome, x, y, tamanho, cor, espessura = 2) =>
	`<g transform="translate(${x} ${y}) scale(${tamanho / 24})" fill="none" stroke="${cor}" stroke-width="${espessura}" stroke-linecap="round" stroke-linejoin="round">${icone(nome)}</g>`;

// As funções do painel, em fichas pequenas embaixo do texto
const FICHAS = ['megaphone', 'bot', 'gift', 'shopping-bag', 'user-plus', 'shield', 'paintbrush', 'settings'];
const fichas = FICHAS.map((nome, i) => {
	const x = 300 + i * 62;
	return `<rect x="${x}" y="270" width="48" height="48" rx="13" fill="#ffffff" fill-opacity="0.06" stroke="#ffffff" stroke-opacity="0.08"/>${desenho(nome, x + 12, 282, 24, '#DBDEE1', 2)}`;
}).join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}" viewBox="0 0 ${LARGURA} ${ALTURA}">
	<defs>
		<linearGradient id="fundo" x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" stop-color="#1E1F24"/>
			<stop offset="1" stop-color="#111214"/>
		</linearGradient>
		<radialGradient id="luz" cx="0.15" cy="0.5" r="0.6">
			<stop offset="0" stop-color="${COR}" stop-opacity="0.38"/>
			<stop offset="1" stop-color="${COR}" stop-opacity="0"/>
		</radialGradient>
		<radialGradient id="luz2" cx="1" cy="0" r="0.55">
			<stop offset="0" stop-color="${COR}" stop-opacity="0.16"/>
			<stop offset="1" stop-color="${COR}" stop-opacity="0"/>
		</radialGradient>
		<linearGradient id="selo" x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" stop-color="${COR}"/>
			<stop offset="1" stop-color="${COR}" stop-opacity="0.72"/>
		</linearGradient>
		<pattern id="pontos" width="26" height="26" patternUnits="userSpaceOnUse">
			<circle cx="2" cy="2" r="1.3" fill="#FFFFFF" fill-opacity="0.07"/>
		</pattern>
	</defs>
	<rect width="${LARGURA}" height="${ALTURA}" fill="url(#fundo)"/>
	<rect width="${LARGURA}" height="${ALTURA}" fill="url(#pontos)"/>
	<rect width="${LARGURA}" height="${ALTURA}" fill="url(#luz)"/>
	<rect width="${LARGURA}" height="${ALTURA}" fill="url(#luz2)"/>
	<g transform="translate(100 104)">
		<rect width="160" height="160" rx="40" fill="url(#selo)"/>
		<rect x="1.5" y="1.5" width="157" height="157" rx="38.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="3"/>
		${desenho('layout-dashboard', 36, 36, 88, '#FFFFFF', 1.75)}
	</g>
	<text x="296" y="178" font-family="Inter" font-weight="700" font-size="72" letter-spacing="-1.5" fill="#F2F3F5">${escapar(TITULO)}</text>
	<text x="299" y="230" font-family="Inter" font-weight="400" font-size="28" fill="#B5BAC1">${escapar(SUBTITULO)}</text>
	${fichas}
</svg>`;

const png = new Resvg(svg, {
	fitTo: { mode: 'width', value: LARGURA },
	font: { fontFiles: fontes, loadSystemFonts: false, defaultFontFamily: 'Inter' },
})
	.render()
	.asPng();

const saida = path.join(__dirname, '..', 'assets', 'painel.png');
fs.mkdirSync(path.dirname(saida), { recursive: true });
fs.writeFileSync(saida, png);
console.log(`✅ Banner salvo em assets/painel.png (${LARGURA}×${ALTURA}, ${(png.length / 1024).toFixed(0)} KB).`);
