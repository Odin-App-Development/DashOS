// DashOS – Farbwelt setzen und kleine Helfer für die eigenen Seiten
(() => {
  // Das D mit der Welle
  window.DZEICHEN = '<mask id="dwelle" maskUnits="userSpaceOnUse" x="104" y="88" width="296" height="336"><path fill="#fff" stroke="none" d="M104 88h296v336H104z"/><path d="M-20 262C20 230 60 230 100 262S180 294 220 262S300 230 340 262S420 294 460 262" fill="none" stroke="#000" stroke-width="44"/></mask><path mask="url(#dwelle)" fill="currentColor" stroke="none" d="M148 88H232A168 168 0 0 1 232 424H148A44 44 0 0 1 104 380V132A44 44 0 0 1 148 88Z"/>';
  const v = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  window.WELT = {
    v, farben: () => ({ a: v('--fa'), b: v('--fb'), c: v('--fc') }), ruhig: matchMedia('(prefers-reduced-motion: reduce)').matches,
    fluss(cv, o) { return window.Fluss ? Fluss(cv, o) : null; },
    el(t, a, ...k) { const e = document.createElement(t); for (const [n, x] of Object.entries(a || {})) if (x == null || x === false) continue; else if (n.startsWith('on')) e[n] = x; else if (n === 'style') e.style.cssText = x; else e.setAttribute(n, x === true ? '' : x); e.append(...k.flat().filter((x) => x != null && x !== false && x !== '')); return e; },
    svg(p, vb = '0 0 24 24') { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true'); s.innerHTML = p; return s; },
    meld(t) { let m = document.querySelector('.meld'); if (!m) { m = WELT.el('div', { class: 'meld', role: 'status' }); document.body.append(m); m.offsetWidth; } m.textContent = t; m.classList.add('an'); clearTimeout(m._t); m._t = setTimeout(() => m.classList.remove('an'), 2600); },
    host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }, icon: (h) => 'https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(h),
    farbe(s) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; },
    // Bild oder, solange keins da ist, der Anfangsbuchstabe
    zeichen(h, cls = 'zei') { const s = WELT.el('span', { class: cls + (h === 'DashOS' ? ' dz' : ''), 'aria-hidden': 'true' }, h === 'DashOS' ? WELT.svg(window.DZEICHEN, '104 88 296 336') : (h || '?')[0].toUpperCase()), i = new Image(); s.style.setProperty('--h', 192 + WELT.farbe(h || '?') % 38); if (h && h !== 'DashOS') { i.alt = ''; i.onload = () => { s.replaceChildren(i); s.classList.add('da'); }; i.src = WELT.icon(h); } return s; }
  };
  // Weiße Karten neigen sich zur Maus, und ein Lichtschein läuft über sie
  const KARTEN = '.n, .ang article, .vier article, .st .b, main > .k, .kd .d, .kachel > *, .std > div, .wis > div:not(.faq)'; let kart = null;
  if (!window.WELT.ruhig) addEventListener('pointermove', (e) => { const k = e.target.closest && e.target.closest(KARTEN); if (kart && kart !== k) { kart.classList.remove('licht'); kart = null; } if (!k) return; const r = k.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, m = Math.min(1, 420 / r.width) * 5; k.style.setProperty('--lx', x * 100 + '%'); k.style.setProperty('--ly', y * 100 + '%'); k.style.setProperty('--nx', (.5 - y) * m + 'deg'); k.style.setProperty('--ny', (x - .5) * m + 'deg'); k.classList.add('licht'); kart = k; }, { passive: true });
  // Jede eigene Seite bekommt unsere Kreise und den Stern, wenn sie nichts Eigenes zeichnet
  addEventListener('DOMContentLoaded', () => { if (!window.Fluss || !document.documentElement.classList.contains('seite') || document.querySelector('.fluss') || document.documentElement.classList.contains('ohne-netz')) return; const c = document.createElement('canvas'); c.className = 'fluss'; c.setAttribute('aria-hidden', 'true'); document.body.prepend(c); Fluss(c); });
})();
