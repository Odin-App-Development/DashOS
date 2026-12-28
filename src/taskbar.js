// DashOS – eigene Anzeige unten rechts (WLAN, Lautsprecher, Uhr)
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);
const stage = $('stage');
const bar = $('bar');
const pop = $('pop');

let interactive = false;
let pane = null;
let closeT = null;
let dragging = false; // Lautstärke wird gerade gezogen

function setInteractive(on) {
  if (on === interactive) return;
  interactive = on;
  api.send('taskbar:interactive', on);
}
const inRect = (el, x, y, p = 2) => { const r = el.getBoundingClientRect(); return x >= r.left - p && x <= r.right + p && y >= r.top - p && y <= r.bottom + p; };

let mx = -1, my = -1;
const isOver = (x, y) => inRect(bar, x, y) || (pane && inRect(pop, x, y, 10));
document.addEventListener('mousemove', (e) => {
  mx = e.clientX; my = e.clientY;
  if (dragging) return; // beim Ziehen bleibt alles offen und bedienbar
  const over = isOver(mx, my);
  setInteractive(!!over);
  if (pane && !over) { clearTimeout(closeT); closeT = setTimeout(closePop, 500); }
  else clearTimeout(closeT);
});
document.addEventListener('mouseleave', () => {
  if (dragging) return;
  if (pane) { clearTimeout(closeT); closeT = setTimeout(closePop, 500); } else setInteractive(false);
});

function openPop(name) {
  if (pane === name) { closePop(); return; }
  pane = name;
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('show', p.dataset.pane === name));
  $('btnWifi').classList.toggle('on', name === 'wifi');
  $('btnSound').classList.toggle('on', name === 'sound');
  $('btnClock').classList.toggle('on', name === 'clock');
  if (name === 'clock') { calOffset = 0; drawCal(); }
  stage.classList.add('popping');
}
function closePop() {
  if (dragging) return;
  clearTimeout(closeT);
  pane = null;
  stage.classList.remove('popping');
  ['btnWifi', 'btnSound', 'btnClock'].forEach((id) => $(id).classList.remove('on'));
  // Bedienbarkeit sofort freigeben, wenn die Maus nicht mehr über der Leiste ist
  setInteractive(mx >= 0 && inRect(bar, mx, my));
}
$('btnWifi').addEventListener('click', () => openPop('wifi'));
$('btnSound').addEventListener('click', () => openPop('sound'));
$('btnClock').addEventListener('click', () => openPop('clock'));
$('netSettings').addEventListener('click', () => { api.send('open:settings', 'network'); closePop(); });

