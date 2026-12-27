// Im Browser als erster Tab: keine eigene Titelleiste
if (new URLSearchParams(location.search).get('tab')) document.documentElement.classList.add('embedded');
// DashOS – großes Dashboard
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);
let settings = {};
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const NUM1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const num1 = (v) => NUM1.format(v);

/* ---------- kleine Helfer ---------- */
function setSwitch(el, on) {
  el.classList.toggle('on', !!on);
  el.setAttribute('aria-checked', on ? 'true' : 'false');
}
const activePage = () => { const p = document.querySelector('.page.active'); return p ? p.dataset.page : 'home'; };

/* ---------- Fenster-Knöpfe ---------- */
$$('[data-win]').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.win === 'close') { $('app').classList.add('closing'); hiddenAt = Date.now(); }
  api.send('win:' + b.dataset.win);
}));

/* ---------- Motion-Graphics-Einstieg ---------- */
const REVEAL = ['.greet', '.bigclock', '.date', '.card', '.page-title', '.setting', '.s-group',
  '.pl-cover-wrap', '.pl-title', '.pl-artist', '.pl-progress', '.ctls.big', '.pl-actions', '.quick', '.search'];
function markReveal() {
  REVEAL.forEach((sel) => $$(sel).forEach((el) => el.classList.add('reveal')));
  $$('.page').forEach((g) => g.querySelectorAll('.reveal').forEach((el, n) => el.style.setProperty('--i', Math.min(n, 18))));
}
// nach dem Einstieg .reveal entfernen, sonst blockiert die Animation Hover-Effekte
document.addEventListener('animationend', (e) => {
  if (e.animationName === 'reveal') e.target.classList.remove('reveal');
});
function playIntro() {
  const a = $('app');
  a.classList.remove('closing', 'play');
  if (reduceMotion.matches) { $$('.reveal').forEach((el) => el.classList.remove('reveal')); return; }
  markReveal();
  void a.offsetWidth;
  a.classList.add('play');
  // Sicherheitsnetz: falls eine Animation nicht läuft (versteckte Seite), trotzdem sichtbar machen
  setTimeout(() => $$('.reveal').forEach((el) => el.classList.remove('reveal')), 2200);
}
playIntro();

let hiddenAt = 0;
api.on('dash:closing', () => { hiddenAt = Date.now(); $('app').classList.add('closing'); });
api.on('dash:opened', (page) => {
  if (page) { // direkt zeigen, ohne Überblendung: sonst blitzt kurz die Startseite auf
    document.documentElement.classList.add('snap');
    goTo(page);
    void document.body.offsetWidth;
    setTimeout(() => document.documentElement.classList.remove('snap'), 60);
  }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = 0;
  if (away > 2000) playIntro();
  else $('app').classList.remove('closing');
});

/* ---------- Maus-Licht: ein Update pro Frame, nur die Karte unter dem Zeiger ---------- */
let ptr = null, ptrRaf = 0, lastLit = null;
const blob = $('cursorBlob');
document.addEventListener('pointermove', (e) => {
  ptr = e;
  if (!ptrRaf) ptrRaf = requestAnimationFrame(pointerFrame);
}, { passive: true });
function pointerFrame() {
  ptrRaf = 0;
  const e = ptr;
  if (!e) return;
  const c = e.target && e.target.closest ? e.target.closest('.card, .setting') : null;
  if (c) {
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', e.clientX - r.left + 'px');
    c.style.setProperty('--my', e.clientY - r.top + 'px');
  }
  lastLit = c;
  // .bg beginnt bei -15 % → Versatz einrechnen
  blob.style.transform = `translate3d(${e.clientX + innerWidth * 0.15}px, ${e.clientY + innerHeight * 0.15}px, 0) translate(-50%, -50%)`;
}

