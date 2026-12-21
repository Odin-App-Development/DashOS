// DashOS – großes Dashboard
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);
let settings = {};

/* ---------- Fenster-Knöpfe ---------- */
$$('[data-win]').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.win === 'close') $('app').classList.add('closing');
  api.send('win:' + b.dataset.win);
}));

/* ---------- Motion-Graphics-Einstieg ---------- */
['.logo', '.nav-item', '.side-foot', '.greet', '.bigclock', '.date', '.card', '.page-title', '.setting',
 '.pl-cover-wrap', '.pl-title', '.pl-artist', '.pl-progress', '.ctls.big', '.pl-actions']
  .forEach((sel) => $$(sel).forEach((el) => el.classList.add('reveal')));
$$('.page, .side').forEach((g) => g.querySelectorAll('.reveal').forEach((el, n) => el.style.setProperty('--i', n)));

function playIntro() {
  const a = $('app');
  a.classList.remove('closing', 'play');
  void a.offsetWidth;
  a.classList.add('play');
}
playIntro();
api.on('dash:opened', (page) => { if (page) goTo(page); playIntro(); });

document.addEventListener('pointermove', (e) => {
  $$('.card, .setting').forEach((c) => {
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', e.clientX - r.left + 'px');
    c.style.setProperty('--my', e.clientY - r.top + 'px');
  });
  $('cursorBlob').style.left = (e.clientX / innerWidth) * 100 + '%';
  $('cursorBlob').style.top = (e.clientY / innerHeight) * 100 + '%';
});

