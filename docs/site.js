(() => {
'use strict';
const $ = (i) => document.getElementById(i), $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.add('js');
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
// weiche Kurve durch feste Punkte, wie in den DashOS-Videos
function kf(x, k) { const n = k.length; if (x <= k[0][0]) return k[0][1]; if (x >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (x > k[i + 1][0]) i++;
  const s = (j) => (k[j + 1][1] - k[j][1]) / (k[j + 1][0] - k[j][0]), m = (j) => { if (!j) return s(0); if (j === n - 1) return s(n - 2); const a = s(j - 1), b = s(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h * m(i + 1); }

/* ---------- Download: immer die neueste Version ---------- */
fetch('https://api.github.com/repos/Odin-App-Development/DashOS/releases/latest').then((r) => (r.ok ? r.json() : null)).then((r) => {
  const a = r && r.assets.find((x) => /\.exe$/.test(x.name)); if (!a) return;
  if (/Windows/.test(navigator.userAgent)) $$('[data-dl]').forEach((e) => { e.href = a.browser_download_url; });
  $$('[data-ver]').forEach((e) => { e.textContent = `Testphase · Version ${r.tag_name.replace('v', '')} · ${Math.round(a.size / 1048576)} MB`; });
}).catch(() => {});

/* ---------- Intro ---------- */
let bornAt = performance.now();
let seen = false; try { seen = !!sessionStorage.getItem('intro'); sessionStorage.setItem('intro', '1'); } catch (e) { /* egal */ }
if (seen || calm || scrollY > 50 || location.hash) document.documentElement.classList.add('nointro');
else {
  const w = $('iword'), I = $('intro');
  I.firstElementChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, fill: 'forwards' });
  [...'Introducing'].forEach((c, i) => { const s = document.createElement('span'); s.textContent = c; w.append(s); s.animate([{ opacity: 0, transform: 'translateY(50px)', filter: 'blur(18px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 750, delay: 80 + i * 45, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' }); });
  const out = () => { if (I.dataset.x) return; I.dataset.x = 1; bornAt = performance.now(); w.animate([{ transform: 'scale(1)', filter: 'blur(0)' }, { transform: 'scale(3)', filter: 'blur(26px)' }], { duration: 460, easing: 'cubic-bezier(.7,0,.84,0)', fill: 'forwards' }); I.animate([{ opacity: 1 }, { opacity: 1, offset: .55 }, { opacity: 0 }], { duration: 480, fill: 'forwards' }).onfinish = () => I.remove(); loop(); };
  setTimeout(out, 1450); I.addEventListener('pointerdown', out); addEventListener('wheel', out, { once: true, passive: true }); addEventListener('keydown', out, { once: true });
}

/* ---------- Laptop: Kamerafahrt beim Scrollen ---------- */
$('keys').innerHTML = '<i></i>'.repeat(70);
const scene = $('laptop'), caps = $$('.cap'), E = {}; ['sh', 'edge', 'base', 'lid', 'back', 'live', 'pWeb', 'pDash', 'bNew', 'bWeb', 'bSleep', 'bDash', 'ai', 'hero', 'vp', 'word', 'tiles'].forEach((i) => { E[i] = $(i); });
let p = 0, last = '', raf = 0, W = 0, H = 0;
const size = () => { W = innerWidth; H = $('pin').clientHeight; E.vp.style.perspectiveOrigin = `${W / 2}px ${H / 2}px`; last = ''; loop(); };
function target() { const r = scene.getBoundingClientRect(); return cl(-r.top / (r.height - H)) * 100; }
function draw(f, a) {
  const wide = W > 860, full = Math.min(W * .94 / 1320, H * .74 / 852);       // Laptop ganz im Bild
  const z = wide ? Math.min(W / 900, H / 520) : Math.max(W / 560, H / 1150);   // nah dran
  const s0 = Math.min(W * (wide ? .62 : .92) / 1320, H * .5 / 852);
  const s = kf(f, [[0, s0], [12, full * .92], [16, full], [25, z], [42, z * 1.03], [48, z * .96], [62, z], [70, full], [80, full * .98], [90, full * .86], [96, full * 1.5], [100, full * 7]]);
  const fx = kf(f, [[0, 0], [16, 0], [25, -118], [42, -104], [48, wide ? 300 : 374], [62, wide ? 306 : 378], [70, 0], [100, 0]]);
  // Tab-Leiste immer unter die Navigation legen, damit man sie sieht
  const top = (k) => -826 + (H * .42 - 92) / k;
  const fy = kf(f, [[0, -330], [12, -400], [16, -410], [25, top(z)], [42, top(z * 1.03)], [48, top(z * .96)], [62, top(z)], [70, -400], [88, -400], [96, -428], [100, -428]]);
  const cy = kf(f, [[0, H * .9], [12, H * .52], [16, H * (wide ? .5 : .47)], [25, H * .42], [62, H * .42], [70, H * (wide ? .45 : .4)], [88, H * .52], [100, H * .5]]);
  const rx = kf(f, [[0, -17], [12, -10], [22, 0], [62, 0], [70, -7], [82, -12], [92, -8], [98, 0]]), ry = kf(f, [[0, -10], [14, -4], [22, 0], [62, 0], [70, 0], [80, 12], [86, 92], [92, 168], [97, 180]]);
  const born = 1 - Math.pow(1 - cl(a / 1500), 4);                             // klappt beim Laden auf
  const la = kf(f, [[0, -88 + 95 * born], [14, 4], [22, 0], [62, 0], [72, 5], [92, 5], [98, 0]]);
  const M = `translate(${W / 2}px,${cy + (1 - born) * H * .25}px) scale3d(${s},${s},${s}) rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${-fx}px,${-fy}px,0)`;
  E.lid.style.transform = M + ` rotateX(${la}deg) translate(-660px,-852px)`; E.back.style.transform = M + ` rotateX(${la}deg) translate(660px,-852px) rotateY(180deg)`;
  E.base.style.transform = M + ' translateX(-660px) rotateX(90deg)'; E.edge.style.transform = M + ' translate3d(-660px,0,880px)'; E.sh.style.transform = M + ' translate(-820px,30px) rotateX(90deg) translateY(-60px)';
  const near = f > 23.500 && f < 63 || f > 97.500; for (const e of [E.base, E.edge, E.sh]) e.style.visibility = near ? 'hidden' : 'visible';
  const w1 = kf(f, [[17, 0], [23, 1]]), w2 = kf(f, [[62, 0], [67, 1]]);
  E.live.style.transform = `translateY(${-716 * w1}px)`; E.pWeb.style.transform = `translateY(${716 * (1 - w1) - 716 * w2}px)`; E.pDash.style.transform = `translateY(${716 * (1 - w2)}px)`;
  E.live.style.pointerEvents = f < 17 ? 'auto' : 'none';
  E.bNew.style.display = f < 20 ? '' : 'none'; E.bWeb.style.display = E.bSleep.style.display = f >= 20 && f < 64.500 ? '' : 'none'; E.bDash.style.display = f >= 64.500 ? '' : 'none';
  E.bSleep.style.clipPath = `inset(0 ${100 * (1 - kf(f, [[29, 0], [38, 1]]))}% 0 0)`;
  const k = kf(f, [[46.500, 0], [48.500, .8], [50, 1.02], [51.500, 1], [61.500, 1], [63.500, 0]]); E.ai.style.opacity = cl(k * 1.5); E.ai.style.transform = `translateY(${(1 - k) * -30}px) scale(${.7 + .3 * k})`; E.ai.style.visibility = k > 0 ? 'visible' : 'hidden';
  const h = cl((f - 1.500) / 8), hb = 1 - Math.pow(1 - cl((a - 150) / 1100), 4); E.hero.style.opacity = (1 - h) * hb; E.hero.style.transform = `translateY(${-h * 120 + (1 - hb) * 60}px) scale(${1 - h * .06})`; E.hero.style.filter = h > 0 || hb < 1 ? `blur(${h * 12 + (1 - hb) * 16}px)` : 'none'; E.hero.style.visibility = h >= 1 ? 'hidden' : 'visible';
  caps.forEach((c) => { const A = +c.dataset.a, B = +c.dataset.b, i = kf(f, [[A, 0], [A + 3.500, 1]]), o = kf(f, [[B - 2.500, 0], [B, 1]]); c.style.visibility = i > 0 && o < 1 ? 'visible' : 'hidden'; c.style.opacity = i * (1 - o); c.style.transform = `translate(-50%, ${(1 - i) * 130 - o * 70}px) scale(${1 - .06 * o})`; });
}
function loop() { if (!raf) raf = requestAnimationFrame(step); }
function step() {
  raf = 0; const t = target(), a = document.documentElement.classList.contains('nointro') && calm ? 9999 : performance.now() - bornAt;
  p += calm ? t - p : (t - p) * .16; if (Math.abs(t - p) < .01) p = t;
  const r = scene.getBoundingClientRect(), key = p.toFixed(3) + '|' + Math.min(a, 1600) + W;
  if (r.bottom > -50 && key !== last) { draw(p, a); last = key; }
  // Kacheln fliegen beim Scrollen auseinander, das Wort am Ende wächst heran
  const m = E.tiles.parentNode.getBoundingClientRect(), q = cl((innerHeight - m.top) / (innerHeight + m.height)); E.tiles.style.transform = `scale(${calm ? 1 : kf(q, [[0, 2.6], [.3, 1.500], [.55, .96], [1, .74]])}) rotate(${calm ? 0 : -9 + q * 12}deg)`;
  const w = E.word.getBoundingClientRect(), u = cl((innerHeight - $('end').getBoundingClientRect().top) / innerHeight); E.word.style.transform = `scale(${calm ? 1 : 1.9 - .9 * (1 - Math.pow(1 - u, 2))})`;
  if (p !== t || a < 1600) loop();
}
addEventListener('scroll', loop, { passive: true }); addEventListener('resize', size); size();

/* ---------- Vorschau im Laptop reagiert ---------- */
let tt; addEventListener('message', (e) => { if (e.origin !== location.origin || !e.data || !e.data.dashos) return; const x = String(e.data.text || '').slice(0, 34); $('toast').textContent = e.data.dashos === 'claude' ? `Im echten DashOS antwortet Claude jetzt auf „${x}“` : e.data.dashos === 'open' ? 'Im echten DashOS öffnet sich jetzt die Seite' : `Im echten DashOS suchst du jetzt nach „${x}“`; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 3200); });

/* ---------- Karten ---------- */
const T = [['Schulprojekt', '#2f6bff', 0], ['Rezepte', '#ff9d42', 1], ['Reiseplan', '#24b581', 1], ['Mathe üben', '#294376', 1]];
$('tl').append(...T.map(([n, c, z]) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<i style="background:${c}"></i>${n}<em></em>`; const set = (s) => { b.classList.toggle('z', s); b.lastChild.textContent = s ? 'schläft' : 'wach'; }; set(!!z); let t0; b.addEventListener('click', () => { set(!b.classList.contains('z')); clearTimeout(t0); if (!b.classList.contains('z')) t0 = setTimeout(() => set(true), 5000); }); return b; }));
// Echte Symbole direkt von den Seiten
[['claude.ai', 0, 0, 1.2], ['google.com', -118, 22, 1], ['duckduckgo.com', 118, 22, 1], ['ecosia.org', -208, -34, .74], ['bing.com', 208, -34, .74]].forEach(([h, x, y, s], i) => { const e = document.createElement('span'), m = new Image(); m.alt = ''; m.onerror = () => e.remove(); m.src = `https://www.google.com/s2/favicons?domain=${h}&sz=128`; e.style.cssText = `transform:translate(${x}px,${y}px) scale(${s});z-index:${5 - i};animation-delay:${-i * 1.3}s`; e.append(m); $('logos').append(e); });

/* ---------- Dock an und aus ---------- */
const DK = []; let di = 0, dt = 0, on = false; const dk = $('dk');
function dockLoad() { if (!DK.length) for (let i = 0; i < 24; i++) { const m = new Image(); m.src = `dock/${String(i).padStart(2, '0')}.webp`; DK.push(m); } }
function dockSet(v) { on = v; dockLoad(); $('only').setAttribute('aria-checked', String(!v)); $('more').setAttribute('aria-checked', String(v)); $('only').parentNode.classList.toggle('on', v); if (v) $('desk').classList.add('mit'); clearInterval(dt); dt = setInterval(() => { di = cl(di + (on ? 1 : -2), 0, 23); dk.src = DK[di].src; if (di === (on ? 23 : 0)) { clearInterval(dt); if (!on) $('desk').classList.remove('mit'); } }, calm ? 1 : 32); }
$('only').addEventListener('click', () => dockSet(false)); $('more').addEventListener('click', () => dockSet(true));
$('only').parentNode.addEventListener('keydown', (e) => { if (/Arrow/.test(e.key)) { e.preventDefault(); dockSet(!on); $(on ? 'more' : 'only').focus(); } });

/* ---------- Kacheln ---------- */
const P = ['<path d="M12 3 5 6v5.500c0 4.500 2.800 7.700 7 9.500 4.200-1.800 7-5 7-9.500V6z"/>', '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>', '<path d="M12 5v14M5 12h14"/>', '<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>', '<path d="M6 3h8l5 5v13H6zM14 3v5h5"/>'], C = { '-1,-2': ['#2f6bff', 0], '1,-2': ['#294376', 1], '-2,2': ['#3cc8f0', 4], '0,2': ['#4ed6a0', 3], '2,2': ['#1e2f52', 0] };
let html = ''; for (let y = -4; y <= 4; y++) for (let x = -6; x <= 6; x++) { const c = C[x + ',' + y]; html += `<div class="${c ? 'f' : ''}" style="left:${x * 176}px;top:${y * 176}px;${c ? 'background:' + c[0] : ''}"><svg width="${c ? 70 : 48}" height="${c ? 70 : 48}" viewBox="0 0 24 24">${P[c ? c[1] : 2]}</svg></div>`; } E.tiles.innerHTML = html;

/* ---------- Einblenden beim Scrollen ---------- */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; io.unobserve(e.target); e.target.classList.add('in'); setTimeout(() => e.target.classList.add('done'), 1200); }), { threshold: .14 });
$$('.rv').forEach((e) => io.observe(e));
const io2 = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io2.disconnect(); dockLoad(); setTimeout(() => { if (!on) dockSet(true); }, 1500); } }, { threshold: .55 }); io2.observe($('desk'));
})();
