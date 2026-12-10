// Junta links de vídeos do TikTok a partir de páginas /discover/ ou /tag/ (achadas com WebSearch). Uso: node maquina/descobrir.cjs <url> [url ...] > urls.txt
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36' });
  const out = new Set();
  for (const u of process.argv.slice(2)) {
    try { await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 40000 }); await p.waitForTimeout(5000);
      for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, 3000); await p.waitForTimeout(1200); }
      const h = await p.content(); (h.match(/https:\/\/www\.tiktok\.com\/@[A-Za-z0-9_.]+\/video\/\d+/g) || []).forEach(x => out.add(x));
      const hrefs = await p.$$eval('a[href*="/video/"]', as => as.map(a => a.href)); hrefs.forEach(x => out.add(x.split('?')[0]));
    } catch (e) { console.error('erro', u, e.message); }
  }
  console.log([...out].join('\n')); await b.close();
})();