/* ---------- Weihnachten: ganz leiser Schnee ---------- */
let snow = null;
function makeSnow() {
  if (snow || reduceMotion.matches || new Date().getMonth() !== 11) return;
  snow = document.createElement('div');
  snow.className = 'snow';
  for (let i = 0; i < 18; i++) {
    const f = document.createElement('i');
    const size = 3 + Math.random() * 4;
    f.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${14 + Math.random() * 16}s;animation-delay:${-Math.random() * 30}s;--dx:${(Math.random() - .5) * 80}px`;
    snow.appendChild(f);
  }
  document.body.insertBefore(snow, $('app'));
}
makeSnow();
reduceMotion.addEventListener('change', () => { if (reduceMotion.matches && snow) { snow.remove(); snow = null; } else makeSnow(); });

/* ---------- Sichtbarkeit: Arbeit stoppen, wenn niemand hinschaut ---------- */
document.addEventListener('visibilitychange', () => {
  document.documentElement.classList.toggle('paused', document.hidden);
  if (document.hidden) hiddenAt = hiddenAt || Date.now();
  updateLyricsEngine();
  devPoll();
  if (!document.hidden) tick();
});

/* ---------- Navigation ---------- */
// Startseite = Karten. Eine angeklickte Karte wächst zur ganzen Seite, „Zurück“ lässt sie wieder schrumpfen.
let from = null, grow = null;
const NAV = ['home', 'music', 'pc', 'notes', 'clips', 'settings', 'dev'];
const cardOf = (page) => { const c = document.querySelector(`.grid [data-open="${page}"]`); return c && !c.hidden && c.offsetParent ? c : null; };
function goTo(page, card) {
  if (!NAV.includes(page) || (page === 'dev' && !settings.dev)) return;
  const alt = document.querySelector('.page.active'), neu = document.querySelector(`.page[data-page="${page}"]`);
  if (!neu || alt === neu) return;
  const snap = document.documentElement.classList.contains('snap') || reduceMotion.matches || document.hidden;
  if (grow) { grow.finish(); grow = null; }
  const box = $('pages').getBoundingClientRect();
  const clip = (c) => { const r = c.getBoundingClientRect(); return `inset(${Math.max(0, r.top - box.top)}px ${Math.max(0, box.right - r.right)}px ${Math.max(0, box.bottom - r.bottom)}px ${Math.max(0, r.left - box.left)}px round 34px)`; };
  const ganz = 'inset(0px 0px 0px 0px round 0px)', ease = 'cubic-bezier(.3, 1, .3, 1)';
  $$('.page').forEach((p) => { p.classList.toggle('active', p === neu); p.inert = p !== neu; p.classList.remove('leaving'); });
  document.documentElement.classList.toggle('open', page !== 'home');
  if (page !== 'home') {
    const c = card || cardOf(page) || $('grid');
    from = card || cardOf(page);
    neu.scrollTop = 0;
    if (!snap) {
      const start = clip(c);
      grow = neu.animate([{ clipPath: start }, { clipPath: ganz }], { duration: 620, easing: ease });
      [...neu.children].forEach((k, n) => k.animate([{ opacity: 0, transform: 'translateY(34px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: 90 + Math.min(n, 9) * 32, easing: ease, fill: 'backwards' }));
    }
  } else if (alt && alt.dataset.page !== 'home') {
    const c = cardOf(alt.dataset.page) || from;
    if (!snap && c && c.offsetParent) {
      alt.classList.add('leaving');
      const ziel = clip(c);
      grow = alt.animate([{ clipPath: ganz, opacity: 1 }, { clipPath: ziel, opacity: 1, offset: .82 }, { clipPath: ziel, opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.4, .9, .3, 1)' });
      grow.onfinish = () => alt.classList.remove('leaving');
    }
    if (c && c.matches('button')) c.focus({ preventScroll: true });
  }
  applyWideMusic();
  updateLyricsEngine();
  devPoll();
  if (page === 'pc') redrawSparks();
  if (page === 'music') requestAnimationFrame(() => lx.layout());
}
$('back').addEventListener('click', () => goTo('home'));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && activePage() !== 'home' && $('onb').hidden && !e.target.closest('input, textarea, [contenteditable]')) goTo('home'); });
$('grid').addEventListener('click', (e) => {
  const c = e.target.closest('.card'); if (!c) return;
  if (c.dataset.tool) { api.send('dash:tool', c.dataset.tool); return; }
  if (!c.dataset.open) return;
  const k = e.target.closest('button, input, form, .bar, li'); // Knöpfe in der Karte machen ihr eigenes Ding
  if (k && k !== c && !k.classList.contains('open')) return;
  goTo(c.dataset.open, c);
});
$$('.page').forEach((p) => { p.inert = !p.classList.contains('active'); });
/* ---------- Kleine Vorschauen auf den Karten ---------- */
function homeNotes() {
  const list = notes.filter((n) => !n.done && n.text).sort((a, b) => (b.kind === 'todo') - (a.kind === 'todo') || (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)).slice(0, 4);
  $('hNotes').replaceChildren(...(list.length ? list.map((n) => {
    const li = document.createElement('li');
    if (n.kind === 'todo') { const b = document.createElement('button'); b.type = 'button'; b.className = 'ck'; b.setAttribute('aria-label', `„${n.text}“ abhaken`); b.innerHTML = ICO_CHECK; b.addEventListener('click', () => { li.classList.add('ok'); setTimeout(() => { n.done = true; n.time = Date.now(); saveNotes(true); renderNotes(); }, 420); }); li.append(b); }
    const t = document.createElement('span'); t.textContent = n.text; li.append(t);
    if (n.kind !== 'todo') li.addEventListener('click', () => goTo('notes'));
    return li;
  }) : [Object.assign(document.createElement('li'), { className: 'no', textContent: 'Noch leer. Mit [] am Anfang wird es eine Aufgabe.' })]));
}
$('hForm').addEventListener('submit', (e) => { e.preventDefault(); const t = $('hIn').value.trim(); if (!t) return; $('hIn').value = ''; $('quickIn').value = t; $('quickForm').requestSubmit(); });
api.on('notes:changed', () => loadNotes());
function homeSys(x) {
  if (!x || activePage() !== 'home') return;
  for (const [id, v] of [['hCpu', x.cpu], ['hRam', x.ram]]) if (Number.isFinite(v)) { $(id).style.strokeDashoffset = 100 - Math.max(0, Math.min(100, v)); $(id + 'T').textContent = Math.round(v) + ' %'; }
}

/* ---------- Uhr + Begrüßung ---------- */
function tick() {
  if (document.hidden) return;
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
  const has = !!(m && m.ready && m.title);
  const title = has ? m.title : 'Nichts läuft';
  $('mcTitle').textContent = title;
  $('plTitle').textContent = title;
  $('mcArtist').textContent = has ? (m.artist || '') : 'Spiel irgendwo Musik ab';
  $('plArtist').textContent = has ? (m.artist || '') : 'Gerade läuft nichts auf dem PC';
  $('mcLabel').textContent = has ? (m.playing ? 'Läuft gerade' : 'Pausiert') : 'Musik';

  $$('.i-play').forEach((i) => i.toggleAttribute('hidden', has && !!m.playing));
  $$('.i-pause').forEach((i) => i.toggleAttribute('hidden', !(has && m.playing)));
  $$('.ctl.play').forEach((b) => b.setAttribute('aria-label', has && m.playing ? 'Pause' : 'Abspielen'));

  const art = has && m.art ? `url("${m.art}")` : '';
  if (art !== lastArt) {
    lastArt = art;
    ['mcCover', 'plCover', 'plGlow'].forEach((id) => ($(id).style.backgroundImage = art));
  }

  duration = has ? m.duration : 0;
  const pct = duration ? Math.min(100, (m.time / duration) * 100) : 0;
  $$('.fill').forEach((f) => (f.style.transform = `scaleX(${pct / 100})`));
  $$('.tNow').forEach((t) => (t.textContent = fmt(has ? m.time : 0)));
  $$('.tDur').forEach((t) => (t.textContent = fmt(duration)));
  if (!has && lastLyrics && (lastLyrics.lines?.length || lastLyrics.plain)) renderLyrics({ lines: [], plain: '' });
  lx.setTime(m && m.time, m && m.playing);
}
$$('.ctl[data-cmd="prev"]').forEach((b) => b.setAttribute('aria-label', 'Zurück'));
$$('.ctl[data-cmd="next"]').forEach((b) => b.setAttribute('aria-label', 'Weiter'));
api.on('music:state', showMusic);

/* ---------- Lyrics ---------- */
const player = $('player');
const lx = LyricsEngine.create($('lyrics'), { center: 0.38, emptyText: 'Für diesen Song gibt es keine Lyrics.', onSeek: (t) => api.send('music:cmd', 'seek', t) });
let lastLyrics = null, engineOn = false, lyricsOn = false;
const isPlain = (l) => !!(l && (!l.lines || !l.lines.length) && l.plain);

$('lyricsBtn').addEventListener('click', () => {
  const on = !lyricsOn;
  setLyricsOn(on);
  settings.lyrics = on;
  api.invoke('settings:set', { lyrics: on });
});
function setLyricsOn(on) {
  if (on === lyricsOn) return;
  lyricsOn = on;
  player.classList.toggle('ly-on', on);
  $('lyricsBtn').classList.toggle('on', on);
  $('lyricsBtn').setAttribute('aria-pressed', on ? 'true' : 'false');
  $('lyricsBtn').closest('.player').querySelector('.ly-wrap').inert = !on;
  updateSyncVisibility();
  updateLyricsEngine();
  setTimeout(() => lx.relayout(), 820);
}
// Die Engine arbeitet nur, wenn man sie sieht: Musik-Seite offen, Lyrics an, Fenster sichtbar
function updateLyricsEngine() {
  const want = lyricsOn && activePage() === 'music' && !document.hidden && !isPlain(lastLyrics);
  if (want === engineOn) return;
  engineOn = want;
  const root = $('lyrics');
  if (want) {
    root.classList.add('lx-instant');
    lx.set(lastLyrics);
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('lx-instant')));
  } else {
    lx.set({ lines: [] }); // leere Liste = keine Arbeit pro Frame
  }
}
function renderLyrics(l) {
  lastLyrics = l || null;
  const plain = isPlain(l);
  player.classList.toggle('ly-plain-on', plain);
  $('lyPlain').hidden = !plain;
  $('lyrics').hidden = plain;
  if (plain) {
    $('lyPlain').textContent = l.plain;
    $('lyPlain').scrollTop = 0;
  }
  if (engineOn && !plain) lx.set(l);
  else { engineOn = false; updateLyricsEngine(); }
  const src = $('lySrc');
  src.textContent = l && l.lines && l.lines.length ? (l.level === 'word' ? 'Wort-genau' : 'Zeilen-genau') : '';
  updateSyncVisibility();
}
function updateSyncVisibility() {
  const show = lyricsOn && !isPlain(lastLyrics) && !!(lastLyrics && lastLyrics.lines && lastLyrics.lines.length);
  const s = $('lySync');
  s.classList.toggle('show', show);
  s.inert = !show;
}
function showOffset(o) {
  o = +o || 0;
  lx.setOffset(o);
  $('lyOff').textContent = `Zeit ${o > 0 ? '+' : ''}${num1(o)} s`;
}

// gedrückt halten = weiterzählen; Tastatur (Enter/Leertaste) zählt einmal
function holdRepeat(btn, fn) {
  let t1, t2;
  const stop = () => { clearTimeout(t1); clearInterval(t2); };
  btn.addEventListener('pointerdown', (e) => { if (e.button) return; fn(); t1 = setTimeout(() => { t2 = setInterval(fn, 90); }, 400); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
  btn.addEventListener('click', (e) => { if (e.detail === 0) fn(); });
}
let offT = null, offPending = false;
$$('[data-off]').forEach((b) => holdRepeat(b, () => {
  const o = Math.round(((+settings.lyricsOffset || 0) + +b.dataset.off) * 10) / 10;
  settings.lyricsOffset = Math.max(-10, Math.min(10, o));
  showOffset(settings.lyricsOffset);
  offPending = true;
  clearTimeout(offT);
  offT = setTimeout(() => {
    api.invoke('settings:set', { lyricsOffset: settings.lyricsOffset }).then(() => { offPending = false; });
  }, 300);
}));

api.on('lyrics', renderLyrics);

/* Layout der Musik-Seite: kompakt oder groß */
function applyWideMusic() {
  const wide = player.classList.contains('wide') && activePage() === 'music';
  $('app').classList.toggle('wide-music', wide);

}
function applyLayout(wide) {
  if (player.classList.contains('wide') === wide) return;
  player.classList.toggle('wide', wide);
  $('layoutBtn').classList.toggle('on', wide);
  $('layoutTxt').textContent = wide ? 'Kompakt' : 'Groß';
  applyWideMusic();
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
api.on('audio:level', (lv) => { if (engineOn) lx.setEnergy(lv); });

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
const icon = (n) => `<svg class="wi" viewBox="0 0 64 64" aria-hidden="true">${ICONS[n] || ICONS.cloud}</svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function showWeather(w) {
  const card = $('weatherCard');
  if (!w || w.error || w.temp == null) {
    card.classList.add('w-fail');
    $('wPlace').textContent = 'Wetter';
    $('wTemp').textContent = '--';
    $('wText').textContent = 'Wetter nicht erreichbar';
    $('wIcon').innerHTML = icon('cloud');
    $('wDays').innerHTML = '';
    return;
  }
  card.classList.remove('w-fail');
  $('wPlace').textContent = w.place || 'Wetter';
  $('wTemp').textContent = Math.round(w.temp);
  $('wText').textContent = `${w.text} · gefühlt ${Math.round(w.feels)}°`;
  $('wIcon').innerHTML = icon(w.icon);
  $('wDays').innerHTML = (w.days || []).map((d) => `<div class="w-day">${esc(d.day)}${icon(d.icon)}<b>${Math.round(d.max)}°</b>${Math.round(d.min)}°</div>`).join('');
}
api.on('weather', showWeather);

/* ---------- Countdown ---------- */
function nextNewYear() { return `${new Date().getFullYear() + 1}-01-01T00:00`; }
let lastCd = {};
function countdownTick() {
  const cd = settings.countdown || {};
  const label = cd.label || 'Silvester';
  const target = new Date(cd.date || nextNewYear());
  $('cdLabel').textContent = label;
  const editing = !$('cdForm').hidden;
  let diff = target - new Date();
  const reached = !isNaN(diff) && diff <= 0;
  $('cdDone').hidden = editing || !reached;
  $('cdUnits').hidden = editing || reached;
  $('cdCard').classList.toggle('reached', reached);
  if (reached) {
    $('cdDoneTxt').textContent = `${label} ist erreicht – seit ${target.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
    return;
  }
  diff = Math.max(0, diff || 0);
  const d = Math.floor(diff / 864e5); diff -= d * 864e5;
  const h = Math.floor(diff / 36e5); diff -= h * 36e5;
  const m = Math.floor(diff / 6e4); diff -= m * 6e4;
  const s = Math.floor(diff / 1e3);
  const vals = { cdD: String(d), cdH: String(h).padStart(2, '0'), cdM: String(m).padStart(2, '0'), cdS: String(s).padStart(2, '0') };
  for (const id in vals) {
    if (lastCd[id] !== vals[id]) {
      const el = $(id);
      el.textContent = vals[id];
      if (!reduceMotion.matches && activePage() === 'home') { el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
      lastCd[id] = vals[id];
    }
  }
}
function cdForm(show) {
  $('cdForm').hidden = !show;
  $('cdEditBtn').setAttribute('aria-expanded', show ? 'true' : 'false');
  if (show) {
    $('cdInLabel').value = (settings.countdown && settings.countdown.label) || '';
    $('cdInDate').value = (settings.countdown && settings.countdown.date) || nextNewYear();
    $('cdInLabel').focus();
  } else $('cdEditBtn').focus();
  countdownTick();
}
$('cdEditBtn').setAttribute('aria-label', 'Countdown bearbeiten');
$('cdEditBtn').addEventListener('click', () => cdForm($('cdForm').hidden));
$('cdForm').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cdForm(false); } });
$('cdForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const s = await api.invoke('settings:set', { countdown: { label: $('cdInLabel').value.trim() || 'Countdown', date: $('cdInDate').value } });
  lastCd = {};
  applySettings(s);
  cdForm(false);
});

/* ---------- Einstellungen ---------- */
let lastSettingsJson = '';
function applySettings(s) {
  if (!s) return;
  const json = JSON.stringify(s);
  if (json === lastSettingsJson) return; // gleiche Einstellungen nicht zweimal zeichnen
  lastSettingsJson = json;
  const keepOff = offPending ? settings.lyricsOffset : undefined;
  const keepW = widthPending ? settings.taskbarWidth : undefined;
  settings = { ...s };
  if (keepOff !== undefined) settings.lyricsOffset = keepOff;
  if (keepW !== undefined) settings.taskbarWidth = keepW;

  if (document.activeElement !== $('setName')) $('setName').value = settings.name || '';
  if (document.activeElement !== $('setCity')) $('setCity').value = settings.city || '';
  setSwitch($('voiceSw'), !!settings.voice);
  showExtras(!!settings.extras);
  setSwitch($('introSw'), settings.intro !== false);
  setSwitch($('petSw'), settings.pet !== false);
  segSet('segWall', settings.wallpaper || 'off');
  segSet('segTb', settings.taskbarStyle || 0);
  tbModeSet('tbMode', settings.taskbarMode || 'windows');
  $('tbStyleRow').hidden = settings.taskbarMode === 'own';
  $('tbmHint').textContent = settings.taskbarMode === 'own'
    ? 'Die Windows-Taskleiste wird ausgeblendet und kommt beim Beenden von DashOS sofort zurück.'
    : 'Welche Taskleiste unten am Bildschirm sitzt.';
  if (!dragKey) renderWidgetList();
  segSet('segSearch', settings.searchEngine || 'google');
  setSwitch($('adblockSw'), settings.adblock !== false);
  segSet('segSleep', settings.sleepAfter ?? 10);
  $$('[data-sw]').forEach((b) => setSwitch(b, wert(b)));
  $$('[data-seg]').forEach((g) => segSet(g.id, settings[g.dataset.seg] ?? g.dataset.std));
  $('dlDir').textContent = settings.downloadDir || 'Dein normaler Downloads-Ordner';
  $('dlReset').hidden = !settings.downloadDir;
  freieSeiten();
  segSet('segModel', settings.claudeModel || 'claude-haiku-5-5');
  $('claudeKey').placeholder = settings.claudeKey ? 'Gespeichert' : 'Schlüssel einfügen';
  $('keyRemove').hidden = !settings.claudeKey;
  setSwitch($('roundSw'), settings.roundDash !== false);
  setSwitch($('clipSw'), settings.clipboard !== false);
  $('app').classList.toggle('rounded', settings.roundDash !== false && !winMax);
  setSwitch($('reactSw'), settings.reactive !== false);
  setSwitch($('taskSw'), settings.taskbar !== false);
  const w = settings.taskbarWidth || 250;
  if (document.activeElement !== $('taskWidth')) $('taskWidth').value = w;
  $('taskWidthNum').textContent = w;
  setLyricsOn(!!settings.lyrics);
  showOffset(settings.lyricsOffset);
  applyLayout(settings.musicLayout === 'wide');
  $('floatBtn').classList.toggle('on', !!settings.lyricsWidget);
  $('floatBtn').setAttribute('aria-pressed', settings.lyricsWidget ? 'true' : 'false');
  applyDev();
  ordneZeilen();
  if (clipsCache) showClips(clipsCache);
  if (settings.onboarded === false && !onbShown) openOnboarding();
  tick();
}
// Ohne Desktop-Extras alles ausblenden, was nur mit Dock und Co. Sinn ergibt
const EXTRA_ROWS = ['voiceSw', 'segWall', 'dockDisp', 'tbMode', 'wgList', 'roundSw', 'clipSw', 'reactSw', 'petSw', 'taskSw', 'taskWidth', 'autostart'];
function showExtras(on) {
  setSwitch($('extrasSw'), on);
  document.documentElement.classList.toggle('no-extras', !on);
  EXTRA_ROWS.forEach((id) => { const r = $(id) && $(id).closest('.setting'); if (r) r.classList.add('x-only'); });
  $('tbStyleRow').classList.add('x-only');
}
$('introSw').addEventListener('click', () => set({ intro: settings.intro === false }));
$('extrasSw').addEventListener('click', () => set({ extras: !settings.extras }));
const set = (patch) => api.invoke('settings:set', patch).then(applySettings);
api.on('settings', applySettings);
$('setName').addEventListener('change', (e) => set({ name: e.target.value.trim() }));
$('setCity').addEventListener('change', (e) => set({ city: e.target.value.trim() }));
$('reactSw').addEventListener('click', () => set({ reactive: settings.reactive === false }));
$('petSw').addEventListener('click', () => set({ pet: settings.pet === false }));
$('taskSw').addEventListener('click', () => set({ taskbar: settings.taskbar === false }));
$('voiceSw').addEventListener('click', () => set({ voice: !settings.voice }));
$('openLog').addEventListener('click', () => api.send('log:open'));

// Breite: höchstens alle 250 ms speichern, beim Loslassen sofort
let widthPending = false, widthLast = 0, widthT = null;
function saveWidth() {
  clearTimeout(widthT); widthT = null;
  widthLast = Date.now();
  api.invoke('settings:set', { taskbarWidth: settings.taskbarWidth }).then((s) => { if (!widthT) widthPending = false; applySettings(s); });
}
$('taskWidth').addEventListener('input', (e) => {
  settings.taskbarWidth = +e.target.value;
  $('taskWidthNum').textContent = e.target.value;
  widthPending = true;
  const wait = 250 - (Date.now() - widthLast);
  if (wait <= 0) saveWidth();
  else if (!widthT) widthT = setTimeout(saveWidth, wait);
});
$('taskWidth').addEventListener('change', (e) => { settings.taskbarWidth = +e.target.value; saveWidth(); });

api.on('voice:status', (v) => {
  const el = $('voiceStatus');
  if (!v) return;
  if (v.error === 'no-mic') el.textContent = 'Kein Mikrofon gefunden oder nicht erlaubt';
  else if (v.error) el.textContent = 'Spracherkennung konnte nicht starten – siehe Protokoll';
  else if (v.ready) el.textContent = `Hört zu (offline) · ${v.apps} Programme · „Hey Dock, öffne …“`;
  else if (v.off) el.textContent = '„Hey Dock, öffne Discord“ · „Hey Dock, nächstes Lied“';
});

/* ---------- PC-Status ---------- */
const hist = { cpu: [], ram: [], net: [] };
const fmtB = (b) => {
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; b = b || 0;
  while (b >= 1024 && i < 4) { b /= 1024; i++; }
  return (i ? num1(b) : Math.round(b)) + ' ' + u[i];
};
const fmtRate = (b) => fmtB(b) + '/s';
function spark(id, data, max) {
  const c = $(id);
  if (!c || !c.offsetParent || activePage() !== 'pc' || document.hidden) return;
  const x = c.getContext('2d');
  const w = c.width, h = c.height;
  x.clearRect(0, 0, w, h);
  if (data.length < 2) return;
  const m = max || Math.max(1, ...data);
  const pts = data.map((v, i) => [(i / 59) * w, h - 6 - (v / m) * (h - 14)]);
  const path = () => pts.forEach(([a, b], i) => {
    if (!i) { x.lineTo(a, b); return; }
    const [pa, pb] = pts[i - 1];
    x.bezierCurveTo((pa + a) / 2, pb, (pa + a) / 2, b, a, b);
  });
  x.beginPath(); x.moveTo(pts[0][0], h); path();
  x.lineTo(pts[pts.length - 1][0], h); x.closePath();
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(60,200,240,.42)'); g.addColorStop(1, 'rgba(60,200,240,0)');
  x.fillStyle = g; x.fill();
  x.beginPath(); x.moveTo(pts[0][0], pts[0][1]); path();
  x.strokeStyle = '#3cc8f0'; x.lineWidth = 3; x.lineJoin = 'round'; x.stroke();
}
function redrawSparks() {
  requestAnimationFrame(() => { spark('sparkCpu', hist.cpu, 100); spark('sparkRam', hist.ram, 100); spark('sparkNet', hist.net); });
}
function showSys(x) {
  if (!x) return;
  const push = (k, v) => { hist[k].push(v || 0); if (hist[k].length > 60) hist[k].shift(); };
  push('cpu', x.cpu); push('ram', x.ram); push('net', x.down);
  if (activePage() !== 'pc' || document.hidden) return;
  $('pcCpu').textContent = x.cpu || 0;
  $('pcCpuName').textContent = `${(x.cpuName || '').trim()} · ${x.cores || ''} Kerne`;
  $('pcRam').textContent = x.ram || 0;
  $('pcRamTxt').textContent = `${fmtB(x.ramUsed)} von ${fmtB(x.ramTotal)} belegt`;
  $('pcDown').textContent = fmtRate(x.down);
  $('pcUp').textContent = fmtRate(x.up);
  if (x.disk) {
    const used = 1 - x.disk.free / x.disk.total;
    $('pcDisk').textContent = Math.round(used * 100);
    $('pcDiskBar').style.transform = `scaleX(${used})`;
    $('pcDiskTxt').textContent = `${fmtB(x.disk.free)} frei von ${fmtB(x.disk.total)}`;
  }
  const up = x.uptime || 0;
  $('pcUptime').textContent = `PC läuft seit ${Math.floor(up / 86400) ? Math.floor(up / 86400) + ' T ' : ''}${Math.floor(up / 3600) % 24} Std ${Math.floor(up / 60) % 60} Min`;
  spark('sparkCpu', hist.cpu, 100);
  spark('sparkRam', hist.ram, 100);
  spark('sparkNet', hist.net);
}
let lastSys = null;
api.on('sys', (x) => { lastSys = x; showSys(x); homeSys(x); });
function showNet(n) {
  $('pcNetName').textContent = n && n.online ? (n.type === 'wifi' ? `WLAN · ${n.ssid || ''}` : 'Kabel') : 'Nicht verbunden';
}
api.on('net', showNet);

/* ---------- Zwischenablage ---------- */
const ICO_PIN = '<svg viewBox="0 0 24 24"><path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>';
const ICO_DEL = '<svg viewBox="0 0 24 24"><path d="M6 7h12l-1 13H7zm3-3h6l1 2H8z"/></svg>';
function ago(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min`;
  return new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}
let clipsCache = null;
const clipEls = new Map();
function buildClip(c) {
  const el = document.createElement('div');
  el.className = 'clip';
  el.innerHTML = `<button class="clip-body" type="button"></button><div class="clip-foot"><span class="clip-meta"></span><button class="pin" type="button">${ICO_PIN}</button><button class="del" type="button" title="Löschen" aria-label="Löschen">${ICO_DEL}</button></div><div class="copied" aria-hidden="true">Kopiert ✓</div>`;
  el.querySelector('.clip-body').addEventListener('click', () => {
    api.send('clips:copy', el._id);
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    clearTimeout(el._ft); el._ft = setTimeout(() => el.classList.remove('flash'), 900);
  });
  el.querySelector('.pin').addEventListener('click', () => api.send('clips:pin', el._id));
  el.querySelector('.del').addEventListener('click', () => { el.classList.add('leaving'); api.send('clips:delete', el._id); });
  return el;
}
function fillClip(el, c) {
  const sig = `${c.type}|${c.text || ''}|${c.thumb || ''}|${!!c.pinned}|${c.size || ''}`;
  el._id = c.id;
  el.classList.toggle('pinned', !!c.pinned);
  const pin = el.querySelector('.pin');
  pin.title = c.pinned ? 'Lösen' : 'Anheften';
  pin.setAttribute('aria-label', pin.title);
  pin.setAttribute('aria-pressed', c.pinned ? 'true' : 'false');
  el.querySelector('.clip-meta').textContent = c.type === 'image' ? 'Bild · ' + (c.size || '') : ago(c.time);
  if (el._sig === sig) return;
  el._sig = sig;
  const body = el.querySelector('.clip-body');
  body.innerHTML = '';
  if (c.type === 'image') { const img = document.createElement('img'); img.src = c.thumb; img.alt = 'Kopiertes Bild'; body.appendChild(img); body.setAttribute('aria-label', 'Bild kopieren'); }
  else { const t = document.createElement('div'); t.className = 'clip-text'; t.textContent = c.text; body.appendChild(t); body.setAttribute('aria-label', 'Kopieren: ' + String(c.text || '').slice(0, 80)); }
}
function showClips(list) {
  { const c = (list || [])[0]; $('hClip').textContent = !c ? 'Noch nichts kopiert' : c.type === 'text' ? c.text : 'Ein Bild'; }
  clipsCache = list || [];
  const box = $('clips');
  const empty = box.querySelector('.clips-empty');
  const off = settings.clipboard === false;
  if (!clipsCache.length) {
    clipEls.forEach((el) => el.remove()); clipEls.clear();
    const txt = off ? 'Der Verlauf ist ausgeschaltet. Schalte ihn in den Einstellungen ein, dann landet hier alles, was du kopierst.' : 'Noch nichts kopiert. Alles, was du kopierst, landet hier.';
    if (!empty) box.innerHTML = `<div class="clips-empty">${txt}</div>`;
    else empty.textContent = txt;
    $('clipsClear').hidden = true;
    return;
  }
  $('clipsClear').hidden = false;
  if (empty) empty.remove();
  const seen = new Set();
  let n = 0;
  clipsCache.forEach((c, i) => {
    seen.add(c.id);
    let el = clipEls.get(c.id);
    const fresh = !el;
    if (fresh) { el = buildClip(c); clipEls.set(c.id, el); el.style.animationDelay = Math.min(n++, 12) * 30 + 'ms'; }
    fillClip(el, c);
    if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
  });
  clipEls.forEach((el, id) => { if (!seen.has(id)) { el.remove(); clipEls.delete(id); } });
}
api.on('clips', showClips);
$('clipsClear').addEventListener('click', () => api.send('clips:clear'));

/* ---------- Desktop-Einstellungen ---------- */
function segSet(id, val) {
  $$(`#${id} button`).forEach((b) => {
    const on = String(b.dataset.v) === String(val);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function tbModeSet(id, val) {
  $$(`#${id} button`).forEach((b) => { const on = b.dataset.v === val; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
}
$$('#tbMode button').forEach((b) => b.addEventListener('click', () => set({ taskbarMode: b.dataset.v })));
$$('#segWall button').forEach((b) => b.addEventListener('click', () => set({ wallpaper: b.dataset.v })));
$$('#segTb button').forEach((b) => b.addEventListener('click', () => set({ taskbarStyle: +b.dataset.v })));
/* ---------- Browser & KI ---------- */
// Einfache Schalter und Auswahlen stehen direkt im HTML: data-sw / data-seg = Name der Einstellung
const wert = (b) => (settings[b.dataset.sw] === undefined ? b.dataset.std === '1' : !!settings[b.dataset.sw]);
$$('[data-sw]').forEach((b) => b.addEventListener('click', () => set({ [b.dataset.sw]: !wert(b) })));
$$('[data-seg] button').forEach((b) => b.addEventListener('click', () => { const v = b.dataset.v; set({ [b.parentNode.dataset.seg]: isNaN(v) ? v : +v }); }));
$('dlPick').addEventListener('click', () => api.invoke('settings:pickDownloads').then((s) => s && applySettings(s)));
$('dlReset').addEventListener('click', () => set({ downloadDir: '' }));
$('permReset').addEventListener('click', () => api.send('browser:resetPerms'));
$('newsGo').addEventListener('click', () => api.send('dash:tool', 'news'));
function freieSeiten() {
  const l = settings.adblockOff || [], box = $('freiListe');
  box.closest('.setting').classList.toggle('leer', !l.length);
  box.replaceChildren(...l.map((h) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = h + '  ×'; b.setAttribute('aria-label', h + ' wieder blocken'); b.addEventListener('click', () => set({ adblockOff: l.filter((x) => x !== h) })); return b; }));
  ordneZeilen();
}
/* Bereiche und Suche */
let setCat = 'allgemein';
function ordneZeilen() {
  const q = $('setFind').value.trim().toLowerCase(), woerter = q.split(/\s+/).filter(Boolean);
  $('setMain').parentNode.classList.toggle('suche', !!q);
  let treffer = 0;
  $$('#setMain .s-cat').forEach((c) => {
    const name = c.querySelector('h2').textContent.toLowerCase();
    let n = 0;
    c.querySelectorAll('.setting').forEach((z) => {
      const passt = woerter.every((w) => (name + ' ' + z.textContent + ' ' + [...z.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')).join(' ')).toLowerCase().includes(w));
      z.classList.toggle('weg', !passt || z.classList.contains('leer'));
      const da = !z.hidden && !z.classList.contains('weg') && !(z.classList.contains('x-only') && !settings.extras);
      z.classList.toggle('erste', da && !n);
      if (da) n++;
    });
    const an = q ? n > 0 : c.dataset.cat === setCat;
    c.classList.toggle('on', an);
    if (an) treffer++;
  });
  $('setNone').hidden = treffer > 0;
  $$('#setNav button').forEach((b, i) => { const on = b.dataset.cat === setCat; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on) document.querySelector('.s-pill').style.transform = `translateY(${i * 46}px)`; });
}
function zeigeBereich(k) {
  if (k === setCat && !$('setFind').value) return;
  setCat = k; $('setFind').value = ''; ordneZeilen();
  document.querySelector('.page[data-page="settings"]').scrollTop = 0;
  if (!reduceMotion.matches) $$('.s-cat.on').forEach((c) => c.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)' }));
}
$$('#setNav button').forEach((b) => b.addEventListener('click', () => zeigeBereich(b.dataset.cat)));
$('setNav').addEventListener('keydown', (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const l = $$('#setNav button'), n = l[([...l].indexOf(document.activeElement) + d + l.length) % l.length]; zeigeBereich(n.dataset.cat); n.focus(); });
$('setFind').addEventListener('input', ordneZeilen);
$('defaultBrowser').addEventListener('click', () => api.send('browser:default'));
$$('#segSearch button').forEach((b) => b.addEventListener('click', () => set({ searchEngine: b.dataset.v })));
$$('#segSleep button').forEach((b) => b.addEventListener('click', () => set({ sleepAfter: +b.dataset.v })));
$$('#segModel button').forEach((b) => b.addEventListener('click', () => set({ claudeModel: b.dataset.v })));
$('adblockSw').addEventListener('click', () => set({ adblock: settings.adblock === false }));
$('clearData').addEventListener('click', () => api.send('browser:clear'));
function keyMsg(text, ok) {
  const m = $('keyMsg');
  m.className = 'key-msg' + (ok === false ? ' bad' : '');
  m.textContent = text;
  if (ok) m.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>');
}
async function saveKey() {
  const value = $('claudeKey').value.trim();
  if (!value || value === '•gespeichert') return;
  $('claudeKey').value = '';
  await set({ claudeKey: value });
  keyMsg('Gespeichert', true);
}
$('keySave').addEventListener('click', saveKey);
$('claudeKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveKey(); });
$('claudeKey').addEventListener('input', () => keyMsg(''));
$('keyRemove').addEventListener('click', () => { $('claudeKey').value = ''; keyMsg(''); set({ claudeKey: '' }); });
$('keyTest').addEventListener('click', async () => {
  await saveKey(); // frisch eingetippten Schlüssel zuerst speichern, sonst würde der alte getestet
  $('keyTest').disabled = true;
  keyMsg('Wird getestet …');
  let r = null;
  try { r = await api.invoke('ai:test'); } catch (e) { /* unten gemeldet */ }
  $('keyTest').disabled = false;
  keyMsg((r && r.msg) || 'Test nicht möglich', !!(r && r.ok));
});

const WG_NAMES = { weather: 'Wetter', music: 'Musik', cpu: 'CPU', ram: 'RAM', net: 'Internet', disk: 'Festplatte', countdown: 'Countdown' };
const WG_ALL = Object.keys(WG_NAMES);
let dragKey = null;
const wgOrder = () => [...(settings.tbOrder || []), ...WG_ALL].filter((k, i, a) => WG_NAMES[k] && a.indexOf(k) === i);
function clearDropMarks() { $$('#wgList .before, #wgList .after').forEach((x) => x.classList.remove('before', 'after')); }
function dropAt(targetKey, after) {
  const next = wgOrder().filter((x) => x !== dragKey);
  if (targetKey == null) next.push(dragKey);
  else next.splice(next.indexOf(targetKey) + (after ? 1 : 0), 0, dragKey);
  set({ tbOrder: next });
}
function renderWidgetList() {
  const box = $('wgList');
  const on = settings.tbWidgets || {};
  box.innerHTML = '';
  wgOrder().forEach((k) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'wg-item' + (on[k] ? ' on' : '');
    el.draggable = true;
    el.dataset.k = k;
    el.setAttribute('aria-pressed', on[k] ? 'true' : 'false');
    el.innerHTML = `<i class="grip" aria-hidden="true"></i>${WG_NAMES[k]}`;
    el.addEventListener('click', () => {
      const wg = { ...(settings.tbWidgets || {}) };
      wg[k] = !wg[k];
      set({ tbWidgets: wg });
    });
    // Tastatur: Alt + Pfeil verschiebt
    el.addEventListener('keydown', (e) => {
      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      const o = wgOrder(); const i = o.indexOf(k); const j = i + (e.key === 'ArrowRight' ? 1 : -1);
      if (j < 0 || j >= o.length) return;
      [o[i], o[j]] = [o[j], o[i]];
      set({ tbOrder: o }).then(() => { const b = box.querySelector(`[data-k="${k}"]`); if (b) b.focus(); });
    });
    el.addEventListener('dragstart', (e) => { dragKey = k; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k); });
    el.addEventListener('dragend', () => { dragKey = null; clearDropMarks(); renderWidgetList(); });
    el.addEventListener('dragover', (e) => {
      if (!dragKey || dragKey === k) return;
      e.preventDefault(); e.stopPropagation();
      const r = el.getBoundingClientRect();
      const after = e.clientX > r.left + r.width / 2;
      clearDropMarks();
      el.classList.add(after ? 'after' : 'before');
    });
    el.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!dragKey || dragKey === k) return;
      const r = el.getBoundingClientRect();
      dropAt(k, e.clientX > r.left + r.width / 2);
    });
    box.appendChild(el);
  });
}
// freie Fläche der Liste = ans Ende
$('wgList').addEventListener('dragover', (e) => { if (dragKey) { e.preventDefault(); clearDropMarks(); const l = $('wgList').lastElementChild; if (l && l.dataset.k !== dragKey) l.classList.add('after'); } });
$('wgList').addEventListener('drop', (e) => { e.preventDefault(); if (dragKey) dropAt(null); });
$('wgList').title = 'Klicken schaltet um · Ziehen oder Alt + Pfeil ändert die Reihenfolge';

$('roundSw').addEventListener('click', () => set({ roundDash: settings.roundDash === false }));
$('clipSw').addEventListener('click', () => set({ clipboard: settings.clipboard === false }));
$('dockDisp').addEventListener('change', (e) => set({ dockDisplay: e.target.value }));
async function loadDisplays() {
  let list = await api.invoke('displays:list');
  if (!Array.isArray(list)) list = [{ id: '1', name: 'Bildschirm 1 (Haupt)', size: '1920 × 1080' }, { id: '2', name: 'Bildschirm 2', size: '2560 × 1440' }];
  const sel = $('dockDisp');
  sel.innerHTML = list.map((d) => `<option value="${esc(d.id)}">${esc(d.name)} · ${esc(d.size)}</option>`).join('');
  const cur = list.find((d) => d.id === String(settings.dockDisplay)) || list.find((d) => d.name.includes('Haupt')) || list[0];
  if (cur) sel.value = cur.id;
}
let winMax = false;
api.on('win:max', (m) => { winMax = !!m; $('app').classList.toggle('rounded', settings.roundDash !== false && !m); });

/* ---------- Updates ---------- */
const UPDATE_TEXT = {
  idle: 'Noch nicht geprüft', dev: 'Entwicklungsmodus', checking: 'Suche nach Updates …', fest: 'Du bleibst auf dieser Version',
  downloading: 'Update wird geladen …', latest: 'Du hast die neueste Version',
  ready: 'Update ist bereit – klick oben auf „Neu starten“', error: 'Update-Server gerade nicht erreichbar'
};
let readyVersion = null;
function showUpdate(u) {
  if (!u) return;
  if (u.status === 'ready') readyVersion = u.version || readyVersion || '';
  let t = UPDATE_TEXT[u.status] || '';
  if (u.status === 'downloading') t = `Update v${u.version || ''} wird geladen · ${u.percent || 0} %`;
  if (readyVersion !== null) t = `${UPDATE_TEXT.ready} (v${readyVersion})`;
  $('updateStatus').textContent = t;
  $('dvUpd').textContent = t;
  $('updatePill').hidden = readyVersion === null;
  $('updateText').textContent = `Update v${readyVersion || ''} – Neu starten`;
}
api.on('update:state', showUpdate);
$('updatePill').addEventListener('click', () => api.send('update:install'));
$('checkUpdate').addEventListener('click', () => api.send('update:check'));
$('quit').addEventListener('click', () => api.send('app:quit'));
$('autostart').addEventListener('click', async () => {
  const on = await api.invoke('app:autostart', !$('autostart').classList.contains('on'));
  setSwitch($('autostart'), !!on);
});

/* ---------- Toast mit Rückgängig ---------- */
let toastT = null, toastUndo = null;
function toast(text, undo) {
  const t = $('toast');
  $('toastTxt').textContent = text;
  toastUndo = undo || null;
  $('toastUndo').hidden = !undo;
  t.hidden = false;
  t.classList.remove('out');
  clearTimeout(toastT);
  toastT = setTimeout(hideToast, 5000);
}
function hideToast() {
  const t = $('toast');
  clearTimeout(toastT);
  toastUndo = null;
  t.classList.add('out');
  setTimeout(() => { if (t.classList.contains('out')) t.hidden = true; }, 320);
}
$('toastUndo').addEventListener('click', () => { const u = toastUndo; hideToast(); if (u) u(); });

/* ---------- Notizen & Aufgaben ---------- */
let notes = [];
let quickKind = 'note';
let notesSaveT = null;
const noteEls = new Map();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function saveNotes(now) {
  clearTimeout(notesSaveT);
  const doSave = () => api.send('notes:save', notes.map(({ id, kind, text, done, time, pinned }) => ({ id, kind, text, done: !!done, time, pinned: !!pinned })));
  if (now) doSave(); else notesSaveT = setTimeout(doSave, 500);
}
function setQuickKind(k) {
  quickKind = k;
  $$('#quickKind button').forEach((b) => { const on = b.dataset.v === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
  $('quickIn').placeholder = k === 'todo' ? 'Neue Aufgabe …' : 'Notiz oder Aufgabe …';
}
$$('#quickKind button').forEach((b) => b.addEventListener('click', () => { setQuickKind(b.dataset.v); $('quickIn').focus(); }));
$('quickForm').addEventListener('submit', (e) => {
  e.preventDefault();
  let text = $('quickIn').value.trim();
  if (!text) return;
  let kind = quickKind;
  const m = text.match(/^(?:-\s*)?\[\s?\]\s*/);
  if (m) { kind = 'todo'; text = text.slice(m[0].length).trim(); if (!text) return; }
  notes.unshift({ id: uid(), kind, text, done: false, time: Date.now(), pinned: false, fresh: true });
  $('quickIn').value = '';
  renderNotes();
  saveNotes(true);
});
$('noteSearch').addEventListener('input', () => renderNotes());
$('noteSearch').addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.value) { e.target.value = ''; renderNotes(); } });

const ICO_CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
function editText(el, n) {
  el.addEventListener('input', () => { n.text = el.innerText.replace(/\n$/, ''); n.time = Date.now(); saveNotes(); });
  el.addEventListener('keydown', (e) => {
    if (n.kind === 'todo' && e.key === 'Enter') { e.preventDefault(); el.blur(); }
    if (e.key === 'Escape') el.blur();
  });
  el.addEventListener('blur', () => { if (!n.text.trim()) removeNote(n.id); else saveNotes(true); });
}
function buildNote(n) {
  const el = document.createElement('div');
  el.dataset.id = n.id;
  if (n.kind === 'todo') {
    el.className = 'todo';
    el.innerHTML = `<button class="check" type="button" role="checkbox" aria-label="Erledigt">${ICO_CHECK}</button><div class="t-text" contenteditable="plaintext-only" spellcheck="false" aria-label="Aufgabe"></div><button class="n-del" type="button" aria-label="Löschen" title="Löschen">${ICO_DEL}</button>`;
    el.querySelector('.check').addEventListener('click', () => {
      n.done = !n.done; n.time = Date.now();
      el.classList.toggle('is-done', n.done);
      saveNotes(true);
      setTimeout(renderNotes, reduceMotion.matches ? 0 : 380); // erst Haken zeigen, dann weiterfließen
    });
  } else {
    el.className = 'note card';
    el.innerHTML = `<div class="n-text" contenteditable="plaintext-only" spellcheck="false" aria-label="Notiz" aria-multiline="true"></div><div class="n-foot"><span class="n-time"></span><button class="pin" type="button">${ICO_PIN}</button><button class="n-del" type="button" aria-label="Löschen" title="Löschen">${ICO_DEL}</button></div>`;
    el.querySelector('.pin').addEventListener('click', () => { n.pinned = !n.pinned; saveNotes(true); renderNotes(); });
  }
  el.querySelector('.n-del').addEventListener('click', () => removeNote(n.id));
  const txt = el.querySelector('.t-text, .n-text');
  txt.textContent = n.text;
  editText(txt, n);
  return el;
}
function removeNote(id) {
  const i = notes.findIndex((x) => x.id === id);
  if (i < 0) return;
  const [n] = notes.splice(i, 1);
  const el = noteEls.get(id);
  saveNotes(true);
  const finish = () => renderNotes();
  if (el && !reduceMotion.matches) { el.classList.add('leaving'); setTimeout(finish, 260); } else finish();
  if (!n.text.trim()) return;
  toast(n.kind === 'todo' ? 'Aufgabe gelöscht' : 'Notiz gelöscht', () => {
    n.fresh = true;
    notes.splice(Math.min(i, notes.length), 0, n);
    renderNotes(); saveNotes(true);
  });
}
function renderNotes() {
  const q = $('noteSearch').value.trim().toLowerCase();
  const match = (n) => !q || n.text.toLowerCase().includes(q);
  const open = notes.filter((n) => n.kind === 'todo' && !n.done && match(n));
  const done = notes.filter((n) => n.kind === 'todo' && n.done && match(n)).sort((a, b) => b.time - a.time);
  const cards = notes.filter((n) => n.kind !== 'todo' && match(n)).sort((a, b) => (b.pinned - a.pinned));

  // FLIP: Positionen vorher merken
  const before = new Map();
  if (!reduceMotion.matches) noteEls.forEach((el, id) => { if (el.isConnected) before.set(id, el.getBoundingClientRect()); });

  const place = (box, list) => {
    list.forEach((n, i) => {
      let el = noteEls.get(n.id);
      if (!el) { el = buildNote(n); noteEls.set(n.id, el); }
      el.classList.toggle('is-done', !!n.done);
      el.classList.toggle('pinned', !!n.pinned);
      if (n.fresh) { el.classList.add('enter'); delete n.fresh; el.addEventListener('animationend', () => el.classList.remove('enter'), { once: true }); }
      const pin = el.querySelector('.pin');
      if (pin) { pin.title = n.pinned ? 'Lösen' : 'Anheften'; pin.setAttribute('aria-label', pin.title); pin.setAttribute('aria-pressed', n.pinned ? 'true' : 'false'); }
      const chk = el.querySelector('.check');
      if (chk) chk.setAttribute('aria-checked', n.done ? 'true' : 'false');
      const tm = el.querySelector('.n-time');
      if (tm) tm.textContent = n.pinned ? 'Angeheftet' : ago(n.time);
      if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
    });
    while (box.children.length > list.length) {
      const extra = [...box.children].find((c) => !list.some((n) => n.id === c.dataset.id));
      if (!extra) break;
      extra.remove();
    }
  };
  place($('todoList'), open);
  place($('doneList'), done);
  place($('noteList'), cards);
  noteEls.forEach((el, id) => { if (!notes.some((n) => n.id === id)) { el.remove(); noteEls.delete(id); } });

  homeNotes();
  $('todoGroup').hidden = !open.length;
  $('doneGroup').hidden = !done.length;
  $('noteGroup').hidden = !cards.length;
  $('todoCount').textContent = open.length || '';
  $('doneCount').textContent = done.length || '';
  $('noteCount').textContent = cards.length || '';
  const none = !open.length && !done.length && !cards.length;
  $('notesEmpty').hidden = !none;
  $('notesEmpty').textContent = q ? `Nichts gefunden für „${$('noteSearch').value.trim()}“.` : 'Noch leer. Schreib oben eine Notiz – oder eine Aufgabe mit [] am Anfang.';

  // FLIP: weich an die neue Stelle gleiten
  before.forEach((r, id) => {
    const el = noteEls.get(id);
    if (!el || !el.isConnected) return;
    const n = el.getBoundingClientRect();
    const dx = r.left - n.left, dy = r.top - n.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  });
}
async function loadNotes() {
  const list = await api.invoke('notes:get');
  notes = Array.isArray(list) ? list.filter((n) => n && n.id).map((n) => ({ ...n, text: String(n.text || '') })) : [];
  renderNotes();
}

/* ---------- Entwicklermodus ---------- */
let devTimer = null;
function applyDev() {
  const on = !!settings.dev;
  $('navDev').hidden = !on;
  $('devForm').hidden = on;
  $('devOn').hidden = !on;
  $('devSub').textContent = on ? 'Ist entsperrt. Die Karte „Entwickler“ ist auf der Startseite.' : 'Werkzeuge zum Testen und Fehlersuchen. Nur mit Passwort.';
  setSwitch($('devStartSw'), !!settings.devStart);
  if (!on && activePage() === 'dev') goTo('settings');
  devPoll();
}
$('devForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = $('devPw');
  const pw = f.value;
  if (!pw) { f.focus(); return; }
  $('devBtn').disabled = true;
  let res = null;
  try { res = await api.invoke('dev:unlock', pw); } catch (_) { res = null; }
  $('devBtn').disabled = false;
  f.value = ''; // nie behalten
  if (res && res.ok) {
    $('devErr').textContent = '';
    $('devRow').classList.remove('bad');
    const s = await api.invoke('app:info');
    if (s && s.settings) applySettings(s.settings);
    if (!settings.dev) applySettings({ ...settings, dev: true });
    toast('Entwicklermodus ist aktiv');
  } else {
    $('devErr').textContent = 'Falsches Passwort';
    const row = $('devRow');
    row.classList.remove('shake', 'bad'); void row.offsetWidth; row.classList.add('shake', 'bad');
    f.focus();
  }
});
$('devRow').addEventListener('animationend', (e) => { if (e.animationName === 'shake') $('devRow').classList.remove('shake'); });
$('devPw').addEventListener('input', () => { $('devErr').textContent = ''; $('devRow').classList.remove('bad'); });
$('devGo').addEventListener('click', () => goTo('dev'));
$('dvTools').addEventListener('click', () => api.send('dev:devtools', $('dvTarget').value));
$('dvReload').addEventListener('click', () => api.send('dev:reload'));
$('dvHelpersBtn').addEventListener('click', () => { api.send('dev:restartHelpers'); toast('Hilfsprogramme werden neu gestartet'); setTimeout(devRefresh, 1200); });
$('dvFolder').addEventListener('click', () => api.send('dev:folder'));
$('dvLog').addEventListener('click', () => api.send('log:open'));
$('dvUpdate').addEventListener('click', () => api.send('update:check'));
async function vorab(an) {
  const o = await Promise.resolve(api.invoke('dev:vorab', an)).catch(() => null); if (!o) return;
  $('dvVorab').classList.toggle('on', o.an); $('dvVorab').setAttribute('aria-checked', String(o.an)); $('dvVorab').disabled = !o.geht;
  $('dvVorabT').textContent = !o.geht ? 'Geht nur mit dem installierten DashOS, nicht mit der Fassung ohne Installation.' : o.an ? `An. Du hast v${o.version}, neue Testversionen laden sich von selbst.` : 'Lädt neue Testversionen direkt hier. Sie können Fehler haben.';
}
const VNAME = { '1.1.0-beta.2': 'altes Design' };
async function versionen() {
  const o = await Promise.resolve(api.invoke('dev:versionen')).catch(() => null), k = $('dvVer'); if (!o) { $('dvVerT').textContent = 'Die Liste lässt sich gerade nicht laden.'; return; }
  const knopf = (t, v, an) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = t; b.disabled = an; b.addEventListener('click', async () => { $('dvVerT').textContent = 'Wird geladen, DashOS startet danach neu …'; if (!(await api.invoke('dev:version', v))) $('dvVerT').textContent = 'Das hat nicht geklappt. Versuch es gleich nochmal.'; }); return b; };
  $('dvVerT').textContent = o.fest ? `Du bleibst auf v${o.ist}, bis du „Neueste“ nimmst.` : `Du hast v${o.ist}. Wählst du eine andere, bleibt DashOS dort.`;
  k.replaceChildren(knopf('Neueste', 'neueste', false), ...o.l.slice(0, 5).map((v) => knopf(`v${v}${VNAME[v] ? ', ' + VNAME[v] : ''}`, v, v === o.ist)));
}
$('dvVorab').addEventListener('click', () => vorab($('dvVorab').getAttribute('aria-checked') !== 'true'));
new MutationObserver(() => { if (document.querySelector('.page[data-page=dev]').classList.contains('active')) { vorab(); versionen(); } }).observe(document.querySelector('.page[data-page=dev]'), { attributes: true, attributeFilter: ['class'] });
$('devStartSw').addEventListener('click', () => set({ devStart: !settings.devStart }));
async function devLogout() {
  const s = await api.invoke('dev:lock');
  goTo('settings');
  applySettings(s && typeof s === 'object' ? s : { ...settings, dev: false });
  if (settings.dev) applySettings({ ...settings, dev: false });
  $('devPw').value = '';
  toast('Vom Entwicklermodus abgemeldet');
}
['dvLock', 'dvOut', 'devOut'].forEach((id) => $(id).addEventListener('click', devLogout));
/* Reiter: nur der sichtbare fragt Daten ab */
let devTab = 'over', devRunning = '';
const DEV_POLL = { over: 2000, perf: 1500, log: 2000, events: 1000, browser: 2000 };
const devLoad = { over: () => devRefresh(), perf: () => perfRefresh(), log: () => logRefresh(), events: () => eventsRefresh(), browser: () => browserRefresh(), raw: () => { if (!rawDirty) rawLoad(); } };
function devPoll() {
  const want = !!settings.dev && activePage() === 'dev' && !document.hidden && $('onb').hidden ? devTab : '';
  if (want === devRunning) return;
  clearInterval(devTimer);
  devTimer = null;
  devRunning = want;
  if (!want) return;
  if (devLoad[want]) devLoad[want]();
  if (DEV_POLL[want]) devTimer = setInterval(devLoad[want], DEV_POLL[want]);
  $('devLive').hidden = !DEV_POLL[want];
}
async function devGet(ch, ...args) {
  let r = null;
  try { r = await api.invoke(ch, ...args); } catch (_) { r = null; }
  $('devLive').classList.toggle('off', r === null || r === undefined);
  return r;
}
function devThumb() {
  const b = $('dvt-' + devTab);
  if (!b || !b.offsetWidth) return;
  const t = $('dvThumb');
  t.style.width = b.offsetWidth + 'px';
  t.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
}
function devShow(tab) {
  devTab = tab;
  $$('#dvTabs button').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1;
  });
  $$('.dv-pane').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
  devThumb();
  devPoll();
  if (tab === 'perf') drawMetrics();
  if (tab === 'log' && logStick) $('dvTerm').scrollTop = $('dvTerm').scrollHeight;
}
$$('#dvTabs button').forEach((b) => b.addEventListener('click', () => devShow(b.dataset.tab)));
$('dvTabs').addEventListener('keydown', (e) => {
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const all = [...$$('#dvTabs button')];
  const next = all[(all.findIndex((b) => b.dataset.tab === devTab) + step + all.length) % all.length];
  devShow(next.dataset.tab);
  next.focus();
});
new ResizeObserver(devThumb).observe($('dvTabs'));

