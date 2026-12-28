(() => {
'use strict';
const $ = (i) => document.getElementById(i), $$ = (s, r = document) => [...r.querySelectorAll(s)], R = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, M = window.dashMock;
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), io3 = (x) => 1 - Math.pow(1 - cl(x), 3), seg = (x, a, b) => cl((x - a) / (b - a)), soft = (x) => x * x * (3 - 2 * x);
// weiche Kurve durch feste Punkte, wie in den DashOS-Videos
function kf(x, k) { const n = k.length; if (x <= k[0][0]) return k[0][1]; if (x >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (x > k[i + 1][0]) i++;
  const s = (j) => (k[j + 1][1] - k[j][1]) / (k[j + 1][0] - k[j][0]), m = (j) => { if (!j) return s(0); if (j === n - 1) return s(n - 2); const a = s(j - 1), b = s(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h * m(i + 1); }
// Nur schreiben, wenn sich wirklich etwas ändert: das hält das Scrollen flüssig
const memo = new WeakMap();
function set(e, k, v) { let o = memo.get(e); if (!o) memo.set(e, o = {}); if (o[k] !== v) { o[k] = v; e.style[k] = v; } }
const vis = (e, v) => set(e, 'visibility', v ? 'visible' : 'hidden');
const cls = (e, c, v) => { let o = memo.get(e); if (!o) memo.set(e, o = {}); if (o['.' + c] !== v) { o['.' + c] = v; e.classList.toggle(c, v); } };
const txt = (e, v) => { let o = memo.get(e); if (!o) memo.set(e, o = {}); if (o.t !== v) { o.t = v; e.textContent = v; } };

/* ---------- Wörter in Buchstaben teilen ---------- */
$$('[data-w]').forEach((h) => { const t = h.textContent; let i = 0; h.setAttribute('aria-label', t); h.textContent = ''; t.split(' ').forEach((w, n) => { if (n) h.append(' '); const o = document.createElement('span'); o.className = 'wl'; o.setAttribute('aria-hidden', 'true'); [...w].forEach((c) => { const s = document.createElement('span'); s.textContent = c; s.style.setProperty('--i', i++); o.append(s); }); h.append(o); }); });

/* ---------- Download: immer die neueste Version ---------- */
fetch('https://api.github.com/repos/Odin-App-Development/DashOS/releases/latest').then((r) => (r.ok ? r.json() : null)).then((r) => {
  const a = r && r.assets.find((x) => /\.exe$/.test(x.name)); if (!a) return;
  if (/Windows/.test(navigator.userAgent)) $$('[data-dl]').forEach((e) => { e.href = a.browser_download_url; });
  $$('[data-ver]').forEach((e) => { e.textContent = `Kostenlos · Version ${r.tag_name.replace('v', '')} · ${Math.round(a.size / 1048576)} MB`; });
}).catch(() => {});

/* ---------- Szenen: Positionen einmal messen, dann nur noch rechnen ---------- */
let W = 0, H = 0, raf = 0, bornAt = Infinity, Y = scrollY; const S = [];
const scene = (id, fn, free) => { const e = $(id); S.push({ e, fn, free, p: -1, top: 0, h: 1, last: null }); };
const top = (e) => { let y = 0; while (e) { y += e.offsetTop; e = e.offsetParent; } return y; };
function measure() { W = R.clientWidth; H = $('pin').clientHeight; S.forEach((s) => { s.top = top(s.e); s.h = s.e.offsetHeight; s.last = null; }); Z = Math.min(1.5, Math.max(.75, W / 960)); $('rig').style.zoom = Z; fit(); $('vp').style.perspectiveOrigin = `${W / 2}px ${H / 2}px`; railW = $('track').scrollWidth - W; loop(); }
let Z = 1, railW = 0;
function loop() { if (!raf) raf = requestAnimationFrame(step); }
let lastT = 0;
function step(now) {
  raf = 0; const dt = Math.min(50, now - lastT || 16); lastT = now; const e = calm ? 1 : 1 - Math.pow(.0016, dt / 1000 * 1.55); let more = false; const a = now - bornAt;
  for (const s of S) {
    const on = Y + H > s.top - 40 && Y < s.top + s.h + 40;
    const t = s.free ? cl((Y + H - s.top) / (H + s.h)) : cl((Y - s.top) / (s.h - H));
    if (s.p < 0 || !on) s.p = t; else { s.p += (t - s.p) * e; if (Math.abs(t - s.p) < .00004) s.p = t; else more = true; }
    if (!on) continue; const key = s.p + (s === S[0] ? '|' + cl(a, 0, 1700) : ''); if (key !== s.last) { s.last = key; s.fn(s.p, a); }
  }
  if (more || (a < 1700 && Y < H)) loop();
}
let py = 0; addEventListener('scroll', () => { Y = scrollY; const n = $('nav'); if (Math.abs(Y - py) > 8) { cls(n, 'up', Y > py && Y > H * .6); py = Y; } loop(); }, { passive: true });

/* ---------- 1 · Laptop ---------- */
$('keys').innerHTML = '<i></i>'.repeat(70); $('scr').innerHTML = M.full({ float: 1 });
$('float').innerHTML = M.ads() + M.CARDS + ['Verlauf', 'Cookies', 'Suchanfragen', 'Anmeldungen', 'Zuletzt besucht'].map((t) => `<div class="trace">${t}</div>`).join('');
const L = $('scr'), q = (s) => L.querySelector(s), F = $('float'), P = { nw: q('.new'), web: q('.web'), dsh: q('.dsh'), ink: q('.ink'), qt: q('.qt'), go: q('.go'), aip: q('.aip'), at: q('.at'), cnt: q('.cnt') };
const tb = $$('.tb', L), ad = $$('.ad', L), advs = $$('.adv', F), dcs = $$('.dc', F), trs = $$('.trace', F), says = $$('.say').map((e) => ({ e, a: +e.dataset.a, b: +e.dataset.b, h: e.querySelector('h2'), l: $$('.wl > span', e), p: e.querySelector('p') }));
const QT = 'wie entstehen polarlichter', AV = [[-900, -260, -40], [200, -520, 25], [900, -420, 45], [-800, 420, -30], [820, 460, 35], [0, 620, 8]], DV = [[-90, -40, 170], [120, -80, 330], [-110, 90, 420], [100, 60, 240]], TV = [[260, 200, -520, -320], [640, 300, 420, -420], [380, 430, -420, 260], [760, 540, 520, 240], [470, 640, 60, 460]];
scene('laptop', (p, a) => {
  const f = p * 100, wide = W > 860, born = calm ? 1 : 1 - Math.pow(1 - cl(a / 1500), 4);
  const lo = Math.min(W * (wide ? .66 : .96) / 1320, H * .62 / 852), hi = Math.min(W * .95 / 1320, H * .82 / 852), zT = wide ? Math.min(W / 900, 2.1) : W / 560, zC = wide ? Math.min(W / 1000, H / 560) : W / 570, lp = H * (wide ? .57 : .5), md = H * (wide ? .53 : .56);
  const s = kf(f, [[0, lo], [5, lo], [8.5, hi], [17.5, hi], [20, lo], [24.5, lo], [27, hi], [33, hi], [35, lo], [39, lo], [42, zT], [48, zT], [50, lo], [54.5, lo], [57.5, zC], [64, zC], [66, lo], [70.5, lo], [73.5, hi * .86], [79, hi * .86], [81, lo], [85.5, lo], [88, hi], [93, hi], [97, hi * .8]]);
  const cy = kf(f, [[0, lp], [5, lp], [8.5, md], [17.5, md], [20, lp], [24.5, lp], [27, md], [33, md], [35, lp], [54.5, lp], [57.5, md], [64, md], [66, lp], [70.5, lp], [73.5, md], [79, md], [81, lp], [85.5, lp], [88, md], [93, md], [96.8, H * .5], [100, H * 1.75]]);
  const mid = -418, fy = kf(f, [[0, -852], [5, -852], [8.5, mid], [17.5, mid], [20, -852], [24.5, -852], [27, mid], [33, mid], [35, -852], [54.5, -852], [57.5, -545], [64, -545], [66, -852], [70.5, -852], [73.5, mid], [79, mid], [81, -852], [85.5, -852], [88, mid], [93, mid], [97, 0]]);
  const fx = kf(f, [[39, 0], [42, wide ? -215 : -390], [48, wide ? -215 : -390], [50, 0], [54.5, 0], [57.5, 372], [64, 372], [66, 0]]);
  const rx = kf(f, [[0, -15], [5, -15], [8.5, -3], [17.5, -3], [20, -13], [24.5, -13], [27, -4], [33, -4], [35, -13], [39, -13], [42, 0], [48, 0], [50, -13], [54.5, -13], [57.5, 0], [64, 0], [66, -13], [70.5, -13], [73.5, -9], [79, -9], [81, -13], [85.5, -13], [88, -4], [93, -4], [97, -24], [100, -30]]);
  const ry = kf(f, [[5, 0], [8.5, 0], [12, -5], [17.5, 4], [20, 0], [24.5, 0], [27, 7], [33, -7], [35, 0], [70.5, 0], [73.5, -21], [79, 17], [81, 0], [85.5, 0], [88, -6], [93, 6], [97, 0]]);
  const la = kf(f, [[0, -88 + 93 * born], [5, 5], [40, 2], [80, 2], [92.5, 2], [96.8, -89.5]]);
  set($('rig'), 'transform', `translate3d(${(W / 2 / Z).toFixed(2)}px,${((cy + (1 - born) * H * .6) / Z).toFixed(2)}px,0) scale3d(${(s / Z).toFixed(5)},${(s / Z).toFixed(5)},${(s / Z).toFixed(5)}) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) translate3d(${(-fx).toFixed(2)}px,${(-fy).toFixed(2)}px,0)`);
  const hinge = `rotateX(${la.toFixed(3)}deg)`; set($('lid'), 'transform', hinge + ' translate(-660px,-852px)'); set($('back'), 'transform', hinge + ' translate(660px,-852px) rotateY(180deg)'); set(F, 'transform', hinge + ' translate3d(-660px,-852px,2px)');
  const near = s > hi * 1.12 && (f > 40 && f < 65); vis($('base'), !near); vis($('edge'), !near); vis($('sh'), !near && f < 80);
  // Hero
  const h = seg(f, .6, 5.6); set($('hero'), 'opacity', (1 - h * h).toFixed(3)); set($('hero'), 'transform', h ? `translate3d(0,${-h * H * .1}px,0) scale(${1 + h * h * 1.6})` : 'none'); vis($('hero'), h < 1);
  set($('night'), 'opacity', soft(seg(f, 79, 83)).toFixed(3));
  // Große Wörter: steigen hinter dem Laptop auf, dann fliegt man durch sie hindurch
  for (const w of says) { const on = f > w.a && f < w.b; vis(w.e, on); if (!on) continue; const o = seg(f, w.b - 2, w.b), n = w.l.length;
    w.l.forEach((x, i) => { const k = io3((f - w.a - i * 1.3 / n) / 2.1); set(x, 'transform', `translate3d(0,${((1 - k) * H * .62).toFixed(1)}px,0) rotate(${((1 - k) * (i % 2 ? 14 : -14)).toFixed(2)}deg)`); set(x, 'opacity', cl(k * 3).toFixed(2)); });
    const k2 = io3((f - w.a - 1.6) / 1.6); set(w.p, 'opacity', (k2 * (1 - cl(o * 2.4))).toFixed(3)); set(w.p, 'transform', `translate3d(0,${((1 - k2) * 40).toFixed(1)}px,0)`); set(w.h, 'opacity', (1 - o * o).toFixed(3)); set(w.h, 'transform', o ? `scale(${(1 + o * o * 2.2).toFixed(4)})` : 'none'); }
  // Bildschirm
  txt(P.qt, QT.slice(0, Math.round(seg(f, 8.8, 14.4) * QT.length))); const g = seg(f, 14.8, 15.8); set(P.go, 'transform', `scale(${1 - .22 * Math.sin(g * Math.PI)})`);
  const w1 = soft(seg(f, 15.8, 17.6)), w2 = soft(seg(f, 64, 65.8)), w3 = soft(seg(f, 80.4, 82.2)), Yp = (e, y) => { vis(e, Math.abs(y) < 715); set(e, 'transform', `translate3d(0,${y.toFixed(1)}px,0)`); };
  Yp(P.nw, -716 * w1); Yp(P.web, 716 * (1 - w1 - w2)); Yp(P.dsh, 716 * (1 - w2 - w3)); Yp(P.ink, 716 * (1 - w3));
  const u = f < 16.7 ? 'new' : f < 65 ? 'web' : f < 81.3 ? 'new' : 'ink'; ad.forEach((x) => cls(x, 'on', x.dataset.u === u)); cls(tb[0], 'on', f >= 65 && f < 81.3); cls(tb[1], 'on', f < 65);
  [2, 3, 4].forEach((i, n) => cls(tb[i], 'z', f > 42.4 + n * 1.5));
  let gone = 0; advs.forEach((e, i) => { const n = cl(kf(f, [[17.6 + i * .3, 0], [18.7 + i * .3, 1.12], [19.4 + i * .3, 1]]), 0, 1.2), o = seg(f, 26.6 + i * .75, 29.6 + i * .75), v = AV[i], z = o * o; if (o > .15) gone++; vis(e, n > .01 && o < 1); if (n <= .01 || o >= 1) return; set(e, 'transform', `translate3d(${(v[0] * z).toFixed(1)}px,${(v[1] * z).toFixed(1)}px,${(2 + i * 3 + 1150 * z).toFixed(1)}px) rotateY(${(v[2] * o).toFixed(2)}deg) rotateZ(${(v[2] * o * .5).toFixed(2)}deg) scale(${n.toFixed(3)})`); set(e, 'opacity', (1 - seg(o, .72, 1)).toFixed(3)); });
  txt(P.cnt, String([0, 3, 5, 8, 10, 12, 14][f > 81.3 ? 0 : gone]));
  const k = kf(f, [[55.5, 0], [57.3, 1.03], [58.2, 1], [64, 1], [65.4, 0]]); vis(P.aip, k > .01); set(P.aip, 'opacity', cl(k * 1.6).toFixed(3)); set(P.aip, 'transform', `translate3d(0,${((1 - k) * -40).toFixed(1)}px,0) scale(${(.75 + .25 * k).toFixed(4)})`); txt(P.at, M.SUM.slice(0, Math.round(seg(f, 57.6, 63.2) * M.SUM.length)));
  const x2 = kf(f, [[72, 0], [75.5, 1], [78, 1], [80, 0]]); dcs.forEach((e, i) => { const n = kf(f, [[65.6 + i * .25, 0], [67.2 + i * .25, 1], [79.6 + i * .12, 1], [80.6 + i * .1, 0]]), v = DV[i]; vis(e, n > .01); if (n <= .01) return; set(e, 'opacity', n.toFixed(3)); set(e, 'transform', `translate3d(${(v[0] * x2).toFixed(1)}px,${(v[1] * x2 + (1 - n) * 50).toFixed(1)}px,${(2 + v[2] * x2).toFixed(1)}px) scale(${(.9 + .1 * n).toFixed(3)})`); });
  trs.forEach((e, i) => { const n = io3((f - 86.8 - i * .25) / 1), o = seg(f, 88.4 + i * .55, 91.6 + i * .4), v = TV[i], z = o * o; vis(e, n > .01 && o < 1); set(e, 'opacity', (n * (1 - o)).toFixed(3)); set(e, 'transform', `translate3d(${(v[0] - 60 + v[2] * z).toFixed(1)}px,${(v[1] + v[3] * z).toFixed(1)}px,${(60 + i * 24 + 500 * z).toFixed(1)}px) scale(${(.7 + .3 * n + z).toFixed(3)})`); });
});

/* ---------- 2 · Durch die Wörter ---------- */
const fw = $$('.fw');
scene('flug', (p) => { const f = p * 100; fw.forEach((e, i) => { const a = i * 22, b = a + 25, k = seg(f, a - (i ? 0 : 6), a + 8), o = seg(f, b - 8, b + (i === 3 ? 6 : 0)); vis(e, k > 0 && o < 1); set(e, 'opacity', (io3(k) * (1 - o * o * o)).toFixed(3)); set(e, 'transform', `scale(${(.3 + .7 * io3(k) + seg(f, a, b) * .12 + Math.pow(o, 3) * 8).toFixed(4)})`); }); { const k = seg(f, 82, 97); vis($('dawn'), k > 0); set($('dawn'), 'transform', `scale(${(k * k * k).toFixed(4)})`); } });

/* ---------- 3 · Schiene ---------- */
scene('alles', (p) => set($('track'), 'transform', `translate3d(${(-railW * cl((p - .03) / .92)).toFixed(1)}px,0,0)`));

/* ---------- 6 · Update ---------- */
scene('update', (p) => { const k = soft(seg(p, .08, .8)); $('wv').setAttribute('transform', `translate(${(-(p * 900) % 240).toFixed(1)} ${(200 - 412 * k).toFixed(1)})`); txt($('up'), Math.round(k * 100) + ' %'); const d = k >= .995; txt($('uw'), d ? 'Fertig.' : 'Updates?'); txt($('us'), d ? 'Und du hast nichts gemacht.' : 'Passieren einfach.'); set($('fill'), 'transform', `translateX(-50%) scale(${(1 + .08 * Math.sin(seg(p, .8, .92) * Math.PI)).toFixed(4)})`); });

/* ---------- 7, 9, 10, 12 ---------- */
scene('stage', (p) => { const k = 1 - io3(seg(p, .05, .5)); set($('desk'), 'transform', `rotateX(${(k * 42).toFixed(2)}deg) scale(${(1 - k * .12).toFixed(4)})`); }, 1);
scene('tl', (p) => set($('ln'), 'transform', `scaleY(${seg(p, .18, .72).toFixed(4)})`), 1);
$('tiles').innerHTML = Array.from({ length: 117 }, (_, i) => `<div style="left:${(i % 13 - 6) * 176}px;top:${((i / 13 | 0) - 4) * 176}px"></div>`).join('');
scene('plan', (p) => set($('tiles'), 'transform', `scale(${kf(p, [[0, 2.4], [.4, 1.2], [1, .8]]).toFixed(4)}) rotate(${(-9 + p * 14).toFixed(2)}deg)`), 1);
$('bub').innerHTML = Array.from({ length: 16 }, (_, i) => `<i style="left:${(i * 61 + 7) % 97}%;width:${10 + i * 7 % 34}px;height:${10 + i * 7 % 34}px"></i>`).join('');
const bubs = [...$('bub').children], uwl = $$('.uwl');
// Auftauchen, untertauchen, sinken und durch das D wieder ins Helle
scene('end', (p) => {
  const k = io3(seg(p, 0, .15)), dive = soft(seg(p, .2, .36)), low = W < 860 ? H * .08 : 0;
  set($('ew'), 'transform', `translate3d(0,${(H * (.3 - .68 * k) + low - dive * H * .06).toFixed(1)}px,0)`); vis($('ew'), p < .37); vis($('sea'), p < .9);
  set($('sea'), 'transform', `translate3d(0,${(H * .62 - dive * (H * .62 + 330)).toFixed(1)}px,0)`);
  const w = seg(p, .31, .39); set($('uwater'), 'opacity', w.toFixed(3)); vis($('uwater'), w > 0 && p < .93);
  if (w > 0) { bubs.forEach((e, i) => set(e, 'transform', `translate3d(0,${(H * (1.15 + (i * .37 % 1) * 1.5) - seg(p, .3, .82) * H * (1.6 + (i % 5) * .5)).toFixed(1)}px,0)`));
    uwl.forEach((e, i) => { const a = .325 + i * .108, q = (p - a) / .15, on = q > 0 && q < 1; vis(e, on); if (!on) return; const x = q < .4 ? 1 - io3(q / .4) : q > .62 ? -Math.pow((q - .62) / .38, 2) : 0; set(e, 'transform', `translate3d(0,${(x * H * .62 - (q - .5) * H * .05).toFixed(1)}px,0) scale(${(1 - Math.abs(x) * .25).toFixed(4)})`); set(e, 'opacity', (1 - Math.abs(x)).toFixed(3)); });
    const d = io3(seg(p, .67, .75)), g = seg(p, .76, .9); vis($('bigd'), d > 0); set($('bigd'), 'opacity', cl(d * 1.4).toFixed(3)); set($('bigd'), 'transform', `translate3d(0,${((1 - d) * H * .3).toFixed(1)}px,0) scale(${((.7 + .3 * d) * Math.pow(26, g * g) / 3).toFixed(4)})`); }
  const l = seg(p, .868, .9); set($('lasts'), 'opacity', l.toFixed(3)); vis($('lasts'), l > 0);
  const t = seg(p, .875, .96); set($('fin'), 'opacity', t.toFixed(3)); set($('fin'), 'transform', `translate3d(0,${((1 - io3(t)) * 140).toFixed(1)}px,0)`); vis($('fin'), t > 0);
});

/* ---------- 4 · Ausprobieren ---------- */
$('flat').innerHTML = M.full() + '<button class="inkb" type="button"><svg class="s"><use href="#i-spy"/></svg><span>Inkognito</span></button>'; $('win').innerHTML = M.full(); $('cA').innerHTML = M.pgWeb() + M.ads(); $('cB').innerHTML = M.pgWeb();
$$('.web,.cl .pg', $('win')).forEach((e) => e.classList.add('on')); $$('.tb', $('win'))[1].classList.add('on'); $('win').querySelector('[data-u=new]').classList.remove('on'); $('win').querySelector('[data-u=web]').classList.add('on');
{ const B = $('flat'), b = (s) => B.querySelector(s), T = $$('.tb', B), st = { t: 1, block: true, ai: false, ink: false, z: [0, 0, 1, 1, 1] }; let ty = 0;
  const NAMES = ['', 'Polarlichter', 'Rezepte', 'Mathe üben', 'Reiseplan'], tip = (t) => { $('tip').textContent = t; };
  const show = () => { const pg = st.ink ? 'ink' : st.t === 0 ? 'dsh' : st.t === 1 ? 'web' : 'new'; ['new', 'web', 'dsh', 'ink'].forEach((c) => b('.' + c).classList.toggle('on', c === pg)); T.forEach((e, i) => { e.classList.toggle('on', !st.ink && i === st.t); e.classList.toggle('z', !!st.z[i]); }); const u = st.ink ? 'ink' : pg === 'web' ? 'web' : 'new'; $$('.ad', B).forEach((e) => e.classList.toggle('on', e.dataset.u === u)); b('.adl').classList.toggle('on', pg === 'web' && !st.block); b('.shield').classList.toggle('off', !st.block); b('.cnt').textContent = pg === 'web' && st.block ? '14' : st.block ? '0' : 'aus'; b('.aip').classList.toggle('on', st.ai && pg === 'web'); b('.inkb span').textContent = st.ink ? 'Inkognito beenden' : 'Inkognito'; };
  const btn = (e, l, fn) => { e.setAttribute('role', 'button'); e.tabIndex = 0; e.setAttribute('aria-label', l); e.addEventListener('click', fn); e.addEventListener('keydown', (k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); fn(); } }); };
  T.forEach((e, i) => btn(e, i ? NAMES[i] : 'Dashboard', () => { const s = st.z[i]; st.ink = false; st.ai = false; st.t = i; st.z = st.z.map((_, n) => +(n > 0 && n !== i)); st.z[i] = 0; tip(i === 0 ? 'Das Dashboard ist immer der erste Tab.' : s ? `„${NAMES[i]}“ ist aufgewacht. Die anderen schlafen jetzt.` : 'Hier ist alles wach.'); show(); }));
  btn(b('.plus'), 'Neuer Tab', () => { st.ink = false; st.t = 9; tip('Der neue Tab: Uhr, Suche und deine Lieblingsseiten.'); show(); });
  btn(b('.shield'), 'Werbeblocker umschalten', () => { st.block = !st.block; st.ink = false; st.ai = false; st.t = 1; st.z[1] = 0; tip(st.block ? 'Werbeblocker an. Viel besser, oder?' : 'So sieht dieselbe Seite ohne Werbeblocker aus.'); show(); });
  btn(b('.cla'), 'Claude fragen', () => { st.ai = !st.ai || st.t !== 1 || st.ink; st.ink = false; st.t = 1; st.block = true; clearInterval(ty); let n = 0; const o = b('.at'); o.textContent = calm ? M.SUM : ''; if (st.ai && !calm) ty = setInterval(() => { n += 3; o.textContent = M.SUM.slice(0, n); if (n >= M.SUM.length) clearInterval(ty); }, 30); tip(st.ai ? 'Claude fasst dir die Seite zusammen.' : 'Panel zu, Seite wieder frei.'); show(); });
  b('.inkb').addEventListener('click', () => { st.ink = !st.ink; tip(st.ink ? 'Inkognito: Es wird nichts gespeichert.' : 'Zurück im normalen Fenster.'); show(); }); b('.qt').textContent = 'Suchen oder fragen'; b('.qt').style.color = '#6b7c97'; show(); }
const cmp = $('cmp'), cr = $('cr'); let cw = 1; const cut = () => { const v = +cr.value; $('cB').style.clipPath = `inset(0 0 0 ${v}%)`; $('grip').style.transform = `translate3d(${cw * v / 100}px,0,0)`; }; cr.addEventListener('input', cut);
function fit() { for (const e of [$('flat'), $('win')]) { const k = e.clientWidth / 1280; e.firstElementChild.style.transform = `scale(${k})`; if (e.id === 'flat') e.style.height = 800 * k + 'px'; } cw = cmp.clientWidth; cmp.style.height = 716 * cw / 1280 + 'px'; $('cA').style.transform = $('cB').style.transform = `scale(${cw / 1280})`; cut(); }

/* ---------- Dock ---------- */
const DK = []; let di = 0, dt2 = 0, on = false; const cx = $('dk').getContext('2d');
const dockLoad = () => { if (!DK.length) for (let i = 0; i < 24; i++) { const m = new Image(); m.src = `dock/${String(i).padStart(2, '0')}.webp`; m.decode().catch(() => {}); DK.push(m); } };
function dockSet(v) { on = v; dockLoad(); for (const [e, x] of [[$('only'), !v], [$('more'), v]]) { e.setAttribute('aria-checked', String(x)); e.tabIndex = x ? 0 : -1; } $('only').parentNode.classList.toggle('on', v); if (v) $('desk').classList.add('mit'); clearInterval(dt2); dt2 = setInterval(() => { di = cl(di + (on ? 1 : -2), 0, 23); if (DK[di].complete) { cx.clearRect(0, 0, 400, 920); cx.drawImage(DK[di], 0, 0); } if (di === (on ? 23 : 0)) { clearInterval(dt2); if (!on) $('desk').classList.remove('mit'); } }, calm ? 1 : 32); }
$('only').addEventListener('click', () => dockSet(false)); $('more').addEventListener('click', () => dockSet(true)); $('only').parentNode.addEventListener('keydown', (e) => { if (/Arrow/.test(e.key)) { e.preventDefault(); dockSet(!on); $(on ? 'more' : 'only').focus(); } });

/* ---------- Tasten ---------- */
const KB = [['Esc', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'], ['^', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'ß', '⌫:1.6'], ['Tab:1.5', 'Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O', 'P', 'Ü', '↵:1.1'], ['⇪:1.8', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ö', 'Ä', '#'], ['Shift:2.4', 'Y', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '-', '⇧:1.4'], ['Strg:1.5', 'Win', 'Alt', ' :6', 'AltGr', '←', '→']];
$('kb').innerHTML = KB.map((r) => `<div class="kr">${r.map((k) => { const [n, w] = k.split(':'); return `<i data-k="${n}"${w ? ` style="--w:${w}"` : ''}>${n}</i>`; }).join('')}</div>`).join('');
const KEYS = [['Neuer Tab', 'Strg T'], ['Tab wieder öffnen', 'Strg Shift T'], ['Nächster Tab', 'Strg Tab'], ['Inkognito', 'Strg Shift N'], ['Claude öffnen', 'Strg Shift K'], ['Auf der Seite suchen', 'Strg F'], ['Lesezeichen setzen', 'Strg D'], ['Verlauf', 'Strg H'], ['Adresse eingeben', 'Strg L'], ['Vollbild', 'F11']]; let ki = 0, kt = 0, seenK = false;
const light = (a) => $$('i', $('kb')).forEach((e) => e.classList.toggle('on', a.includes(e.dataset.k)));
const pick = (i) => { ki = i; $$('button', $('kl')).forEach((b, n) => b.classList.toggle('on', n === i)); light(KEYS[i][1].split(' ')); };
$('kl').append(...KEYS.map(([n, k], i) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `${n}<span>${k.split(' ').join(' + ')}</span>`; b.addEventListener('click', () => { clearInterval(kt); kt = -1; pick(i); }); return b; })); pick(0);
const NM = { Control: 'Strg', Shift: 'Shift', Alt: 'Alt', Meta: 'Win', Escape: 'Esc', Tab: 'Tab', ' ': ' ', Backspace: '⌫', Enter: '↵', ArrowLeft: '←', ArrowRight: '→', AltGraph: 'AltGr' }, down = new Set(), nm = (e) => NM[e.key] || e.key.toUpperCase();
addEventListener('keydown', (e) => { if (!seenK || !e.key) return; clearInterval(kt); kt = -1; down.add(nm(e)); light([...down]); const m = KEYS.findIndex(([, k]) => { const a = k.split(' '); return a.length === down.size && a.every((x) => down.has(x)); }); if (m >= 0) $$('button', $('kl')).forEach((b, n) => b.classList.toggle('on', n === m)); }); addEventListener('keyup', () => { down.clear(); if (kt === -1 && seenK) setTimeout(() => { if (!down.size) light([]); }, 160); }); addEventListener('blur', () => down.clear());

/* ---------- Einblenden ---------- */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); e.target.classList.add('in'); } }), { threshold: .12 }); $$('.rv,.rise').forEach((e) => io.observe(e));
new IntersectionObserver((es) => { seenK = es[0].isIntersecting; if (kt === -1) return; clearInterval(kt); kt = 0; if (seenK && !calm) kt = setInterval(() => pick((ki + 1) % KEYS.length), 1900); }, { threshold: .3 }).observe($('kb'));
const dio = new IntersectionObserver((es) => { if (!es[0].isIntersecting) return; dio.disconnect(); dockLoad(); setTimeout(() => { if (!on) dockSet(true); }, 1300); }, { threshold: .55 }); dio.observe($('desk'));
new IntersectionObserver((es) => $('sea').classList.toggle('live', es[0].isIntersecting)).observe($('end'));