/* ---------- Weihnachten: ganz leiser Schnee ---------- */
if (new Date().getMonth() === 11) {
  const snow = document.createElement('div');
  snow.className = 'snow';
  for (let i = 0; i < 18; i++) {
    const f = document.createElement('i');
    const size = 3 + Math.random() * 4;
    f.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${14 + Math.random() * 16}s;animation-delay:${-Math.random() * 30}s;--dx:${(Math.random() - .5) * 80}px`;
    snow.appendChild(f);
  }
  document.body.insertBefore(snow, document.body.firstChild.nextSibling);
}

/* ---------- Navigation ---------- */
const indicator = $('indicator');
function moveIndicator(btn, animate) {
  indicator.style.top = btn.offsetTop + 'px';
  if (animate) { indicator.classList.add('stretch'); setTimeout(() => indicator.classList.remove('stretch'), 220); }
}
function goTo(page) {
  const btn = document.querySelector(`.nav-item[data-page="${page}"]`);
  if (!btn) return;
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
  $$('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === page));
  moveIndicator(btn, true);
  if (page === 'music') requestAnimationFrame(syncLyrics);
  $('app').classList.toggle('wide-music', page === 'music' && player.classList.contains('wide'));
}
$$('.nav-item').forEach((btn) => btn.addEventListener('click', () => goTo(btn.dataset.page)));
requestAnimationFrame(() => moveIndicator(document.querySelector('.nav-item.active'), false));

/* ---------- Uhr + Begrüßung ---------- */
function tick() {
  const d = new Date();
  $('bigclock').textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  $('date').textContent = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const h = d.getHours();
  $('greet').textContent = h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 17 ? 'Guten Tag' : h < 22 ? 'Guten Abend' : 'Gute Nacht';
  $('greetName').textContent = settings.name ? `, ${settings.name}` : '';
  countdownTick();
}

/* ---------- Musik ---------- */
$$('[data-cmd]').forEach((b) => b.addEventListener('click', () => api.send('music:cmd', b.dataset.cmd)));
$('openYt').addEventListener('click', () => api.send('music:open'));
$('floatBtn').addEventListener('click', () => api.invoke('settings:set', { lyricsWidget: !settings.lyricsWidget }).then(applySettings));

let duration = 0;
let music = { ready: false };
$$('[data-seek]').forEach((bar) => bar.addEventListener('click', (e) => {
  if (!duration) return;
  const r = bar.getBoundingClientRect();
  api.send('music:cmd', 'seek', ((e.clientX - r.left) / r.width) * duration);
}));

const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

let lastArt = null;
function showMusic(m) {
  music = m || { ready: false };
  const has = m && m.ready && m.title;
  const title = has ? m.title : 'Nichts läuft';
  $('mcTitle').textContent = title;
  $('plTitle').textContent = title;
  $('mcArtist').textContent = has ? (m.artist || '') : 'Spiel irgendwo Musik ab';
  $('plArtist').textContent = has ? (m.artist || '') : 'Gerade läuft nichts auf dem PC';
  $('mcLabel').textContent = has ? (m.playing ? 'Läuft gerade' : 'Pausiert') : 'Musik';

  $$('.i-play').forEach((i) => i.toggleAttribute('hidden', !!(has && m.playing)));
  $$('.i-pause').forEach((i) => i.toggleAttribute('hidden', !(has && m.playing)));

  const art = has && m.art ? `url("${m.art}")` : '';
  if (art !== lastArt) {
    lastArt = art;
    ['mcCover', 'plCover', 'plGlow'].forEach((id) => ($(id).style.backgroundImage = art));
  }

  duration = has ? m.duration : 0;
  const pct = duration ? Math.min(100, (m.time / duration) * 100) : 0;
  $$('.fill').forEach((f) => (f.style.width = pct + '%'));
  $$('.tNow').forEach((t) => (t.textContent = fmt(has ? m.time : 0)));
  $$('.tDur').forEach((t) => (t.textContent = fmt(duration)));
}
api.on('music:state', showMusic);

/* ---------- Lyrics ---------- */
const player = $('player');
const lx = LyricsEngine.create($('lyrics'), { center: 0.38, emptyText: 'Für diesen Song gibt es keine Lyrics.', onSeek: (t) => api.send('music:cmd', 'seek', t) });
$('lyricsBtn').addEventListener('click', () => {
  const on = !player.classList.contains('ly-on');
  setLyricsOn(on);
  api.invoke('settings:set', { lyrics: on });
});
function setLyricsOn(on) {
  player.classList.toggle('ly-on', on);
  $('lyricsBtn').classList.toggle('on', on);
  setTimeout(() => lx.relayout(), 820);
}
function renderLyrics(l) {
  lx.set(l);
  const src = $('lySrc');
  if (src) src.textContent = l && l.lines && l.lines.length ? (l.level === 'word' ? 'Wort-genau' : 'Zeilen-genau') : '';
}
function syncLyrics() { lx.layout(); }
function showOffset(o) {
  o = +o || 0;
  lx.setOffset(o);
  $('lyOff').textContent = `Zeit ${o > 0 ? '+' : ''}${o.toFixed(1)} s`;
}

// gedrückt halten = weiterzählen
function holdRepeat(btn, fn) {
  let t1, t2;
  const stop = () => { clearTimeout(t1); clearInterval(t2); };
  btn.addEventListener('pointerdown', () => { fn(); t1 = setTimeout(() => { t2 = setInterval(fn, 90); }, 400); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
}
let saveT = null;
const saveLater = (patch) => { clearTimeout(saveT); saveT = setTimeout(() => api.invoke('settings:set', patch), 300); };
document.querySelectorAll('[data-off]').forEach((b) => holdRepeat(b, () => {
  const o = Math.round(((+settings.lyricsOffset || 0) + +b.dataset.off) * 10) / 10;
  settings.lyricsOffset = Math.max(-10, Math.min(10, o));
  showOffset(settings.lyricsOffset);
  if (player.classList.contains('wide') !== (settings.musicLayout === 'wide')) applyLayout(settings.musicLayout === 'wide');
  saveLater({ lyricsOffset: settings.lyricsOffset });
}));

api.on('lyrics', renderLyrics);

/* Layout der Musik-Seite: kompakt oder groß */
function applyLayout(wide) {
  player.classList.toggle('wide', wide);
  $('layoutBtn').classList.toggle('on', wide);
  $('layoutTxt').textContent = wide ? 'Kompakt' : 'Groß';
  const onMusic = document.querySelector('.page.active') && document.querySelector('.page.active').dataset.page === 'music';
  $('app').classList.toggle('wide-music', wide && onMusic);
  setTimeout(() => lx.relayout(), 750);
}
$('layoutBtn').addEventListener('click', () => {
  const wide = !player.classList.contains('wide');
  settings.musicLayout = wide ? 'wide' : 'compact';
  applyLayout(wide);
  api.invoke('settings:set', { musicLayout: settings.musicLayout });
});
$('fsBtn').addEventListener('click', () => api.send('win:fullscreen'));
api.on('win:fullscreen', (on) => $('fsBtn').classList.toggle('on', !!on));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('fsBtn').classList.contains('on')) api.send('win:fullscreen'); });
api.on('audio:level', (lv) => { if (player.classList.contains('ly-on')) lx.setEnergy(lv); });
api.on('music:state', (m) => lx.setTime(m && m.time, m && m.playing));

/* ---------- Wetter ---------- */
const ICONS = {
  sun: '<circle cx="32" cy="32" r="10"/><g class="sun-c"><path d="M32 10v6M32 48v6M10 32h6M48 32h6M16.4 16.4l4.3 4.3M43.3 43.3l4.3 4.3M16.4 47.6l4.3-4.3M43.3 20.7l4.3-4.3"/></g>',
  moon: '<path d="M40 14a18 18 0 1 0 10 30 15 15 0 0 1-10-30z"/>',
  cloud: '<path class="drift" d="M20 46h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/>',
  cloudsun: '<circle cx="24" cy="24" r="7"/><path d="M24 10v3M10 24h3M14 14l2 2M34 14l-2 2"/><path class="drift" d="M24 50h22a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0-1 18z"/>',
  rain: '<path d="M20 40h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><path class="fall" d="M24 46l-2 6M34 46l-2 6M44 46l-2 6"/>',
  snow: '<path d="M20 40h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><g class="fall"><circle cx="24" cy="49" r="1.2"/><circle cx="34" cy="51" r="1.2"/><circle cx="44" cy="49" r="1.2"/></g>',
  storm: '<path d="M20 38h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-1 20z"/><path d="M34 40l-5 8h7l-4 8"/>',
  fog: '<path d="M14 26h36M10 34h44M16 42h32" class="drift"/>'
};
const icon = (n) => `<svg class="wi" viewBox="0 0 64 64">${ICONS[n] || ICONS.cloud}</svg>`;
function showWeather(w) {
  if (!w) { $('wText').textContent = 'Wetter nicht erreichbar'; return; }
  $('wPlace').textContent = w.place || 'Wetter';
  $('wTemp').textContent = w.temp;
  $('wText').textContent = `${w.text} · gefühlt ${w.feels}°`;
  $('wIcon').innerHTML = icon(w.icon);
  $('wDays').innerHTML = (w.days || []).map((d) => `<div class="w-day">${d.day}${icon(d.icon)}<b>${d.max}°</b>${d.min}°</div>`).join('');
}
api.on('weather', showWeather);

/* ---------- Countdown ---------- */
function nextNewYear() {
  const y = new Date().getFullYear() + 1;
  return `${y}-01-01T00:00`;
}
let lastCd = {};
function countdownTick() {
  const cd = settings.countdown || {};
  const label = cd.label || 'Silvester';
  const target = new Date(cd.date || nextNewYear());
  $('cdLabel').textContent = label;
  let diff = Math.max(0, target - new Date());
  const d = Math.floor(diff / 864e5); diff -= d * 864e5;
  const h = Math.floor(diff / 36e5); diff -= h * 36e5;
  const m = Math.floor(diff / 6e4); diff -= m * 6e4;
  const s = Math.floor(diff / 1e3);
  const vals = { cdD: String(d), cdH: String(h).padStart(2, '0'), cdM: String(m).padStart(2, '0'), cdS: String(s).padStart(2, '0') };
  for (const id in vals) {
    if (lastCd[id] !== vals[id]) {
      const el = $(id);
      el.textContent = vals[id];
      el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
      lastCd[id] = vals[id];
    }
  }
}
$('cdEditBtn').addEventListener('click', () => {
  const f = $('cdForm');
  const show = f.hidden;
  f.hidden = !show;
  $('cdUnits').hidden = show;
  if (show) {
    $('cdInLabel').value = (settings.countdown && settings.countdown.label) || '';
    $('cdInDate').value = (settings.countdown && settings.countdown.date) || nextNewYear();
    $('cdInLabel').focus();
  }
});
$('cdForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  settings = await api.invoke('settings:set', { countdown: { label: $('cdInLabel').value.trim() || 'Countdown', date: $('cdInDate').value } });
  $('cdForm').hidden = true;
  $('cdUnits').hidden = false;
  lastCd = {};
  tick();
});

/* ---------- Einstellungen ---------- */
function applySettings(s) {
  settings = s || settings;
  if (document.activeElement !== $('setName')) $('setName').value = settings.name || '';
  if (document.activeElement !== $('setCity')) $('setCity').value = settings.city || '';
  $('voiceSw').classList.toggle('on', !!settings.voice);
  $('petSw').classList.toggle('on', settings.pet !== false);
  $('reactSw').classList.toggle('on', settings.reactive !== false);
  $('taskSw').classList.toggle('on', settings.taskbar !== false);
  if (document.activeElement !== $('taskWidth')) $('taskWidth').value = settings.taskbarWidth || 250;
  $('taskWidthNum').textContent = settings.taskbarWidth || 250;
  setLyricsOn(!!settings.lyrics);
  showOffset(settings.lyricsOffset);
  if (player.classList.contains('wide') !== (settings.musicLayout === 'wide')) applyLayout(settings.musicLayout === 'wide');
  $('floatBtn').classList.toggle('on', !!settings.lyricsWidget);
  tick();
}
api.on('settings', applySettings);
$('setName').addEventListener('change', (e) => api.invoke('settings:set', { name: e.target.value.trim() }).then(applySettings));
$('setCity').addEventListener('change', (e) => api.invoke('settings:set', { city: e.target.value.trim() }).then(applySettings));
$('reactSw').addEventListener('click', () => api.invoke('settings:set', { reactive: settings.reactive === false }).then(applySettings));
$('petSw').addEventListener('click', () => api.invoke('settings:set', { pet: settings.pet === false }).then(applySettings));
$('taskSw').addEventListener('click', () => api.invoke('settings:set', { taskbar: settings.taskbar === false }).then(applySettings));
$('taskWidth').addEventListener('input', (e) => {
  $('taskWidthNum').textContent = e.target.value;
  api.invoke('settings:set', { taskbarWidth: +e.target.value }).then((s) => { settings = s; });
});
$('openLog').addEventListener('click', () => api.send('log:open'));
$('voiceSw').addEventListener('click', () => api.invoke('settings:set', { voice: !settings.voice }).then(applySettings));

api.on('voice:status', (v) => {
  const el = $('voiceStatus');
  if (v.error === 'no-mic') el.textContent = 'Kein Mikrofon gefunden oder nicht erlaubt';
  else if (v.error) el.textContent = 'Spracherkennung konnte nicht starten – siehe Protokoll';
  else if (v.ready) el.textContent = `Hört zu (offline) · ${v.apps} Programme · „Hey Dock, öffne …“`;
  else if (v.off) el.textContent = '„Hey Dock, öffne Discord“ · „Hey Dock, nächstes Lied“';
});

/* ---------- Updates ---------- */
const UPDATE_TEXT = {
  idle: 'Noch nicht geprüft', dev: 'Entwicklungsmodus', checking: 'Suche nach Updates …',
  downloading: 'Update wird geladen …', latest: 'Du hast die neueste Version',
  ready: 'Update ist bereit – klick oben auf „Neu starten“', error: 'Update-Server gerade nicht erreichbar'
};
function showUpdate(u) {
  if (!u) return;
  let t = UPDATE_TEXT[u.status] || '';
  if (u.status === 'downloading') t = `Update v${u.version || ''} wird geladen · ${u.percent || 0} %`;
  if (u.status === 'ready') t += ` (v${u.version})`;
  $('updateStatus').textContent = t;
  $('updatePill').hidden = u.status !== 'ready';
  $('updateText').textContent = `Update v${u.version || ''} – Neu starten`;
}
api.on('update:state', showUpdate);
$('updatePill').addEventListener('click', () => api.send('update:install'));
$('checkUpdate').addEventListener('click', () => api.send('update:check'));
$('quit').addEventListener('click', () => api.send('app:quit'));
$('autostart').addEventListener('click', async () => {
  const on = await api.invoke('app:autostart', !$('autostart').classList.contains('on'));
  $('autostart').classList.toggle('on', !!on);
});

api.invoke('app:info').then((info) => {
  if (!info) return;
  $('version').textContent = 'v' + info.version;
  $('versionFull').textContent = 'DashOS ' + info.version;
  $('autostart').classList.toggle('on', !!info.autostart);
  applySettings(info.settings);
  showUpdate(info.update);
  if (info.music) showMusic(info.music);
  if (info.weather) showWeather(info.weather);
  if (info.lyrics) renderLyrics(info.lyrics);
});
tick();
setInterval(tick, 1000);

/* ---------- Vorschau außerhalb der App ---------- */
function mockApi() {
  const handlers = {};
  const emit = (ch, d) => (handlers[ch] || []).forEach((cb) => cb(d));
  const demo = { ready: true, title: 'Neon Rain', artist: 'Lumen Drive', art: '', playing: true, time: 21, duration: 214 };
  const lines = ['Lichter ziehen durch die Stadt', 'Und der Regen glänzt wie Glas', 'Ich lauf weiter, ohne Plan', 'Neon Rain, nimm mich mit', 'Bis der Morgen wieder kommt', 'Und die Straßen leiser sind', 'Neon Rain, Neon Rain'];
  setInterval(() => { if (demo.playing) demo.time = (demo.time + 1) % demo.duration; emit('music:state', demo); }, 1000);
  setTimeout(() => {
    emit('weather', { place: 'Musterstadt', temp: 4, feels: 1, text: 'Teils bewölkt', icon: 'cloudsun', days: [{ day: 'Di', max: 5, min: 0, icon: 'rain' }, { day: 'Mi', max: 3, min: -2, icon: 'snow' }, { day: 'Do', max: 6, min: 1, icon: 'sun' }] });
    emit('lyrics', { lines: lines.map((t, i) => ({ t: 12 + i * 4, text: t })) });
    if (location.search.includes('t=')) { demo.time = +new URLSearchParams(location.search).get('t'); demo.playing = false; emit('music:state', demo); }
    if (location.search.includes('music')) goTo('music');
  }, 60);
  const st = { name: 'Alex', city: '', voice: true, lyrics: location.search.includes('lyrics'), countdown: { label: 'Silvester', date: '' } };
  return {
    send: (ch, cmd) => { if (ch === 'music:cmd' && cmd === 'toggle') demo.playing = !demo.playing; },
    invoke: async (ch, a) => (ch === 'app:info' ? { version: '0.2.0', autostart: true, update: { status: 'latest' }, music: demo, settings: st } : ch === 'settings:set' ? Object.assign(st, a) : true),
    on: (ch, cb) => { (handlers[ch] = handlers[ch] || []).push(cb); }
  };
}