/* Leistung */
const perfHist = { ram: [], cpu: [], sys: [] };
function devSpark(id, data, max) {
  const c = $(id), w = c.clientWidth, h = c.clientHeight;
  if (!w) return;
  const r = devicePixelRatio || 1;
  if (c.width !== Math.round(w * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const g = c.getContext('2d');
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  if (data.length < 2) return;
  const step = w / 59, x0 = w - step * (data.length - 1);
  const y = (v) => h - 3 - Math.min(1, v / max) * (h - 6);
  g.beginPath();
  data.forEach((v, i) => (i ? g.lineTo(x0 + i * step, y(v)) : g.moveTo(x0, y(v))));
  g.strokeStyle = '#3cc8f0'; g.lineWidth = 1.6; g.lineJoin = 'round'; g.stroke();
  g.lineTo(w, h); g.lineTo(x0, h); g.closePath();
  g.fillStyle = 'rgba(60,200,240,.16)'; g.fill();
}
function drawMetrics() {
  devSpark('dvSparkRam', perfHist.ram, Math.max(100, ...perfHist.ram) * 1.2);
  devSpark('dvSparkCpu', perfHist.cpu, Math.max(10, ...perfHist.cpu) * 1.2);
  devSpark('dvSparkSys', perfHist.sys, 100);
}
async function perfRefresh() {
  const m = await devGet('dev:metrics');
  if (!m) return;
  const push = (k, v) => { perfHist[k].push(+v || 0); if (perfHist[k].length > 60) perfHist[k].shift(); };
  push('ram', m.totalMB); push('cpu', m.totalCPU); push('sys', m.sysCPU);
  $('dvRam').textContent = Math.round(m.totalMB || 0);
  $('dvCpu').textContent = num1(m.totalCPU || 0);
  $('dvSys').textContent = Math.round(m.sysCPU || 0);
  drawMetrics();
  const list = [...(m.list || [])].sort((a, b) => b.memMB - a.memMB);
  const top = list.length ? list[0].memMB || 1 : 1;
  $('dvProcs').innerHTML = list.map((p) => `<div class="dv-proc"><span title="${esc(p.name)}"><b>${esc(p.name)}</b><small>${esc(p.type)} · ${esc(p.pid)}</small></span><span>${num1(p.cpu || 0)} %</span><span>${Math.round(p.memMB || 0)} MB</span><span class="dv-bar"><i style="transform:scaleX(${Math.min(1, (p.memMB || 0) / top)})"></i></span></div>`).join('');
}

/* Protokoll */
let logText = '', logShown = null, logStick = true;
const logLines = () => {
  const f = $('dvLogFilter').value.toLowerCase();
  return logText.replace(/\n+$/, '').split('\n').filter((l) => l && (!f || l.toLowerCase().includes(f)));
};
function logRender() {
  const lines = logLines();
  const key = lines.join('\n');
  if (key === logShown) return;
  logShown = key;
  const t = $('dvTerm');
  t.innerHTML = lines.map((l) => (/fehler|error/i.test(l) ? `<span class="err">${esc(l)}</span>` : esc(l))).join('\n') ||
    `<span class="none">${logText.trim() ? 'Keine Zeile passt zum Filter.' : 'Das Protokoll ist leer.'}</span>`;
  if (logStick) t.scrollTop = t.scrollHeight;
}
async function logRefresh() {
  const s = await devGet('dev:log', 400);
  if (typeof s !== 'string') return;
  logText = s;
  logRender();
}
$('dvTerm').addEventListener('scroll', () => {
  const t = $('dvTerm');
  if (t.clientHeight) logStick = t.scrollHeight - t.scrollTop - t.clientHeight < 24;
}, { passive: true });
$('dvLogFilter').addEventListener('input', () => { logStick = true; logRender(); });
$('dvLogCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(logLines().join('\n')); toast('Protokoll kopiert'); } catch (_) { toast('Kopieren hat nicht geklappt'); }
});
$('dvLogClear').addEventListener('click', async () => {
  await devGet('dev:logClear');
  logStick = true;
  logRefresh();
});
$('dvLogOpen').addEventListener('click', () => api.send('log:open'));

/* Ereignisse */
let eventsShown = '';
const kb = (n) => num1((n || 0) / 1024) + ' KB';
const stamp = (t) => { const d = new Date(t); return d.toLocaleTimeString('de-DE') + '.' + String(d.getMilliseconds()).padStart(3, '0'); };
async function eventsRefresh() {
  const list = await devGet('dev:events');
  if (!Array.isArray(list)) return;
  const sorted = [...list].sort((a, b) => b.t - a.t);
  const key = sorted.length ? `${sorted.length}:${sorted[0].t}:${sorted[0].ch}` : '0';
  if (key === eventsShown) return;
  eventsShown = key;
  const count = {};
  sorted.forEach((e) => { count[e.ch] = (count[e.ch] || 0) + 1; });
  $('dvChips').innerHTML = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([ch, n]) => `<span class="dv-chip">${esc(ch)}<b>${n}</b></span>`).join('');
  $('dvEvents').innerHTML = sorted.map((e) => `<div class="dv-ev"><span>${stamp(e.t)}</span><span>${esc(e.ch)}</span><span>${kb(e.size)}</span></div>`).join('') || '<span class="pc-sub">Noch keine Ereignisse</span>';
}

