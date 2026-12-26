// DashOS – Nachrichten und Wetterbericht wie im Fernsehen.
// Die Meldungen kommen aus den öffentlichen RSS-Feeds, gesprochen wird mit der Windows-Stimme. Auswahl, Reihenfolge, Formen, Farben und Schrift werden jedes Mal neu ausgewürfelt.
(() => {
'use strict';
const $ = (i) => document.getElementById(i), body = document.body;
const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
const Q = new URLSearchParams(location.search), NUR = Q.get('show') === 'wetter', heim = isFinite(parseFloat(Q.get('lat'))) && isFinite(parseFloat(Q.get('lon'))) && Q.get('name') ? { name: Q.get('name'), lat: parseFloat(Q.get('lat')), lon: parseFloat(Q.get('lon')) } : null;
const pick = (l) => l[Math.floor(Math.random() * l.length)], mix = (l) => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const zu = (a, b) => a + Math.random() * (b - a);
const H = new Date().getHours(), GRUSS = H >= 5 && H < 11 ? 'Guten Morgen' : H >= 11 && H < 18 ? 'Guten Tag' : H >= 18 && H < 23 ? 'Guten Abend' : 'Hallo zu später Stunde';
document.title = NUR ? 'Wetterbericht' : 'Nachrichten'; $('name').textContent = NUR ? 'DashOS Wetter' : 'DashOS Nachrichten';
const uhr = () => { $('uhr').textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr'; }; uhr(); setInterval(uhr, 10000);

const THEMA = [['sport', /bundesliga|fußball|trainer|weltmeister|olympi|biathlon|tennis|handball|skisprung|formel 1|\bsport|darts|tournee/i], ['geld', /wirtschaft|preis|inflation|börse|dax|euro\b|steuer|zoll|zölle|konzern|bank|rente|teuer|lohn|verbrauch|handel/i], ['technik', /\bki\b|künstliche intelligenz|digital|internet|software|chip|handy|cyber|tech|roboter/i], ['verkehr', /bahn|flug|verkehr|stau|\bzug\b|auto|straße/i], ['wissen', /forsch|wissenschaft|studie|weltraum|mond|medizin|nasa|esa\b/i], ['natur', /klima|umwelt|tier|wald|natur|unwetter|sturm|schnee|hochwasser/i], ['kultur', /film|musik|kultur|serie|kino|konzert|sänger|schauspiel|buch|promi/i], ['welt', /ausland|usa|trump|ukraine|russland|china|nahost|israel|gaza|\beu\b|nato|europa|international|putin/i], ['politik', /politik|bundestag|kanzler|minister|partei|koalition|regierung|wahl|cdu|spd|grüne|afd|gesetz|merz/i]];
const ERNST = /\btot\b|tote|tödlich|getötet|\bstirbt|starb|gestorben|krieg|angriff|angegriffen|anschlag|unglück|opfer|mord|missbrauch|verletzt|katastroph|geisel|terror|messer|schüsse|drohne|rakete|kiew|gaza|leiche|vermisst|brand\b|gewalt|trauer/i;

/* ---------- Ton: Stimme und kleine Jingles ---------- */
let stumm = false; try { stumm = localStorage.getItem('tvStumm') === '1'; } catch (e) { /* egal */ }
let pause = false, dran = 0, stimme = null, keineStimme = false;
const syn = window.speechSynthesis;
function wahl() { if (!syn) return; const v = syn.getVoices().filter((x) => /^de/i.test(x.lang)), g = (x) => (/natural|neural|online/i.test(x.name) ? 4 : 0) + (/katja|conrad|killian|amala|seraphina/i.test(x.name) ? 2 : 0) + (/de.DE/i.test(x.lang) ? 1 : 0); stimme = v.sort((a, b) => g(b) - g(a))[0] || null; }
if (syn) { wahl(); syn.addEventListener('voiceschanged', wahl); }
let ac = null;
function ton(l, laut = .09) { if (stumm || pause) return; try { ac = ac || new AudioContext(); if (ac.state !== 'running') ac.resume(); const t = ac.currentTime + .03, out = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; out.gain.value = laut; lp.connect(out).connect(ac.destination); for (const [f, a, d, q = 1] of l) for (const [m, typ, v] of [[1, 'triangle', 1], [2.003, 'sine', .35], [.5, 'sine', .5]]) { const o = ac.createOscillator(), g = ac.createGain(); o.type = typ; o.frequency.value = 220 * 2 ** (f / 12) * m; g.gain.setValueAtTime(0, t + a); g.gain.linearRampToValueAtTime(v * q, t + a + .02); g.gain.exponentialRampToValueAtTime(.001, t + a + d); o.connect(g).connect(lp); o.start(t + a); o.stop(t + a + d + .05); } } catch (e) { /* ohne Ton geht es auch */ } }
const JINGLE = [[[3, 0, .5], [10, .16, .5], [15, .32, .5], [22, .48, 1.6], [3, .48, 2, .7], [10, .48, 2, .6]], [[0, 0, .3], [0, .2, .3], [7, .4, .4], [12, .62, 1.8], [16, .62, 1.8, .6], [-5, .62, 2, .8]], [[5, 0, .6], [12, .22, .6], [9, .44, .6], [17, .7, 1.8], [5, .7, 2, .7], [0, .7, 2, .6]]];

// Wartezeit, die bei Pause mit anhält
const warte = (ms, nr) => new Promise((ok) => { let t = 0, l = performance.now(); const iv = setInterval(() => { const n = performance.now(); if (!pause) t += n - l; l = n; if (t >= ms || nr !== dran) { clearInterval(iv); ok(); } }, 60); });
const dauer = (t) => 700 + t.length * 62;
async function sprich(t, nr) {
  if (nr !== dran) return; body.classList.add('spricht'); const ohne = () => warte(dauer(t), nr);
  if (stumm || !syn || !stimme || keineStimme) await ohne();
  else await new Promise((ok) => {
    let fertig = false; const u = new SpeechSynthesisUtterance(t.replace(/(\d) ?km\/h/g, '$1 Kilometer pro Stunde').replace(/[„“"»«]/g, '')); u.voice = stimme; u.lang = 'de-DE'; u.rate = 1.03;
    const ende = () => { if (!fertig) { fertig = true; ok(); } }; u.onend = ende; u.onerror = (e) => { if (e.error === 'interrupted' || e.error === 'canceled') { if (nr === dran && stumm) ohne().then(ende); else ende(); } else { keineStimme = true; ohne().then(ende); } };
    syn.speak(u); warte(dauer(t) * 2.4 + 4000, nr).then(ende); // falls die Stimme hängen bleibt
  });
  body.classList.remove('spricht');
}
const saetze = (t) => (t.match(/[^.!?]+(?:[.!?]+(?=\s|$)|[.!?](?=\S)|$)/g) || [t]).reduce((l, s) => { const z = l[l.length - 1]; if (z && (/(?:^|\s)(?:\d{1,2}|[A-Z]|z|B|bzw|ca|Dr|Prof|St|Mio|Mrd|usw|Nr|u|a)\.$/.test(z.trim()) || !/[.!?]$/.test(z.trim()))) l[l.length - 1] += s; else l.push(s); return l; }, []).map((s) => s.trim()).filter(Boolean);
const zeig = (t) => { $('cap').hidden = !t; $('cap').textContent = t || ''; };

/* ---------- Meldungen holen ---------- */
const FEEDS = [['ZDFheute', 'https://www.zdfheute.de/rss/zdf/nachrichten'], ['t-online', 'https://www.t-online.de/nachrichten/feed.rss'], ['t-online', 'https://www.t-online.de/digital/feed.rss'], ['t-online', 'https://www.t-online.de/sport/feed.rss']];
const klar = (s) => { const d = new DOMParser().parseFromString(s || '', 'text/html'); return (d.body.textContent || '').replace(/\s+/g, ' ').trim(); };
async function feed([quelle, url]) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), cache: 'no-store' }); if (!r.ok) throw new Error(quelle + ': HTTP ' + r.status); const x = new DOMParser().parseFromString(await r.text(), 'text/xml'), F = (n, t) => { const e = n.getElementsByTagName(t)[0]; return e ? e.textContent : ''; };
  return [...x.getElementsByTagName('item')].slice(0, 70).map((n) => { const titel = klar(F(n, 'title')), lang = klar(F(n, 'description')); let text = ''; for (const s of saetze(lang)) { if (text && (text + s).length > 230) break; text += (text ? ' ' : '') + s; } const kat = klar(F(n, 'category')), al = `${kat} ${titel} ${lang}`, t = Date.parse(F(n, 'pubDate')); return { quelle, titel, text, link: F(n, 'link').trim(), bild: ((n.getElementsByTagName('enclosure')[0] || { getAttribute() { return ''; } }).getAttribute('url') || '').trim(), t, ernst: ERNST.test(al), thema: (THEMA.find(([, q]) => q.test(`${kat} ${titel}`)) || THEMA.find(([, q]) => q.test(lang)) || ['licht'])[0] }; })
    .filter((m) => m.titel.length > 14 && m.titel.length < 120 && m.text.length > 50 && m.text.length < 340 && /^https:/.test(m.link) && /^https:/.test(m.bild) && !/keyvisual|logo/i.test(m.bild) && Date.now() - m.t < 30 * 36e5 && !/liveblog|live-?ticker|newsblog|ticker|schlagzeilen|podcast|quiz|gewinnspiel|horoskop|anzeige|video|tv-programm|kommentar|kolumne|lotto/i.test(m.titel));
}
const worte = (m) => new Set((m.titel + ' ' + m.text).toLowerCase().match(/[a-zäöüß]{5,}/g) || []), gleich = (a, b) => { const x = worte(a), y = worte(b); let n = 0; x.forEach((w) => { if (y.has(w)) n++; }); return n / Math.min(x.size, y.size) > .28; };
// Schärfere Fassung des Vorschaubilds versuchen, sonst das Bild aus dem Feed nehmen
const ladBild = (u) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = u; setTimeout(no, 7000); });
const bild = (m) => { const g = m.bild.replace(/~384x216/, '~1280x720'); return ladBild(g).catch(() => g === m.bild ? null : ladBild(m.bild)).catch(() => null); };
async function meldungen() {
  const r = await Promise.allSettled(FEEDS.map(feed)), l = r.flatMap((x, i) => (x.status === 'fulfilled' ? x.value.map((m, j) => ({ ...m, rang: j + (i ? 5 : 0) })) : (console.error(x.reason), []))).sort((a, b) => a.rang - b.rang); let w = []; const zahl = {};
  for (const m of l) { if (w.length >= 18) break; if ((zahl[m.thema] || 0) >= 4 || w.some((o) => gleich(o, m))) continue; zahl[m.thema] = (zahl[m.thema] || 0) + 1; w.push(m); }
  // Was schon einmal lief, kommt erst wieder dran, wenn es nichts Neues gibt
  let lief = []; try { lief = JSON.parse(localStorage.getItem('tvLief')) || []; } catch (e) { /* egal */ } const frisch = w.filter((m) => !lief.includes(m.link)); w = [...frisch, ...(frisch.length < 6 ? mix(w.filter((m) => lief.includes(m.link))) : [])];
  const aus = [], themen = {}; while (aus.length < 6 && w.length) { const p = w.map((m, i) => 1 / (1.5 + i * .45) / (1 + 3 * (themen[m.thema] || 0))); let z = Math.random() * p.reduce((a, b) => a + b, 0), i = 0; while (i < p.length - 1 && (z -= p[i]) > 0) i++; const m = w.splice(i, 1)[0]; themen[m.thema] = (themen[m.thema] || 0) + 1; aus.push(m); }
  try { localStorage.setItem('tvLief', JSON.stringify([...aus.map((m) => m.link), ...lief].slice(0, 60))); } catch (e) { /* egal */ }
  const f = mix(aus), i = f.findIndex((m) => !m.ernst); if (i >= 0) f.push(...f.splice(i, 1)); return f; // zum Schluss nie etwas Schweres
}

