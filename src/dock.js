// DashOS – Mini-Dock
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);

const stage = $('stage');
const panel = $('panel');
const hotTab = $('hotTab');
const volEl = $('vol');
const toastEl = $('toast');
const pet = $('pet');

let isOpen = false;
let interactive = false;
let closeTimer = null;
let dragging = false;

/* ---------- Auf / Zu ---------- */
function setInteractive(on) {
  if (on === interactive) return;
  interactive = on;
  api.send('dock:interactive', on);
}
function open() {
  clearTimeout(closeTimer);
  if (isOpen) return;
  isOpen = true;
  stage.classList.remove('peek');
  stage.classList.add('open');
}
function close() {
  if (dragging) return;
  isOpen = false;
  stage.classList.remove('open', 'peek');
  setInteractive(false);
}
function scheduleClose() {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(close, 180);
}

const pad = (r, p = 4) => ({ left: r.left - p, right: r.right + p, top: r.top - p, bottom: r.bottom + p });
const toastClickable = () => toastEl.classList.contains('click') && stage.classList.contains('toasting');
function zones() {
  const list = [pad(hotTab.getBoundingClientRect())];
  if (isOpen) {
    const r = panel.getBoundingClientRect();
    const v = volEl.getBoundingClientRect();
    list.push(pad(r));
    list.push(pad(v, 6));
    list.push({ left: v.left, right: r.left + 2, top: v.top, bottom: v.bottom }); // Brücke zum Streifen
  }
  if (toastClickable()) list.push(pad(toastEl.getBoundingClientRect()));
  return list;
}
const inside = (x, y) => zones().some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
const hit = (el, e) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };

document.addEventListener('mousemove', (e) => {
  lookAt(e.clientX, e.clientY);
  if (dragging) return;
  if (inside(e.clientX, e.clientY)) {
    setInteractive(true);
    clearTimeout(closeTimer);
    const overToast = !isOpen && toastClickable() && hit(toastEl, e);
    if (!isOpen && !overToast) {
      stage.classList.add('peek');
      closeTimer = setTimeout(open, 110);
    }
  } else if (isOpen || interactive) {
    stage.classList.remove('peek');
    scheduleClose();
  }
});
document.addEventListener('mouseleave', () => { if (!dragging && (isOpen || interactive)) scheduleClose(); });

/* ---------- Knöpfe ---------- */
panel.addEventListener('dblclick', (e) => {
  if (e.target.closest('.ctl, .art')) return;
  api.send('dash:open');
  setTimeout(close, 250);
});
document.querySelectorAll('[data-cmd]').forEach((b) =>
  b.addEventListener('click', () => api.send('music:cmd', b.dataset.cmd))
);
$('art').addEventListener('click', () => { api.send('dash:open', 'music'); setTimeout(close, 250); });
$('btnDash').addEventListener('click', () => { api.send('dash:open'); setTimeout(close, 250); });
$('btnExplorer').addEventListener('click', () => { api.send('explorer:open'); setTimeout(close, 250); });
toastEl.addEventListener('click', () => { if (toastEl.dataset.action === 'install') api.send('update:install'); });

/* ---------- Lautstärke-Streifen ---------- */
let volume = 0.5;
let volSendT = 0;
function showVolume(v) {
  $('volFill').style.height = Math.round(v * 100) + '%';
  $('volNum').textContent = Math.round(v * 100);
}
function volFromEvent(e) {
  const r = volEl.getBoundingClientRect();
  return Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
}
function setVol(v, force) {
  volume = Math.max(0, Math.min(1, v));
  showVolume(volume);
  const now = Date.now();
  if (force || now - volSendT > 70) { volSendT = now; api.send('music:cmd', 'vol', volume.toFixed(3)); }
}
volEl.addEventListener('pointerdown', (e) => {
  dragging = true;
  volEl.classList.add('drag');
  volEl.setPointerCapture(e.pointerId);
  setVol(volFromEvent(e), true);
});
volEl.addEventListener('pointermove', (e) => { if (dragging) setVol(volFromEvent(e)); });
volEl.addEventListener('pointerup', (e) => {
  dragging = false;
  volEl.classList.remove('drag');
  setVol(volFromEvent(e), true);
});
volEl.addEventListener('wheel', (e) => setVol(volume + (e.deltaY < 0 ? 0.04 : -0.04), true));

/* ---------- Info-Pille ---------- */
let toastTimer = null;
function toast({ title, sub = '', art = null, ms = 3600, progress = null, action = null }) {
  clearTimeout(toastTimer);
  $('tTitle').textContent = title;
  $('tSub').textContent = sub;
  toastEl.classList.toggle('noart', art === null);
  if (art !== null) $('tArt').style.backgroundImage = art ? `url("${art}")` : '';
  toastEl.classList.toggle('progress', progress !== null);
  if (progress !== null) $('tBar').style.width = progress + '%';
  toastEl.classList.toggle('click', !!action);
  toastEl.dataset.action = action || '';
  stage.classList.add('toasting');
  if (ms) toastTimer = setTimeout(hideToast, ms);
}
function hideToast() {
  stage.classList.remove('toasting');
  toastEl.classList.remove('click');
}

