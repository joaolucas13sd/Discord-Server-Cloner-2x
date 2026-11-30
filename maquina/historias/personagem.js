/* Personagem 2D original da Rei Dos Nitros para as histórias animadas (SVG, articulado, animado pelo runtime motion.js).
   Uso:
     const P = Personagem.criar('#onde', { id: 'miro', pele: '#F1C09A', cabelo: '#2B1A12', roupa: '#FF422A', calca: '#1D1F2A', estilo: 'curto' | 'longo', x, y, escala });
     P.andar(M, f0, f1, x0, x1);  P.acenar(M, f0, f1);  P.piscar(M, [f...]);  P.cara(M, f, 'feliz' | 'triste' | 'susto' | 'neutro');
     P.pular(M, f);  P.amassar(M, f);  P.olhar(M, f, dx);
   Cada parte é um <g> com o pivô certo (ombro, quadril, pescoço). Todo movimento passa por M.kf, então o filme continua sendo função do tempo. */
(function () {
  const ARR = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  function svg(o) {
    const id = o.id, longo = o.estilo === 'longo';
    const hairBack = longo ? `<path d="M96 160 Q70 330 112 400 L288 400 Q330 330 304 160 Z" fill="${o.cabelo}"/>` : '';
    const hairTop = longo
      ? `<path d="M110 168 Q112 70 200 66 Q290 70 292 172 Q258 120 200 118 Q150 118 110 168 Z" fill="${o.cabelo}"/>`
      : `<path d="M112 160 Q108 78 200 70 Q292 78 290 158 Q268 112 236 120 Q214 96 186 112 Q160 100 140 124 Q122 132 112 160 Z" fill="${o.cabelo}"/>`;
    return `<svg viewBox="0 0 400 760" width="400" height="760" style="overflow:visible">
  <g id="${id}_root">
   <ellipse id="${id}_sh" cx="200" cy="742" rx="120" ry="18" fill="rgba(0,0,0,.45)"/>
   <g id="${id}_bob">
    <g id="${id}_legL"><rect x="150" y="520" width="50" height="190" rx="24" fill="${o.calca}"/><rect x="138" y="690" width="74" height="40" rx="20" fill="#F4F4F4"/></g>
    <g id="${id}_legR"><rect x="204" y="520" width="50" height="190" rx="24" fill="${o.calca}"/><rect x="196" y="690" width="74" height="40" rx="20" fill="#F4F4F4"/></g>
    <g id="${id}_torso">
     ${hairBack}
     <rect x="128" y="330" width="144" height="230" rx="60" fill="${o.roupa}"/>
     <path d="M172 334 Q200 372 228 334" fill="none" stroke="rgba(0,0,0,.18)" stroke-width="8" stroke-linecap="round"/>
     <g id="${id}_armL"><rect x="96" y="346" width="44" height="170" rx="22" fill="${o.roupa}"/><circle cx="118" cy="520" r="24" fill="${o.pele}"/></g>
     <g id="${id}_armR"><rect x="260" y="346" width="44" height="170" rx="22" fill="${o.roupa}"/><circle cx="282" cy="520" r="24" fill="${o.pele}"/></g>
     <g id="${id}_head">
      <rect x="180" y="300" width="40" height="44" rx="14" fill="${o.pele}"/>
      <ellipse cx="200" cy="200" rx="96" ry="112" fill="${o.pele}"/>
      <ellipse cx="106" cy="212" rx="16" ry="24" fill="${o.pele}"/><ellipse cx="294" cy="212" rx="16" ry="24" fill="${o.pele}"/>
      ${hairTop}
      <g id="${id}_brows"><rect id="${id}_bL" x="140" y="160" width="44" height="10" rx="5" fill="${o.cabelo}"/>
       <rect id="${id}_bR" x="216" y="160" width="44" height="10" rx="5" fill="${o.cabelo}"/></g>
      <g id="${id}_eyes">
       <ellipse cx="162" cy="200" rx="16" ry="20" fill="#fff"/><ellipse cx="238" cy="200" rx="16" ry="20" fill="#fff"/>
       <g id="${id}_pup"><circle cx="164" cy="203" r="9" fill="#151515"/><circle cx="240" cy="203" r="9" fill="#151515"/>
        <circle cx="167" cy="199" r="3" fill="#fff"/><circle cx="243" cy="199" r="3" fill="#fff"/></g>
      </g>
      <ellipse cx="140" cy="244" rx="16" ry="9" fill="rgba(255,90,80,.28)"/><ellipse cx="260" cy="244" rx="16" ry="9" fill="rgba(255,90,80,.28)"/>
      <path id="${id}_mN" d="M178 262 Q200 270 222 262" fill="none" stroke="#5A2A22" stroke-width="7" stroke-linecap="round"/>
      <path id="${id}_mF" d="M168 252 Q200 296 232 252 Z" fill="#5A2A22"/>
      <path id="${id}_mT" d="M176 276 Q200 254 224 276" fill="none" stroke="#5A2A22" stroke-width="7" stroke-linecap="round"/>
      <ellipse id="${id}_mS" cx="200" cy="270" rx="16" ry="20" fill="#5A2A22"/>
      <path id="${id}_sweat" d="M290 140 Q302 162 290 172 Q278 162 290 140 Z" fill="#8FD3FF"/>
      <g id="${id}_crown"><path d="M128 88 L148 18 L178 62 L200 6 L222 62 L252 18 L272 88 Z" fill="#FFC531" stroke="#B9831A" stroke-width="5" stroke-linejoin="round"/>
       <circle cx="200" cy="58" r="10" fill="#FF422A"/><circle cx="160" cy="70" r="7" fill="#FFFFFF"/><circle cx="240" cy="70" r="7" fill="#FFFFFF"/></g>
     </g>
    </g>
   </g>
  </g></svg>`;
  }
  function criar(sel, o) {
    const host = document.querySelector(sel), id = o.id;
    const wrap = document.createElement('div');
    wrap.id = id; wrap.style.cssText = `position:absolute;left:0;top:0;width:400px;height:760px;transform-origin:200px 740px`;
    wrap.innerHTML = svg(o); host.appendChild(wrap);
    const $ = s => '#' + id + '_' + s;
    const api = {
      el: '#' + id,
      andar(M, f0, f1, x0, x1, ease) { (api._walks = api._walks || []).push([f0, f1, x0, x1, ease]); },   // pode chamar várias vezes
      acenar(M, f0, f1) { api._wave = [f0, f1]; },
      pular(M, f) { (api._jumps = api._jumps || []).push(f); },
      amassar(M, f) { (api._squash = api._squash || []).push(f); },
      piscar(M, fs) { api._blinks = fs; },
      olhar(M, f, dx) { (api._looks = api._looks || []).push([f, dx]); },
      cara(M, f, tipo) { (api._faces = api._faces || []).push([f, tipo]); },
      suar(M, f0, f1) { api._sweat = [f0, f1]; },
      coroa(M, f) { api._crown = f; },
      tapar(M, f0, f1) { (api._ears = api._ears || []).push([f0, f1]); },   // tapa os ouvidos com as duas mãos de f0 a f1        // a coroa cai na cabeça no quadro f
      /* depois de marcar tudo, monta os trilhos (um por propriedade, sem tweens sobrepostos) */
      montar(M, dur) {
        // pivôs (no SVG o GSAP ignora o transform-origin do CSS): quadril, ombro, pescoço, centro
        gsap.set([$('legL'), $('legR')], { transformOrigin: '50% 0%' }); gsap.set([$('armL'), $('armR')], { transformOrigin: '50% 8%' });
        gsap.set($('head'), { transformOrigin: '50% 92%' }); gsap.set([$('bL'), $('bR'), $('eyes')], { transformOrigin: '50% 50%' });
        const L = { lp: [[0, 0]], rp: [[0, 0]], al: [[0, 0]], ar: [[0, 0]], bb: [[0, 0]] }, xs = [];
        (api._walks || []).sort((p, q) => p[0] - q[0]).forEach(([f0, f1, x0, x1, ease], wi) => {
          if (!wi) xs.push([0, x0]); xs.push([f0, x0], [f1, x1, ease || 'cruise']);
          [L.lp, L.rp, L.al, L.ar, L.bb].forEach(t => t.push([Math.max(1, f0 - 1), 0]));   // parado até começar a andar
          const step = 7;
          for (let f = f0, k = 0; f <= f1; f += step, k++) {
            const sg = k % 2 ? 1 : -1, end = f + step > f1;
            L.lp.push([f, end ? 0 : 18 * sg, 'softInOut']); L.rp.push([f, end ? 0 : -18 * sg, 'softInOut']);
            L.al.push([f, end ? 0 : -14 * sg, 'softInOut']); L.ar.push([f, end ? 0 : 14 * sg, 'softInOut']); L.bb.push([f, end ? 0 : (k % 2 ? -10 : 0), 'softInOut']);
          }
          [L.lp, L.rp, L.al, L.ar, L.bb].forEach(t => t.push([f1 + 1, 0]));
        });
        if (xs.length) M.kf('#' + id, 'x', xs);
        // braço direito: caminhada + aceno
        let ar = L.ar.slice();
        if (api._wave) { const [a, b] = api._wave; ar.push([a, 0], [a + 6, -150, 'softLand']); for (let f = a + 6, k = 0; f < b; f += 6, k++) ar.push([f, k % 2 ? -150 : -120, 'softInOut']); ar.push([b, -150], [b + 8, 0, 'softInOut']); }
        let al = L.al.slice();
        (api._ears || []).forEach(([a, b]) => { al.push([a, 0], [a + 5, 174, 'softLand'], [b, 174], [b + 6, 0, 'softInOut']); ar.push([a, 0], [a + 5, -174, 'softLand'], [b, -174], [b + 6, 0, 'softInOut']); });
        // pulos (corpo todo sobe) e amassadas (squash no chão)
        const ry = [[0, 0]], rs = [[0, 1]], rsx = [[0, 1]];
        (api._jumps || []).forEach(f => { ry.push([f, 0], [f + 4, 20, 'softInOut'], [f + 12, -160, 'softLand'], [f + 20, 0, 'gentleIn'], [f + 24, 0]); rs.push([f + 2, 1], [f + 4, .9], [f + 10, 1.08], [f + 20, 1], [f + 22, .88], [f + 28, 1, 'softLand']); rsx.push([f + 2, 1], [f + 4, 1.1], [f + 10, .94], [f + 20, 1], [f + 22, 1.12], [f + 28, 1, 'softLand']); });
        (api._squash || []).forEach(f => { rs.push([f, 1], [f + 3, .72, 'softLand'], [f + 16, 1, 'softLand']); rsx.push([f, 1], [f + 3, 1.25, 'softLand'], [f + 16, 1, 'softLand']); });
        const srt = a => a.sort((p, q) => p[0] - q[0]);
        M.kf($('root'), 'y', srt(ry)); M.kf($('root'), 'scaleY', srt(rs)); M.kf($('root'), 'scaleX', srt(rsx));
        gsap.set($('root'), { transformOrigin: '200px 740px' });
        M.kf($('legL'), 'rotation', L.lp); M.kf($('legR'), 'rotation', L.rp); M.kf($('armL'), 'rotation', srt(al)); M.kf($('armR'), 'rotation', srt(ar)); M.kf($('bob'), 'y', L.bb);
        // respiração e piscadas (vida mesmo parado)
        const br = [[0, 0]]; for (let f = 20; f < dur; f += 40) br.push([f, (f / 40) % 2 ? -4 : 0, 'softInOut']); M.kf($('torso'), 'y', br);
        const bl = [[0, 1]]; (api._blinks || []).forEach(f => bl.push([f, 1], [f + 2, .1], [f + 5, 1]));
        M.kf($('eyes'), 'scaleY', srt(bl));
        const lk = [[0, 0]]; (api._looks || []).forEach(([f, dx]) => lk.push([f, lk[lk.length - 1][1]], [f + 6, dx, 'softLand'])); M.kf($('pup'), 'x', lk);
        // expressões: boca + sobrancelhas + cabeça
        const faces = (api._faces || [[0, 'neutro']]).sort((p, q) => p[0] - q[0]);
        const M_OF = { neutro: 'mN', feliz: 'mF', triste: 'mT', susto: 'mS' };
        Object.values(M_OF).forEach(m => M.hide($(m), 0));
        faces.forEach(([f, t], i) => { const nx = faces[i + 1] ? faces[i + 1][0] : 1e9; M.show($(M_OF[t]), f, nx); });
        const bL = [[0, 0]], bR = [[0, 0]], by = [[0, 0]], hr = [[0, 0]];
        const B_OF = { neutro: [0, 0, 0, 0], feliz: [-6, 6, -6, 4], triste: [16, -16, 6, -6], susto: [-10, 10, -18, 0] };
        faces.forEach(([f, t]) => { const [l, r, y, h] = B_OF[t]; bL.push([f, bL[bL.length - 1][1]], [f + 6, l, 'softLand']); bR.push([f, bR[bR.length - 1][1]], [f + 6, r, 'softLand']); by.push([f, by[by.length - 1][1]], [f + 6, y, 'softLand']); hr.push([f, hr[hr.length - 1][1]], [f + 8, h, 'softLand']); });
        M.kf($('bL'), 'rotation', bL); M.kf($('bR'), 'rotation', bR); M.kf($('brows'), 'y', by); M.kf($('head'), 'rotation', hr);
        M.hide($('crown'), 0); if (api._crown != null) { const f = api._crown; M.show($('crown'), f); M.kf($('crown'), 'y', [[0, -700], [f, -700], [f + 9, 0, 'gentleIn'], [f + 12, -18, 'softLand'], [f + 18, 0, 'softLand']]); }
        M.hide($('sweat'), 0); if (api._sweat) { M.show($('sweat'), api._sweat[0], api._sweat[1]); M.kf($('sweat'), 'y', [[0, 0], [api._sweat[0], 0], [api._sweat[1], 60, 'gentleIn']]); }
      },
    };
    return api;
  }
  window.Personagem = { criar };
})();