/* Einstellungen (roh) */
let rawDirty = false;
function rawValidate() {
  let err = '';
  try {
    const o = JSON.parse($('dvRaw').value);
    if (!o || typeof o !== 'object' || Array.isArray(o)) err = 'Muss ein Objekt { … } sein';
  } catch (_) { err = 'Kein gültiges JSON'; }
  $('dvValid').classList.toggle('bad', !!err);
  $('dvValid').lastElementChild.textContent = err || 'Gültiges JSON';
}
function rawMsg(text, bad) {
  const m = $('dvRawMsg');
  m.textContent = text;
  m.classList.toggle('err', !!bad);
}
async function rawLoad() {
  const s = await devGet('dev:settingsRaw');
  if (typeof s !== 'string') return;
  $('dvRaw').value = s;
  rawDirty = false;
  rawValidate();
}
$('dvRaw').addEventListener('input', () => { rawDirty = true; rawMsg(''); rawValidate(); });
$('dvRawLoad').addEventListener('click', () => { rawMsg(''); rawLoad(); });
$('dvRawSave').addEventListener('click', async () => {
  const r = (await devGet('dev:settingsSave', $('dvRaw').value)) || { ok: false, msg: 'Speichern hat nicht geklappt' };
  rawMsg(r.msg || (r.ok ? 'Gespeichert' : 'Fehler'), !r.ok);
  if (!r.ok) return;
  await rawLoad();
  const info = await devGet('app:info');
  if (info && info.settings) applySettings(info.settings);
});

