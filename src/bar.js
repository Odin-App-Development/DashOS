// DashOS – eigene Taskleiste: Start, Programme, Musik, WLAN, Lautstärke, Uhr
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);
const stage = $('stage');
const bar = $('bar');
const pop = $('pop');
const appsEl = $('apps');

let interactive = false;
let pane = null;
let paneFor = null;   // Gruppe, zu der das Fenster-/Menü-Popup gehört
let closeT = null;
let dragging = false;
let mx = -1, my = -1;

function setInteractive(on) {
  if (on === interactive) return;
  interactive = on;
  api.send('bar:interactive', on);
}
const inRect = (el, x, y, p = 2) => { const r = el.getBoundingClientRect(); return x >= r.left - p && x <= r.right + p && y >= r.top - p && y <= r.bottom + p; };
const isOver = (x, y) => inRect(bar, x, y) || (pane && inRect(pop, x, y, 10));

document.addEventListener('mousemove', (e) => {
  mx = e.clientX; my = e.clientY;
  if (dragging) return;
  const over = isOver(mx, my);
  setInteractive(!!over);
  if (pane && !over) { clearTimeout(closeT); closeT = setTimeout(closePop, pane === 'win' ? 250 : 500); }
  else clearTimeout(closeT);
});
document.addEventListener('mouseleave', () => {
  hideTip();
  if (dragging) return;
  if (pane) { clearTimeout(closeT); closeT = setTimeout(closePop, 400); } else setInteractive(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });

function openPop(name, anchorEl, forKey) {
  if (pane === name && paneFor === (forKey || null)) { closePop(); return; }
  pane = name; paneFor = forKey || null;
  hideTip();
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('show', p.dataset.pane === name));
  ['clock', 'icVol', 'icWifi'].forEach((id) => $(id).classList.remove('on'));
  if (anchorEl && anchorEl.classList.contains('ic')) anchorEl.classList.add('on');
  if (anchorEl && anchorEl.id === 'clock') anchorEl.classList.add('on');
  // Popup über dem Auslöser ausrichten, im Fenster bleiben
  requestAnimationFrame(() => {
    const r = anchorEl.getBoundingClientRect();
    const w = pop.offsetWidth;
    const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    pop.style.left = x + 'px';
    stage.classList.add('popping');
  });
}
function closePop() {
  if (dragging) return;
  clearTimeout(closeT);
  pane = null; paneFor = null;
  stage.classList.remove('popping');
  ['clock', 'icVol', 'icWifi'].forEach((id) => $(id).classList.remove('on'));
  setInteractive(mx >= 0 && inRect(bar, mx, my));
}

/* ---------- Tooltip ---------- */
const tip = document.createElement('div');
tip.className = 'tip';
stage.appendChild(tip);
let tipT = null;
function showTip(el, text) {
  clearTimeout(tipT);
  tipT = setTimeout(() => {
    if (pane) return;
    const r = el.getBoundingClientRect();
    tip.textContent = text;
    tip.style.left = Math.max(80, Math.min(innerWidth - 80, r.left + r.width / 2)) + 'px';
    tip.classList.add('show');
  }, 450);
}
function hideTip() { clearTimeout(tipT); tip.classList.remove('show'); }

/* ---------- Start ---------- */
$('startBtn').addEventListener('click', () => { closePop(); api.send('bar:start'); });
api.on('bar:start', (on) => $('startBtn').classList.toggle('on', !!on));
$('peek').addEventListener('click', () => api.send('bar:desktop'));
$('icTray').addEventListener('click', () => api.send('bar:tray', true));

/* ---------- Programme ---------- */
let groups = [];
const els = new Map(); // key -> Element

function letter(name) { const d = document.createElement('span'); d.className = 'letter'; d.textContent = (name || '?').trim().charAt(0).toUpperCase(); return d; }