/* ---------- Wetterdaten ---------- */
const STADT = [['Hamburg', 53.55, 9.99, 'Norden'], ['Rostock', 54.09, 12.13, 'Norden'], ['Hannover', 52.37, 9.73, 'Norden'], ['Berlin', 52.52, 13.4, 'Osten'], ['Dresden', 51.05, 13.74, 'Osten'], ['Köln', 50.94, 6.96, 'Westen'], ['Frankfurt', 50.11, 8.68, 'Westen'], ['Stuttgart', 48.78, 9.18, 'Süden'], ['Nürnberg', 49.45, 11.08, 'Süden'], ['München', 48.14, 11.58, 'Süden']];
const WI = { sun: '<circle cx="32" cy="32" r="10"/><path d="M32 10v6M32 48v6M10 32h6M48 32h6M16.400 16.400l4.300 4.300M43.300 43.300l4.300 4.300M16.400 47.600l4.300-4.300M43.300 20.700l4.300-4.300"/>', cloudsun: '<circle cx="24" cy="24" r="7"/><path d="M24 10v3M10 24h3M14 14l2 2M34 14l-2 2M24 50h22a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0-1 18z"/>', cloud: '<path d="M20 46h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/>', rain: '<path d="M20 40h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20zM24 46l-2 6M34 46l-2 6M44 46l-2 6"/>', snow: '<path d="M20 40h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><circle cx="24" cy="49" r="1.200"/><circle cx="34" cy="51" r="1.200"/><circle cx="44" cy="49" r="1.200"/>', storm: '<path d="M20 38h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20zM34 40l-5 8h7l-4 8"/>', fog: '<path d="M14 26h36M10 34h44M16 42h32"/>' };
const art_ = (c) => c <= 1 ? 'sun' : c === 2 ? 'cloudsun' : c === 3 ? 'cloud' : c <= 48 ? 'fog' : c >= 95 ? 'storm' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : 'rain', wi = (k) => `<svg viewBox="0 0 64 64" aria-hidden="true">${WI[k]}</svg>`;
const SAGT = { sun: 'viel Sonne', cloudsun: 'Sonne und Wolken im Wechsel', cloud: 'viele Wolken', fog: 'Nebel', rain: 'Regen', snow: 'Schnee', storm: 'Gewitter' };
const grad = (v) => { v = Math.round(v); return v < 0 ? `minus ${-v}` : String(v === 0 ? 'null' : v); }, G = (v) => { v = Math.round(v); return (v < 0 ? '−' + -v : v || 0) + '°'; }, und = (l) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1], haeufig = (l) => { const n = {}; l.forEach((x) => { n[x] = (n[x] || 0) + 1; }); return Object.keys(n).sort((a, b) => n[b] - n[a])[0]; };
async function wetter() { const o = [...STADT, ...(heim ? [[heim.name, heim.lat, heim.lon, '']] : [])], r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${o.map((c) => c[1])}&longitude=${o.map((c) => c[2])}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=5&timezone=Europe%2FBerlin&timeformat=unixtime`, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error('Wetter: HTTP ' + r.status); const j = await r.json(); return o.map((c, i) => ({ name: c[0], lat: c[1], lon: c[2], reg: c[3], d: j[i].daily })); }

/* ---------- Bühne ---------- */
let karte = null, alt = null; const HOCH = () => innerHeight; let fl = null; try { fl = window.DashLiquid($('flut')); } catch (e) { console.error(e); }
const FL = fl || { zeig() {}, form() {}, weg() {}, farben() {}, an() {}, pause() {} };
function buehne(n) { const a = alt; if (a) { a.classList.add('fort'); setTimeout(() => a.remove(), 520); } $('stage').append(n); alt = n; }
const zurKarte = () => { if ($('karte').hidden || $('karte').dataset.auf !== '1') { karteAn(); $('karte').dataset.auf = '1'; FL.zeig(null, { loch: true, voll: true, x: 0, y: 0 }); setTimeout(() => { if ($('karte').dataset.auf === '1') FL.an(false); }, 2600); } };
const vonKarte = () => { if ($('karte').dataset.auf === '1') { $('karte').dataset.auf = ''; FL.an(true); setTimeout(() => { if ($('karte').dataset.auf !== '1') { $('karte').hidden = true; if (karte) karte.play(false); } }, 2200); } };
// Farben aus dem Bild, zum DashOS-Blau hingezogen
const hsl = (h, s, l) => { const f = (n) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
function palette(i, ernst) { let H = .61, HA = .54, S = .5; try { const c = el('canvas'); c.width = c.height = 12; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, 12, 12); const d = g.getImageData(0, 0, 12, 12).data; let x = 0, y = 0, m = 0; for (let j = 0; j < d.length; j += 4) { const r = d[j] / 255, q = d[j + 1] / 255, b = d[j + 2] / 255, mx = Math.max(r, q, b), k = mx - Math.min(r, q, b); if (k < .06) continue; const h = (mx === r ? ((q - b) / k + 6) % 6 : mx === q ? (b - r) / k + 2 : (r - q) / k + 4) / 6 * 6.283; x += Math.cos(h) * k; y += Math.sin(h) * k; m += k; } x /= m || 1; y /= m || 1; const zug = (s) => (Math.atan2(y + s * Math.sin(3.83), x + s * Math.cos(3.83)) / 6.283 + 1) % 1; H = zug(1.5); HA = zug(.12); S = .42 + Math.min(.3, m / 144); } catch (e) { /* bleibt blau */ } if (ernst) S *= .35; const v = zu(-.07, .07); return [hsl(H, S, .085), hsl((H + v + 1) % 1, S, ernst ? .19 : .31), hsl(HA, Math.min(1, S + .35), .78)]; }
const css = (c) => `rgb(${c.map((x) => Math.round(x * 255))})`;

// Aufbau auswürfeln: Wo sitzt das Bild, wo der Text, wie groß, wie bewegt er sich
let letzte = 0;
function wurf(laenge, m, titel) {
  let r, n = 0; do { r = zu(0, 6.283); } while (Math.abs(Math.cos(r - letzte)) > .8 && ++n < 9); letzte = r; const voll = Math.random() < (titel ? .34 : .22), quer = Math.abs(Math.sin(r)) > .84 && !voll && innerWidth > 1000, x = Math.sign(Math.cos(r)) || 1, y = Math.sign(Math.sin(r)) || 1;
  const o = voll ? { x: 0, y: 0, voll: true, dunkel: [-x * .95, .75] } : quer ? { x: zu(-.55, .55), y: -y * zu(.42, .6) } : { x: x * zu(.46, .62), y: zu(-.2, .2) }; o.ruhig = m.ernst;
  const b = quer ? zu(66, 82) : voll ? zu(46, 60) : zu(40, 49), hoch = quer ? .4 : .7, px = Math.sqrt(innerWidth * b / 100 * innerHeight * hoch / Math.max(18, laenge)) * (titel ? zu(.92, 1.12) : zu(.86, 1.02)), gr = Math.max(26, Math.min(px, innerWidth * (titel ? .088 : .056))), st = { width: b + 'vw', fontSize: gr + 'px', fontWeight: Math.round(zu(titel ? 600 : 500, titel ? 760 : 650)), letterSpacing: zu(-.045, -.02) + 'em', '--dreh': m.ernst ? '0deg' : zu(-2.4, 2.4) + 'deg' };
  if (quer) { const l = zu(6, 94 - b); st.left = l + 'vw'; st.textAlign = l + b / 2 > 56 ? 'right' : l + b / 2 > 44 ? 'center' : 'left'; st[y > 0 ? 'bottom' : 'top'] = zu(10, 15) + 'vh'; } else { st[x > 0 ? 'left' : 'right'] = zu(5, 7.5) + 'vw'; st.textAlign = 'left'; if (voll) st.bottom = zu(12, 20) + 'vh'; else { st.top = zu(46, 54) + 'vh'; st.translate = '0 -50%'; } }
  return { o, st, art: m.ernst ? 'e' : pick(['a', 'b', 'c', 'd', 'f']) };
}
function text(t, w, farbe) { const n = el('div', 'wo ' + w.art), l = t.split(' '), k = l.reduce((a, x, i) => (x.length > l[a].length ? i : a), 0); n.lang = 'de'; for (const [a, v] of Object.entries(w.st)) a.startsWith('--') ? n.style.setProperty(a, v) : (n.style[a] = v); l.forEach((x, i) => { const s = el('span', '', x); s.style.setProperty('--i', i); s.style.setProperty('--z', zu(-1, 1).toFixed(2)); if (i === k && farbe) s.style.color = farbe; n.append(s, ' '); }); return n; }
const passt = (n) => { let z = parseFloat(n.style.fontSize); for (let i = 0; i < 14 && (n.offsetHeight > innerHeight * .74 || n.scrollWidth > n.clientWidth + 2); i++) n.style.fontSize = (z *= .92) + 'px'; };

const vorspann = () => ({ name: 'Vorspann', async los(nr) {
  vonKarte(); FL.farben([[.05, .085, .19], [.12, .25, .55], [.5, .87, 1]]); FL.zeig(null, { x: 0, y: -.04 }); const n = el('section', 'sc auf'), h = el('h1'); (NUR ? 'DashOS Wetter' : 'DashOS Nachrichten').split(' ').forEach((w, j) => { if (j) h.append(el('br')); [...w].forEach((c, i) => { const s = el('span', '', c); s.style.setProperty('--i', i + j * 5); h.append(s); }); }); h.append(el('small', '', new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }))); n.append(h); buehne(n); ton(JINGLE[0]); await warte(1500, nr);
  await sprich(NUR ? pick([`${GRUSS}. Hier ist das DashOS-Wetter.`, `${GRUSS}. Schauen wir aufs Wetter.`]) : pick([`${GRUSS}. Hier sind die DashOS-Nachrichten.`, `${GRUSS} und willkommen bei den DashOS-Nachrichten.`, `${GRUSS}. Das ist passiert.`]), nr); await warte(200, nr);
} });
const meldung = (m, letzte_) => ({ name: m.titel, vor() { m.b = m.b || bild(m); }, async los(nr) {
  vonKarte(); const b = await (m.b = m.b || bild(m)); if (nr !== dran) return; const f = b ? palette(b, m.ernst) : [[.05, .085, .19], [.12, .25, .5], [.5, .87, 1]], a = css(f[2]), std = Math.max(0, Math.round((Date.now() - m.t) / 36e5)); FL.farben(f, m.ernst ? .35 : zu(.8, 1.7));
  const q = el('button', 'quelle'); q.append(el('b', '', m.quelle), el('span', '', std < 1 ? 'gerade eben' : std < 2 ? 'vor einer Stunde' : `vor ${std} Stunden`), el('i', '', 'Weiterlesen')); q.onclick = () => { if (!pause) schalten(); window.open(m.link); };
  const teil = (t, titel) => { const w = wurf(t.length, m, titel), n = el('section', 'sc'), x = text(t, w, a); n.append(x); if (titel) FL.zeig(b, w.o); else FL.form(w.o); buehne(n); passt(x); const r = x.getBoundingClientRect(); $('quellen').replaceChildren(q); q.className = 'quelle ' + (r.left + r.width / 2 < innerWidth / 2 ? 'l' : 'r') + (r.bottom > innerHeight * .8 ? ' o' : ''); };
  teil(m.titel, true); if (!m.ernst) ton([[pick([12, 15, 19]), 0, .5, .7], [pick([22, 24, 27]), .12, .9, .7]], .05); await warte(650, nr); if (letzte_ && !m.ernst) await sprich(pick(['Und zum Schluss noch das.', 'Eine Meldung haben wir noch.']), nr); await sprich(m.titel.replace(/[.!?]?$/, (e) => e || '.'), nr); await warte(150, nr);
  for (const s of saetze(m.text)) { if (nr !== dran) return; teil(s, false); await warte(260, nr); await sprich(s, nr); } await warte(500, nr);
} });

function karteAn() { $('karte').hidden = false; $('quellen').replaceChildren(); if (!karte) { karte = window.DashRadar($('map'), $('names'), { touch: false, start: 'all', maxTowns: 14, onTime(p, F, j) { const e = document.querySelector('.uhrz'); if (e) { const d = Math.round((p - j) * 5); e.textContent = new Date((F[0].t + Math.round(p) * 300) * 1000).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr' + (d > 2 ? ', Vorhersage' : ''); } } }); } return karte; }
const kopf = (a, b, c) => { const n = el('section', 'sc'), t = el('div', 'wt'); t.append(el('b', '', a), el('span', c || '', b)); n.append(t); return n; };
const lies = async (l, nr) => { for (const s of l) { if (nr !== dran) return; zeig(s); await sprich(s, nr); } zeig(''); };
function wetterSzenen(W) {
  const abend = H >= 17 ? 1 : 0, tag = abend ? 'morgen' : 'heute', T = abend ? 'Morgen' : 'Heute', D = STADT.map((_, i) => W[i]), out = [], hochd = (i) => D.map((c) => c.d.temperature_2m_max[i]);
  out.push({ name: 'Regenradar', async los(nr) {
    zurKarte(); const k = karteAn(); k.chips([]); k.rain(1); k.fly('all', .1); buehne(kopf('Regenradar', ' ', 'uhrz')); if (heim) k.place(heim); else k.fill(); for (let i = 0; i < 90 && !k.ready() && nr === dran; i++) await warte(100, nr); if (!k.ready() || nr !== dran) return; k.fly({ k: Math.min(innerWidth / 800, HOCH() / 800), x: 560, y: 660, tilt: .8 }, 2.6); k.seek(k.now()); k.play(true, 3); await warte(900, nr);
    const nass = (i) => STADT.filter(([, a, b]) => { const [x, y] = k.proj(a, b); let n = 0; for (let v = -40; v <= 40; v += 8) for (let u = -40; u <= 40; u += 8) if (k.wet(x + u, y + v, i) > 32) n++; return n > 14; }).map((c) => c[0]), a = nass(k.now()), b = nass(k.frames().length - 1).filter((x) => !a.includes(x)), [fx, fy] = k.drift(), kalt = Math.min(...hochd(0)) < 3, R = kalt ? 'Regen oder Schnee' : 'Regen', l = [];
    l.push(!a.length ? 'Der Blick aufs Radar: Rund um die großen Städte ist es gerade überall trocken.' : a.length > 7 ? `Der Blick aufs Radar: Fast überall in Deutschland fällt gerade ${R}.` : `Der Blick aufs Radar: ${R} fällt gerade rund um ${und(a.slice(0, 4))}.`); if (a.length && Math.hypot(fx, fy) > 1.2) l.push(`Die Wolken ziehen nach ${['Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten', 'Norden', 'Nordosten'][(Math.round(Math.atan2(fy, fx) / (Math.PI / 4)) + 8) % 8]}.`); if (b.length) l.push(`In den nächsten zwei Stunden erreichen sie auch ${und(b.slice(0, 3))}.`); await lies(l, nr); await warte(1200, nr); k.play(false);
  } });
  out.push({ name: `Das Wetter ${tag}`, async los(nr) {
    zurKarte(); const k = karteAn(); k.play(false); k.rain(0); buehne(kopf(T, new Date(D[0].d.time[abend] * 1000 + 432e5).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }))); k.fly({ k: Math.min(innerWidth / 820, HOCH() / 900), x: 560, y: 625, tilt: .5 }, 2.2); const zeigen = []; for (const c of mix(D)) { const [x, y] = k.proj(c.lat, c.lon), q = { x, y, big: G(c.d.temperature_2m_max[abend]), small: c.name, a: .01 }; zeigen.push(q); } let t0 = performance.now(), an = true; (function f(n) { if (!an) return; zeigen.forEach((q, i) => { q.a = Math.max(.01, Math.min(1, (n - t0 - 500 - i * 90) / 380)); }); k.chips(zeigen); if (n - t0 < 2200) requestAnimationFrame(f); })(t0); await warte(1200, nr);
    const reg = {}; for (const r of ['Norden', 'Westen', 'Osten', 'Süden']) { const s = haeufig(D.filter((c) => c.reg === r).map((c) => art_(c.d.weather_code[abend]))); (reg[s] = reg[s] || []).push(r); } const g = Object.entries(reg), hoch = hochd(abend), mx = Math.max(...hoch), mn = Math.min(...hoch), satz = g.length === 1 ? `${T} gibt es in ganz Deutschland ${SAGT[g[0][0]]}.` : `${T} gibt es ` + und(g.map(([s, r]) => `im ${und(r)} ${SAGT[s]}`)) + '.';
    await lies([satz, Math.round(mx) === Math.round(mn) ? `Es werden überall etwa ${grad(mx)} Grad.` : `Am kältesten bleibt es in ${D[hoch.indexOf(mn)].name} mit höchstens ${grad(mn)} Grad, am wärmsten wird es in ${D[hoch.indexOf(mx)].name} mit ${grad(mx)} Grad.`], nr); await warte(900, nr); an = false;
  } });
  if (heim) out.push({ name: heim.name, async los(nr) {
    zurKarte(); const c = W[STADT.length], k = karteAn(), s = art_(c.d.weather_code[abend]), n = kopf(heim.name, T), g = el('div', 'gross'); k.chips([]); k.rain(1); k.place(heim); const [x, y] = k.proj(heim.lat, heim.lon); k.fly({ k: Math.min(innerWidth, HOCH()) / 170, x: x + 45, y: y + 14, tilt: .98 }, 2.8); g.innerHTML = wi(s); g.append(el('strong', '', G(c.d.temperature_2m_max[abend])), el('p', '', `nachts ${G(c.d.temperature_2m_min[abend])}, ${String((c.d.precipitation_sum[abend] || 0).toFixed(1)).replace('.', ',')} mm Niederschlag`)); n.append(g); buehne(n); await warte(1500, nr);
    await lies([`${pick(['Und bei dir in', 'Jetzt der Blick nach'])} ${heim.name}: ${T} gibt es ${SAGT[s]}, bei höchstens ${grad(c.d.temperature_2m_max[abend])} Grad.`, `In der Nacht sinkt es auf ${grad(c.d.temperature_2m_min[abend])} Grad.` + (c.d.temperature_2m_min[abend] < 1 ? ' Pass auf, es kann glatt werden.' : '')], nr); await warte(600, nr);
  } });
  out.push({ name: 'Aussichten', async los(nr) {
    zurKarte(); const k = karteAn(), q = heim ? [W[STADT.length]] : D, m = heim ? k.proj(heim.lat, heim.lon) : [560, 640]; k.chips([]); k.rain(0);
    for (let i = 1; i <= 3 && nr === dran; i++) { // jeder Tag ist ein Kameraflug
      const e = i + abend, s = haeufig(q.map((c) => art_(c.d.weather_code[e]))), a = q.reduce((v, c) => v + c.d.temperature_2m_max[e], 0) / q.length, z = q.reduce((v, c) => v + c.d.temperature_2m_min[e], 0) / q.length, w = new Date(q[0].d.time[e] * 1000 + 432e5).toLocaleDateString('de-DE', { weekday: 'long' }), n = kopf(w, heim ? heim.name : 'Deutschland'), g = el('div', 'gross' + (i % 2 ? '' : ' li')); g.innerHTML = wi(s); g.append(el('strong', '', G(a)), el('p', '', `${SAGT[s][0].toUpperCase() + SAGT[s].slice(1)}, nachts ${G(z)}`)); if (!(i % 2)) n.firstChild.classList.add('re'); n.append(g);
      k.fly({ k: Math.min(innerWidth, HOCH()) / zu(260, 520), x: m[0] + (i % 2 ? 1 : -1) * zu(60, 130), y: m[1] + zu(-40, 60), tilt: zu(.55, 1.05) }, 3); buehne(n); await warte(700, nr); await lies([`${i === 1 ? 'Und so geht es weiter: Am ' : 'Am '}${w} ${SAGT[s]} bei ${grad(a)} Grad.`], nr); await warte(500, nr);
    }
  } });
  return out;
}
const knopf = (t, f) => { const b = el('button', '', t); b.onclick = f; return b; };
const zumWetter = () => { location.href = 'weather.html' + (heim ? '?' + new URLSearchParams({ name: heim.name, lat: heim.lat, lon: heim.lon }) : ''); };
const abspann = () => ({ name: 'Abspann', async los(nr) {
  vonKarte(); $('quellen').replaceChildren(); FL.farben([[.05, .085, .19], [.12, .25, .55], [.5, .87, 1]]); FL.zeig(null, { x: zu(-.3, .3), y: zu(-.2, .1) }); const n = el('section', 'sc auf ende'), h = el('h1'), e = el('div', 'kn'); (NUR ? 'Das war das Wetter' : 'Bis zum nächsten Mal').split(' ').forEach((w, i) => { const s = el('span', '', w); s.style.setProperty('--i', i * 3); h.append(s, ' '); }); e.append(knopf(NUR ? 'Nochmal ansehen' : 'Neue Sendung', () => location.reload()), knopf('Zur Wetter-App', zumWetter)); n.append(h, e); buehne(n); await warte(500, nr);
  await sprich(NUR ? pick(['Das war das DashOS-Wetter. Mach es gut.', 'Das war das Wetter von DashOS. Bis bald.']) : pick(['Das waren die DashOS-Nachrichten. Mach es gut.', 'Das waren die DashOS-Nachrichten. Bis zum nächsten Mal.', 'Und das waren die DashOS-Nachrichten. Schön, dass du dabei warst.']), nr); if (nr === dran) ton(JINGLE[1], .07);
} });

/* ---------- Regie ---------- */
let plan = [], bei = -1;
async function ab(i) { const nr = ++dran; if (syn) syn.cancel(); if (pause) schalten(); zeig(''); for (; i < plan.length && nr === dran; i++) { bei = i; if (plan[i + 1] && plan[i + 1].vor) plan[i + 1].vor(); await plan[i].los(nr); } }
function schalten() { pause = !pause; body.classList.toggle('pause', pause); $('play').setAttribute('aria-label', pause ? 'Weiter' : 'Pause'); if (syn) pause ? syn.pause() : syn.resume(); if (karte && pause) karte.play(false); FL.pause(pause); }
$('play').onclick = schalten; $('next').onclick = () => { if (bei < plan.length - 1) ab(bei + 1); }; $('zu').onclick = zumWetter;
const tonBild = () => { body.classList.toggle('stumm', stumm); $('ton').setAttribute('aria-label', stumm ? 'Ton an' : 'Ton aus'); }; tonBild();
$('ton').onclick = () => { stumm = !stumm; keineStimme = false; tonBild(); try { localStorage.setItem('tvStumm', stumm ? '1' : '0'); } catch (e) { /* egal */ } if (stumm && syn) syn.cancel(); };
addEventListener('keydown', (e) => { if (e.target.closest('button') && /^( |Enter)$/.test(e.key)) return; if (e.key === ' ') { e.preventDefault(); schalten(); } else if (e.key === 'ArrowRight') $('next').click(); else if (e.key === 'ArrowLeft' && bei > 0) ab(bei - 1); else if (e.key === 'm') $('ton').click(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && !pause) schalten(); }); addEventListener('pagehide', () => { if (syn) syn.cancel(); });
let ruhT = 0; const wach = () => { body.classList.add('wach'); clearTimeout(ruhT); ruhT = setTimeout(() => body.classList.remove('wach'), 2600); }; for (const e of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(e, wach); wach();
// Zum Prüfen der Abläufe von außen
window.sendung = { ab, plan: () => plan.map((p) => p.name) };
(async () => {
  if (syn) syn.cancel(); const w = wetter().catch((e) => { console.error(e); return null; }), m = NUR ? null : meldungen().catch((e) => { console.error(e); return null; });
  plan = [vorspann()]; const erst = ab(0); const [W, M] = await Promise.all([w, m]);
  if (M) M.forEach((x, i) => plan.push(meldung(x, i === M.length - 1 && i > 1)));
  if (W) plan.push(...wetterSzenen(W)); const leer = plan.length === 1; if (!leer) plan.push(abspann()); await erst; if (bei > 0 || dran > 1) return;
  if (leer) { const n = el('section', 'sc auf ende'), h = el('h1', '', 'Kein Empfang'), e = el('div', 'kn'); e.append(knopf('Nochmal versuchen', () => location.reload())); n.append(h, el('p', 'leer', navigator.onLine === false ? 'Du bist gerade offline.' : 'Die Sendung lässt sich gerade nicht laden.'), e); buehne(n); return; }
  ab(1);
})();
})();
