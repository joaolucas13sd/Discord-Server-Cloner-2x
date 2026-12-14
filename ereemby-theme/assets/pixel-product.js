/* Pixel Store — página de produto: busca de jogos (tolera erros de digitação)
   e trailer da Steam no lugar do banner ao escolher um jogo. */
(function () {
    'use strict';

    const PRODUCT = window.PRODUCT_DATA || {};
    const VARIANTS = PRODUCT.variants || [];
    const TRAILERS = window.PS_TRAILERS || {};
    const TRAILER_BASE = 'https://video.akamai.steamstatic.com/store_trailers/';
    const TRAILER_END = '/hls_264_master.m3u8';
    const HLS_SRC = 'https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js';

    // ── Busca ────────────────────────────────────────────────────────────
    function norm(s) {
        return String(s || '')
            .normalize('NFD').replace(/[̀-ͯ]/g, '')
            .toLowerCase()
            .replace(/&/g, ' and ')
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
    }

    // Distância de edição do padrão contra o começo do texto
    // (inserção, remoção, troca e letras invertidas contam 1 erro cada).
    function prefixDistance(p, t) {
        const m = p.length, n = t.length;
        if (!m) return 0;
        if (!n) return m;
        let prev2 = null;
        let prev = Array.from({ length: n + 1 }, (_, j) => j);
        for (let i = 1; i <= m; i++) {
            const cur = new Array(n + 1);
            cur[0] = i;
            for (let j = 1; j <= n; j++) {
                const cost = p[i - 1] === t[j - 1] ? 0 : 1;
                let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
                if (prev2 && j > 1 && p[i - 1] === t[j - 2] && p[i - 2] === t[j - 1]) {
                    v = Math.min(v, prev2[j - 2] + 1);
                }
                cur[j] = v;
            }
            prev2 = prev;
            prev = cur;
        }
        return Math.min.apply(null, prev);
    }

    // Compara o padrão começando em cada palavra do nome.
    function approxDistance(p, name) {
        const words = name.split(' ').filter(Boolean);
        let best = Infinity;
        for (let i = 0; i < words.length && best > 0; i++) {
            best = Math.min(best, prefixDistance(p, words.slice(i).join('')));
        }
        return best;
    }

    function allowed(len) {
        if (len <= 3) return 0;
        if (len <= 5) return 1;
        if (len <= 8) return 2;
        return Math.floor(len / 4) + 1;
    }

    // Menor = melhor. Infinity = não combina.
    function score(query, name) {
        const q = norm(query), n = norm(name);
        if (!q) return 0;
        if (n.startsWith(q)) return 0;
        if (n.includes(q)) return 0.5;

        const qc = q.replace(/ /g, ''), nc = n.replace(/ /g, '');
        if (nc.includes(qc)) return 0.7;

        // Sigla: "gta" → Grand Theft Auto, "rdr" → Red Dead Redemption
        const initials = n.split(' ').map(w => w[0] || '').join('');
        if (qc.length >= 2 && initials.includes(qc)) return 0.8;

        let best = Infinity;

        const whole = approxDistance(qc, n);
        if (whole <= allowed(qc.length)) best = 1 + whole;

        // Palavra por palavra (aceita ordem trocada: "storm naruto")
        const words = q.split(' ').filter(Boolean);
        if (words.length > 1) {
            let sum = 0, ok = true;
            for (const w of words) {
                const d = n.includes(w) ? 0 : approxDistance(w, n);
                if (d > allowed(w.length)) { ok = false; break; }
                sum += d;
            }
            if (ok) best = Math.min(best, 1 + sum);
        }
        return best;
    }

    function initSearch() {
        const input = document.getElementById('ps-variant-search');
        const list = document.getElementById('variants-list');
        if (!input || !list) return;
        const empty = document.getElementById('ps-vsearch-empty');
        const count = document.getElementById('ps-vsearch-count');
        const buttons = Array.from(list.querySelectorAll('.variant-btn'));
        const names = buttons.map(b => {
            const idx = parseInt(b.dataset.variantIndex, 10);
            return (VARIANTS[idx] && VARIANTS[idx].name) || (b.querySelector('p') || {}).textContent || '';
        });

        let timer = null;
        function run() {
            const q = input.value;
            let shown = 0;
            buttons.forEach((b, i) => {
                const s = score(q, names[i]);
                const ok = s !== Infinity;
                b.style.display = ok ? '' : 'none';
                b.style.order = ok && q.trim() ? String(Math.round(s * 100) * 1000 + i) : '';
                if (ok) shown++;
            });
            if (empty) empty.classList.toggle('hidden', shown > 0);
            if (count) count.textContent = q.trim() ? `${shown} de ${buttons.length}` : `${buttons.length} opções`;
            list.scrollTop = 0;
        }
        input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 120); });
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const first = buttons
                    .filter(b => b.style.display !== 'none')
                    .sort((a, b) => (parseInt(a.style.order || 0, 10) - parseInt(b.style.order || 0, 10)))[0];
                if (first) first.click();
            }
        });
    }

    // ── Trailer ──────────────────────────────────────────────────────────
    let hlsLoader = null;
    let hlsInstance = null;

    function loadHls() {
        if (window.Hls) return Promise.resolve(window.Hls);
        if (hlsLoader) return hlsLoader;
        hlsLoader = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = HLS_SRC;
            s.onload = () => resolve(window.Hls);
            s.onerror = reject;
            document.head.appendChild(s);
        });
        return hlsLoader;
    }

    function variantImage(v) {
        if (!v) return '';
        if (Array.isArray(v.images) && v.images.length) return v.images[0];
        return v.icon || v.image || '';
    }

    function appIdOf(v) {
        const m = variantImage(v).match(/\/apps\/(\d+)\//);
        return m ? m[1] : null;
    }

    function getFrame() {
        const img = document.getElementById('main-product-image');
        return img ? img.closest('.pixel-product-frame') : null;
    }

    function removeTrailer() {
        if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
        const video = document.getElementById('ps-trailer');
        if (video) { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); }
        const img = document.getElementById('main-product-image');
        if (img) img.style.visibility = '';
    }

    function showTrailer(v) {
        const frame = getFrame();
        const img = document.getElementById('main-product-image');
        const appid = appIdOf(v);
        const path = appid && TRAILERS[appid];
        removeTrailer();
        if (!frame || !path) return;

        const url = TRAILER_BASE + path + TRAILER_END;
        const video = document.createElement('video');
        video.id = 'ps-trailer';
        video.className = 'ps-trailer';
        video.muted = true;
        video.autoplay = true;
        video.loop = true;
        video.controls = true;
        video.playsInline = true;
        video.setAttribute('playsinline', '');
        video.setAttribute('preload', 'auto');
        const poster = variantImage(v);
        if (poster) video.poster = poster;
        frame.appendChild(video);
        if (img) img.style.visibility = 'hidden';

        const fail = () => { if (document.getElementById('ps-trailer') === video) removeTrailer(); };
        const play = () => { const p = video.play(); if (p && p.catch) p.catch(() => {}); };

        if (video.canPlayType('application/vnd.apple.mpegurl')) {
            video.src = url;
            video.addEventListener('error', fail, { once: true });
            play();
            return;
        }
        loadHls().then(Hls => {
            if (document.getElementById('ps-trailer') !== video) return;
            if (!Hls || !Hls.isSupported()) { fail(); return; }
            hlsInstance = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 20 });
            hlsInstance.on(Hls.Events.ERROR, (_, data) => { if (data && data.fatal) fail(); });
            hlsInstance.loadSource(url);
            hlsInstance.attachMedia(video);
            hlsInstance.on(Hls.Events.MANIFEST_PARSED, play);
        }).catch(fail);
    }

    function initTrailer() {
        if (!VARIANTS.length) return;
        // Abriu o link de um jogo específico (ex.: banner da home): mostra o trailer.
        const last = window.location.pathname.split('/').filter(Boolean).pop();
        const linked = VARIANTS.find(v => String(v.id) === last);
        if (linked && appIdOf(linked)) setTimeout(() => showTrailer(linked), 300);
        document.addEventListener('click', e => {
            const t = e.target;
            if (t.closest && t.closest('.product-thumb')) { removeTrailer(); return; }
            const btn = t.closest && t.closest('.variant-btn');
            if (!btn) return;
            const idx = parseInt(btn.dataset.variantIndex, 10);
            const v = VARIANTS[idx];
            if (!appIdOf(v)) return; // só para jogos da Steam
            setTimeout(() => {
                showTrailer(v);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }, 0);
        });
    }

    function init() { initSearch(); initTrailer(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