/* Abspielen + Simulieren */
$('dvPlayOnb').addEventListener('click', () => openOnboarding());
$('dvPlayIntro').addEventListener('click', () => api.send('dev:play', 'intro'));
$('dvPlayIntroShort').addEventListener('click', () => api.send('dev:play', 'introShort'));
$('dvPlaySplash').addEventListener('click', () => api.send('dev:play', 'splash'));
$('dvPlayUpdate').addEventListener('click', () => api.send('dev:play', 'update'));
$('dvResetOnb').addEventListener('click', () => {
  onbShown = true; // erst beim nächsten Start, nicht sofort
  api.send('dev:resetOnboarding');
  toast('Die Einrichtung kommt beim nächsten Start');
});
$$('[data-sim]').forEach((b) => b.addEventListener('click', () => api.send('dev:simulate', b.dataset.sim)));

/* Browser */
async function browserRefresh() {
  const s = await devGet('dev:browser');
  [['dvbTabs', 'tabs'], ['dvbAwake', 'awake'], ['dvbSleep', 'sleeping'], ['dvbBlocked', 'blocked']]
    .forEach(([id, k]) => { $(id).textContent = s && s[k] != null ? Number(s[k]).toLocaleString('de-DE') : '–'; });
}
const BROWSER_DONE = { sleepall: 'Alle Tabs schlafen', clearCache: 'Cache wird geleert', reloadAdblock: 'Listen werden beim nächsten Start neu geladen' };
$$('[data-browser]').forEach((b) => b.addEventListener('click', () => {
  api.send('dev:browserAction', b.dataset.browser);
  toast(BROWSER_DONE[b.dataset.browser]);
  setTimeout(browserRefresh, 500);
}));