function renderApps(list) {
  groups = list;
  const keep = new Set(list.map((g) => g.key));
  // weg: sanft ausblenden
  for (const [k, el] of els) {
    if (!keep.has(k) && !el.classList.contains('leaving')) {
      el.classList.add('leaving');
      setTimeout(() => { el.remove(); if (els.get(k) === el) els.delete(k); }, 450);
    }
  }
  let prev = null;
  for (const g of list) {
    let el = els.get(g.key);
    if (!el || el.classList.contains('leaving')) {
      el = document.createElement('button');
      el.className = 'app';
      el.dataset.key = g.key;
      el.setAttribute('aria-label', g.name);
      el.draggable = true;
      els.set(g.key, el);
      bindApp(el);
    }
    // Symbol nur bei Änderung neu setzen (kein Flackern)
    const iconKey = g.icon || 'L:' + g.name;
    if (el.dataset.icon !== iconKey) {
      el.dataset.icon = iconKey;
      el.textContent = '';
      if (g.icon) { const img = document.createElement('img'); img.src = g.icon; img.alt = ''; el.appendChild(img); }
      else el.appendChild(letter(g.name));
    }
    el.classList.toggle('run', g.wins.length > 0);
    el.classList.toggle('act', g.wins.some((w) => w.act));
    el.classList.toggle('pinned', !!g.pinned);
    // Reihenfolge herstellen
    const want = prev ? prev.nextSibling : appsEl.firstChild;
    if (want !== el) appsEl.insertBefore(el, want);
    prev = el;
  }
  if (pane === 'win' && paneFor) { const g = groups.find((x) => x.key === paneFor); if (g && g.wins.length > 1) fillWins(g); else closePop(); }
}
const groupOf = (el) => groups.find((g) => g.key === el.dataset.key);