/* ---------- Musik ---------- */
let lastArt = null;
let pendingSong = null;
api.on('music:state', (m) => {
  const has = m && m.ready && m.title;
  const playing = !!(has && m.playing);
  $('icoPlay').toggleAttribute('hidden', playing);
  $('icoPause').toggleAttribute('hidden', !playing);
  $('cover').classList.toggle('spin', playing);

  const art = has && m.art ? `url("${m.art}")` : '';
  if (art !== lastArt) { lastArt = art; $('cover').style.backgroundImage = art; }

  const pct = has && m.duration ? Math.min(1, m.time / m.duration) : 0;
  $('ring').style.strokeDashoffset = 138.2 * (1 - pct);

  if (m && typeof m.volume === 'number' && m.volume >= 0 && !dragging && Date.now() - volSendT > 800) {
    volume = m.volume;
    showVolume(volume);
  }

  // Cover nachreichen, falls es erst nach dem Titel kommt
  if (pendingSong && m.art && m.title === pendingSong.title) pendingSong = m;
  if (stage.classList.contains('toasting') && !toastEl.classList.contains('noart') && m.art && $('tTitle').textContent === m.title) {
    $('tArt').style.backgroundImage = `url("${m.art}")`;
  }
});

// neuer Song: Titel fließt aus dem Knubbel, Haustier hüpft
api.on('music:track', (m) => {
  pendingSong = m;
  hop();
  setTimeout(() => {
    const s = pendingSong; pendingSong = null;
    if (!s || isOpen || lastUpd === 'downloading' || lastUpd === 'ready') return;
    toast({ title: s.title, sub: s.artist || '', art: s.art || '' });
  }, 700);
});

/* ---------- Updates ---------- */
let lastUpd = '';
function onUpdate(u) {
  if (!u) return;
  if (u.status === 'downloading') {
    // nur kurz zeigen, wenn das Laden startet – danach läuft es leise im Hintergrund
    if (lastUpd !== 'downloading') toast({ title: 'Update wird geladen', sub: `v${u.version || ''} · läuft im Hintergrund`, progress: u.percent || 0, ms: 3500 });
    else if (stage.classList.contains('toasting') && $('tTitle').textContent === 'Update wird geladen') $('tBar').style.width = (u.percent || 0) + '%';
  } else if (u.status === 'ready') {
    toast({ title: 'Update bereit', sub: 'Klicken zum Neustarten', ms: 0, action: 'install' });
    stage.classList.remove('bump'); void stage.offsetWidth; stage.classList.add('bump');
  } else if (lastUpd === 'downloading') {
    hideToast();
  }
  lastUpd = u.status;
}
api.on('update:state', onUpdate);

/* ---------- Sprachbefehle ---------- */
api.on('voice:heard', (v) => { toast({ title: v.text, sub: v.sub || 'Hey Dock', ms: 2400 }); hop(); });

/* ---------- Haustier ---------- */
function hop() { pet.classList.remove('hop'); void pet.offsetWidth; pet.classList.add('hop'); }
function lookAt(x, y) {
  const r = pet.getBoundingClientRect();
  const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
  const d = Math.hypot(dx, dy) || 1;
  const k = Math.min(1.5, d / 40);
  pet.querySelectorAll('.eye i').forEach((i) => (i.style.transform = `translate(${(dx / d) * k}px, ${(dy / d) * k}px)`));
}
(function blinkLoop() {
  setTimeout(() => {
    pet.classList.add('blink');
    setTimeout(() => pet.classList.remove('blink'), 130);
    blinkLoop();
  }, 2500 + Math.random() * 4000);
})();

/* ---------- Weihnachten ---------- */
if (new Date().getMonth() === 11) pet.classList.add('xmas');

/* ---------- Erscheinen ---------- */
api.on('dock:appear', () => stage.classList.add('visible'));
if (!window.dash) stage.classList.add('visible');
api.on('settings', (st) => pet.hidden = st && st.pet === false);
api.invoke('app:info').then((i) => {
  if (!i) return;
  if (i.update) onUpdate(i.update);
  if (i.settings) pet.hidden = i.settings.pet === false;
});

/* ---------- Vorschau außerhalb der App ---------- */
function mockApi() {
  const handlers = {};
  const emit = (ch, d) => (handlers[ch] || []).forEach((cb) => cb(d));
  const demo = { ready: true, title: 'Neon Rain', artist: 'Lumen Drive', art: '', playing: true, time: 72, duration: 214, volume: 0.62 };
  setInterval(() => { if (demo.playing) demo.time = (demo.time + 1) % demo.duration; emit('music:state', demo); }, 1000);
  const q = location.search;
  setTimeout(() => {
    if (q.includes('open')) { document.getElementById('stage').classList.add('open'); }
    if (q.includes('peek')) document.getElementById('stage').classList.add('peek');
    if (q.includes('toast')) emit('music:track', demo);
    if (q.includes('update')) emit('update:state', { status: 'downloading', version: '0.2.1', percent: 42 });
    if (q.includes('vol')) document.getElementById('vol').classList.add('drag');
  }, 50);
  return {
    send: (ch, cmd) => { if (ch === 'music:cmd' && cmd === 'toggle') demo.playing = !demo.playing; },
    invoke: async () => ({}),
    on: (ch, cb) => { (handlers[ch] = handlers[ch] || []).push(cb); }
  };
}