/* ---------- Lautstärke ---------- */
let volume = 0.5, volT = 0;
function showVol(v) {
  const p = Math.round(v * 100);
  $('volFill').style.width = p + '%';
  $('volKnob').style.left = p + '%';
  $('pVolNum').textContent = p + ' %';
  bar.classList.remove('vol0', 'vol1', 'vol2');
  bar.classList.add(v <= 0.001 ? 'vol0' : v < 0.4 ? 'vol1' : 'vol2');
  $('btnSound').title = `Lautstärke ${p} %`;
}
function setVol(v, force) {
  volume = Math.max(0, Math.min(1, v));
  showVol(volume);
  const now = Date.now();
  if (force || now - volT > 70) { volT = now; api.send('music:cmd', 'vol', volume.toFixed(3)); }
}
const sl = $('volSlider');
const vAt = (e) => { const r = sl.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
sl.addEventListener('pointerdown', (e) => { dragging = true; clearTimeout(closeT); sl.setPointerCapture(e.pointerId); setVol(vAt(e), true); });
sl.addEventListener('pointermove', (e) => { if (dragging) setVol(vAt(e)); });
function endDrag(e, apply) {
  if (!dragging) return;
  dragging = false;
  if (apply) setVol(vAt(e), true);
  if (e.clientX != null) { mx = e.clientX; my = e.clientY; }
  const over = isOver(mx, my);
  setInteractive(!!over);
  if (pane && !over) { clearTimeout(closeT); closeT = setTimeout(closePop, 500); }
}
sl.addEventListener('pointerup', (e) => endDrag(e, true));
sl.addEventListener('pointercancel', (e) => endDrag(e, false));
sl.addEventListener('lostpointercapture', (e) => endDrag(e, false));
$('btnSound').addEventListener('wheel', (e) => setVol(volume + (e.deltaY < 0 ? 0.02 : -0.02), true));
sl.addEventListener('wheel', (e) => setVol(volume + (e.deltaY < 0 ? 0.02 : -0.02), true));

api.on('music:state', (m) => {
  if (m && typeof m.volume === 'number' && m.volume >= 0 && !dragging && Date.now() - volT > 800) {
    volume = m.volume;
    showVol(volume);
  }
});

/* ---------- WLAN ---------- */
const netHandler = (n) => {
  bar.classList.remove('sig1', 'sig2', 'sig3', 'off');
  if (!n || !n.online) {
    bar.classList.add('off');
    $('pNet').textContent = 'Nicht verbunden';
    $('pSig').textContent = '';
    $('pNetSub').textContent = 'Keine Internetverbindung';
    $('btnWifi').title = 'Nicht verbunden';
    return;
  }
  if (n.type === 'wifi') {
    const s = n.signal || 0;
    bar.classList.add(s < 40 ? 'sig1' : s < 70 ? 'sig2' : 'sig3');
    $('pNet').textContent = n.ssid || 'WLAN';
    $('pSig').textContent = s + ' %';
    $('pNetSub').textContent = 'Verbunden über WLAN';
    $('btnWifi').title = `${n.ssid} · ${s} %`;
  } else {
    bar.classList.add('sig3');
    $('pNet').textContent = 'Kabel';
    $('pSig').textContent = '';
    $('pNetSub').textContent = 'Verbunden über Netzwerkkabel';
    $('btnWifi').title = 'Kabel verbunden';
  }
};
api.on('net', netHandler);

/* ---------- Uhr + Kalender ---------- */
const setz = (i, t) => { const e = $(i); if (e.textContent !== t) e.textContent = t; };
function tick() {
  const d = new Date();
  setz('time', d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }));
  setz('date', d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }));
  if (!$('stage').classList.contains('popping')) return; // Kalender ist zu
  setz('calBig', d.toLocaleTimeString('de-DE'));
  $('calDate').textContent = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
tick();
setInterval(tick, 1000);