function bindApp(el) {
  el.addEventListener('click', () => {
    const g = groupOf(el);
    if (!g) return;
    if (!g.wins.length) { api.send('bar:launch', g.exe); el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-6px)' }, { transform: 'translateY(0)' }], { duration: 500, easing: 'cubic-bezier(.2,1.12,.3,1)' }); return; }
    if (g.wins.length === 1) { closePop(); api.send('bar:activate', g.wins[0].h); return; }
    fillWins(g);
    openPop('win', el, g.key);
  });
  el.addEventListener('auxclick', (e) => { // Mittelklick: neues Fenster
    if (e.button !== 1) return;
    const g = groupOf(el);
    if (g && g.exe) api.send('bar:launch', g.exe);
  });
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const g = groupOf(el);
    if (!g) return;
    fillMenu(g);
    openPop('menu', el, g.key + ':menu');
  });
  el.addEventListener('mouseenter', () => {
    const g = groupOf(el);
    if (g && !pane) showTip(el, g.wins.length === 1 ? g.wins[0].t : g.name);
  });
  el.addEventListener('mouseleave', hideTip);
  // Angeheftete per Ziehen sortieren
  el.addEventListener('dragstart', (e) => { const g = groupOf(el); if (!g || !g.pinned) { e.preventDefault(); return; } dragging = true; el.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
  el.addEventListener('dragend', () => {
    dragging = false; el.classList.remove('drag');
    const order = [...appsEl.children].map((c) => groups.find((g) => g.key === c.dataset.key)).filter((g) => g && g.pinned).map((g) => g.exe);
    api.send('bar:reorder', order);
  });
  el.addEventListener('dragover', (e) => {
    e.preventDefault();
    const d = appsEl.querySelector('.drag');
    if (!d || d === el) return;
    const r = el.getBoundingClientRect();
    appsEl.insertBefore(d, e.clientX > r.left + r.width / 2 ? el.nextSibling : el);
  });
}

const X_SVG = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
function fillWins(g) {
  const list = $('winList');
  list.textContent = '';
  for (const w of g.wins) {
    const row = document.createElement('div');
    row.className = 'row' + (w.act ? ' act' : '');
    row.setAttribute('role', 'button');
    const t = document.createElement('span'); t.textContent = w.t;
    const x = document.createElement('button'); x.className = 'x'; x.innerHTML = X_SVG; x.setAttribute('aria-label', 'Fenster schließen');
    x.addEventListener('click', (e) => { e.stopPropagation(); api.send('bar:closeWin', w.h); });
    row.addEventListener('click', () => { closePop(); api.send('bar:focus', w.h); });
    row.append(t, x);
    list.appendChild(row);
  }
}
function menuRow(label, svg, fn) {
  const b = document.createElement('button');
  b.className = 'row';
  b.innerHTML = svg;
  const s = document.createElement('span'); s.textContent = label;
  b.appendChild(s);
  b.addEventListener('click', () => { closePop(); fn(); });
  return b;
}
function fillMenu(g) {
  const m = $('menu');
  m.textContent = '';
  const t = document.createElement('div'); t.className = 'title'; t.textContent = g.name;
  m.appendChild(t);
  if (g.exe) m.appendChild(menuRow('Neues Fenster', '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', () => api.send('bar:launch', g.exe)));
  if (g.exe && !g.pinned) m.appendChild(menuRow('Anheften', '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/></svg>', () => api.send('bar:pin', g.exe, g.name)));
  if (g.pinned) m.appendChild(menuRow('Lösen', '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7M4 4l16 16"/></svg>', () => api.send('bar:unpin', g.exe)));
  if (g.wins.length) m.appendChild(menuRow(g.wins.length > 1 ? 'Alle Fenster schließen' : 'Fenster schließen', '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>', () => g.wins.forEach((w) => api.send('bar:closeWin', w.h))));
}
api.on('bar:apps', renderApps);

/* ---------- Lautstärke + Musik ---------- */
let volume = 0.5, volT = 0, music = {};
function showVol(v) {
  const p = Math.round(v * 100);
  $('volFill').style.width = p + '%';
  $('volNum').textContent = p + ' %';
  bar.classList.remove('vol0', 'vol1', 'vol2');
  bar.classList.add(v <= 0.001 ? 'vol0' : v < 0.4 ? 'vol1' : 'vol2');
  $('icVol').title = `Lautstärke ${p} %`;
}
function setVol(v, force) {
  volume = Math.max(0, Math.min(1, v));
  showVol(volume);
  const now = performance.now();
  if (force || now - volT > 70) { volT = now; api.send('music:cmd', 'vol', volume.toFixed(3)); }
}
const slider = $('volSlider');
const fromX = (e) => { const r = slider.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
const endDrag = (e) => { if (!dragging) return; dragging = false; slider.classList.remove('drag'); if (e && e.clientX != null) setVol(fromX(e), true); };
slider.addEventListener('pointerdown', (e) => { dragging = true; slider.classList.add('drag'); slider.setPointerCapture(e.pointerId); setVol(fromX(e)); });
slider.addEventListener('pointermove', (e) => { if (dragging) setVol(fromX(e)); });
slider.addEventListener('pointerup', endDrag);
slider.addEventListener('pointercancel', () => endDrag());
slider.addEventListener('lostpointercapture', () => endDrag());
$('icVol').addEventListener('wheel', (e) => setVol(volume + (e.deltaY < 0 ? 0.04 : -0.04), true), { passive: true });
$('icVol').addEventListener('click', (e) => openPop('sound', e.currentTarget));
$('now').addEventListener('click', () => openPop('sound', $('icVol')));
document.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => api.send('music:cmd', b.dataset.cmd)));

