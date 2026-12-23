/**
 * A página da Lista de espera (/admin/lista-de-espera), no visual da loja: fundo preto, cartões #131416, roxo nos botões
 * e amarelo nos destaques, fonte Inter. Ela não traz nenhum dado: tudo vem de /admin/lista-de-espera/api, com a sessão.
 * O que vem do banco entra sempre como texto (textContent), nunca como HTML.
 */

const CSS = String.raw`
:root{--bg:#0c0d0f;--sup:#131416;--sup2:#18191c;--sup3:#222428;--borda:#262628;--borda2:#32343a;--txt:#f4f4f5;--txt2:#a2a4aa;--txt3:#8a8c93;--roxo:#984AF6;--grad:linear-gradient(90deg,#984AF6,#7B35D9);--ama:#FBD920;--s1:#984AF6;--s2:#00A3A3;--s3:#E0701A;--alta:#ef4444;--media:#fada15;--baixa:#4ade80;color-scheme:dark}
*{box-sizing:border-box;margin:0}
html{background:var(--bg)}
body{min-height:100vh;background:var(--bg);color:var(--txt);font:400 14px/1.5 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased}
[hidden]{display:none!important}
button,input,select{font:inherit;color:inherit}
a{color:var(--ama)}
:focus-visible{outline:2px solid var(--ama);outline-offset:2px}
.topo{position:sticky;top:0;z-index:5;border-bottom:1px solid var(--borda);background:var(--bg)}
.topo>div,.pagina{width:100%;max-width:1240px;margin:0 auto;padding:0 20px}
.topo>div{display:flex;align-items:center;gap:12px;min-height:64px}
.topo img{width:36px;height:36px;border-radius:10px;object-fit:cover;background:var(--sup2)}
.topo b{display:block;font-weight:800;font-size:15px;line-height:1.25}
.topo small{color:var(--txt2)}
.topo .fim{margin-left:auto;display:flex;align-items:center;gap:8px}
.pagina{padding-top:24px;padding-bottom:56px;display:grid;grid-template-columns:minmax(0,1fr);gap:28px}
h1{font-size:26px;font-weight:800;letter-spacing:-.02em;line-height:1.2}
h2{font-size:18px;font-weight:800;letter-spacing:-.01em}
h3{font-size:14px;font-weight:700}
.sub{color:var(--txt2);margin-top:4px}
.bt{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--borda2);background:var(--sup2);font-weight:600;cursor:pointer;white-space:nowrap;text-decoration:none;color:var(--txt)}
.bt:hover{background:var(--sup3)}
.bt:disabled{opacity:.45;cursor:default}
.bt.p{border-color:transparent;background:var(--grad);color:#fff}
.bt.s{min-height:32px;padding:0 10px;font-size:13px}
.cartao{min-width:0;padding:18px;border:1px solid var(--borda);border-radius:16px;background:var(--sup)}
.linha{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.linha.entre{justify-content:space-between}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.kpi span{color:var(--txt2);font-size:13px}
.kpi strong{display:block;margin:4px 0 2px;font-size:30px;font-weight:800;letter-spacing:-.03em;line-height:1.1}
.kpi small{color:var(--txt3)}
.kpi.d strong{color:var(--ama)}
.dois{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.rank{list-style:none;padding:0;margin-top:12px;display:grid;grid-template-columns:minmax(0,1fr);gap:4px}
.rank button{display:flex;align-items:center;gap:12px;width:100%;padding:9px 10px;border:1px solid transparent;border-radius:12px;background:none;text-align:left;cursor:pointer}
.rank button:hover{border-color:var(--borda2);background:var(--sup2)}
.rank i{flex:none;width:28px;text-align:center;font-style:normal;font-weight:800;color:var(--txt2)}
.rank i.m{font-size:20px}
.nome{flex:1;min-width:0}
.nome b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.nome small{color:var(--txt2)}
.num{font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}
.foto{flex:none;width:44px;height:44px;border-radius:10px;object-fit:cover;background:var(--sup3);display:block}
.foto.g{width:96px;height:96px;border-radius:14px}
.sel{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-size:13px;color:var(--txt)}
.sel::before{content:"";width:9px;height:9px;border-radius:50%;background:var(--txt3)}
.sel.alta::before{background:var(--alta);border-radius:2px;transform:rotate(45deg)}
.sel.media::before{background:var(--media);border-radius:2px}
.sel.baixa::before,.sel.ok::before{background:var(--baixa)}
.sel.fora::before,.sel.falhou::before{background:var(--alta)}
.sel.espera::before{background:var(--ama)}
.intel{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.intel ol{list-style:none;padding:0;margin-top:10px;display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.intel li button{display:block;width:100%;border:0;padding:0;background:none;text-align:left;cursor:pointer}
.intel li b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.intel li button:hover b{text-decoration:underline}
.intel li small,.nota{color:var(--txt2);font-size:13px}
.vazio{padding:22px 0;text-align:center;color:var(--txt2)}
.aba{display:inline-flex;padding:3px;border:1px solid var(--borda2);border-radius:12px;background:var(--sup2)}
.aba button{min-height:32px;padding:0 12px;border:0;border-radius:9px;background:none;color:var(--txt2);font-weight:600;cursor:pointer}
.aba button[aria-pressed=true]{background:var(--grad);color:#fff}
.campo{min-height:38px;padding:0 12px;border:1px solid var(--borda2);border-radius:10px;background:var(--sup2)}
.campo::placeholder{color:var(--txt3)}
input.busca{flex:1 1 220px;min-width:0}
label.f{display:grid;gap:4px;color:var(--txt2);font-size:13px}
.tab{overflow-x:auto;margin:12px -18px 0;padding:0 18px}
table{width:100%;border-collapse:collapse}
th{padding:8px 10px;border-bottom:1px solid var(--borda2);color:var(--txt2);font-size:12px;font-weight:600;text-align:left;white-space:nowrap}
td:last-child{min-width:130px}
td{padding:10px;border-bottom:1px solid var(--borda);vertical-align:middle}
tbody tr:last-child td{border-bottom:0}
th.n,td.n{text-align:right;font-variant-numeric:tabular-nums}
tr.abre{cursor:pointer}
tr.abre:hover td{background:var(--sup2)}
td .prod{display:flex;align-items:center;gap:12px;min-width:220px;border:0;padding:0;background:none;text-align:left;cursor:pointer;font-weight:600}
code{font:500 13px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--txt)}
.graf{position:relative;margin-top:14px}
.graf svg{display:block;width:100%;height:auto;overflow:visible}
.graf text{fill:var(--txt2);font:500 11px Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.dica{position:absolute;top:0;left:0;z-index:2;padding:8px 10px;border:1px solid var(--borda2);border-radius:10px;background:var(--sup3);pointer-events:none;white-space:nowrap;font-size:13px}
.dica div{display:flex;align-items:center;gap:7px}
.dica b{font-weight:700}
.leg{display:flex;flex-wrap:wrap;gap:14px;color:var(--txt2);font-size:13px}
.leg span,.leg-i{display:inline-flex;align-items:center;gap:6px}
.q{flex:none;width:10px;height:10px;border-radius:3px}
.q.s1{background:var(--s1)}.q.s2{background:var(--s2)}.q.s3{background:var(--s3)}
.barras{display:grid;gap:10px;margin-top:14px}
.barras div.b{display:grid;grid-template-columns:minmax(0,38%) minmax(0,1fr) auto;align-items:center;gap:10px;border-radius:8px}
.barras div.b span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--txt2)}
.barras div.b i{display:block;height:18px;min-width:3px;border-radius:0 4px 4px 0;background:var(--s1)}
.barras div.b:hover i{filter:brightness(1.2)}
.barras div.b strong{font-variant-numeric:tabular-nums}
.aviso{padding:12px 14px;border:1px solid var(--borda2);border-left:3px solid var(--ama);border-radius:10px;background:var(--sup2)}
.aviso.e{border-left-color:var(--alta)}
dl+p{margin-top:14px}
.filtros{margin-top:12px}
.rola .tab{max-height:440px;overflow:auto}
.rola th{position:sticky;top:0;background:var(--sup)}
dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-top:16px}
dt{color:var(--txt2);font-size:13px}
dd{font-weight:700;font-size:16px}
dialog{width:min(520px,calc(100vw - 24px));margin:auto;padding:22px;border:1px solid var(--borda2);border-radius:16px;background:var(--sup);color:var(--txt)}
dialog::backdrop{background:rgba(0,0,0,.72)}
dialog form{display:grid;gap:14px;margin-top:14px}
.porta{max-width:460px;margin:14vh auto 0;text-align:center;display:grid;gap:12px;justify-items:center}
.atual{opacity:.55;transition:opacity .15s}
@media (max-width:1000px){.kpis,.intel{grid-template-columns:repeat(2,minmax(0,1fr))}.dois{grid-template-columns:minmax(0,1fr)}dl{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.topo>div,.pagina{padding-left:14px;padding-right:14px}.topo small.quem{display:none}h1{font-size:22px}.kpi strong{font-size:25px}.cartao{padding:14px}.tab{margin:12px -14px 0;padding:0 14px}.intel{grid-template-columns:minmax(0,1fr)}.filtros .campo{flex:1 1 44%;min-width:0}.rank i{width:22px}.aba{display:flex;width:100%}.aba button{flex:1;padding:0 6px;font-size:13px}.nome b{white-space:normal}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

const JS = String.raw`
(function () {
	'use strict';
	var API = '/admin/lista-de-espera/api/', app = document.getElementById('app'), fim = document.getElementById('fim');
	var S = { periodo: '30', geral: null, filtro: { busca: '', categoria: '', situacao: 'espera', prioridade: '', ordem: 'mais', pagina: 1 }, produto: null, det: null, vez: 0 };
	var NIVEL = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
	var SITUACAO = { esperando: ['Esperando', 'espera'], notificado: ['Avisado', 'ok'], cancelado: ['Cancelado', ''] };

	function el(tag, props) {
		var e = document.createElement(tag), i, k;
		for (k in props || {}) {
			var v = props[k];
			if (v === undefined || v === null || v === false) continue;
			if (k === 'classe') e.className = v; else if (k === 'texto') e.textContent = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
		}
		for (i = 2; i < arguments.length; i++) por(e, arguments[i]);
		return e;
	}
	function por(e, x) { if (Array.isArray(x)) x.forEach(function (y) { por(e, y); }); else if (x !== null && x !== undefined && x !== false) e.appendChild(typeof x === 'object' ? x : document.createTextNode(String(x))); }
	function sv(tag, props, filhos) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in props) e.setAttribute(k, props[k]); (filhos || []).forEach(function (f) { por(e, f); }); return e; }
	function num(n) { return Number(n || 0).toLocaleString('pt-BR'); }
	function conta(n, um, varios) { return num(n) + ' ' + (n === 1 ? um : varios); }
	var TZ = 'America/Sao_Paulo';
	function dia(ms, ano) { return new Date(ms).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: ano ? 'numeric' : undefined }); }
	function hora(ms) { return ms ? dia(ms, true) + ' às ' + new Date(ms).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—'; }
	function ha(ms, agora) { var d = Math.floor((agora - ms) / 864e5); if (d >= 1) return conta(d, 'dia', 'dias'); var h = Math.floor((agora - ms) / 36e5); return h >= 1 ? conta(h, 'hora', 'horas') : 'menos de 1 hora'; }

	function pede(rota, corpo) {
		return fetch(API + rota, { method: corpo ? 'POST' : 'GET', headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined, credentials: 'same-origin', cache: 'no-store' })
			.then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, st: r.status, d: d }; }); }, function () { return { ok: false, st: 0, d: {} }; })
			.then(function (r) { if (!r.ok && !r.d.erro) r.d.erro = r.st ? 'O painel respondeu com o erro ' + r.st + '.' : 'Sem conexão. Confira a internet e tente de novo.'; if (r.st === 401 && rota !== 'entrar') porta(r.d.erro); return r; });
	}
	function busca(o) { return Object.keys(o).filter(function (k) { return o[k] !== ''; }).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }

	// ───── entrada ─────
	function porta(motivo) {
		S.geral = null; S.produto = null; fim.replaceChildren();
		app.replaceChildren(el('div', { classe: 'cartao porta' }, el('h1', { texto: 'Lista de espera' }), el('p', { classe: 'sub', texto: motivo || 'Só a equipe entra aqui.' }), el('p', { classe: 'nota', texto: 'No Discord, abra /painel, toque em Configurações, Avisos de restock, Lista de espera e depois em Abrir no navegador.' })));
	}
	function erro(r, denovo) { return el('div', { classe: 'aviso e', role: 'alert' }, el('p', { texto: r.d.erro }), el('button', { classe: 'bt s', type: 'button', texto: 'Tentar de novo', onclick: denovo })); }
	function cabeca() {
		fim.replaceChildren(el('button', { classe: 'bt s', type: 'button', texto: 'Prioridade', onclick: criterios }), el('button', { classe: 'bt s', type: 'button', texto: 'Registro', onclick: operacoes }), el('button', { classe: 'bt s', type: 'button', texto: 'Sair', onclick: function () { pede('sair', {}).then(function (r) { if (r.ok) porta('Você saiu do painel.'); }); } }));
		var l = document.getElementById('logo'); if (S.geral.logo && !l.src) { l.addEventListener('load', function () { l.hidden = false; }); l.src = S.geral.logo; }
	}

	// ───── peças ─────
	function foto(i, g) { var k = 'foto' + (g ? ' g' : ''), vazia = el('span', { classe: k }); if (!i.imagem) return vazia; var f = el('img', { classe: k, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', src: i.imagem }); f.addEventListener('error', function () { f.replaceWith(vazia); }); return f; }
	function nivel(p) { return p.nivel ? el('span', { classe: 'sel ' + p.nivel, title: p.motivo, texto: NIVEL[p.nivel] }) : el('span', { classe: 'nota', title: p.motivo, texto: '—' }); }
	function estoque(i) { return i.estoque === null ? (i.disponivel ? 'Sem limite' : '0') : num(i.estoque); }
	function status(i) { return !i.ativo ? el('span', { classe: 'sel', texto: 'Fora da loja' }) : i.disponivel ? el('span', { classe: 'sel ok', texto: 'Em estoque' }) : el('span', { classe: 'sel fora', texto: 'Esgotado' }); }
	function tendencia(t) { return t.sentido === null ? 'Dados insuficientes' : { subindo: '↑ Subindo', caindo: '↓ Caindo', estavel: '→ Estável' }[t.sentido]; }
	function periodo(quando) { return el('div', { classe: 'aba', role: 'group', 'aria-label': 'Período' }, [['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['tudo', 'Tudo']].map(function (p) { return el('button', { type: 'button', 'aria-pressed': String(S.periodo === p[0]), texto: p[1], onclick: function () { S.periodo = p[0]; quando(); } }); })); }
	function paginas(r, ir) { return r.paginas > 1 && el('div', { classe: 'linha entre' }, el('button', { classe: 'bt s', type: 'button', disabled: r.pagina <= 1, texto: '← Anterior', onclick: function () { ir(r.pagina - 1); } }), el('span', { classe: 'nota', texto: 'Página ' + num(r.pagina) + ' de ' + num(r.paginas) }), el('button', { classe: 'bt s', type: 'button', disabled: r.pagina >= r.paginas, texto: 'Próxima →', onclick: function () { ir(r.pagina + 1); } })); }
	function tabela(cols, linhas) { return el('div', { classe: 'tab' }, el('table', {}, el('thead', {}, el('tr', {}, cols.map(function (c) { return el('th', { classe: c[1], scope: 'col', texto: c[0] }); }))), el('tbody', {}, linhas))); }
	function linha(cols, celulas, abre) { return el('tr', abre ? { classe: 'abre', onclick: abre } : {}, celulas.map(function (c, i) { return el('td', { classe: cols[i][1] }, c); })); }
	function escolha(rotulo, valor, opcoes, muda) { var s = el('select', { classe: 'campo', 'aria-label': rotulo, onchange: function () { muda(s.value); } }, opcoes.map(function (o) { return el('option', { value: o[0], texto: o[1] }); })); s.value = valor; return s; }

	// ───── gráficos ─────
	function quadro(titulo, sub, dados, cols, desenho, legenda) {
		var c = el('section', { classe: 'cartao' }), corpo = el('div'), emTabela = false;
		var b = dados.length > 0 && el('button', { classe: 'bt s', type: 'button', texto: 'Ver tabela', onclick: function () { emTabela = !emTabela; b.textContent = emTabela ? 'Ver gráfico' : 'Ver tabela'; pinta(); } });
		function pinta() { corpo.replaceChildren(!dados.length ? el('p', { classe: 'vazio', texto: 'Ainda não há dados neste período.' }) : emTabela ? tabela(cols, dados.map(function (d) { return linha(cols, cols.map(function (k) { return k[2](d); })); })) : desenho()); }
		por(c, [el('div', { classe: 'linha entre' }, el('div', {}, el('h3', { texto: titulo }), el('p', { classe: 'nota', texto: sub })), b), dados.length > 0 && legenda]);
		c.appendChild(corpo); pinta(); return c;
	}
	function eixo(max) { var p = Math.pow(10, Math.floor(Math.log10(Math.max(1, max)))), t = [1, 2, 5, 10].map(function (m) { return m * p; }).find(function (x) { return max <= x * 4; }) / 1; t = Math.max(1, t); while (t > 1 && max <= t * 2) { var m = t / 2; if (m !== Math.floor(m)) break; t = m; } return { passo: t, topo: Math.max(t, Math.ceil(max / t) * t) }; }
	function intervalo(d) { return d.ate > d.dia ? dia(d.dia) + ' a ' + dia(d.ate) : dia(d.dia, true); }
	/** Um gráfico no tempo: linha (um saldo) ou colunas empilhadas (contagens por dia). */
	function noTempo(dados, series, linhaSo) {
		var caixa = el('div', { classe: 'graf' });
		function desenha(L) {
			var A = 220, E = 40, D = 12, T = 12, B = 26, w = L - E - D, h = A - T - B, n = dados.length;
			var tot = dados.map(function (d) { return series.reduce(function (s, x) { return s + d[x.k]; }, 0); }), ax = eixo(Math.max.apply(null, tot));
			var x = linhaSo ? function (i) { return E + (n === 1 ? w / 2 : i * w / (n - 1)); } : function (i) { return E + (i + .5) * w / n; }, y = function (v) { return T + h - v / ax.topo * h; };
			var g = sv('svg', { viewBox: '0 0 ' + L + ' ' + A, role: 'img', tabindex: '0', 'aria-label': series.map(function (s) { return s.nome; }).join(' e ') + ', de ' + dia(dados[0].dia, true) + ' a ' + dia(dados[n - 1].ate, true) + '. Use as setas para ver cada ponto.' });
			for (var v = 0; v <= ax.topo; v += ax.passo) { g.appendChild(sv('line', { x1: E, x2: L - D, y1: y(v), y2: y(v), stroke: v ? '#262628' : '#4a4d55', 'stroke-width': 1 })); g.appendChild(sv('text', { x: E - 8, y: y(v) + 4, 'text-anchor': 'end' }, [num(v)])); }
			var cada = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 70))));
			for (var i = n - 1; i >= 0; i -= cada) g.appendChild(sv('text', { x: x(i), y: A - 6, 'text-anchor': n > 1 && linhaSo && i === n - 1 ? 'end' : 'middle' }, [dia(dados[i].dia)]));
			if (linhaSo) {
				var s = series[0], pts = dados.map(function (d, i) { return x(i).toFixed(1) + ' ' + y(d[s.k]).toFixed(1); });
				if (n > 1) { g.appendChild(sv('path', { d: 'M' + x(0) + ' ' + y(0) + 'L' + pts.join('L') + 'L' + x(n - 1) + ' ' + y(0) + 'Z', fill: s.cor, 'fill-opacity': .1 })); g.appendChild(sv('path', { d: 'M' + pts.join('L'), fill: 'none', stroke: s.cor, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })); }
				g.appendChild(sv('circle', { cx: x(n - 1), cy: y(dados[n - 1][s.k]), r: 4, fill: s.cor, stroke: '#131416', 'stroke-width': 2 }));
			} else {
				var lb = Math.max(2, Math.min(24, w / n - 2));
				dados.forEach(function (d, i) {
					var base = 0, cheias = series.filter(function (s) { return d[s.k] > 0; });
					cheias.forEach(function (s, j) {
						var ultimo = j === cheias.length - 1, alto = y(base) - y(base + d[s.k]), y1 = y(base + d[s.k]), folga = j && alto > 4 ? 2 : 0, r = ultimo ? Math.min(4, lb / 2, alto) : 0, a = x(i) - lb / 2, z = y1 + alto - folga;
						g.appendChild(sv('path', { d: 'M' + a + ' ' + z + 'V' + (y1 + r) + 'Q' + a + ' ' + y1 + ' ' + (a + r) + ' ' + y1 + 'H' + (a + lb - r) + 'Q' + (a + lb) + ' ' + y1 + ' ' + (a + lb) + ' ' + (y1 + r) + 'V' + z + 'Z', fill: s.cor }));
						base += d[s.k];
					});
				});
			}
			var mira = sv('line', { y1: T, y2: T + h, stroke: '#a2a4aa', 'stroke-width': 1, visibility: 'hidden' }), ponto = sv('circle', { r: 5, fill: series[0].cor, stroke: '#131416', 'stroke-width': 2, visibility: 'hidden' }), dica = el('div', { classe: 'dica', hidden: true }), atual = n - 1;
			g.appendChild(mira); if (linhaSo) g.appendChild(ponto);
			function mostra(i) {
				atual = Math.max(0, Math.min(n - 1, i)); var d = dados[atual], cx = x(atual);
				mira.setAttribute('x1', cx); mira.setAttribute('x2', cx); mira.setAttribute('visibility', 'visible');
				if (linhaSo) { ponto.setAttribute('cx', cx); ponto.setAttribute('cy', y(d[series[0].k])); ponto.setAttribute('visibility', 'visible'); }
				dica.replaceChildren(el('div', { classe: 'nota', texto: intervalo(d) })); series.forEach(function (s) { dica.appendChild(el('div', {}, el('i', { classe: 'q ' + s.q }), el('b', { texto: num(d[s.k]) }), el('span', { classe: 'nota', texto: s.nome }))); });
				dica.hidden = false; var e = caixa.clientWidth / L, px = cx * e, lado = px + dica.offsetWidth + 16 > caixa.clientWidth ? px - dica.offsetWidth - 12 : px + 12; dica.style.transform = 'translate(' + Math.max(0, lado) + 'px,8px)';
			}
			function some() { dica.hidden = true; mira.setAttribute('visibility', 'hidden'); ponto.setAttribute('visibility', 'hidden'); }
			g.addEventListener('pointermove', function (ev) { var r = g.getBoundingClientRect(), px = (ev.clientX - r.left) * L / r.width; mostra(linhaSo ? Math.round((px - E) / (n === 1 ? w : w / (n - 1))) : Math.floor((px - E) / (w / n))); });
			g.addEventListener('pointerleave', some); g.addEventListener('focus', function () { if (g.matches(':focus-visible')) mostra(atual); }); g.addEventListener('blur', some);
			g.addEventListener('keydown', function (ev) { if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); mostra(atual + (ev.key === 'ArrowLeft' ? -1 : 1)); } });
			caixa.replaceChildren(g, dica);
		}
		var largura = 0; new ResizeObserver(function () { var l = Math.round(caixa.clientWidth); if (l && l !== largura) { largura = l; desenha(Math.max(280, l)); } }).observe(caixa);
		return caixa;
	}
	function barras(dados) { var max = Math.max.apply(null, dados.map(function (d) { return d.n; })), tot = dados.reduce(function (s, d) { return s + d.n; }, 0); return el('div', { classe: 'barras' }, dados.map(function (d) { var i = el('i'); i.style.width = d.n / max * 100 + '%'; return el('div', { classe: 'b', title: d.nome + ': ' + conta(d.n, 'pedido', 'pedidos') + ' (' + Math.round(d.n / tot * 100) + '%)' }, el('span', { texto: d.nome }), el('div', {}, i), el('strong', { texto: num(d.n) })); })); }
	var ESPERA = { k: 'espera', nome: 'esperando', cor: '#984AF6', q: 's1' }, PEDIDOS = { k: 'pedidos', nome: 'pedidos novos', cor: '#984AF6', q: 's1' }, ENVIOS = [{ k: 'enviadas', nome: 'enviadas', cor: '#00A3A3', q: 's2' }, { k: 'falhas', nome: 'com falha', cor: '#E0701A', q: 's3' }];
	var COL_N = [['Nome', '', function (d) { return d.nome; }], ['Pedidos', 'n', function (d) { return num(d.n); }]];
	function colDia(series) { return [['Dia', '', intervalo]].concat(series.map(function (s) { return [s.nome[0].toUpperCase() + s.nome.slice(1), 'n', function (d) { return num(d[s.k]); }]; })); }
	function grafEspera(d) { return quadro('Interessados ao longo do tempo', 'Quantos esperavam no fim de cada dia', d, colDia([ESPERA]), function () { return noTempo(d, [ESPERA], true); }); }

	// ───── visão geral ─────
	function geral() {
		var vez = ++S.vez; S.produto = null; app.classList.add('atual');
		return pede('geral?periodo=' + S.periodo).then(function (r) {
			if (vez !== S.vez) return; app.classList.remove('atual');
			if (!r.ok) { if (r.st !== 401) app.replaceChildren(erro(r, geral)); return; }
			S.geral = r.d; cabeca(); var d = r.d, t = d.totais, g = d.graficos, tab = el('div');
			app.replaceChildren(
				el('div', {}, el('h1', { texto: 'Lista de espera' }), el('p', { classe: 'sub', texto: d.comecou ? 'Quem está esperando cada produto voltar. Números de agora, com pedidos desde ' + dia(d.comecou, true) + '.' : 'Ainda ninguém pediu para ser avisado. Os números aparecem aqui assim que o primeiro cliente tocar em Avise-me no site.' })),
				el('section', { classe: 'kpis', 'aria-label': 'Resumo' }, kpi('Esperando agora', t.esperando, conta(t.pessoas, 'cliente', 'clientes') + ' em ' + conta(t.produtos, 'produto', 'produtos'), true), kpi('Prioridade alta', t.prioridades.alta, num(t.prioridades.media) + ' em média, ' + num(t.prioridades.baixa) + ' em baixa'), kpi('Avisos enviados', t.enviadas, conta(t.falhas, 'falha', 'falhas') + ' no envio'), kpi('Reposições', t.reposicoes, conta(t.esgotados, 'produto esgotado', 'produtos esgotados') + ' agora')),
				el('section', { classe: 'cartao' }, el('h2', { texto: 'Mais desejados agora' }), el('p', { classe: 'nota', texto: 'Produtos com mais clientes esperando.' }), d.ranking.length ? el('ol', { classe: 'rank' }, d.ranking.map(function (i, n) { return el('li', {}, el('button', { type: 'button', onclick: function () { abrir(i.id); } }, el('i', { classe: n < 3 ? 'm' : '', texto: n < 3 ? ['🥇', '🥈', '🥉'][n] : n + 1 }), foto(i), el('span', { classe: 'nome' }, el('b', { texto: i.nome }), el('small', { texto: (i.categoria || 'Sem categoria') + ' · ' + tendencia(i.tendencia) })), nivel(i.prioridade), el('span', { classe: 'num', texto: conta(i.espera, 'cliente', 'clientes') }))); })) : el('p', { classe: 'vazio', texto: 'Ninguém está esperando por um produto agora.' })),
				inteligencia(d),
				el('div', { classe: 'linha entre' }, el('h2', { texto: 'Gráficos' }), periodo(geral)),
				el('div', { classe: 'dois' }, grafEspera(g.espera),
					quadro('Avisos enviados', 'DMs por dia', g.envios, colDia(ENVIOS), function () { return noTempo(g.envios, ENVIOS); }, el('div', { classe: 'leg' }, ENVIOS.map(function (s) { return el('span', {}, el('i', { classe: 'q ' + s.q }), s.nome); }))),
					quadro('Produtos mais desejados', 'Pedidos feitos no período', g.desejados, COL_N, function () { return barras(g.desejados); }),
					quadro('Pedidos por categoria', 'Pedidos feitos no período', g.categorias, COL_N, function () { return barras(g.categorias); })),
				tab);
			produtos(tab);
		});
	}
	function kpi(nome, n, sub, destaque) { return el('div', { classe: 'cartao kpi' + (destaque ? ' d' : '') }, el('span', { texto: nome }), el('strong', { texto: num(n) }), el('small', { texto: sub })); }
	function inteligencia(d) {
		var I = d.inteligencia, falta = 'Dados insuficientes: preciso de 14 dias de histórico.';
		function lista(titulo, itens, sub, vazio) { return el('section', { classe: 'cartao' }, el('h3', { texto: titulo }), itens.length ? el('ol', {}, itens.map(function (i) { return el('li', {}, el('button', { type: 'button', onclick: function () { abrir(i.id); } }, el('b', { texto: i.nome }), el('small', { texto: sub(i) }))); })) : el('p', { classe: 'nota', texto: vazio })); }
		return el('div', { classe: 'intel' },
			lista('Há mais tempo esgotados', I.tempo, function (i) { return 'Esgotado há ' + ha(i.esgotado_em, d.agora) + ' · ' + num(i.espera) + ' esperando'; }, 'Nenhum produto esgotado.'),
			lista('Mais pedidos em 7 dias', I.recentes, function (i) { return conta(i.novos, 'pedido novo', 'pedidos novos'); }, 'Nenhum pedido nos últimos 7 dias.'),
			lista('Maior crescimento', I.crescimento, function (i) { return i.tendencia.texto; }, I.semTendencia ? falta : 'Nenhum produto com os pedidos crescendo.'),
			lista('Muita procura, pouca reposição', I.poucas, function (i) { return conta(i.total, 'pedido', 'pedidos') + ' e ' + conta(i.reposicoes, 'reposição', 'reposições'); }, 'Nenhum produto nessa situação.'));
	}

	// ───── tabela ─────
	function produtos(raiz) {
		var F = S.filtro, corpo = el('div'), total = el('p', { classe: 'nota' }), espera = 0, vez = 0;
		function muda(k) { return function (v) { F[k] = v; F.pagina = 1; carrega(); }; }
		var b = el('input', { classe: 'campo busca', type: 'search', placeholder: 'Buscar produto', 'aria-label': 'Buscar produto', maxlength: 80, oninput: function () { clearTimeout(espera); espera = setTimeout(function () { muda('busca')(b.value.trim()); }, 300); } }); b.value = F.busca;
		raiz.replaceChildren(el('section', { classe: 'cartao' }, el('div', { classe: 'linha entre' }, el('h2', { texto: 'Produtos' }), total),
			el('div', { classe: 'linha filtros' }, b,
				escolha('Situação', F.situacao, [['espera', 'Com clientes esperando'], ['todos', 'Todos os produtos'], ['esgotados', 'Esgotados'], ['disponiveis', 'Em estoque']], muda('situacao')),
				escolha('Categoria', F.categoria, [['', 'Todas as categorias']].concat(S.geral.categorias.map(function (c) { return [c, c]; })), muda('categoria')),
				escolha('Prioridade', F.prioridade, [['', 'Qualquer prioridade'], ['alta', 'Prioridade alta'], ['media', 'Prioridade média'], ['baixa', 'Prioridade baixa']], muda('prioridade')),
				escolha('Ordem', F.ordem, [['mais', 'Mais procurados'], ['menos', 'Menos procurados'], ['recentes', 'Pedidos mais recentes'], ['antigos', 'Pedidos mais antigos'], ['categoria', 'Categoria'], ['esgotados', 'Esgotados primeiro']], muda('ordem'))), corpo));
		var C = [['Produto', ''], ['Categoria', ''], ['Situação', ''], ['Estoque', 'n'], ['Esperando', 'n'], ['Prioridade', ''], ['Último pedido', ''], ['Avisos enviados', 'n']];
		function carrega() {
			var v = ++vez; corpo.classList.add('atual');
			pede('produtos?' + busca(F)).then(function (r) {
				if (v !== vez) return; corpo.classList.remove('atual');
				if (!r.ok) return corpo.replaceChildren(erro(r, carrega)); F.pagina = r.d.pagina; total.textContent = conta(r.d.total, 'produto', 'produtos');
				corpo.replaceChildren(); por(corpo, r.d.itens.length ? [tabela(C, r.d.itens.map(function (i) { return linha(C, [el('button', { classe: 'prod', type: 'button' }, foto(i), i.nome), i.categoria || '—', status(i), estoque(i), el('b', { texto: num(i.espera) }), nivel(i.prioridade), i.ultimo ? hora(i.ultimo) : '—', num(i.enviadas)], function () { abrir(i.id); }); })), paginas(r.d, function (p) { F.pagina = p; carrega(); })] : el('p', { classe: 'vazio', texto: 'Nenhum produto com esses filtros.' }));
			});
		}
		carrega();
	}

	// ───── um produto ─────
	function abrir(id) { S.det = { status: 'todos', pagina: 1 }; history.pushState({ id: id }, '', '#produto=' + encodeURIComponent(id)); produto(id); scrollTo(0, 0); }
	function produto(id) {
		var vez = ++S.vez; S.produto = id; app.classList.add('atual');
		pede('produto?' + busca({ id: id, periodo: S.periodo, status: S.det.status, pagina: S.det.pagina })).then(function (r) {
			if (vez !== S.vez) return; app.classList.remove('atual');
			var volta = el('div', {}, el('button', { classe: 'bt s', type: 'button', texto: '← Todos os produtos', onclick: function () { history.pushState({}, '', location.pathname); geral(); scrollTo(0, 0); } }));
			if (!r.ok) { if (r.st !== 401) app.replaceChildren(volta, erro(r, function () { produto(id); })); return; }
			var d = r.d, i = d.item, C = [['Discord User ID', ''], ['Pediu em', ''], ['Pedido', ''], ['Aviso', '']], E = [['Quando', ''], ['Quantidade', 'n'], ['Esperavam', 'n'], ['Avisados', 'n'], ['Falhas', 'n']], N = [['Quando', ''], ['Discord User ID', ''], ['Resultado', '']];
			function dado(k, v) { return el('div', {}, el('dt', { texto: k }), el('dd', {}, v)); }
			app.replaceChildren(volta,
				el('section', { classe: 'cartao' }, el('div', { classe: 'linha' }, foto(i, true), el('div', { classe: 'nome' }, el('h1', { texto: i.nome }), el('p', { classe: 'sub', texto: i.categoria || 'Sem categoria' }), i.url && /^https:/.test(i.url) && el('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer', texto: 'Ver na loja' }))),
					el('dl', {}, dado('Esperando agora', num(i.espera)), dado('Pedidos no total', num(i.total)), dado('Situação', status(i)), dado('Estoque', estoque(i)), dado('Avisos enviados', num(i.enviadas)), dado('Reposições', num(i.reposicoes)), dado('Esgotado há', i.disponivel || !i.esgotado_em ? '—' : ha(i.esgotado_em, d.agora)), dado('Prioridade', nivel(i.prioridade))),
					el('p', { classe: 'nota' }, 'Prioridade: ' + i.prioridade.motivo), el('p', { classe: 'nota', texto: 'Tendência: ' + (i.tendencia.sentido ? tendencia(i.tendencia) + '. ' : '') + i.tendencia.texto })),
				el('div', { classe: 'linha entre' }, el('h2', { texto: 'Histórico' }), periodo(function () { S.det.pagina = 1; produto(id); })),
				el('div', { classe: 'dois' }, grafEspera(d.graficos.espera), quadro('Pedidos novos', 'Quantos pediram o aviso por dia', d.graficos.pedidos, colDia([PEDIDOS]), function () { return noTempo(d.graficos.pedidos, [PEDIDOS]); })),
				el('section', { classe: 'cartao' }, el('div', { classe: 'linha entre' }, el('div', {}, el('h3', { texto: 'Clientes' }), el('p', { classe: 'nota', texto: conta(d.clientes.total, 'pedido', 'pedidos') + ' com esses filtros' })), escolha('Status', S.det.status, [['todos', 'Todos os status'], ['esperando', 'Esperando'], ['notificado', 'Avisados'], ['falhou', 'Aviso falhou'], ['cancelado', 'Cancelados']], function (v) { S.det.status = v; S.det.pagina = 1; produto(id); })),
					d.clientes.lista.length ? tabela(C, d.clientes.lista.map(function (c) { var s = SITUACAO[c.situacao] || [c.situacao, '']; return linha(C, [el('code', { texto: c.discord_id }), hora(c.em), el('span', { classe: 'sel ' + s[1], texto: s[0] }), c.envio === 'enviada' ? 'Enviado em ' + hora(c.envio_em) : c.envio === 'falhou' ? 'Falhou em ' + hora(c.envio_em) + (c.motivo ? ': ' + c.motivo : '') : 'Ainda não']); })) : el('p', { classe: 'vazio', texto: 'Nenhum pedido com esses filtros.' }), paginas(d.clientes, function (p) { S.det.pagina = p; produto(id); })),
				el('div', { classe: 'dois' },
					el('section', { classe: 'cartao rola' }, el('h3', { texto: 'Reposições' }), d.eventos.length ? tabela(E, d.eventos.map(function (e) { return linha(E, [hora(e.em), e.quantidade === null ? 'Sem limite' : num(e.quantidade), num(e.interessados), num(e.enviadas), num(e.falhas)]); })) : el('p', { classe: 'vazio', texto: 'Nenhuma reposição neste período.' })),
					el('section', { classe: 'cartao rola' }, el('h3', { texto: 'Últimos avisos' }), d.envios.length ? tabela(N, d.envios.map(function (e) { return linha(N, [hora(e.em), el('code', { texto: e.discord_id }), el('span', { classe: 'sel ' + (e.status === 'enviada' ? 'ok' : 'falhou'), texto: e.status === 'enviada' ? 'Enviado' : e.motivo || 'Falhou' })]); })) : el('p', { classe: 'vazio', texto: 'Nenhum aviso neste período.' }))));
		});
	}

	// ───── janelas ─────
	function janela(titulo) { var d = el('dialog', { 'aria-label': titulo }, el('h2', { texto: titulo })); for (var i = 1; i < arguments.length; i++) por(d, arguments[i]); d.addEventListener('close', function () { d.remove(); }); document.body.appendChild(d); d.showModal(); return d; }
	function criterios() {
		var g = S.geral; if (!g) return;
		var CAMPOS = [['alta', 'Alta a partir de quantos esperando'], ['media', 'Média a partir de quantos esperando'], ['crescimento', 'Crescimento em 7 dias que sobe um nível (%)'], ['minimo', 'Mínimo de pedidos novos para contar o crescimento']], campos = {}, ruim = el('p', { classe: 'aviso e', role: 'alert', hidden: true });
		function encher(c) { CAMPOS.forEach(function (x) { campos[x[0]].value = c[x[0]]; }); }
		var salvar = el('button', { classe: 'bt p', type: 'submit', texto: 'Salvar' });
		var f = el('form', { novalidate: true, onsubmit: function (ev) { ev.preventDefault(); var c = {}; CAMPOS.forEach(function (x) { c[x[0]] = /^\d+$/.test(campos[x[0]].value.trim()) ? Number(campos[x[0]].value) : null; }); salvar.disabled = true; pede('prioridade', c).then(function (r) { salvar.disabled = false; if (r.ok) { d.close(); if (S.produto) produto(S.produto); else geral(); } else { ruim.hidden = false; ruim.textContent = r.d.erro; } }); } },
			CAMPOS.map(function (x) { campos[x[0]] = el('input', { classe: 'campo', type: 'number', inputmode: 'numeric', min: 1, step: 1, required: true }); return el('label', { classe: 'f' }, x[1], campos[x[0]]); }), ruim,
			el('div', { classe: 'linha' }, salvar, el('button', { classe: 'bt', type: 'button', texto: 'Voltar ao padrão', onclick: function () { encher(g.padrao); } }), el('button', { classe: 'bt', type: 'button', texto: 'Cancelar', onclick: function () { d.close(); } })));
		encher(g.criterios); var d = janela('Critérios da prioridade', el('p', { classe: 'nota', texto: 'A prioridade vale para produtos esgotados com clientes esperando. Ela só orienta a equipe: nada é comprado ou reposto sozinho.' }), f);
	}
	function operacoes() {
		pede('operacoes').then(function (r) {
			if (r.st === 401) return; var C = [['Quando', ''], ['Quem', ''], ['O que fez', '']], d;
			d = janela('Registro da equipe', r.ok ? (r.d.operacoes.length ? tabela(C, r.d.operacoes.map(function (o) { return linha(C, [hora(o.em), el('span', { title: o.quem, texto: o.nome }), o.acao + (o.detalhe ? ': ' + o.detalhe : '')]); })) : el('p', { classe: 'vazio', texto: 'Nada registrado ainda.' })) : el('p', { classe: 'aviso e', texto: r.d.erro }), el('div', { classe: 'linha' }, el('button', { classe: 'bt', type: 'button', texto: 'Fechar', onclick: function () { d.close(); } })));
		});
	}

	// ───── começo ─────
	function rota() { var m = /^#produto=(.+)$/.exec(location.hash); if (m) { S.det = { status: 'todos', pagina: 1 }; var id = decodeURIComponent(m[1]); if (S.geral) produto(id); else pede('geral?periodo=' + S.periodo).then(function (r) { if (r.ok) { S.geral = r.d; cabeca(); produto(id); } else if (r.st !== 401) app.replaceChildren(erro(r, rota)); }); } else geral(); }
	addEventListener('popstate', rota);
	// Atualiza sozinho a visão geral, sem atrapalhar quem está usando
	setInterval(function () { var a = document.activeElement; if (S.geral && !S.produto && !document.hidden && scrollY < 200 && !document.querySelector('dialog') && !(a && /^(INPUT|SELECT)$/.test(a.tagName))) geral(); }, 60000);
	var e = /^#entrar=([0-9a-f]{64})$/.exec(location.hash);
	if (e) { history.replaceState(null, '', location.pathname); pede('entrar', { codigo: e[1] }).then(function (r) { if (r.ok) geral(); else porta(r.d.erro); }); } else rota();
})();
`;

export const paginaDaEspera = (nonce) => `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Lista de espera · Rei dos Nitros</title>
<link rel="stylesheet" nonce="${nonce}" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800&display=swap">
<style nonce="${nonce}">${CSS}</style>
</head>
<body>
<header class="topo"><div><img id="logo" alt="" hidden><div><b>Rei dos Nitros</b><small>Painel da equipe</small></div><div class="fim" id="fim"></div></div></header>
<main class="pagina" id="app"><p class="vazio" role="status">Carregando a lista de espera...</p></main>
<noscript>Ative o JavaScript para abrir o painel.</noscript>
<script nonce="${nonce}">${JS}</script>
</body>
</html>`;
