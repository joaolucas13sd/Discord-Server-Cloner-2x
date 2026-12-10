// Gera ícones no estilo "disco branco + desenho cinza + sombra longa na diagonal" (o mesmo dos ícones que o cliente mandou),
// a partir de desenhos abertos: Material Symbols/Icons (Apache 2.0) em svg/m_*.svg e Simple Icons (CC0) em svg/s_*.svg.
// Uso: node maquina/icones/gerar.cjs && python3 maquina/icones/folha.py   ->  png/<nome>.png (600x600, fundo transparente) e folha.png
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const DIR = __dirname, OUT = path.join(DIR, 'png'); fs.mkdirSync(OUT, { recursive: true });
const C = [330, 260], R = 172, L = 400;                 // centro e raio do disco, comprimento da sombra
const u = [-Math.SQRT1_2, Math.SQRT1_2], n = [Math.SQRT1_2, Math.SQRT1_2];
const P = (a, k) => [C[0] + u[0] * a + n[0] * k, C[1] + u[1] * a + n[1] * k].map(v => v.toFixed(1)).join(',');
const shadow = `<polygon points="${P(0, R)} ${P(L, R)} ${P(L, -R)} ${P(0, -R)}" fill="url(#sh)"/>`;
function card(inner, vb) {
  const s = R * 1.15, x = C[0] - s / 2, y = C[1] - s / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
<defs><linearGradient id="sh" x1="${C[0]}" y1="${C[1]}" x2="${C[0] + u[0] * L}" y2="${C[1] + u[1] * L}" gradientUnits="userSpaceOnUse">
<stop offset="0" stop-color="rgb(70,80,90)" stop-opacity=".26"/><stop offset="1" stop-color="rgb(70,80,90)" stop-opacity="0"/></linearGradient>
<radialGradient id="dk" cx="${C[0] - 60}" cy="${C[1] - 70}" r="${R * 1.5}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FBFDFE"/><stop offset=".65" stop-color="#EEF3F5"/><stop offset="1" stop-color="#D3DADE"/></radialGradient></defs>
${shadow}
<circle cx="${C[0]}" cy="${C[1]}" r="${R + 1.5}" fill="#C7CFD3"/>
<circle cx="${C[0]}" cy="${C[1]}" r="${R}" fill="url(#dk)" stroke="#FFFFFF" stroke-width="3"/>
<svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="${vb}" fill="#7A7D82"><g transform="translate(${vb.split(' ')[2] * .14},${vb.split(' ')[3] * .14}) scale(.72)">${inner}</g></svg>
</svg>`;
}
(async () => {
  const files = fs.readdirSync(path.join(DIR, 'svg')).filter(f => f.endsWith('.svg')).sort();
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 600, height: 600 } });
  const names = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(DIR, 'svg', f), 'utf8');
    const vb = (src.match(/viewBox="([^"]+)"/) || [, '0 0 24 24'])[1];
    const inner = src.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/, '');
    const name = f.replace(/^[ms]_/, '').replace('.svg', '');
    await pg.setContent(`<html><body style="margin:0;background:transparent">${card(inner, vb)}</body></html>`);
    await pg.screenshot({ path: path.join(OUT, name + '.png'), omitBackground: true, clip: { x: 0, y: 0, width: 600, height: 600 } });
    names.push(name);
  }
  await b.close(); console.log(names.length, 'ícones em', OUT);
})();
