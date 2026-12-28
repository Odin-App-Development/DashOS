// Kleiner Szenen-Motor für webseiten.html, gleiche Rechnung wie in site.js
(() => {
'use strict';
const R = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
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

let W = 0, H = 0, raf = 0, last = 0, Y = scrollY; const S = [];
const top = (e) => { let y = 0; while (e) { y += e.offsetTop; e = e.offsetParent; } return y; }, scene = (id, fn, free) => { S.push({ e: document.getElementById(id), fn, free, p: -1, top: 0, h: 1, last: null }); los(); };
const los = () => { if (!raf) raf = requestAnimationFrame(step); }, measure = () => { W = R.clientWidth; H = document.querySelector('.pin').clientHeight; S.forEach((s) => { s.top = top(s.e); s.h = s.e.offsetHeight; s.last = null; }); los(); };
function step(now) { raf = 0; const dt = Math.min(50, now - last || 16); last = now; const e = calm ? 1 : 1 - Math.pow(.0016, dt / 1000 * 1.55); let mehr = false;
  for (const s of S) { const on = Y + H > s.top - 40 && Y < s.top + s.h + 40, t = s.free ? cl((Y + H - s.top) / (H + s.h)) : cl((Y - s.top) / (s.h - H)); if (s.p < 0 || !on) s.p = t; else { s.p += (t - s.p) * e; if (Math.abs(t - s.p) < .00004) s.p = t; else mehr = true; } if (on && s.p !== s.last) { s.last = s.p; s.fn(s.p); } } if (mehr) los(); }
let py = 0; addEventListener('scroll', () => { Y = scrollY; if (Math.abs(Y - py) > 8) { cls(document.getElementById('nav'), 'up', Y > py && Y > H * .6); py = Y; } los(); }, { passive: true });
addEventListener('resize', measure); addEventListener('load', measure); document.fonts.ready.then(measure); new ResizeObserver(measure).observe(document.body); window.Fahrt = { scene, set, vis, cls, txt, seg, kf, io3, soft, cl, calm, measure, groesse: () => [W || R.clientWidth, H || innerHeight] };
})();
