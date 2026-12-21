// DashOS – Mini-Dock
const api = window.dash || mockApi();

const stage = document.getElementById('stage');
const panel = document.getElementById('panel');
const hotTab = document.getElementById('hotTab');
const $ = (id) => document.getElementById(id);

let isOpen = false;
let interactive = false;
let closeTimer = null;
let duration = 0;

function setInteractive(on) {
  if (on === interactive) return;
  interactive = on;
  api.send('dock:interactive', on);
}

function open() {
  clearTimeout(closeTimer);
  if (isOpen) return;
  isOpen = true;
  stage.classList.add('open');
}

function close() {
  isOpen = false;
  stage.classList.remove('open', 'peek');
  setInteractive(false);
}

function scheduleClose() {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(close, 380);
}

function insideZone(x, y) {
  const zones = isOpen ? [hotTab, panel] : [hotTab];
  return zones.some((z) => {
    const r = z.getBoundingClientRect();
    return x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4;
  });
}

// Maus wird auch bei "durchklickbarem" Fenster weitergeleitet
document.addEventListener('mousemove', (e) => {
  if (insideZone(e.clientX, e.clientY)) {
    setInteractive(true);
    if (!isOpen) {
      stage.classList.add('peek');
      clearTimeout(closeTimer);
      closeTimer = setTimeout(open, 90);
    } else {
      clearTimeout(closeTimer);
    }
  } else if (isOpen || interactive) {
    scheduleClose();
  }
});
document.addEventListener('mouseleave', () => { if (isOpen || interactive) scheduleClose(); });

// Doppelklick aufs Dock -> großes Dashboard
panel.addEventListener('dblclick', (e) => {
  if (e.target.closest('.ctl')) return;
  stage.classList.add('splash');
  setTimeout(() => stage.classList.remove('splash'), 520);
  api.send('dash:open');
  setTimeout(close, 300);
});

document.querySelectorAll('[data-cmd]').forEach((b) =>
  b.addEventListener('click', () => api.send('music:cmd', b.dataset.cmd))
);
$('art').addEventListener('click', () => api.send('music:open'));
$('btnDash').addEventListener('click', () => { api.send('dash:open'); setTimeout(close, 250); });

/* ---------- Musik-Anzeige ---------- */
const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

let lastArt = null;
api.on('music:state', (m) => {
  const has = m && m.ready && m.title;
  const playing = !!(has && m.playing);
  $('icoPlay').toggleAttribute('hidden', playing);
  $('icoPause').toggleAttribute('hidden', !playing);
  $('art').title = has ? `${m.title} – ${m.artist || ''}` : 'YouTube Music öffnen';
  $('cover').classList.toggle('spin', playing);

  const art = has && m.art ? `url("${m.art}")` : '';
  if (art !== lastArt) { lastArt = art; $('cover').style.backgroundImage = art; }

  const dur = has ? m.duration : 0;
  const pct = dur ? Math.min(1, m.time / dur) : 0;
  $('ring').style.strokeDashoffset = 138.2 * (1 - pct);
});

/* ---------- Vorschau außerhalb der App ---------- */
function mockApi() {
  const handlers = {};
  const demo = { ready: true, title: 'Neon Rain', artist: 'Lumen Drive', art: '', playing: true, time: 72, duration: 214 };
  setInterval(() => {
    if (demo.playing) demo.time = (demo.time + 1) % demo.duration;
    (handlers['music:state'] || []).forEach((cb) => cb(demo));
  }, 1000);
  if (location.search.includes('open')) setTimeout(() => document.getElementById('stage').classList.add('open'), 50);
  return {
    send: (ch, cmd) => { if (ch === 'music:cmd' && cmd === 'toggle') demo.playing = !demo.playing; },
    invoke: async () => ({}),
    on: (ch, cb) => { (handlers[ch] = handlers[ch] || []).push(cb); }
  };
}