/* Werkzeuge: Absturz-Test mit Rückfrage, Diagnose */
let crashArm = null;
function crashReset() {
  clearTimeout(crashArm);
  crashArm = null;
  $('dvCrash').classList.remove('armed');
  $('dvCrash').textContent = 'Abstürzen lassen';
}
$('dvCrash').addEventListener('click', () => {
  if (!crashArm) {
    $('dvCrash').classList.add('armed');
    $('dvCrash').textContent = 'Wirklich?';
    crashArm = setTimeout(crashReset, 3000);
    return;
  }
  crashReset();
  api.send('dev:crash', $('dvCrashTarget').value);
  toast('Absturz ausgelöst');
});
$('dvCrashTarget').addEventListener('change', crashReset);
$('dvDiag').addEventListener('click', async () => {
  $('dvDiag').disabled = true;
  const file = await devGet('dev:diag');
  $('dvDiag').disabled = false;
  $('dvDiagSub').textContent = file ? `Auf dem Desktop gespeichert: ${file}` : 'Export hat nicht geklappt.';
});
devShow(devTab);

const dur = (s) => {
  s = Math.floor(s || 0);
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  return d ? `${d} T ${h} Std` : h ? `${h} Std ${m} Min` : m ? `${m} Min ${s % 60} s` : `${s} s`;
};
const sinceTxt = (t) => !t ? 'noch nie' : ((Date.now() - t) / 1000 < 5 ? 'gerade eben' : `vor ${dur((Date.now() - t) / 1000)}`);
const WIN_NAMES = { dashboard: 'Dashboard', dock: 'Dock', taskbar: 'Taskleiste', lyrics: 'Lyrics', start: 'Startmenü', voice: 'Sprache', audio: 'Audio', splash: 'Splash', wallpaper: 'Hintergrund' };
async function devRefresh() {
  let s;
  try { s = await api.invoke('dev:status'); } catch (_) { s = null; }
  $('devLive').classList.toggle('off', !s);
  if (!s) return;
  const v = s.versions || {};
  $('dvVersions').innerHTML = [['DashOS', v.app], ['Electron', v.electron], ['Chrome', v.chrome], ['Node', v.node]]
    .map(([k, x]) => `<div><span>${k}</span><b>${esc(x || '–')}</b></div>`).join('');
  $('dvUptime').textContent = dur(s.uptime);
  $('dvPlatform').textContent = s.platform || '–';
  const mem = Math.round(s.memoryMB || 0);
  $('dvMem').textContent = mem;
  $('dvMemBar').style.transform = `scaleX(${Math.min(1, mem / 1024)})`;
  const hp = s.helpers || {};
  const row = (name, h, extra) => {
    const ok = h && h.running;
    const err = h && h.error;
    return `<div class="dv-h ${ok ? 'ok' : err ? 'err' : ''}"><i></i><span>${name}</span><em>${esc(err ? String(err) : ok ? (extra || sinceTxt(h.lastAt)) : 'aus')}</em></div>`;
  };
  $('dvHelpers').innerHTML = row('Musik', hp.media) + row('Desktop', hp.desk);
  $('dvWins').innerHTML = (s.windows || []).filter((w) => w.name !== 'voice').map((w) => `<span class="dv-w ${w.visible ? 'on' : ''}"><i></i>${esc(WIN_NAMES[w.name] || w.name)}</span>`).join('') || '<span class="pc-sub">Keine Fenster</span>';
}

