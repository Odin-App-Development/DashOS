// DashOS – unser Meer im Dashboard: dieselben vier Wellen wie im „Introducing“ und auf der Webseite.
// Auf der Startseite steht das Wasser in der Mitte, die Programme schwimmen darauf. Auf den anderen Seiten taucht man unter.
// Sparsam: höchstens 30 Bilder pro Sekunde, und nach ein paar Sekunden ohne Maus steht das Wasser still.
(() => {
  const cv = document.getElementById('meer'), g = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, S = [[-54, '#a9cdec', .9, .85], [-26, '#5f93d8', 1.7, .85], [0, '#2f6bff', 0, 1], [30, '#1e2f52', 2.6, 1]];
  let W = 0, H = 0, raf = 0, alt = 0, t = 3.2, lv = 1e4, ziel = 0, von = 0, seit = 0, dauer = 0, wach = 0, bojen = [], blasen = [], tief = false;
  const io = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const hoehe = () => Math.round(H * .5), y = (x, k, A, sp) => { const L = Math.max(150, W * .11), p = t + S[k][2]; return lv + S[k][0] * sp + (Math.sin(x / L + p) + Math.sin(x / L * .47 + p * 1.4) * .5) * A; };
  function masse() { W = cv.clientWidth; H = cv.clientHeight; const D = Math.min(1.25, devicePixelRatio || 1), w = Math.round(W * D), h = Math.round(H * D); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } g.setTransform(D, 0, 0, D, 0, 0); document.documentElement.style.setProperty('--meer', hoehe() + 'px'); bojen = [...document.querySelectorAll('#apps > button')].map((e) => ({ e, x: 0 })); bojen.forEach((b) => { const r = b.e.offsetParent ? b.e.offsetLeft + b.e.offsetWidth / 2 : 0; b.x = r + b.e.parentNode.offsetLeft; }); }
  function mal(q) { // q: wie sehr das Wasser gerade steigt oder fällt
    const A = 11 + 46 * q, sp = 1 + 1.6 * q; g.clearRect(0, 0, W, H); if (lv - 80 * sp > H + 60) return;
    S.forEach(([, f, , a], k) => { g.beginPath(); g.moveTo(-10, H + 10); if (lv < -200) g.lineTo(-10, -10), g.lineTo(W + 10, -10); else for (let x = -10; x <= W + 14; x += 14) g.lineTo(x, y(x, k, A, sp)); g.lineTo(W + 14, H + 10); g.closePath(); g.globalAlpha = a; if (k === 3) { const v = g.createLinearGradient(0, Math.max(0, lv), 0, H); v.addColorStop(0, '#1e2f52'); v.addColorStop(1, '#121d38'); g.fillStyle = v; } else g.fillStyle = f; g.fill(); }); g.globalAlpha = 1;
    if (blasen.length && q > .01) { g.strokeStyle = 'rgba(214,234,255,.6)'; g.lineWidth = 1.5; for (const b of blasen) { b.y -= b.v; if (b.y < lv + 60) continue; g.beginPath(); g.arc(b.x + Math.sin(b.y / 40) * 6, b.y, b.r, 0, 6.283); g.fillStyle = 'rgba(190,225,255,.14)'; g.fill(); g.stroke(); } }
    if (!tief || q) for (const b of bojen) { const a = y(b.x, 2, A, sp), n = (y(b.x + 40, 2, A, sp) - y(b.x - 40, 2, A, sp)) / 80; b.e.style.translate = `0 ${a.toFixed(1)}px`; b.e.style.setProperty('--dreh', (n * 26).toFixed(1) + 'deg'); } }
  function bild(jetzt) { raf = 0; if (document.hidden) return; const dt = jetzt - alt; if (dt < 30) { los(); return; } alt = jetzt; let q = 0, faehrt = false;
    if (dauer) { const k = Math.min(1, (jetzt - seit) / dauer); lv = von + (ziel - von) * io(k); q = Math.sin(Math.PI * k); faehrt = k < 1; if (!faehrt) { dauer = 0; blasen = []; } }
    const rest = Math.min(1, Math.max(0, (wach - jetzt) / 2500)); t += Math.min(60, dt) / 1000 * (faehrt ? 1.6 : 1.05 * rest); mal(q); if (faehrt || (!tief && rest > 0 && !calm)) los(); }
  const los = () => { if (!raf) raf = requestAnimationFrame(bild); }, weck = () => { wach = performance.now() + 6000; if (!tief) los(); };
  // Seite wechseln: Wasser steigt oder fällt
  window.Meer = { seite(p, sofort) { if (!W) masse(); const neu = p !== 'home'; const z = neu ? -330 : hoehe(); if (neu === tief && lv === z) return; tief = neu; document.documentElement.classList.toggle('unter', neu); von = lv > H * 1.3 ? H * 1.25 : lv; ziel = z; if (sofort || calm) { lv = z; dauer = 0; mal(0); return; } seit = performance.now(); alt = seit; dauer = neu ? 720 : 900; if (neu) blasen = Array.from({ length: 22 }, () => ({ x: Math.random() * W, y: H * (.7 + Math.random() * .9), r: 4 + Math.random() * 15, v: 9 + Math.random() * 13 })); wach = seit + 6000; los(); }, neu: () => { masse(); mal(0); } };
  addEventListener('pointermove', weck, { passive: true }); addEventListener('keydown', weck); addEventListener('focus', weck); document.addEventListener('visibilitychange', () => { if (!document.hidden) weck(); });
  new ResizeObserver(() => { masse(); if (!dauer) { if (lv < 1e4) lv = tief ? -330 : hoehe(); else return; } mal(0); }).observe(cv);
  // Das große Wort: Buchstaben steigen einzeln aus dem Wasser
  const W1 = document.getElementById('gruss'); let wort = '';
  window.Gruss = (s) => { if (s === wort) return; wort = s; W1.setAttribute('aria-label', s); const z = document.createElement('span'); z.setAttribute('aria-hidden', 'true'); [...s].forEach((c, i) => { const b = document.createElement(c === ' ' ? 'i' : 'b'); b.textContent = c === ' ' ? ' ' : c; b.style.setProperty('--i', i); z.append(b); }); W1.replaceChildren(z); passt(); steig(); };
  const passt = () => { const z = W1.firstElementChild; if (!z || !W1.offsetParent) return; W1.style.fontSize = ''; const b = z.offsetWidth, m = innerWidth * .9; if (b > m) W1.style.fontSize = parseFloat(getComputedStyle(W1).fontSize) * m / b + 'px'; };
  const steig = () => { W1.classList.remove('da'); void W1.offsetWidth; W1.classList.add('da'); }; window.Meer.steig = () => { passt(); steig(); }; addEventListener('resize', passt); document.fonts.ready.then(passt);
  const zeit = () => { const h = new Date().getHours(); document.documentElement.classList.toggle('nacht', h >= 20 || h < 6); }; zeit(); setInterval(zeit, 60000);
})();
