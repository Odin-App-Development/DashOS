// DashOS – Mini-Dock
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);

const stage = $('stage');
const panel = $('panel');
const hotTab = $('hotTab');
const volEl = $('vol');
const toastEl = $('toast');
const pet = $('pet');
document.querySelectorAll('.items > *').forEach((el, i) => el.style.setProperty('--i', i));

const DOCK_H = 312; // muss zu --H in dock.css passen
let isOpen = false;
let peeking = false;
let interactive = false;
let closeTimer = null;
let openTimer = null;
let dragging = false;

/* ---------- Tropfen-Feder ----------
   Drei Federn: x = wie weit der Tropfen aus dem Rand quillt, y = wie lang er wird,
   r = wie weit er sich vom Rand löst. x ist am schnellsten, y zieht weich nach,
   r löst sich zuletzt. Geschwindigkeiten bleiben beim Umkehren erhalten. */
const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = reduceMq.matches;
reduceMq.addEventListener?.('change', (e) => { reduced = e.matches; });

const S = {
  x: { v: 0, x: 0, to: 0 },
  y: { v: 0, x: 0, to: 0 },
  r: { v: 0, x: 0, to: 0 }
};
const TUNE = {
  open:  { x: [430, 26], y: [300, 21.5], r: [250, 25] },
  peek:  { x: [520, 34], y: [520, 34], r: [520, 46] },
  close: { x: [820, 57], y: [760, 55], r: [900, 60] }
};
let tune = TUNE.close;
let raf = 0, lastT = 0;
const lerp = (a, b, t) => a + (b - a) * t;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

function aim(tx, ty, tr, mode) {
  S.x.to = tx; S.y.to = ty; S.r.to = tr;
  tune = TUNE[mode];
  if (reduced) { for (const k in S) { S[k].x = S[k].to; S[k].v = 0; } paint(); return; }
  kickLoop();
}
function kickLoop() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(step); } }
function step(now) {
  let dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  let busy = false;
  // feste Unterschritte: stabil auch bei ruckeligen Frames
  const n = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / n;
  for (const k in S) {
    const s = S[k], [K, C] = tune[k];
    for (let i = 0; i < n; i++) { s.v += (-K * (s.x - s.to) - C * s.v) * h; s.x += s.v * h; }
    if (Math.abs(s.v) > 0.002 || Math.abs(s.x - s.to) > 0.0008) busy = true;
    else { s.x = s.to; s.v = 0; }
  }
  paint();
  raf = busy ? requestAnimationFrame(step) : 0;
}
// kleiner Stups (z. B. Update bereit): der Knubbel quillt kurz auf
function nudge(vx, vy) { if (reduced) return; S.x.v += vx; S.y.v += vy; kickLoop(); }

function paint() {
  const x = S.x.x, y = S.y.x, r = S.r.x;
  const L = Math.max(0, lerp(74, 10, x));
  const T = Math.max(0, lerp((DOCK_H + 28) / 2 - 42, 14, y));
  const R = Math.max(0, lerp(0, 16, r));
  const rl = lerp(42, 33, cl(y));
  const rr = lerp(0, 33, cl(r));
  panel.style.clipPath = `inset(${T.toFixed(2)}px ${R.toFixed(2)}px ${T.toFixed(2)}px ${L.toFixed(2)}px round ${rl.toFixed(1)}px ${rr.toFixed(1)}px ${rr.toFixed(1)}px ${rl.toFixed(1)}px)`;
  panel.style.setProperty('--p', cl(Math.min(x, y)).toFixed(3));
  // Haustier sitzt immer oben auf dem Tropfen
  const W = innerWidth, H = innerHeight;
  const elL = W - 92, elT = H / 2 - (DOCK_H + 28) / 2;
  const mid = (elL + L + (W - R)) / 2 - 7 * (1 - cl(x));
  const top = elT + T - 28 + 4 * cl(y);
  pet.style.transform = `translate(${(mid - 15).toFixed(2)}px, ${top.toFixed(2)}px)`;
}