let calOffset = 0;
function drawCal() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + calOffset, 1);
  $('calMonth').textContent = first.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7)); // Montag zuerst
  let html = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => `<div class="wd">${w}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const cls = ['d'];
    if (d.getMonth() !== first.getMonth()) cls.push('other');
    if (d.toDateString() === now.toDateString()) cls.push('today');
    html += `<div class="${cls.join(' ')}"><span>${d.getDate()}</span></div>`;
  }
  $('cal').innerHTML = html;
}
$('calPrev').addEventListener('click', () => { calOffset--; drawCal(); });
$('calNext').addEventListener('click', () => { calOffset++; drawCal(); });

/* ---------- Mini-Widgets ---------- */
const fmtRate = (b) => {
  b = Math.max(0, b || 0);
  if (b >= 1048576) { const m = b / 1048576; return (m >= 100 ? Math.round(m) : m.toFixed(1)) + ' MB/s'; }
  return Math.round(b / 1024) + ' KB/s';
};
const WI = {
  sun: '<circle cx="32" cy="32" r="10"/><path d="M32 10v6M32 48v6M10 32h6M48 32h6"/>',
  moon: '<path d="M40 14a18 18 0 1 0 10 30 15 15 0 0 1-10-30z"/>',
  cloud: '<path d="M20 46h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/>',
  cloudsun: '<path d="M20 46h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/>',
  rain: '<path d="M20 38h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><path d="M24 46l-2 6M34 46l-2 6M44 46l-2 6"/>',
  snow: '<path d="M20 38h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><path d="M24 48h.1M34 50h.1M44 48h.1"/>',
  storm: '<path d="M20 38h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><path d="M34 40l-5 8h7l-4 8"/>',
  fog: '<path d="M14 26h36M10 34h44M16 42h32"/>'
};
let cd = null;
function showWidgets(wg, order) {
  wg = wg || {};
  const box = $('wgs');
  (order || []).forEach((k) => { const el = box.querySelector(`[data-w="${k}"]`); if (el) box.appendChild(el); });
  document.querySelectorAll('.wg').forEach((el) => el.classList.toggle('show', !!wg[el.dataset.w]));
}
function applySt(st) { if (!st) return; showWidgets(st.tbWidgets, st.tbOrder); cd = st.countdown || null; tickCd(); }
api.on('settings', applySt);
function tickCd() {
  const label = (cd && cd.label) || 'Silvester';
  const target = new Date((cd && cd.date) || `${new Date().getFullYear() + 1}-01-01T00:00`);
  const ms = Math.max(0, target - new Date());
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24;
  $('wgCdL').textContent = label.toUpperCase();
  $('wgCd').textContent = d > 0 ? `${d} T ${h} Std` : `${h} Std ${Math.floor(ms / 6e4) % 60} Min`;
}
setInterval(tickCd, 30000);
api.on('music:state', (m) => {
  const has = m && m.ready && m.title;
  $('wgMt').textContent = has ? m.title : 'Keine Musik';
  $('wgMa').textContent = has ? (m.artist || '') : '';
  $('wgArt').style.backgroundImage = has && m.art ? `url("${m.art}")` : '';
  $('wgArt').classList.toggle('spin', !!(has && m.playing));
});
document.querySelector('[data-w="music"]').addEventListener('click', () => api.send('dash:open', 'music'));
api.on('sys', (x) => {
  if (!x) return;
  $('wgCpu').textContent = (x.cpu || 0) + '%';
  $('wgCpuBar').style.width = (x.cpu || 0) + '%';
  $('wgRam').textContent = (x.ram || 0) + '%';
  $('wgRamBar').style.width = (x.ram || 0) + '%';
  $('wgNet').textContent = fmtRate(x.down);
  if (x.disk) { const u = Math.round((1 - x.disk.free / x.disk.total) * 100); $('wgDisk').textContent = u + '%'; $('wgDiskBar').style.width = u + '%'; }
});
const showW = (w) => {
  if (!w) return;
  $('wgW').textContent = w.temp + '°';
  $('wgWIc').innerHTML = `<svg class="wi" viewBox="0 0 64 64">${WI[w.icon] || WI.cloud}</svg>`;
};
api.on('weather', showW);

api.on('taskbar:size', (h) => document.documentElement.style.setProperty('--barH', h + 'px'));
api.invoke('app:info').then((i) => {
  if (!i) return;
  if (i.music && typeof i.music.volume === 'number' && i.music.volume >= 0) { volume = i.music.volume; showVol(volume); }
  if (i.net) netHandler(i.net);
  if (i.settings) applySt(i.settings);
  if (i.weather) showW(i.weather);
});

/* ---------- Vorschau außerhalb der App ---------- */
function mockApi() {
  const h = {};
  const emit = (c, d) => (h[c] || []).forEach((cb) => cb(d));
  setTimeout(() => {
    emit('music:state', { volume: 0.64 });
    emit('net', { online: true, type: 'wifi', ssid: 'Zuhause-WLAN', signal: 82 });
    emit('settings', { tbWidgets: { cpu: true, ram: true, net: true, weather: true, music: true }, tbOrder: ['music', 'weather', 'cpu', 'ram', 'net'] });
    emit('music:state', { ready: true, title: 'Neon Rain', artist: 'Lumen Drive', playing: true });
    emit('sys', { cpu: 23, ram: 61, down: 1830000 });
    emit('weather', { temp: 4, icon: 'cloudsun' });
    const q = location.search;
    if (q.includes('sound')) openPop('sound');
    if (q.includes('clock')) openPop('clock');
    if (q.includes('wifi')) openPop('wifi');
  }, 50);
  return { send() {}, invoke: async () => ({}), on: (c, cb) => { (h[c] = h[c] || []).push(cb); }, _emit: emit };
}