/* ---------- Willkommen ---------- */
let onbShown = false, onbStep = 0, onbReplay = false;
const onbChoice = { name: '', extras: false, taskbar: true, taskbarMode: 'windows' };
// Nur der Browser: der Schritt für die Taskleiste fällt weg
const onbOrder = () => (onbChoice.extras ? [0, 1, 2, 3, 4] : [0, 1, 2, 4]);
function openOnboarding() {
  onbShown = true;
  // schon eingerichtet -> reine Wiederholung, speichert nichts
  onbReplay = settings.onboarded !== false;
  onbChoice.name = settings.name || '';
  onbChoice.extras = !!settings.extras;
  onbChoice.taskbar = settings.taskbar !== false;
  onbChoice.taskbarMode = settings.taskbarMode || 'windows';
  tbModeSet('onbTbMode', onbChoice.taskbarMode);
  $('onbName').value = onbChoice.name;
  modeOnb();
  setSwitch($('onbTask'), onbChoice.taskbar);
  $('onb').hidden = false;

  document.querySelector('.pages').inert = true;
  document.body.classList.add('onb-open');
  onbGo(0, true);
  devPoll();
}
function onbGo(i, first) {
  const order = onbOrder(), last = order.length - 1;
  i = Math.max(0, Math.min(last, i));
  const page = order[i];
  const dir = i >= onbStep ? 1 : -1;
  onbStep = i;
  $$('.onb-step').forEach((s, k) => {
    s.classList.toggle('now', k === page);
    s.classList.toggle('prev', k < page);
    s.classList.toggle('next', k > page);
    s.inert = k !== page;
    const e = s.querySelector('.onb-eyebrow');
    if (e && k === page) e.textContent = `${i} von ${last - 1}`;
  });
  $('onb').dataset.step = page;
  $('onb').style.setProperty('--dir', dir);
  if ($('onbDots').children.length !== order.length) $('onbDots').innerHTML = '<i></i>'.repeat(order.length);
  $$('#onbDots i').forEach((d, k) => d.classList.toggle('on', k === i));
  $('onbBack').style.visibility = i === 0 || i === last ? 'hidden' : 'visible';
  $('onbSkip').style.visibility = i === last ? 'hidden' : 'visible';
  $('onbNext').textContent = i === 0 ? 'Los geht’s' : i === last ? 'Loslegen' : 'Weiter';
  if (i === last) {
    $('onbDoneTitle').textContent = onbChoice.name ? `Alles bereit, ${onbChoice.name}` : 'Alles bereit';
    $('onbDoneText').textContent = onbChoice.extras ? 'Dein Dock wartet am rechten Bildschirmrand. Fahr mit der Maus ganz nach rechts, dann gleitet es heraus.' : 'Viel Spaß beim Surfen. Das Mini-Dock findest du in den Einstellungen, falls du es mal ausprobieren willst.';
    $('onb').classList.toggle('only', !onbChoice.extras);
  }
  setTimeout(() => {
    if (page === 1) $('onbName').focus();
    else if (!first || i === 0) $('onbNext').focus();
  }, first ? 400 : 460);
}
async function onbFinish(skip) {
  const patch = skip ? { onboarded: true } : !onbChoice.extras ? { onboarded: true, name: onbChoice.name.trim(), extras: false } : {
    onboarded: true, name: onbChoice.name.trim(), extras: true, taskbar: !!onbChoice.taskbar, taskbarMode: onbChoice.taskbarMode
  };
  $('onb').classList.add('leaving');
  const replay = onbReplay;
  const s = replay ? { ...settings } : await api.invoke('settings:set', patch);
  setTimeout(() => {
    $('onb').hidden = true;
    $('onb').classList.remove('leaving');

    document.querySelector('.pages').inert = false;
    document.body.classList.remove('onb-open');
    if (replay) { devPoll(); return; }
    goTo('home');
    playIntro();
  }, reduceMotion.matches ? 0 : 560);
  if (!replay) applySettings(s && typeof s === 'object' ? s : { ...settings, ...patch });
}
$('onbNext').addEventListener('click', () => {
  if (onbStep === 1) onbChoice.name = $('onbName').value.trim();
  if (onbStep === onbOrder().length - 1) onbFinish(false);
  else onbGo(onbStep + 1);
});
$('onbBack').addEventListener('click', () => onbGo(onbStep - 1));
$('onbSkip').addEventListener('click', () => onbFinish(true));
$('onbName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('onbNext').click(); } });
$('onbName').addEventListener('input', (e) => { onbChoice.name = e.target.value; });
$$('#onbTbMode button').forEach((b) => b.addEventListener('click', () => { onbChoice.taskbarMode = b.dataset.v; tbModeSet('onbTbMode', b.dataset.v); }));
$('onbTask').addEventListener('click', () => { onbChoice.taskbar = !onbChoice.taskbar; setSwitch($('onbTask'), onbChoice.taskbar); });
$('onbDots').addEventListener('click', (e) => { const k = [...$('onbDots').children].indexOf(e.target); if (k >= 0 && k < onbStep) onbGo(k); });
function modeOnb() { $$('#onbMode button').forEach((b) => { const on = (b.dataset.v === '1') === onbChoice.extras; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }); }
$$('#onbMode button').forEach((b) => b.addEventListener('click', () => { onbChoice.extras = b.dataset.v === '1'; modeOnb(); onbGo(onbStep); }));

/* ---------- Tastatur ---------- */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('onb').hidden) return;
  if (!$('toast').hidden) { hideToast(); return; }
  if ($('fsBtn').classList.contains('on')) api.send('win:fullscreen');
});

/* ---------- Start ---------- */
api.invoke('app:info').then((info) => {
  if (!info) return;
  $('version').textContent = 'v' + info.version;
  $('versionFull').textContent = 'DashOS ' + info.version;
  setSwitch($('autostart'), !!info.autostart);
  applySettings(info.settings);
  showUpdate(info.update);
  if (info.music) showMusic(info.music);
  if ('weather' in info) showWeather(info.weather);
  if (info.lyrics) renderLyrics(info.lyrics);
  if (info.sys) { lastSys = info.sys; showSys(info.sys); }
  if (info.net) showNet(info.net);
  if (info.clips) showClips(info.clips);
  loadDisplays();
});
loadNotes();
tick();
setInterval(tick, 1000);