/* ---------- Auf / Zu ---------- */
function setInteractive(on) {
  if (on === interactive) return;
  interactive = on;
  api.send('dock:interactive', on);
}
function open() {
  clearTimeout(closeTimer); closeTimer = null;
  clearTimeout(openTimer); openTimer = null;
  if (isOpen) return;
  isOpen = true; peeking = false;
  stage.classList.remove('peek');
  stage.classList.add('open');
  aim(1, 1, 1, 'open');
}
function peek(on) {
  if (isOpen || on === peeking) return;
  peeking = on;
  stage.classList.toggle('peek', on);
  aim(on ? 0.11 : 0, on ? 0.07 : 0, 0, on ? 'peek' : 'close');
}
function close() {
  if (dragging) return;
  clearTimeout(openTimer); openTimer = null;
  clearTimeout(closeTimer); closeTimer = null;
  const was = isOpen || peeking;
  isOpen = false; peeking = false;
  stage.classList.remove('open', 'peek');
  setInteractive(false);
  if (was) aim(0, 0, 0, 'close');
}
function scheduleClose() {
  clearTimeout(openTimer); openTimer = null;
  if (closeTimer) return;
  closeTimer = setTimeout(close, 170);
}

const pad = (r, p = 4) => ({ left: r.left - p, right: r.right + p, top: r.top - p, bottom: r.bottom + p });
// die Info-Pille zählt nur als Zone, solange das Dock zu ist
const toastClickable = () => !isOpen && toastEl.classList.contains('click') && stage.classList.contains('toasting');
function zones() {
  const list = [pad(hotTab.getBoundingClientRect())];
  if (isOpen) {
    const r = panel.getBoundingClientRect();
    const v = volEl.getBoundingClientRect();
    list.push(pad({ left: r.left + 10, right: r.right - 16, top: r.top + 14, bottom: r.bottom - 14 }, 6));
    list.push(pad(v, 6));
    list.push({ left: v.left, right: r.left + 12, top: v.top, bottom: v.bottom }); // Brücke zum Streifen
  }
  if (toastClickable()) list.push(pad(toastEl.getBoundingClientRect()));
  return list;
}
const inside = (x, y) => zones().some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
const hit = (el, e) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };

let mouse = { x: -1, y: -1 };
function onPointer(x, y, e) {
  if (inside(x, y)) {
    setInteractive(true);
    clearTimeout(closeTimer); closeTimer = null;
    const overToast = !isOpen && toastClickable() && e && hit(toastEl, e);
    if (!isOpen && !overToast) {
      peek(true);
      // eigener Öffnen-Timer: Weiterbewegen startet ihn nicht neu
      if (!openTimer) openTimer = setTimeout(open, 65);
    } else if (overToast) {
      clearTimeout(openTimer); openTimer = null;
      peek(false);
    }
  } else if (isOpen || peeking || interactive) {
    clearTimeout(openTimer); openTimer = null;
    peek(false);
    scheduleClose();
  }
}
document.addEventListener('mousemove', (e) => {
  mouse = { x: e.clientX, y: e.clientY };
  lookAt(e.clientX, e.clientY);
  if (dragging) return;
  onPointer(e.clientX, e.clientY, e);
});
document.addEventListener('mouseleave', () => {
  clearTimeout(openTimer); openTimer = null;
  if (!dragging && (isOpen || peeking || interactive)) { peek(false); scheduleClose(); }
});
window.addEventListener('resize', paint);
paint();

/* ---------- Knöpfe ---------- */
// Doppelklick auf Knubbel, Rand oder freie Dock-Fläche öffnet das Dashboard
document.addEventListener('dblclick', (e) => {
  if (e.target.closest('.ctl, .art, .vol, .toast')) return;
  if (!inside(e.clientX, e.clientY)) return;
  api.send('dash:open');
  setTimeout(close, 250);
});
document.querySelectorAll('[data-cmd]').forEach((b) =>
  b.addEventListener('click', () => api.send('music:cmd', b.dataset.cmd))
);
$('art').addEventListener('click', () => { api.send('dash:open', 'music'); setTimeout(close, 250); });
$('btnDash').addEventListener('click', () => { api.send('dash:open', 'browser'); setTimeout(close, 250); });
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
function endDrag(e, apply) {
  if (!dragging) return;
  dragging = false;
  volEl.classList.remove('drag');
  if (apply) setVol(volFromEvent(e), true);
  // Maus nach dem Ziehen schon weg? Dann ganz normal schließen
  if (!inside(e.clientX ?? mouse.x, e.clientY ?? mouse.y)) scheduleClose();
}
volEl.addEventListener('pointerup', (e) => endDrag(e, true));
volEl.addEventListener('pointercancel', (e) => endDrag(e, false));
volEl.addEventListener('lostpointercapture', (e) => endDrag(e, false));
volEl.addEventListener('wheel', (e) => setVol(volume + (e.deltaY < 0 ? 0.04 : -0.04), true));