function onMusic(m) {
  if (!m) return;
  music = m;
  if (typeof m.volume === 'number' && !dragging) { volume = m.volume; showVol(volume); }
  const has = m.ready && m.title;
  $('now').hidden = !has;
  $('pMusic').hidden = !has;
  if (!has) return;
  $('nowTxt').textContent = m.artist ? `${m.title} · ${m.artist}` : m.title;
  $('now').classList.toggle('play', !!m.playing);
  $('pTitle').textContent = m.title;
  $('pArtist').textContent = m.artist || '';
  if (m.art) $('pArt').src = m.art; else $('pArt').removeAttribute('src');
  $('pPlayIc').setAttribute('d', m.playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5l11 7-11 7z');
}
api.on('music:state', onMusic);

/* ---------- Netzwerk ---------- */
function onNet(n) {
  if (!n) return;
  bar.classList.toggle('off', !n.online);
  bar.classList.remove('sig1', 'sig2');
  if (n.type === 'wifi') { const s = n.signal || 0; if (s < 40) bar.classList.add('sig1'); else if (s < 70) bar.classList.add('sig2'); }
  $('icWifi').title = !n.online ? 'Nicht verbunden' : n.type === 'wifi' ? `${n.ssid} · ${n.signal} %` : 'Kabel verbunden';
}
api.on('net', onNet);
$('icWifi').addEventListener('click', () => api.send('open:settings', 'network'));

/* ---------- Uhr + Kalender ---------- */
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
function tick() {
  const d = new Date();
  $('time').textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  $('date').textContent = d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
  setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
}
tick();
let calOffset = 0;
function drawCal() {
  const now = new Date();
  const m = new Date(now.getFullYear(), now.getMonth() + calOffset, 1);
  $('calTitle').textContent = `${MONTHS[m.getMonth()]} ${m.getFullYear()}`;
  const g = $('calGrid');
  g.textContent = '';
  ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].forEach((w) => { const e = document.createElement('div'); e.className = 'wd'; e.textContent = w; g.appendChild(e); });
  const start = new Date(m); start.setDate(1 - ((m.getDay() + 6) % 7));
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const e = document.createElement('div');
    e.className = 'd' + (d.getMonth() !== m.getMonth() ? ' other' : '') + (d.toDateString() === now.toDateString() ? ' today' : '');
    e.textContent = d.getDate();
    g.appendChild(e);
  }
}
$('clock').addEventListener('click', (e) => { calOffset = 0; drawCal(); openPop('cal', e.currentTarget); });
$('calPrev').addEventListener('click', () => { calOffset--; drawCal(); });
$('calNext').addEventListener('click', () => { calOffset++; drawCal(); });

api.invoke('app:info').then((i) => {
  if (!i) return;
  if (i.music) onMusic(i.music);
  if (i.net) onNet(i.net);
}).catch(() => {});

/* ---------- Vorschau im Browser ---------- */
function mockApi() {
  const handlers = {};
  const emit = (c, d) => (handlers[c] || []).forEach((f) => f(d));
  const dot = (c) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${c}"/></svg>`);
  setTimeout(() => {
    emit('bar:apps', [
      { key: 'chrome', exe: 'chrome.exe', name: 'Google Chrome', pinned: true, icon: dot('#e8e8ea'), wins: [{ h: '1', t: 'YouTube Music – Google Chrome', act: true }, { h: '2', t: 'GitHub – Google Chrome' }] },
      { key: 'explorer', exe: 'explorer.exe', name: 'Explorer', pinned: true, icon: dot('#b9bac0'), wins: [] },
      { key: 'discord', exe: 'Discord.exe', name: 'Discord', pinned: true, icon: dot('#7d7f86'), wins: [{ h: '3', t: 'Discord' }] },
      { key: 'code', exe: 'Code.exe', name: 'Visual Studio Code', pinned: false, icon: '', wins: [{ h: '4', t: 'main.js – DashOS' }] }
    ]);
    emit('music:state', { ready: true, title: 'Ohne dich', artist: 'Beispiel-Band', playing: true, volume: 0.6 });
    emit('net', { online: true, type: 'wifi', ssid: 'Zuhause-WLAN', signal: 82 });
  }, 50);
  return { send() {}, invoke: () => Promise.resolve(null), on: (c, f) => { (handlers[c] = handlers[c] || []).push(f); } };
}