/* ---------- Vorschau außerhalb der App ---------- */
function mockApi() {
  const q = new URLSearchParams(location.search);
  const has = (k) => q.has(k);
  const handlers = {};
  const emit = (ch, d) => (handlers[ch] || []).forEach((cb) => cb(d));
  const demo = { ready: true, title: 'Neon Rain', artist: 'Lumen Drive', art: '', playing: true, time: 21, duration: 214 };
  const lines = ['Lichter ziehen durch die Stadt', 'Und der Regen glänzt wie Glas', 'Ich lauf weiter, ohne Plan', 'Neon Rain, nimm mich mit', 'Bis der Morgen wieder kommt', 'Und die Straßen leiser sind', 'Neon Rain, Neon Rain'];
  const st = {
    name: 'Alex', city: '', voice: true, wallpaper: 'dark', taskbarStyle: 3, taskbarMode: q.get('tbmode') || 'windows', tbWidgets: { cpu: true, weather: true }, roundDash: true,
    clipboard: !has('cliphistoff'), lyrics: has('lyrics'), musicLayout: has('wide') ? 'wide' : 'compact',
    countdown: has('past') ? { label: 'Release', date: '2026-01-10T12:00' } : { label: 'Silvester', date: '' },
    extras: !has('nur'), onboarded: !has('onboarding'), dev: has('dev'), devStart: false, lyricsOffset: 0,
    searchEngine: 'google', adblock: true, sleepAfter: 10, claudeKey: has('key') ? '•gespeichert' : '', claudeModel: 'claude-haiku-5-5'
  };
  let notesDb = has('nonotes') ? [] : [
    { id: 'a1', kind: 'todo', text: 'Musterbericht fertig schreiben', done: false, time: Date.now() - 4e5, pinned: false },
    { id: 'a2', kind: 'todo', text: 'Drucker-Toner bestellen', done: false, time: Date.now() - 9e5, pinned: false },
    { id: 'a3', kind: 'todo', text: 'Backup prüfen', done: true, time: Date.now() - 2e6, pinned: false },
    { id: 'n1', kind: 'note', text: 'Ideen fürs Wochenende:\nRadtour am See, danach Pizza.', time: Date.now() - 3e6, pinned: true },
    { id: 'n2', kind: 'note', text: 'WLAN Gäste: Musternetz-5G', time: Date.now() - 8e6, pinned: false },
    { id: 'n3', kind: 'note', text: 'Buchtipp: „Der leise Fluss“ – Kapitel 4 weiterlesen.', time: Date.now() - 9e6, pinned: false }
  ];
  const t0 = Date.now();
  const broadcast = () => setTimeout(() => emit('settings', { ...st }), 0);
  setInterval(() => { if (demo.playing) demo.time = (demo.time + 1) % demo.duration; emit('music:state', demo); }, 1000);
  setTimeout(() => {
    emit('weather', has('noweather') ? null : { place: 'Musterstadt', temp: 4, feels: 1, text: 'Teils bewölkt', icon: 'cloudsun', days: [{ day: 'Di', max: 5, min: 0, icon: 'rain' }, { day: 'Mi', max: 3, min: -2, icon: 'snow' }, { day: 'Do', max: 6, min: 1, icon: 'sun' }] });
    if (has('plain')) emit('lyrics', { key: 'x', lines: [], plain: lines.join('\n') + '\n\n' + lines.join('\n'), level: '', source: 'demo' });
    else emit('lyrics', { lines: lines.map((t, i) => ({ t: 12 + i * 4, text: t })), level: 'line' });
    if (has('t')) { demo.time = +q.get('t'); demo.playing = false; emit('music:state', demo); }
    if (has('update')) emit('update:state', { status: 'ready', version: '0.9.0' });
    if (has('music')) goTo('music');
    if (has('pc')) { goTo('pc'); let i = 0; const t = setInterval(() => { emit('sys', { cpu: 20 + Math.round(Math.sin(i / 3) * 12 + Math.random() * 8), ram: 58 + (i % 3), ramUsed: 9.4e9, ramTotal: 16e9, cores: 8, cpuName: 'Beispiel-CPU 8 Kerne', down: 400000 + Math.random() * 2e6, up: 80000, uptime: 18000 + i, disk: { total: 512e9, free: 190e9 } }); if (++i > 40) clearInterval(t); }, 20); }
    if (has('clips')) { goTo('clips'); emit('clips', has('cliphistoff') ? [] : [{ id: 1, type: 'text', text: 'Hallo, das ist ein kopierter Text aus dem Browser.', time: Date.now() - 30000, pinned: true }, { id: 2, type: 'text', text: 'npm run build', time: Date.now() - 300000 }, { id: 3, type: 'text', text: 'https://example.com/projekt/dashos', time: Date.now() - 900000 }, { id: 4, type: 'text', text: 'Treffen am Donnerstag um 14 Uhr im Raum B.', time: Date.now() - 1900000 }]); }
    if (has('settings')) goTo('settings');
    if (has('notes')) goTo('notes');
    if (has('devpage')) goTo('dev');
  }, 60);
  // Entwickler-Vorschau: erfundene Werte
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hhmm = (ms) => new Date(ms).toLocaleTimeString('de-DE');
  let mockLog = ['DashOS 0.8.0 gestartet', 'Einstellungen geladen', 'Dock bereit', 'Taskleiste bereit', 'Musik-Helfer gestartet', 'Desktop-Helfer gestartet', 'Werbeblocker: Listen geladen', 'Wetter: Fehler beim Abruf, neuer Versuch in 60 s', 'Wetter aktualisiert', 'Lyrics gefunden: Neon Rain', 'Update-Prüfung: aktuell', 'error: net::ERR_CONNECTION_RESET (example.com)', 'Tab schläft: example.org']
    .map((m, i) => `[${hhmm(t0 - (13 - i) * 21000)}] ${m}`);
  const CHANNELS = [['music:state', 420], ['music:state', 420], ['sys', 310], ['sys', 310], ['net', 90], ['lyrics', 2400], ['settings', 1300], ['weather', 640], ['clips', 1800], ['update:state', 70]];
  const mockEvents = [];
  const addEvent = (t) => { const [ch, size] = CHANNELS[Math.floor(Math.random() * CHANNELS.length)]; mockEvents.push({ t, ch, size: Math.round(size * rnd(0.8, 1.2)) }); if (mockEvents.length > 120) mockEvents.shift(); };
  for (let i = 60; i > 0; i--) addEvent(t0 - i * 437);
  const mockBrowser = { tabs: 7, awake: 3, sleeping: 4, blocked: 1284 };
  return {
    send: (ch, cmd) => {
      if (ch === 'dev:resetOnboarding') st.onboarded = false;
      if (ch === 'dev:browserAction' && cmd === 'sleepall') { mockBrowser.awake = 1; mockBrowser.sleeping = mockBrowser.tabs - 1; }
      if (ch === 'dev:simulate' && cmd === 'update') emit('update:state', { status: 'ready', version: '9.9.9', percent: 100 });
      if (ch === 'dev:simulate' && cmd === 'updateEnd') emit('update:state', { status: 'latest' });
      if (ch === 'music:cmd' && cmd === 'toggle') demo.playing = !demo.playing;
      if (ch === 'notes:save') notesDb = cmd;
    },
    invoke: async (ch, a) => {
      if (ch === 'app:info') return { version: '0.8.0', autostart: true, update: { status: 'latest' }, music: demo, settings: { ...st }, net: { online: true, type: 'wifi', ssid: 'Musternetz' } };
      if (ch === 'settings:set') { Object.assign(st, a); if (st.claudeKey) st.claudeKey = '•gespeichert'; broadcast(); return { ...st }; }
      if (ch === 'ai:test') { await new Promise((r) => setTimeout(r, 250)); return st.claudeKey ? { ok: true, msg: 'Verbunden' } : { ok: false, msg: 'Kein Schlüssel eingetragen' }; }
      if (ch === 'notes:get') return notesDb.map((n) => ({ ...n }));
      if (ch === 'dev:unlock') { await new Promise((r) => setTimeout(r, 250)); const ok = a === 'vorschau'; if (ok) { st.dev = true; broadcast(); } return { ok }; } // nur Vorschau-Wert; das echte Passwort prüft nur main
      if (ch === 'dev:lock') { st.dev = false; broadcast(); return { ...st }; }
      if (ch === 'dev:status') {
        const up = (Date.now() - t0) / 1000 + 5400;
        return { versions: { app: '0.8.0', electron: '33.2.1', chrome: '130.0.6723.137', node: '20.18.1' }, platform: 'Windows 11 · x64', uptime: up, memoryMB: 312 + Math.round(Math.random() * 20),
          helpers: { media: { running: true, lastAt: Date.now() - 900 }, desk: { running: true, lastAt: Date.now() - 2100 }, voice: { running: false, ready: false, error: null } },
          windows: [{ name: 'dashboard', visible: true }, { name: 'dock', visible: true }, { name: 'taskbar', visible: true }, { name: 'lyrics', visible: false }, { name: 'start', visible: false }, { name: 'voice', visible: false }] };
      }
      if (ch === 'dev:metrics') {
        const list = [['Browser', 'Hauptprogramm', 128, 1.6], ['Tab', 'DashOS-Tab', 164, 2.4], ['GPU', 'Grafik', 96, 1.9], ['Tab', 'Dock', 58, 0.4], ['Tab', 'Taskleiste', 52, 0.3], ['Tab', 'Tab: example.com', 143, 3.1], ['Tab', 'Lyrics', 47, 0.2], ['Utility', 'Hilfsdienst', 31, 0.1]]
          .map(([type, name, mem, cpu], i) => ({ pid: 4100 + i * 212, type, name, memMB: Math.round(mem * rnd(0.97, 1.03)), cpu: Math.round(cpu * rnd(0.4, 1.8) * 10) / 10 })).sort((x, y) => y.memMB - x.memMB);
        return { list, totalMB: list.reduce((n, p) => n + p.memMB, 0), totalCPU: Math.round(list.reduce((n, p) => n + p.cpu, 0) * 10) / 10, sysCPU: Math.round(rnd(12, 38)), sysRAM: 58 };
      }
      if (ch === 'dev:log') {
        if (Math.random() < 0.4) mockLog.push(`[${hhmm(Date.now())}] ${['Wetter aktualisiert', 'Zwischenablage: neuer Eintrag', 'Tab schläft: example.com'][Math.floor(Math.random() * 3)]}`);
        return mockLog.slice(-(a || 400)).join('\n');
      }
      if (ch === 'dev:logClear') { mockLog = [`[${hhmm(Date.now())}] Protokoll geleert (Entwicklermodus)`]; return true; }
      if (ch === 'dev:events') { addEvent(Date.now() - 500); addEvent(Date.now()); return mockEvents.slice(); }
      if (ch === 'dev:settingsRaw') return JSON.stringify(st, null, 2);
      if (ch === 'dev:settingsSave') {
        try { const o = JSON.parse(a); if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, msg: 'Muss ein Objekt { … } sein' }; delete o.dev; Object.assign(st, o); broadcast(); return { ok: true, msg: 'Gespeichert' }; }
        catch (x) { return { ok: false, msg: 'Kein gültiges JSON: ' + x.message }; }
      }
      if (ch === 'dev:browser') { mockBrowser.blocked += Math.round(rnd(0, 3)); return { ...mockBrowser }; }
      if (ch === 'dev:diag') return 'C:\\Users\\Alex\\Desktop\\DashOS-Diagnose.txt';
      if (ch === 'app:autostart') return !!a;
      return true;
    },
    on: (ch, cb) => { (handlers[ch] = handlers[ch] || []).push(cb); }
  };
}