/* ---------- Info-Pille ---------- */
let toastTimer = null;
let sticky = null; // bleibt stehen (Update bereit) und kommt nach anderen Hinweisen zurück
function toast(o) {
  const { title, sub = '', art = null, ms = 3600, progress = null, action = null } = o;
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
  if (sticky) {
    stage.classList.remove('toasting');
    toastTimer = setTimeout(() => { if (sticky) toast(sticky); }, 380);
    return;
  }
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
    if (!s || isOpen || lastUpd === 'downloading') return;
    toast({ title: s.title, sub: s.artist || '', art: s.art || '' });
  }, 700);
});

/* ---------- Updates ---------- */
let lastUpd = '';
let altU = null;
$('veraltet').addEventListener('click', (e) => { e.stopPropagation(); if (altU && altU.status === 'ready') api.send('update:install'); else api.send('dash:open', 'browser'); setTimeout(close, 250); });
function onUpdate(u) {
  if (!u) return;
  const alt = !!u.alt && (u.status === 'ready' || u.status === 'downloading'); altU = u;
  stage.classList.toggle('alt', alt); $('veraltet').hidden = !alt; $('vaB').textContent = u.status === 'downloading' ? `Lädt, ${u.percent || 0} %` : 'Jetzt upgraden';
  if (u.status === 'downloading') {
    // nur kurz zeigen, wenn das Laden startet – danach läuft es leise im Hintergrund
    if (lastUpd !== 'downloading') toast({ title: 'Update wird geladen', sub: `v${u.version || ''} · läuft im Hintergrund`, progress: u.percent || 0, ms: 3500 });
    else if (stage.classList.contains('toasting') && $('tTitle').textContent === 'Update wird geladen') $('tBar').style.width = (u.percent || 0) + '%';
  } else if (u.status === 'ready') {
    const first = !sticky;
    sticky = { title: 'Update bereit', sub: 'Klicken zum Neustarten', ms: 0, action: 'install' };
    toast(sticky);
    if (first) nudge(5, 2);
  } else {
    sticky = null;
    if (lastUpd === 'downloading') hideToast();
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
// kann nach jedem Neuladen mehrfach kommen: einfach sichtbar machen, Zustand bleibt
let appeared = false;
function appear() {
  if (!appeared) {
    appeared = true;
    // der Splash-Tropfen liegt genau hier: ohne Einblenden übernehmen, damit nichts blinkt
    stage.classList.add('instant');
    stage.classList.add('visible');
    requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('instant')));
  } else stage.classList.add('visible');
  paint();
}
api.on('dock:appear', appear);
if (!window.dash) appear();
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
    if (q.includes('open')) open();
    if (q.includes('peek')) peek(true);
    if (q.includes('toast')) emit('music:track', demo);
    if (q.includes('update')) emit('update:state', { status: 'downloading', version: '0.2.1', percent: 42 });
    if (q.includes('ready')) emit('update:state', { status: 'ready', version: '0.2.1' });
    if (q.includes('vol')) document.getElementById('vol').classList.add('drag');
    window.__dock = { open, close, peek, S };
  }, 50);
  return {
    send: (ch, cmd) => { if (ch === 'music:cmd' && cmd === 'toggle') demo.playing = !demo.playing; },
    invoke: async () => ({}),
    on: (ch, cb) => { (handlers[ch] = handlers[ch] || []).push(cb); }
  };
}
