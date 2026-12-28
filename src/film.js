// Update-Führung: ein kleiner Film mit einem Mini-Browser, dazu die Tropfen aus den Nachrichten
(() => {
const $ = (i) => document.getElementById(i), F = window.FILM, api = window.dash, ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches, D = () => window.DMARKE().outerHTML;
let L = null; try { L = window.DashLiquid($('flut'), true); } catch (e) { console.warn(e); }
const kacheln = (n, k = '') => Array.from({ length: n }, (_, i) => `<i class="ka ${k}" style="--i:${i}"></i>`).join(''), wellen = '<svg class="we" viewBox="0 0 800 120" preserveAspectRatio="none"><path fill="#fff" fill-opacity=".2" d="M0 50C130 10 270 10 400 50S670 90 800 50V120H0Z"/><path fill="#294376" fill-opacity=".85" stroke="#fff" stroke-width="2" d="M-4 78C130 104 270 104 400 78S670 50 804 78V124H-4Z"/></svg>';
const Z = window.Z, seite = (h, f, k = '') => `<div class="sei ${k}"><b>${h}</b>${[92, 78, 86, 60, 88, 70].map((w, i) => `<u style="width:${w}%;--i:${i}"></u>`).join('')}<em style="background:${f}"></em></div>`;
const BILD = {
  neuertab: [['Neuer Tab'], `<div class="hi"><strong class="uhr">9:41</strong><div class="su">Suchen oder fragen<i></i></div><div class="re">${kacheln(6)}</div>${wellen}</div>`],
  dash: [['DashOS'], `<div class="hm"><strong>Hallo.</strong><svg viewBox="0 0 600 200" preserveAspectRatio="none"><path fill="#a9cdec" d="M0 34q150-34 300 0t300 0v170H0z"/><path fill="#5f93d8" d="M0 52q150 34 300 0t300 0v170H0z"/><path fill="#2f6bff" d="M0 74q150-26 300 0t300 0v170H0z"/><path fill="#1e2f52" d="M0 98q150 26 300 0t300 0v170H0z"/></svg><div class="bo">${['dienste', 'news', 'alle', 'bib', 'funde', 'klang', 'tag', 'speed'].map((n, i) => `<i style="--i:${i}"><svg viewBox="0 0 24 24">${Z(n)}</svg></i>`).join('')}</div><em>7°</em><u></u></div>`],
  spar: [['DashOS'], `<div class="hm sp"><strong>Leise.</strong><div class="ba2"><span>CPU</span><i style="--v:.05"></i><span>Speicher</span><i style="--v:.6"></i></div></div>`],
  google: [['Pinguine'], `<div class="gg"><div class="su">Pinguine<i></i></div>${[0, 1, 2].map((i) => `<div class="ge" style="--i:${i}"><b></b><u></u><u></u></div>`).join('')}<div class="gs" style="--i:2"><em></em><u></u><u></u><u></u></div></div>`],
  icons: [['Icons'], `<div class="hi ic2">${['home', 'music', 'weather', 'settings', 'star', 'shield', 'claude', 'foto', 'funde', 'klang', 'post', 'meet', 'lesen', 'blitz', 'go', 'zeit', 'tag', 'pin'].map((n, i) => `<i class="ka" style="--i:${i}"><svg viewBox="0 0 24 24">${Z(n)}</svg></i>`).join('')}</div>`],
  raum: [['Mathe', 'Vokabeln', 'Referat'], `<div class="rau"><div>${seite('Mathe', '#2f6bff')}</div><div>${seite('Highscore', '#3cc8f0')}</div></div>`, 'schule'],
  teil: [['Video', 'Notizen'], `<div class="tei"><div class="vi"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></div><i class="ba"></i><div>${seite('Notizen', '#2f6bff')}</div></div>`],
  alle: [['Alle Tabs'], `<div class="hi al">${Array.from({ length: 8 }, (_, i) => `<i class="fe ${i === 1 ? 'zieh' : ''}" style="--i:${i}"><s></s></i>`).join('')}</div>`],
  klang: [['Klangwelt'], `<div class="hi kl">${[72, 30, 46, 88, 22, 60].map((h, i) => `<i style="--h:${h}%;--i:${i}"><s></s></i>`).join('')}</div>`],
  dienste: [['DashOS-Dienste'], `<div class="di"><strong>Alles online.<br>Ein Konto.</strong><div class="re">${['<path d="M3.500 6.500h17v11h-17zM4 7l8 6 8-6"/>', '<path d="M5 4h14v16H5zM8.500 9h7M8.500 13h7"/>', '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c3 3 3 14 0 17M12 3.500c-3 3-3 14 0 17"/>', '<path d="M3 7h12v10H3zM15 11l6-3v8l-6-3"/>'].map((p, i) => `<i class="ka nav" style="--i:${i}"><svg viewBox="0 0 24 24">${p}</svg></i>`).join('')}</div></div>`]
};
const N = F.szenen.length + 2; let i = -1, t = 0, halt = false;
$('bal').innerHTML = Array.from({ length: N }, (_, k) => `<button aria-label="Teil ${k + 1} von ${N}"><i></i></button>`).join(''); [...$('bal').children].forEach((b, k) => { b.onclick = (e) => { e.stopPropagation(); zeig(k); }; });
const wort = (h, x) => { h.replaceChildren(...[...x].map((c, k) => { const s = document.createElement('span'); s.style.setProperty('--i', k); s.textContent = c === ' ' ? '\u00a0' : c; return s; })); };
function fenster([tabs, inhalt, kl = '']) { return `<div class="fe-l ${kl}"><i class="ra"></i><span class="dz">${D()}</span>${tabs.map((x, k) => `<b class="${k ? '' : 'an'}" style="--i:${k}">${x}</b>`).join('')}<span class="pu"><i></i><i></i><i></i></span></div><div class="fe-i">${inhalt}</div>`; }
function zeig(k) {
  if (k < 0) return; if (k >= N) { fertig(); return; } i = k; clearTimeout(t); const z = F.szenen[k - 1], auf = k === 0, ende = k === N - 1, re = k % 2 === 1, ms = auf ? 3400 : ende ? 1e9 : 5600;
  [...$('bal').children].forEach((b, n) => { b.className = n < k ? 'war' : ''; b.style.setProperty('--z', ms + 'ms'); if (n === k) { void b.offsetWidth; b.className = 'an'; } });
  if (L) L.zeig(null, auf || ende ? { x: 0, y: -.05, gr: 1.25 } : { x: re ? .42 : -.42, y: 0, gr: 1.15 });
  const s = $('s'), alt = s.firstElementChild; if (alt) { alt.classList.add('fort'); setTimeout(() => alt.remove(), 420); }
  const e = document.createElement('section'); e.className = auf ? 'auf' : ende ? 'auf ende' : re ? 're' : 'li';
  if (auf) { e.innerHTML = `<h1><span class="lo">${D()}</span></h1><h1 class="v"></h1><p>${F.titel}</p>`; const h = e.firstChild; [...'ashOS'].forEach((c, n) => { const q = document.createElement('span'); q.textContent = c; q.style.setProperty('--i', n + 1); h.append(q); }); wort(e.children[1], F.version); }
  else if (ende) { e.innerHTML = '<h1></h1><p>Das war das Wichtigste. In „Was ist neu“ steht jede Neuerung einzeln.</p><div class="kn"><button id="fe">Loslegen</button><button id="no">Nochmal ansehen</button></div>'; wort(e.firstChild, 'Viel Spaß.'); }
  else { e.innerHTML = `<div class="wo"><h2></h2><p>${z.t}</p><button class="tu">Ausprobieren</button></div><div class="fen">${fenster(BILD[z.b])}</div>`; wort(e.querySelector('h2'), z.n); if (z.n.length > 10) e.querySelector('h2').classList.add('lang'); e.querySelector('.tu').onclick = (x) => { x.stopPropagation(); api.send('film:tun', z.tun); }; }
  s.append(e); if (ende) { $('fe').onclick = fertig; $('no').onclick = () => zeig(0); $('fe').focus({ focusVisible: false }); } weiter(ms);
}
let rest = 0, ab = 0; function weiter(ms) { rest = ms; ab = performance.now(); clearTimeout(t); if (ms < 1e8 && !halt) t = setTimeout(() => zeig(i + 1), ms); }
function pause(v) { if (v === halt) return; halt = v; document.body.classList.toggle('halt', v); if (v) { clearTimeout(t); rest -= performance.now() - ab; } else weiter(rest); }
const fertig = () => { document.body.classList.add('zu'); setTimeout(() => api.send('intro:done'), ruhig ? 0 : 380); };
$('weg').onclick = fertig; $('vor').onclick = () => zeig(i + 1); $('zur').onclick = () => zeig(i - 1);
addEventListener('keydown', (e) => { if (e.key === 'Escape') fertig(); else if (e.key === 'ArrowRight') zeig(i + 1); else if (e.key === 'ArrowLeft') zeig(i - 1); else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); pause(!halt); } });
document.addEventListener('visibilitychange', () => pause(document.hidden)); zeig(0);
})();
