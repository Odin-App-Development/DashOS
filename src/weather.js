// DashOS – Wetter-App: Vorhersage (Open-Meteo), Regenradar und Warnungen (Deutscher Wetterdienst über Bright Sky)
(() => {
'use strict';
const $ = (i) => document.getElementById(i), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
const num = (v, d = 0) => v == null || !isFinite(v) ? '–' : v.toFixed(d).replace('.', ',').replace(/^-0$/, '0');
const get = async (url, ms = 12000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return r.json(); };
// Radar von vor einer Stunde bis in zwei Stunden
const spanne = () => { const t = Math.floor(Date.now() / 300000) * 300000, z = (m) => new Date(t + m * 60000).toISOString().slice(0, 16); return `tz=Etc/UTC&date=${z(-60)}&last_date=${z(120)}`; };
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';

const ICONS = {
  sun: '<circle cx="32" cy="32" r="10"/><path d="M32 10v6M32 48v6M10 32h6M48 32h6M16.400 16.400l4.300 4.300M43.300 43.300l4.300 4.300M16.400 47.600l4.300-4.300M43.300 20.700l4.300-4.300"/>',
  moon: '<path d="M40 14a18 18 0 1 0 10 30 15 15 0 0 1-10-30z"/>',
  cloud: '<path class="drift" d="M20 46h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/>',
  cloudsun: '<circle cx="24" cy="24" r="7"/><path d="M24 10v3M10 24h3M14 14l2 2M34 14l-2 2"/><path class="drift" d="M24 50h22a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0-1 18z"/>',
  cloudmoon: '<path d="M27 11a11 11 0 0 0-7 19M27 11a9 9 0 0 0 7 13"/><path class="drift" d="M24 50h22a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0-1 18z"/>',
  rain: '<path d="M20 40h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><path class="fall" d="M24 46l-2 6M34 46l-2 6M44 46l-2 6"/>',
  snow: '<path d="M20 40h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><g class="fall"><circle cx="24" cy="49" r="1.200"/><circle cx="34" cy="51" r="1.200"/><circle cx="44" cy="49" r="1.200"/></g>',
  storm: '<path d="M20 38h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><path d="M34 40l-5 8h7l-4 8"/>',
  fog: '<path d="M14 26h36M10 34h44M16 42h32" class="drift"/>'
};
const CODE = { 0: ['Klar', 'sun'], 1: ['Fast klar', 'sun'], 2: ['Teils bewölkt', 'cloudsun'], 3: ['Bewölkt', 'cloud'], 45: ['Nebel', 'fog'], 48: ['Reifnebel', 'fog'], 51: ['Leichter Nieselregen', 'rain'], 53: ['Nieselregen', 'rain'], 55: ['Starker Nieselregen', 'rain'], 56: ['Gefrierender Niesel', 'rain'], 57: ['Gefrierender Niesel', 'rain'], 61: ['Leichter Regen', 'rain'], 63: ['Regen', 'rain'], 65: ['Starker Regen', 'rain'], 66: ['Eisregen', 'rain'], 67: ['Eisregen', 'rain'], 71: ['Leichter Schnee', 'snow'], 73: ['Schnee', 'snow'], 75: ['Starker Schnee', 'snow'], 77: ['Schneegriesel', 'snow'], 80: ['Leichte Schauer', 'rain'], 81: ['Schauer', 'rain'], 82: ['Starke Schauer', 'rain'], 85: ['Schneeschauer', 'snow'], 86: ['Starke Schneeschauer', 'snow'], 95: ['Gewitter', 'storm'], 96: ['Gewitter mit Hagel', 'storm'], 99: ['Schweres Gewitter mit Hagel', 'storm'] };
const kind = (c) => (CODE[c] || ['Wetter', 'cloud'])[1];
const ico = (c, day = 1) => { let k = kind(c); if (!day) k = k === 'sun' ? 'moon' : k === 'cloudsun' ? 'cloudmoon' : k; return `<svg class="wi" viewBox="0 0 64 64" aria-hidden="true">${ICONS[k]}</svg>`; };

/* ---------- Orte ---------- */
const load = () => { try { return JSON.parse(localStorage.getItem('wetter')) || {}; } catch (e) { return {}; } };
const keep = () => { try { localStorage.setItem('wetter', JSON.stringify({ list, id: here && here.id })); } catch (e) { /* egal */ } };
const okP = (p) => p && typeof p.name === 'string' && isFinite(p.lat) && isFinite(p.lon);
const saved = load(); let list = (Array.isArray(saved.list) ? saved.list : []).filter(okP).slice(0, 8), here = null;
const idOf = (p) => (+p.lat).toFixed(2) + ',' + (+p.lon).toFixed(2);
const qs = new URLSearchParams(location.search), home = { name: qs.get('name') || '', lat: parseFloat(qs.get('lat')), lon: parseFloat(qs.get('lon')), home: true };
if (home.name && okP(home)) { home.id = idOf(home); list = [home, ...list.filter((p) => !p.home && idOf(p) !== home.id)]; }
list.forEach((p) => { p.id = idOf(p); });
function chips() {
  $('places').replaceChildren(...list.map((p) => {
    const c = el('div', 'pl-c' + (here && p.id === here.id ? ' on' : '')), b = el('button', '', p.name); b.onclick = () => go(p); c.append(b);
    if (!p.home) { const x = el('button', 'rm'); x.innerHTML = X; x.setAttribute('aria-label', p.name + ' entfernen'); x.onclick = () => { list = list.filter((y) => y !== p); if (here === p && list[0]) go(list[0]); else { chips(); keep(); } }; c.append(x); }
    return c;
  }));
}
let hitT = 0, hits = [], hi = 0, asked = 0;
const closeHits = () => { $('hits').hidden = true; hits = []; };
function showHits(msg) {
  $('hits').hidden = false;
  if (msg) { const li = el('li'); li.append(el('p', '', msg)); $('hits').replaceChildren(li); return; }
  $('hits').replaceChildren(...hits.map((h, i) => { const li = el('li'), b = el('button', i === hi ? 'on' : '', h.name); b.type = 'button'; b.append(el('small', '', h.sub)); b.onclick = () => take(h); li.append(b); return li; }));
}
function take(h) { const p = { name: h.name, lat: h.lat, lon: h.lon }; p.id = idOf(p); const old = list.find((x) => x.id === p.id); if (!old) { list.push(p); if (list.length > 8) list.splice(list.findIndex((x) => !x.home), 1); } $('q').value = ''; $('q').blur(); closeHits(); go(old || p); }
async function find() {
  const q = $('q').value.trim(), n = ++asked; if (q.length < 2) { closeHits(); return; }
  try { const r = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=de`); if (n !== asked) return; hi = 0; hits = (r.results || []).map((x) => ({ name: x.name, lat: x.latitude, lon: x.longitude, sub: [x.admin3 && x.admin3 !== x.name ? x.admin3 : '', x.admin1, x.country].filter(Boolean).join(', ') })); hits.length ? showHits() : showHits('Diesen Ort finde ich nicht.'); } catch (e) { if (n === asked) showHits('Die Suche geht gerade nicht.'); }
}
$('q').addEventListener('input', () => { clearTimeout(hitT); hitT = setTimeout(find, 260); });
$('q').addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeHits(); return; } if (!hits.length || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; showHits(); });
$('form').addEventListener('submit', async (e) => { e.preventDefault(); if (!hits.length) { clearTimeout(hitT); await find(); } if (hits[hi]) take(hits[hi]); });
addEventListener('pointerdown', (e) => { if (!$('form').contains(e.target)) closeHits(); });

/* ---------- Vorhersage ---------- */
let W = null, near = null, tz = 'Europe/Berlin', loads = 0, at = 0;
const tf = (o) => new Intl.DateTimeFormat('de-DE', { timeZone: tz, ...o });
const hm = (s) => tf({ hour: '2-digit', minute: '2-digit' }).format(s * 1000), hh = (s) => +tf({ hour: 'numeric', hourCycle: 'h23' }).format(s * 1000).replace(/\D/g, ''), dayKey = (s) => tf({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(s * 1000);
async function go(p) {
  const neu = !here || here.id !== p.id; here = p; near = neu ? null : near; chips(); keep(); const n = ++loads; $('again').hidden = true;
  if (neu) { $('place').textContent = p.name; $('text').textContent = 'Wird geladen'; $('soon').hidden = true; $('warn').hidden = $('wnList').hidden = true; radar.goto(p); }
  const a = `latitude=${p.lat}&longitude=${p.lon}`, still = () => n === loads;
  get(`https://api.brightsky.dev/radar?lat=${p.lat}&lon=${p.lon}&distance=1000&format=plain&${spanne()}`).then((r) => { if (still()) { near = r; soon(); } }).catch(() => { if (still()) { near = null; $('soon').hidden = true; } });
  get(`https://api.brightsky.dev/alerts?lat=${p.lat}&lon=${p.lon}&tz=Etc/UTC`).then((r) => still() && warn(r.alerts || [])).catch(() => {});
  const air = get(`https://air-quality-api.open-meteo.com/v1/air-quality?${a}&current=european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,ragweed_pollen&timezone=auto`).catch(() => null);
  try {
    const w = await get(`https://api.open-meteo.com/v1/forecast?${a}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,is_day,dew_point_2m,visibility&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max&forecast_days=14&forecast_hours=72&timezone=auto&timeformat=unixtime`);
    if (!still()) return; document.body.classList.remove('ohne'); W = w; tz = w.timezone || tz; at = Date.now(); show();
    const l = await air; if (still()) { W.air = l && l.current; tiles(); }
  } catch (e) {
    if (!still()) return; console.error('Wetter:', e);
    if (neu || !W) { document.body.classList.add('ohne'); W = null; for (const i of ['temp']) $(i).textContent = '–'; $('nowIco').innerHTML = ''; $('range').textContent = ''; ['hin', 'days', 'tiles'].forEach((i) => $(i).replaceChildren()); $('text').textContent = navigator.onLine === false ? 'Du bist gerade offline' : 'Wetter nicht erreichbar'; $('say').textContent = ''; $('again').hidden = false; }
  }
}
$('again').onclick = () => here && go(here);

function show() {
  const c = W.current, d = W.daily, k = kind(c.weather_code);
  document.body.classList.toggle('night', !c.is_day); document.body.classList.toggle('wet', ['rain', 'storm', 'snow', 'fog'].includes(k));
  $('temp').textContent = num(c.temperature_2m); $('nowIco').innerHTML = ico(c.weather_code, c.is_day); $('text').textContent = (CODE[c.weather_code] || ['Wetter'])[0];
  $('range').textContent = `${num(d.temperature_2m_min[0])}° bis ${num(d.temperature_2m_max[0])}°, gefühlt ${num(c.apparent_temperature)}°`;
  hours(); days(); tiles(); soon(); sky(k, c);
}
const WET = .1; // ab so viel mm in der Stunde zählt es als Regen
function later() {
  const h = W.hourly, sn = (i) => kind(h.weather_code[i]) === 'snow', isWet = (i) => h.precipitation[i] >= WET && (h.precipitation_probability[i] == null || h.precipitation_probability[i] >= 30), s = h.time.findIndex((t) => t > W.current.time), wo = (i) => (dayKey(h.time[i]) === dayKey(W.current.time) ? '' : 'morgen ') + `gegen ${hh(h.time[i])} Uhr`;
  for (let i = Math.max(0, s); i < Math.min(h.time.length, s + 24); i++) if (isWet(i)) { let j = i; while (j < h.time.length && isWet(j)) j++; const w = sn(i) ? 'Schnee' : 'Regen'; return i === s ? `${w} noch bis ${wo(Math.min(j, h.time.length - 1))}.` : `${w} ab ${wo(i)}.`.replace('ab gegen', 'ab etwa').replace('ab morgen gegen', 'ab morgen etwa'); }
  return 'Die nächsten 24 Stunden bleibt es trocken.';
}
// Radar genau am eigenen Ort: Mittel der Kästchen rundherum, in mm pro Stunde
function soon() {
  if (!near || !near.radar) { $('soon').hidden = true; if (W) $('say').textContent = later(); return; }
  const now = Date.now() / 1000, v = near.radar.map((f) => { const a = f.precipitation_5.flat().filter((x) => x != null); return { t: Date.parse(f.timestamp) / 1000, mm: a.length ? a.reduce((s, x) => s + x, 0) / a.length * .12 : 0 }; }).filter((f) => f.t > now - 300);
  if (!v.length) { $('soon').hidden = true; if (W) $('say').textContent = later(); return; }
  const wet = v.map((x) => x.mm >= .12), min = (i) => Math.max(5, Math.round((v[i].t - now) / 300) * 5), sn = W && kind(W.current.weather_code) === 'snow', R = sn ? 'Schnee' : 'Regen'; let s, a, b;
  if (wet[0]) { b = wet.indexOf(false); s = b < 0 ? `${R} hört so schnell nicht auf.` : `${R} noch etwa ${min(b)} Minuten.`; } else { a = wet.indexOf(true); s = a < 0 ? '' : `In etwa ${min(a)} Minuten kommt ${R}.`; }
  $('say').textContent = s || (W ? later() : ''); $('soon').hidden = !wet.includes(true); $('soonTxt').textContent = `stärkste Stelle ${num(Math.max(...v.map((x) => x.mm)), 1)} mm pro Stunde`;
  const e = Math.round((v[v.length - 1].t - now) / 300) * 5; $('sl').replaceChildren(...[0, .5, 1].map((f) => el('span', '', f ? `in ${Math.round(e * f / 5) * 5} Min.` : 'Jetzt')));
  $('bars').replaceChildren(...v.map((x, i) => { const n = el('i'); n.style.cssText = `height:${Math.min(100, Math.log2(1 + x.mm * 4) * 19)}%;--i:${i}`; return n; }));
}
function hours() {
  const h = W.hourly, n = h.time.length, w = 62, T = h.temperature_2m, lo = Math.min(...T), hiT = Math.max(...T), y = (v) => 124 - (v - lo) / Math.max(4, hiT - lo) * 34, x = (i) => i * w + w / 2; let last = '';
  const p = T.map((v, i) => [x(i), y(v)]); let d = `M${p[0]}`; for (let i = 1; i < n; i++) { const m = (p[i - 1][0] + p[i][0]) / 2; d += `C${m} ${p[i - 1][1]} ${m} ${p[i][1]} ${p[i][0]} ${p[i][1]}`; }
  const rain = h.precipitation.map((v, i) => v >= .05 ? `<rect x="${x(i) - 9}" width="18" rx="4" y="${154 - Math.min(24, 4 + Math.sqrt(v) * 9)}" height="${Math.min(24, 4 + Math.sqrt(v) * 9)}" fill="#7fe3ff" fill-opacity=".55" stroke="none"/>` : '').join('');
  const tx = T.map((v, i) => `<text x="${x(i)}" y="${y(v) - 9}" fill="#fff" stroke="none" font-size="15" font-weight="650" text-anchor="middle">${num(v)}°</text>`).join('');
  $('hin').style.width = n * w + 'px'; $('hin').replaceChildren(...h.time.map((t, i) => { const k = dayKey(t), neu = k !== last && i > 0; last = k; const c = el('div', 'h' + (i ? '' : ' j') + (neu ? ' neu' : '')); c.dataset.k = k; c.append(el('b', '', i ? neu ? tf({ weekday: 'short' }).format(t * 1000).replace('.', '') : hh(t) + ' Uhr' : 'Jetzt')); c.insertAdjacentHTML('beforeend', ico(h.weather_code[i], h.is_day[i])); const pp = h.precipitation_probability[i]; if (pp >= 10) c.append(el('em', '', pp + ' %')); return c; }));
  $('hin').insertAdjacentHTML('beforeend', `<svg width="${n * w}" height="178" viewBox="0 0 ${n * w} 178" aria-hidden="true">${rain}<path d="${d}" stroke="#fff" stroke-width="3"/>${tx}</svg>`);
}
function days() {
  const d = W.daily, lo = Math.min(...d.temperature_2m_min), hiT = Math.max(...d.temperature_2m_max), s = Math.max(1, hiT - lo);
  $('days').replaceChildren(...d.time.map((t, i) => {
    const b = el('button', 'd'), a = d.temperature_2m_min[i], z = d.temperature_2m_max[i], p = d.precipitation_probability_max[i], mid = t + 43200; b.append(el('b', '', i ? tf({ weekday: 'short' }).format(mid * 1000).replace('.', '') + ' ' + tf({ day: 'numeric' }).format(mid * 1000).replace('.', '') : 'Heute')); b.insertAdjacentHTML('beforeend', ico(d.weather_code[i])); b.append(el('em', '', p >= 10 ? p + ' %' : ''), el('span', '', num(a) + '°')); const g = el('div', 'rg'), f = el('i'); f.style.cssText = `left:${(a - lo) / s * 100}%;right:${(hiT - z) / s * 100}%`; g.append(f); b.append(g, el('span', '', num(z) + '°')); b.lastChild.style.cssText = 'color:#fff';
    b.title = `${(CODE[d.weather_code[i]] || [''])[0]}, ${num(d.precipitation_sum[i], 1)} mm`; const h = [...document.querySelectorAll('.h')].find((e) => e.dataset.k === dayKey(mid)); if (h) b.onclick = () => { $('hs').scrollTo({ left: i ? h.offsetLeft - 20 : 0, behavior: calm ? 'auto' : 'smooth' }); $('hs').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); }; else b.style.cursor = 'default'; return b;
  }));
}
const DIR = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
function tiles() {
  if (!W) return; const c = W.current, d = W.daily, h = W.hourly, L = W.air, out = [];
  const T = (name, big, unit, text, pic, extra) => { const s = el('section', 'card tile'), r = el('div', 'row'), l = el('div'), st = el('strong', '', big); if (unit) st.append(el('small', '', unit)); l.append(el('h2', '', name), st); r.append(l); if (pic) r.insertAdjacentHTML('beforeend', pic); s.append(r); if (extra) s.insertAdjacentHTML('beforeend', extra); s.append(el('p', '', text)); out.push(s); };
  const wd = c.wind_direction_10m || 0;
  T('Wind', num(c.wind_speed_10m), 'km/h', `Aus ${DIR[Math.round(wd / 45) % 8]}, Böen bis ${num(c.wind_gusts_10m)} km/h.`, `<svg class="pic" viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="37" stroke-opacity=".35" stroke-width="1.500"/><text x="52" y="11">N</text><text x="98" y="55">O</text><text x="52" y="101">S</text><text x="6" y="55">W</text><g transform="rotate(${wd + 180} 52 52)"><path d="M52 80V26M42 37l10-11 10 11" stroke="#7fe3ff" stroke-width="4"/></g></svg>`);
  const a = d.sunrise[0], b = d.sunset[0], now = Date.now() / 1000, f = Math.max(0, Math.min(1, (now - a) / (b - a || 1))), up = now > a && now < b, len = Math.max(0, b - a), sx = 10 + f * 200, sy = 60 - Math.sin(f * Math.PI) * 50;
  T('Sonne', now < a ? hm(a) : now < b ? hm(b) : hm(d.sunrise[1]), 'Uhr', `${now < a || now >= b ? 'Aufgang' : 'Untergang'}. Heute ${hm(a)} bis ${hm(b)}, ${Math.floor(len / 3600)} Stunden ${Math.round(len % 3600 / 60)} Minuten hell.`, '', `<svg class="arc" viewBox="0 0 220 66" aria-hidden="true"><path d="M10 60Q60 -40 110 10" stroke="none"/><path d="M${Array.from({ length: 41 }, (_, i) => `${10 + i * 5} ${(60 - Math.sin(i / 40 * Math.PI) * 50).toFixed(1)}`).join('L')}" stroke-opacity=".45" stroke-dasharray="3 6"/><path d="M0 60H220" stroke-opacity=".5" stroke-width="1.500"/>${up ? `<circle cx="${sx}" cy="${sy}" r="7" fill="#fff"/>` : ''}</svg>`);
  const uv = d.uv_index_max[0]; T('UV heute', num(uv), uv < 3 ? 'niedrig' : uv < 6 ? 'mittel' : uv < 8 ? 'hoch' : 'sehr hoch', uv < 3 ? 'Kein Sonnenschutz nötig.' : uv < 6 ? 'Mittags lieber eincremen.' : 'Eincremen und mittags in den Schatten.', '', `<div class="scale"><i style="left:${Math.min(100, uv / 11 * 100)}%"></i></div>`);
  if (L && L.european_aqi != null) { const q = L.european_aqi, w = q <= 20 ? 'sehr gut' : q <= 40 ? 'gut' : q <= 60 ? 'mäßig' : q <= 80 ? 'schlecht' : 'sehr schlecht'; T('Luft', num(q), w, `Feinstaub ${num(L.pm2_5)}, Stickstoffdioxid ${num(L.nitrogen_dioxide)}, Ozon ${num(L.ozone)} µg/m³.`, '', `<div class="scale"><i style="left:${Math.min(100, q)}%"></i></div>`); }
  T('Regenmenge heute', num(d.precipitation_sum[0], 1), 'mm', `Morgen ${num(d.precipitation_sum[1], 1)} mm, die nächsten 7 Tage zusammen ${num(d.precipitation_sum.slice(0, 7).reduce((s, x) => s + (x || 0), 0), 1)} mm.`);
  if (L) { const P = [['Erle', L.alder_pollen, 10, 50], ['Birke', L.birch_pollen, 10, 50], ['Gräser', L.grass_pollen, 5, 30], ['Beifuß', L.mugwort_pollen, 3, 10], ['Ambrosia', L.ragweed_pollen, 3, 10]].filter((x) => x[1] != null), an = P.filter((x) => x[1] >= 1).sort((x, y) => y[1] / y[3] - x[1] / x[3]), st = (x) => x[1] >= x[3] ? 'viel' : x[1] >= x[2] ? 'mittel' : 'wenig'; if (P.length) T('Pollen', an.length ? st(an[0])[0].toUpperCase() + st(an[0]).slice(1) : 'Keine', '', an.length ? an.slice(0, 3).map((x) => `${x[0]} ${st(x)}`).join(', ') + '.' : 'Gerade fliegt nichts Nennenswertes.'); }
  T('Luftfeuchte', num(c.relative_humidity_2m), '%', `Taupunkt ${num(h.dew_point_2m[0])}°, Luftdruck ${num(c.pressure_msl)} hPa.`); const v = h.visibility && h.visibility[0]; if (v != null) T('Sicht', num(v / 1000, v < 9500 ? 1 : 0), 'km', v < 1000 ? 'Dichter Nebel. Vorsicht auf der Straße.' : v < 5000 ? 'Es ist diesig.' : 'Freie Sicht.');
  $('tiles').replaceChildren(...out);
}

/* ---------- Amtliche Warnungen ---------- */
const RANG = { extreme: 4, severe: 3, moderate: 2, minor: 1 };
function warn(l) {
  l = l.filter((a) => !a.expires || Date.parse(a.expires) > Date.now()).sort((a, b) => (RANG[b.severity] || 0) - (RANG[a.severity] || 0)); $('wnList').hidden = true; $('warn').setAttribute('aria-expanded', 'false'); $('warn').hidden = !l.length; if (!l.length) return;
  const nice = (a) => String(a.headline_de || a.event_de || 'Warnung').replace(/^Amtliche /i, '').replace(/[A-ZÄÖÜ]{4,}/g, (w) => w[0] + w.slice(1).toLowerCase()), zeit = (a) => { const f = { weekday: 'short', hour: '2-digit', minute: '2-digit' }, o = Date.parse(a.onset || a.effective), e = Date.parse(a.expires); return (o > Date.now() ? `Ab ${tf(f).format(o)} Uhr` : 'Gilt jetzt') + (e ? ` bis ${tf(f).format(e)} Uhr` : ''); };
  $('warn').classList.toggle('hoch', (RANG[l[0].severity] || 0) > 2); $('wnTitle').textContent = nice(l[0]); $('wnSub').textContent = zeit(l[0]); $('wnMore').textContent = l.length > 1 ? `${l.length} Warnungen` : 'Mehr';
  $('wnList').replaceChildren(...l.slice(0, 8).map((a) => { const n = el('article'); n.append(el('b', '', `${nice(a)}. ${zeit(a)}.`), el('p', '', a.description_de || '')); if (a.instruction_de) n.append(el('p', '', a.instruction_de)); return n; }));
}
$('warn').onclick = () => { const o = $('wnList').hidden; $('wnList').hidden = !o; $('warn').setAttribute('aria-expanded', String(o)); };

/* ---------- Regenradar: gezeichnet wird in weather-radar.js, hier nur Knöpfe und Zeitleiste ---------- */
const radar = (() => {
  let full = false, flat = false, shown = '', n = 1;
  const r = window.DashRadar($('map'), $('names'), {
    wheel: () => full, onMsg: (t) => { $('rMsg').hidden = !t; $('rMsg').textContent = t; },
    // Zeitleiste: jeder Strich ist ein Radarbild, seine Höhe zeigt, wie viel Regen gerade über der Karte liegt
    onLoad(F, j) { n = F.length - 1; const m = Math.max(...F.map((f) => f.sum), 1); $('ticks').replaceChildren(...F.map((f, i) => { const e = el('i', i > j ? 'v' : ''); e.style.height = 18 + 82 * f.sum / m + '%'; return e; })); $('jetzt').style.left = j / n * 100 + '%'; $('jetzt').hidden = false; },
    onTime(p, F, j) { const t = F[0].t + p * 300, d = Math.round((t - F[j].t) / 300) * 5, s = hm(Math.round(t / 300) * 300) + '|' + (d ? (d < 0 ? `vor ${-d} Min.` : `in ${d} Min.`) : 'jetzt'); if (s !== shown) { shown = s; const [a, b] = s.split('|'); $('rTime').textContent = a; $('rWhen').textContent = b; $('radar').classList.toggle('soonv', d > 0); const c = $('ticks').children, q = Math.round(p); for (let i = 0; i < c.length; i++) c[i].classList.toggle('on', i <= q); } $('head').style.left = p / n * 100 + '%'; if (document.activeElement !== $('t') || r.playing()) $('t').value = p / n * 100; }
  });
  const set = (v) => { r.play(v); $('play').classList.toggle('playing', v); $('play').setAttribute('aria-label', v ? 'Anhalten' : 'Abspielen'); };
  const big = (v) => { full = v; $('radar').classList.toggle('full', v); $('big').setAttribute('aria-pressed', String(v)); $('big').setAttribute('aria-label', v ? 'Radar wieder klein' : 'Radar groß anzeigen'); document.body.style.overflow = v ? 'hidden' : ''; };
  $('zIn').onclick = () => r.zoom(1.7); $('zOut').onclick = () => r.zoom(1 / 1.7); $('zMe').onclick = r.mine; $('big').onclick = () => big(!full); $('z3d').onclick = () => { flat = !flat; r.flat(flat); $('z3d').textContent = flat ? '3D' : '2D'; $('z3d').setAttribute('aria-label', flat ? 'Schräg von oben zeigen' : 'Gerade von oben zeigen'); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && full) big(false); });
  $('play').onclick = () => { if (r.ready()) set(!r.playing()); }; $('t').addEventListener('input', () => { if (!r.ready()) return; set(false); r.seek($('t').value / 100 * n); });
  return { fill: r.fill, ask: r.ask, goto: r.place };
})();

