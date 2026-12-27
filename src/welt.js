// DashOS – Farbwelt setzen und kleine Helfer für die eigenen Seiten
(() => {
  const w = new URLSearchParams(location.search).get('welt'); if (/^[a-z]+$/.test(w || '')) document.documentElement.dataset.welt = w;
  const v = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  window.WELT = {
    v, farben: () => ({ a: v('--fa'), b: v('--fb'), c: v('--fc') }), ruhig: matchMedia('(prefers-reduced-motion: reduce)').matches,
    fluss(cv, o) { if (!window.Fluss) return null; const f = Fluss(cv, { ...WELT.farben(), ...o }); addEventListener('welt', () => f.setz(WELT.farben())); return f; },
    el(t, a, ...k) { const e = document.createElement(t); for (const [n, x] of Object.entries(a || {})) if (x == null || x === false) continue; else if (n.startsWith('on')) e[n] = x; else if (n === 'style') e.style.cssText = x; else e.setAttribute(n, x === true ? '' : x); e.append(...k.flat().filter((x) => x != null && x !== false && x !== '')); return e; },
    svg(p, vb = '0 0 24 24') { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true'); s.innerHTML = p; return s; },
    meld(t) { let m = document.querySelector('.meld'); if (!m) { m = WELT.el('div', { class: 'meld', role: 'status' }); document.body.append(m); m.offsetWidth; } m.textContent = t; m.classList.add('an'); clearTimeout(m._t); m._t = setTimeout(() => m.classList.remove('an'), 2600); },
    host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }, icon: (h) => 'https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(h),
    farbe(s) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; },
    // Bild oder, solange keins da ist, der Anfangsbuchstabe
    zeichen(h, cls = 'zei') { const s = WELT.el('span', { class: cls, 'aria-hidden': 'true' }, (h || '?')[0].toUpperCase()), i = new Image(); s.style.setProperty('--h', WELT.farbe(h || '?') % 360); if (h && h !== 'DashOS') { i.alt = ''; i.onload = () => { s.replaceChildren(i); s.classList.add('da'); }; i.src = WELT.icon(h); } return s; }
  };
})();