/* ---------- Introducing: eine Linie wird zur Welle, die Welle zum D ---------- */
function intro() {
  history.scrollRestoration = 'manual'; scrollTo(0, 0); Y = 0;
  const I = $('intro'), c = $('ic'), g = c.getContext('2d'), D = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight; c.width = w * D; c.height = h * D; g.scale(D, D);
  const shape = new Path2D('M148 88H232A168 168 0 0 1 232 424H148A44 44 0 0 1 104 380V132A44 44 0 0 1 148 88Z');
  const fs = Math.min(w * .152, 210), by = h * .56, hd = $('hd').getBoundingClientRect(), h1 = $('h1').getBoundingClientRect(), k1 = hd.height / 336;
  const E = (x) => 1 - Math.pow(1 - cl(x), 4), IO = (x) => { x = cl(x); return x < .5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2; };
  // Schrift einmal vorzeichnen, dann nur noch schieben
  const word = 'Introducing', font = `560 ${fs}px Inter, system-ui, sans-serif`; g.font = font; const sp = -.055 * fs, xs = []; let tw = 0; for (let i = 0; i < word.length; i++) { xs.push(tw); tw = g.measureText(word.slice(0, i + 1)).width + sp * (i + 1); }
  const wave = (y, A, ph, L) => { g.beginPath(); g.moveTo(-10, h + 10); for (let x = -10; x <= w + 10; x += 8) g.lineTo(x, y + Math.sin(x / L + ph) * A + Math.sin(x / L * .47 + ph * 1.4) * A * .5); g.lineTo(w + 10, h + 10); g.closePath(); };
  const letters = (t, col, dy, al) => { g.font = font; g.fillStyle = col; g.textBaseline = 'alphabetic'; for (let i = 0; i < word.length; i++) { const k = E((t - .5 - i * .05) / .85); if (k <= 0) continue; g.globalAlpha = al; g.fillText(word[i], w / 2 - tw / 2 + xs[i], by - fs * .1 + dy + (1 - k) * fs * 1.25); } g.globalAlpha = 1; };
  let t0 = 0, dead = false, r = 0;
  const T = { rise: 2.0, full: 2.78, d: 3.55 };
  function frame(now) {
    if (dead) return; if (!t0) t0 = now; const t = (now - t0) / 1000; g.globalAlpha = 1; g.clearRect(0, 0, w, h);
    if (t < T.full) {
      const up = IO((t - T.rise + .15) / 1.15), amp = 5 + 9 * E(t / 1.2) + 62 * Math.sin(Math.PI * cl((t - 1.75) / 1.2)), lv = by - up * (h * .56 + 190), ph = t * 2.6, L = Math.max(110, w * .11);
          // oberhalb des Wassers: Wort steigt auf
      g.save(); g.beginPath(); g.moveTo(-10, -10); for (let x = -10; x <= w + 10; x += 8) g.lineTo(x, by + Math.sin(x / L + ph) * Math.min(amp, 14) + Math.sin(x / L * .47 + ph * 1.4) * Math.min(amp, 14) * .5); g.lineTo(w + 10, -10); g.clip(); letters(t, '#14161b', 0, 1); g.restore();
      const wide = E(t / 1.1), k = E((t - .25) / 1.1);
      const lay = [[-54, '#a9cdec', .9], [-26, '#5f93d8', 1.7], [0, '#2f6bff', 0], [30, '#1e2f52', 2.6]];
      for (const [o, col, p2] of lay) { const st = o === 30 ? 1.75 : o === 0 ? 0 : 1.4 + (o + 54) * .004, kk = o === 0 ? 1 : cl((t - st) / .25); const y = lv + o + (o === 0 ? 0 : (1 - E((t - st) / (o === 30 ? .95 : .8))) * (h - by + 160)); if (o === 0 && up < .02) continue; if (kk <= 0) continue; wave(y, amp, ph + p2, L); g.globalAlpha = o === 30 ? 1 : o === 0 ? cl(up * 9) : .85; g.fillStyle = col; g.fill(); if (o === 30 && t > T.rise) { g.save(); g.clip(); letters(t, '#ffffff', up * 60, 1 - cl((t - 2.35) / .4)); g.restore(); } }
      g.globalAlpha = 1;
      if (up < .5) { // Wasserlinie und Spiegelung
        g.save(); wave(lv, amp, ph, L); g.clip(); g.globalAlpha = .16 * k * (1 - up * 2); g.translate(0, 2 * by); g.scale(1, -1); g.transform(1, 0, Math.sin(t * 3) * .05, 1, -Math.sin(t * 3) * .05 * by, 0); g.font = font; g.fillStyle = '#294376'; for (let i = 0; i < word.length; i++) { const q = E((t - .5 - i * .05) / .85); g.fillText(word[i], w / 2 - tw / 2 + xs[i], by - fs * .1 + (1 - q) * fs * 1.25); } g.restore();
        g.beginPath(); const ww = (w / 2 + 20) * wide; for (let x = w / 2 - ww; x <= w / 2 + ww; x += 8) { const y = lv + Math.sin(x / L + ph) * amp + Math.sin(x / L * .47 + ph * 1.4) * amp * .5; if (x === w / 2 - ww) g.moveTo(x, y); else g.lineTo(x, y); } g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = '#2f6bff'; g.globalAlpha = 1 - up * 2; g.stroke(); g.globalAlpha = 1; }
    } else {
      const k = IO((t - T.full) / .8), big = Math.max(w / 170, h / 200) * 1.25, s = big * Math.pow(k1 / big, k), cut = 44 * E((t - T.full - .08) / .7), ph = (1 - E((t - T.full) / 1.15)) * 7;
      g.save(); g.translate(w / 2, h / 2); g.scale(s, s); g.translate(-(252 - 32 * (1 - k)), -256); g.fillStyle = '#1e2f52'; g.fill(shape); g.clip(shape);
      if (cut > .2) { g.beginPath(); for (let x = 90; x <= 420; x += 5) { const y = 262 + Math.sin((x - 100) / 120 * Math.PI + ph) * 24; if (x === 90) g.moveTo(x, y); else g.lineTo(x, y); } g.lineWidth = cut; g.globalCompositeOperation = 'destination-out'; g.stroke(); } g.restore();
      if (t > T.d) return finish(false);
    }
    cls($('skip'), 'w', t > 2.5 && t < 3.3); r = requestAnimationFrame(frame);
  }
  function finish(quick) {
    if (dead) return; dead = true; cancelAnimationFrame(r); R.classList.add('shown'); ['pointerdown', 'wheel', 'keydown', 'touchmove'].forEach((e) => removeEventListener(e, skip));
    const go = () => { R.classList.add('ready'); bornAt = performance.now(); loop(); };
    if (quick) { I.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).onfinish = () => I.remove(); return go(); }
    I.remove(); const y = h / 2 - (hd.top + hd.height / 2), dx = w / 2 - (hd.left + hd.width / 2), z = 'cubic-bezier(.16,1,.3,1)';
    $('h1').animate([{ transform: `translateY(${y}px)` }, { transform: `translateY(${y}px)`, offset: .46, easing: 'cubic-bezier(.65,0,.15,1)' }, { transform: 'none' }], { duration: 1650 });
    $('hd').animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.6,0,.1,1)' });
    [...$('hr').children].forEach((s, i) => { const b = s.getBoundingClientRect(); s.animate([{ opacity: 0, transform: `translateX(${w / 2 - b.left - b.width / 2}px) scale(.5)` }, { opacity: 1, offset: .3 }, { opacity: 1, transform: 'none' }], { duration: 800, delay: 60 + i * 30, easing: 'cubic-bezier(.6,0,.1,1)', fill: 'backwards' }); });
    setTimeout(go, 1000);
  }
  const skip = () => finish(true); setTimeout(() => ['pointerdown', 'wheel', 'keydown', 'touchmove'].forEach((e) => { if (!dead) addEventListener(e, skip, { passive: true }); }), 350);
  r = requestAnimationFrame(frame);
}
window.Fahrt = { scene, set, vis, cls, txt, seg, kf, io3, soft, cl, calm, measure, groesse: () => [W, H] }; // für studio.js
addEventListener('resize', measure); measure(); new ResizeObserver(() => measure()).observe($('fragen'));
if (R.classList.contains('nointro')) { bornAt = performance.now(); loop(); } else Promise.race([document.fonts.load('560 100px Inter'), new Promise((r) => setTimeout(r, 900))]).then(() => { measure(); intro(); });
document.fonts.ready.then(measure);
})();