/* ---------- Himmel: Regen, Schnee oder Sterne hinter allem. Läuft nur, wenn es wirklich etwas zu sehen gibt ---------- */
const sky = (() => {
  const c = $('sky'), g = c.getContext('2d'); let w = 1, h = 1, art = '', P = [], raf = 0, last = 0, wind = 0; const size = () => { const d = Math.min(1.500, devicePixelRatio || 1); w = innerWidth; h = innerHeight; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); if (art) paint(0); }; addEventListener('resize', size);
  function paint(dt) {
    g.clearRect(0, 0, w, h); if (art === 'stars') { for (const p of P) { g.globalAlpha = p.a; g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x * w, p.y * h, p.r, 0, 7); g.fill(); } g.globalAlpha = 1; return; }
    g.strokeStyle = 'rgba(200,228,255,.3)'; g.fillStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.500; g.lineCap = 'round'; g.beginPath(); for (const p of P) { p.y += p.v * dt; p.x += (art === 'snow' ? Math.sin(p.y * 9 + p.a * 9) * .02 : 0) * dt + wind * p.v * dt; if (p.y > 1.050) { p.y = -.05; p.x = Math.random() * 1.200 - .1; } const X_ = p.x * w, Y_ = p.y * h; if (art === 'snow') { g.moveTo(X_ + p.r, Y_); g.arc(X_, Y_, p.r, 0, 7); } else { g.moveTo(X_, Y_); g.lineTo(X_ - wind * 20, Y_ - 20 * p.r); } } art === 'snow' ? g.fill() : g.stroke();
  }
  function loop(n) { raf = 0; if (document.hidden || !art || art === 'stars') return; if (n - last > 30) { paint(Math.min(.06, (n - last) / 1000)); last = n; } raf = requestAnimationFrame(loop); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !raf) raf = requestAnimationFrame(loop); }); size();
  return (k, n) => { const neu = k === 'snow' ? 'snow' : k === 'rain' || k === 'storm' ? 'rain' : !n.is_day && n.cloud_cover < 70 ? 'stars' : ''; wind = Math.max(-.6, Math.min(.6, -Math.sin((n.wind_direction_10m || 0) * Math.PI / 180) * (n.wind_speed_10m || 0) / 70)); if (neu !== art) { art = neu; P = Array.from({ length: art === 'stars' ? 110 : art === 'snow' ? 110 : art ? 90 : 0 }, () => ({ x: Math.random(), y: Math.random(), a: .15 + Math.random() * .6, r: art === 'snow' ? 1 + Math.random() * 2.200 : .6 + Math.random() * .8, v: art === 'snow' ? .06 + Math.random() * .07 : .9 + Math.random() * .6 })); } paint(0); if (!calm && !raf) raf = requestAnimationFrame(loop); };
})();

/* ---------- Los ---------- */
$('tv').onclick = () => { location.href = 'tv.html?' + new URLSearchParams({ show: 'wetter', ...(here ? { name: here.name, lat: here.lat, lon: here.lon } : {}) }); };
setInterval(() => { if (document.hidden || !here) return; if (Date.now() - at > 900000) go(here); radar.fill(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.hidden || !here) return; radar.ask(); if (Date.now() - at > 900000) go(here); radar.fill(); });
const first = list.find((p) => p.id === saved.id) || list[0]; if (first) go(first); else { document.body.classList.add('ohne'); $('place').textContent = 'Wo bist du?'; $('text').textContent = 'Such oben deinen Ort'; $('q').focus(); }
})();
