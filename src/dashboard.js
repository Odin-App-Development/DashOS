// DashOS – großes Dashboard
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);

/* ---------- Fenster-Knöpfe ---------- */
$$('[data-win]').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.win === 'close') $('app').classList.add('closing');
  api.send('win:' + b.dataset.win);
}));
/* ---------- Motion-Graphics-Einstieg ---------- */
['.logo', '.nav-item', '.side-foot', '.greet', '.bigclock', '.date', '.card', '.page-title', '.setting',
 '.pl-cover-wrap', '.pl-title', '.pl-artist', '.pl-progress', '.ctls.big', '.btn.glow']
  .forEach((sel) => document.querySelectorAll(sel).forEach((el, n) => el.classList.add('reveal')));
document.querySelectorAll('.page, .side').forEach((group) =>
  group.querySelectorAll('.reveal').forEach((el, n) => el.style.setProperty('--i', n)));

function playIntro() {
  const a = $('app');
  a.classList.remove('closing', 'play');
  void a.offsetWidth;
  a.classList.add('play');
}
playIntro();
api.on('dash:opened', playIntro);

/* Lichtreflex auf dem Glas folgt der Maus */
document.addEventListener('pointermove', (e) => {
  document.querySelectorAll('.card, .setting').forEach((c) => {
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', e.clientX - r.left + 'px');
    c.style.setProperty('--my', e.clientY - r.top + 'px');
  });
});

/* ---------- Navigation mit flüssigem Indikator ---------- */
const indicator = $('indicator');
function moveIndicator(btn, animate) {
  indicator.style.top = btn.offsetTop + 'px';
  if (animate) {
    indicator.classList.add('stretch');
    setTimeout(() => indicator.classList.remove('stretch'), 220);
  }
}
$$('.nav-item').forEach((btn) => btn.addEventListener('click', () => {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
  $$('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === btn.dataset.page));
  moveIndicator(btn, true);
}));
requestAnimationFrame(() => moveIndicator(document.querySelector('.nav-item.active'), false));

/* ---------- Cursor-Blob ---------- */
const cursorBlob = $('cursorBlob');
document.addEventListener('mousemove', (e) => {
  cursorBlob.style.left = (e.clientX / innerWidth) * 100 + '%';
  cursorBlob.style.top = (e.clientY / innerHeight) * 100 + '%';
});

/* ---------- Uhr ---------- */
function tick() {
  const d = new Date();
  $('bigclock').textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  $('date').textContent = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const h = d.getHours();
  $('greet').textContent = h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 17 ? 'Guten Tag' : h < 22 ? 'Guten Abend' : 'Gute Nacht';
}
tick();
setInterval(tick, 1000);

/* ---------- Musik ---------- */
$$('[data-cmd]').forEach((b) => b.addEventListener('click', () => api.send('music:cmd', b.dataset.cmd)));
$('openYt').addEventListener('click', () => api.send('music:open'));

let duration = 0;
$$('[data-seek]').forEach((bar) => bar.addEventListener('click', (e) => {
  if (!duration) return;
  const r = bar.getBoundingClientRect();
  api.send('music:cmd', 'seek', ((e.clientX - r.left) / r.width) * duration);
}));

const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

let lastArt = null;
function showMusic(m) {
  const has = m && m.ready && m.title;
  const title = has ? m.title : 'Nichts läuft';
  $('mcTitle').textContent = title;
  $('plTitle').textContent = title;
  $('mcArtist').textContent = has ? (m.artist || '') : 'Öffne YouTube Music, um loszulegen';
  $('plArtist').textContent = has ? (m.artist || '') : 'YouTube Music ist noch nicht gestartet';
  $('mcLabel').textContent = has ? (m.playing ? 'Läuft gerade' : 'Pausiert') : 'Musik';

  $$('.i-play').forEach((i) => i.toggleAttribute('hidden', !!(has && m.playing)));
  $$('.i-pause').forEach((i) => i.toggleAttribute('hidden', !(has && m.playing)));

  const art = has && m.art ? `url("${m.art}")` : '';
  if (art !== lastArt) {
    lastArt = art;
    ['mcCover', 'mcBg', 'plCover', 'plGlow', 'plBg'].forEach((id) => ($(id).style.backgroundImage = art));
  }

  duration = has ? m.duration : 0;
  const pct = duration ? Math.min(100, (m.time / duration) * 100) : 0;
  $$('.fill').forEach((f) => (f.style.width = pct + '%'));
  $$('.tNow').forEach((t) => (t.textContent = fmt(has ? m.time : 0)));
  $$('.tDur').forEach((t) => (t.textContent = fmt(duration)));
}
api.on('music:state', showMusic);

/* ---------- Updates & Einstellungen ---------- */
const UPDATE_TEXT = {
  idle: 'Noch nicht geprüft',
  dev: 'Entwicklungsmodus – Updates nur in der installierten Version',
  checking: 'Suche nach Updates …',
  downloading: 'Update wird geladen …',
  latest: 'Du hast die neueste Version',
  ready: 'Update ist bereit – klick oben auf „Neu starten“',
  error: 'Update-Server gerade nicht erreichbar'
};
function showUpdate(u) {
  if (!u) return;
  $('updateStatus').textContent = UPDATE_TEXT[u.status] + (u.version && (u.status === 'ready' || u.status === 'downloading') ? ` (v${u.version})` : '');
  const pill = $('updatePill');
  pill.hidden = u.status !== 'ready';
  $('updateText').textContent = `Update v${u.version || ''} – Neu starten`;
}
api.on('update:state', showUpdate);
$('updatePill').addEventListener('click', () => api.send('update:install'));
$('checkUpdate').addEventListener('click', () => api.send('update:check'));
$('quit').addEventListener('click', () => api.send('app:quit'));

$('autostart').addEventListener('click', async () => {
  const sw = $('autostart');
  const on = await api.invoke('app:autostart', !sw.classList.contains('on'));
  sw.classList.toggle('on', !!on);
});

api.invoke('app:info').then((info) => {
  if (!info) return;
  $('version').textContent = 'v' + info.version;
  $('versionFull').textContent = 'DashOS ' + info.version;
  $('autostart').classList.toggle('on', !!info.autostart);
  showUpdate(info.update);
  if (info.music) showMusic(info.music);
});

/* ---------- Vorschau außerhalb der App ---------- */
function mockApi() {
  const handlers = {};
  const demo = { ready: true, title: 'Neon Rain', artist: 'Lumen Drive', art: '', playing: true, time: 72, duration: 214 };
  setInterval(() => {
    if (demo.playing) demo.time = (demo.time + 1) % demo.duration;
    (handlers['music:state'] || []).forEach((cb) => cb(demo));
  }, 1000);
  return {
    send: (ch, cmd) => { if (ch === 'music:cmd' && cmd === 'toggle') demo.playing = !demo.playing; },
    invoke: async (ch) => (ch === 'app:info' ? { version: '0.1.0', autostart: true, update: { status: 'ready', version: '0.1.1' }, music: demo } : true),
    on: (ch, cb) => { (handlers[ch] = handlers[ch] || []).push(cb); }
  };
}
