// DashOS – Browser-Leiste (Tabs + Adressleiste)
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);
const tabsEl = $('tabs'), omni = $('omni'), addr = $('addr'), pretty = $('pretty');

let st = { tabs: [], active: 0 };
const els = new Map();
const LOGO = '<svg class="logo" viewBox="104 88 296 336"><defs><clipPath id="lgcT"><path d="M148 88H232A168 168 0 0 1 232 424H148A44 44 0 0 1 104 380V132A44 44 0 0 1 148 88Z"/></clipPath></defs><path d="M148 88H232A168 168 0 0 1 232 424H148A44 44 0 0 1 104 380V132A44 44 0 0 1 148 88Z"/><g clip-path="url(#lgcT)"><path class="wave" d="M-20 262C20 230 60 230 100 262S180 294 220 262S300 230 340 262S420 294 460 262S540 230 580 262"/></g></svg>';
const SND_ON = '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/></svg>';
const SND_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
const MASK = '<svg class="mask" viewBox="0 0 24 24"><path d="M3.5 11.5h17M6.5 11.5l1.7-5.6a1.5 1.5 0 0 1 1.9-1l1.3.4a2 2 0 0 0 1.2 0l1.3-.4a1.5 1.5 0 0 1 1.9 1l1.7 5.6"/><circle cx="7.5" cy="16.5" r="2.8"/><circle cx="16.5" cy="16.5" r="2.8"/><path d="M10.3 16.2c1-.8 2.4-.8 3.4 0"/></svg>';
const SPEED = '<svg class="mask" viewBox="0 0 24 24"><path d="M4.500 17a8.500 8.500 0 1 1 15 0M12 13.500l4-4.500"/><circle cx="12" cy="14" r="1.500"/></svg>';
const SITE = '<svg class="mask" viewBox="0 0 24 24"><rect x="3.500" y="4.500" width="17" height="15" rx="3"/><path d="M3.500 9h17M9.500 9v10.500"/></svg>';
const WETTER = '<svg class="mask" viewBox="0 0 24 24"><path d="M7 18h10.500a4 4 0 0 0 .3-8 6 6 0 0 0-11.500-.8A4.500 4.500 0 0 0 7 18z"/></svg>';
const SENDUNG = '<svg class="mask" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12.500" rx="3"/><path d="M10.300 9.700v5.100l4.200-2.550zM8 21.500h8"/></svg>'; const DIENSTE = '<svg class="mask" viewBox="0 0 24 24"><path d="M12 3.500 20 8v8l-8 4.500L4 16V8zM4 8l8 4.500L20 8M12 12.500v8"/></svg>';
const X = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';

/* ---------- Tabs zeichnen (nur Änderungen, keine Flacker-Neuaufbauten) ---------- */
function render() {
  const keep = new Set(st.tabs.map((t) => t.id));
  for (const [id, el] of els) {
    if (!keep.has(id) && !el.classList.contains('leaving')) {
      el.classList.add('leaving');
      setTimeout(() => { el.remove(); els.delete(id); }, 320);
    }
  }
  // Gruppen-Schildchen stehen vor dem ersten Tab ihrer Gruppe
  const gr = new Map((st.groups || []).map((g) => [g.id, g]));
  for (const [id, el] of chips) if (!gr.has(id)) { el.classList.add('leaving'); chips.delete(id); setTimeout(() => el.remove(), 320); }
  let prev = null, lastG = null;
  for (const t of st.tabs) {
    const g = t.group && gr.get(t.group);
    if (g && lastG !== g.id) {
      let c = chips.get(g.id);
      if (!c) { c = makeChip(g.id); chips.set(g.id, c); }
      const w = prev ? prev.nextSibling : tabsEl.firstChild;
      if (w !== c) tabsEl.insertBefore(c, w);
      prev = c;
      c.style.setProperty('--g', g.color);
      c.classList.toggle('closed', !!g.closed);
      c.querySelector('span').textContent = g.name;
      c.classList.toggle('noname', !g.name);
      c.querySelector('b').textContent = g.closed ? g.count : '';
      c.title = `${g.name || 'Gruppe'}: ${g.count} ${g.count === 1 ? 'Tab' : 'Tabs'}. Klick klappt ${g.closed ? 'auf' : 'zu'}, Rechtsklick bearbeitet.`;
      c.setAttribute('aria-expanded', String(!g.closed));
    }
    lastG = g ? g.id : null;
    let el = els.get(t.id);
    if (!el) { el = makeTab(t); els.set(t.id, el); }
    const want = prev ? prev.nextSibling : tabsEl.firstChild;
    if (want !== el) tabsEl.insertBefore(el, want);
    prev = el;
    el.classList.toggle('ing', !!g);
    el.classList.toggle('folded', !!(g && g.closed));
    el.inert = !!(g && g.closed);
    if (g) el.style.setProperty('--g', g.color);
    update(el, t);
  }
  // Platz für alle Tabs anfordern (Flexbox rechnet animierte Tabs sonst zu schmal)
  tabsEl.style.flexBasis = st.tabs.reduce((w, t) => w + (t.kind === 'dash' ? 104 : isFolded(t) ? 0 : 220), 0) + chipW() + 'px';
  narrow();
  const a = st.tabs.find((t) => t.id === st.active) || {};
  document.body.classList.toggle('loading', !!st.loading);
  $('back').disabled = !st.canBack;
  $('fwd').disabled = !st.canFwd;
  $('reload').disabled = st.kind !== 'web';
  $('star').classList.toggle('on', !!st.bookmarked);
  $('shield').classList.toggle('off', !st.adblock || !!st.siteOff);
  $('blocked').textContent = st.blocked ? (st.blocked > 999 ? '999+' : st.blocked) : '';
  $('shield').title = st.adblock ? `${st.blocked || 0} Werbung und Tracker auf dieser Seite geblockt` : 'Werbeblocker aus';
  if (st.siteOff && st.adblock) $('shield').title = 'Werbeblocker auf dieser Seite aus';
  $('claude').classList.toggle('on', !!st.claude);
  const dl = st.downloads || {};
  $('dl').hidden = !dl.total;
  $('dl').classList.toggle('busy', dl.active > 0);
  $('dlRing').style.strokeDashoffset = dl.active ? 97.4 * (1 - dl.progress / dl.active) : 97.4;
  document.body.classList.toggle('priv', !!st.priv);
  omni.classList.toggle('inner', st.kind !== 'web');
  if (document.activeElement !== addr) showUrl();
  document.title = a.title ? `${a.title} – DashOS` : 'DashOS';
}

const chips = new Map();
const isFolded = (t) => !!t.group && (st.groups || []).some((g) => g.id === t.group && g.closed);
const chipW = () => (st.groups || []).reduce((w, g) => w + 34 + Math.min(110, (g.name || '').length * 7.5) + (g.closed ? 14 : 0), 0);
function makeChip(id) {
  const c = document.createElement('button');
  c.className = 'chip';
  c.innerHTML = '<span></span><b></b>';
  c.addEventListener('click', () => api.send('b:groupToggle', id));
  c.addEventListener('contextmenu', (e) => { e.preventDefault(); api.send('b:groupMenu', id, c.getBoundingClientRect().left); });
  return c;
}
function makeTab(t) {
  const el = document.createElement('div');
  el.className = 'tab';
  el.dataset.id = t.id;
  el.innerHTML = '<i class="foot"></i><span class="ico"><i class="spin"></i></span><span class="ttl"></span><button class="snd" hidden></button><button class="x" aria-label="Tab schließen">' + X + '</button>';
  el.addEventListener('mousedown', (e) => {
    if (e.button === 1) { e.preventDefault(); api.send('b:close', t.id); return; }
    if (e.button !== 0 || e.target.closest('.x, .snd')) return;
    api.send('b:activate', t.id);
    startDrag(e, el, t.id);
  });
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (t.kind === 'dash') return;
    api.send('b:tabMenu', t.id, { x: e.clientX, y: 38, width: 230, height: 6 * 36 + 14 });
  });
  el.querySelector('.x').addEventListener('click', () => api.send('b:close', t.id));
  el.querySelector('.snd').addEventListener('click', () => api.send('b:mute', t.id));
  el.addEventListener('dblclick', (e) => { if (!e.target.closest('.x')) api.send('b:reload'); });
  return el;
}

function update(el, t) {
  el.classList.toggle('act', t.id === st.active);
  el.classList.toggle('loading', !!t.loading);
  el.classList.toggle('sleeping', !!t.sleeping);
  el.classList.toggle('dash', t.kind === 'dash');
  el.classList.toggle('priv', !!t.priv);
  const title = t.kind === 'dash' ? 'DashOS' : (t.title || t.url || 'Neuer Tab');
  const ttl = el.querySelector('.ttl');
  if (ttl.textContent !== title) ttl.textContent = title;
  el.title = t.sleeping ? `${title} (schläft – spart Energie)` : title;
  const ico = el.querySelector('.ico');
  const key = t.kind === 'dash' ? 'dash' : ['speed', 'build', 'weather', 'news', 'dienste'].includes(t.kind) ? t.kind : t.priv ? 'priv' : t.favicon || ('L' + (title || '?').charAt(0));
  if (ico.dataset.key !== key) {
    ico.dataset.key = key;
    ico.querySelectorAll('img, .ltr, svg').forEach((n) => n.remove());
    if (t.kind === 'dash') ico.insertAdjacentHTML('beforeend', LOGO);
    else if (t.kind === 'speed') ico.insertAdjacentHTML('beforeend', SPEED);
    else if (t.kind === 'build') ico.insertAdjacentHTML('beforeend', SITE);
    else if (t.kind === 'weather') ico.insertAdjacentHTML('beforeend', WETTER);
    else if (t.kind === 'news') ico.insertAdjacentHTML('beforeend', SENDUNG);
    else if (t.kind === 'dienste') ico.insertAdjacentHTML('beforeend', DIENSTE);
    else if (t.priv) ico.insertAdjacentHTML('beforeend', MASK);
    else if (t.favicon) {
      const img = new Image();
      img.alt = '';
      img.onerror = () => { img.replaceWith(letter(title)); };
      img.src = t.favicon;
      ico.appendChild(img);
    } else ico.appendChild(letter(t.kind === 'newtab' ? '+' : title));
  }
  const snd = el.querySelector('.snd');
  snd.hidden = !(t.audible || t.muted);
  const s = t.muted ? 'off' : 'on';
  if (snd.dataset.s !== s) { snd.dataset.s = s; snd.innerHTML = t.muted ? SND_OFF : SND_ON; snd.title = t.muted ? 'Ton an' : 'Stummschalten'; }
}
function letter(s) { const d = document.createElement('span'); d.className = 'ltr'; d.textContent = (s || '?').trim().charAt(0).toUpperCase(); return d; }

// Viele Tabs: nur noch Symbole zeigen
function narrow() {
  const web = st.tabs.filter((t) => t.kind !== 'dash' && !isFolded(t)).length || 1;
  const per = (tabsEl.clientWidth - 104 - chipW()) / web; // Zielbreite, nicht die gerade animierte
  for (const el of els.values()) el.classList.toggle('narrow', per < 74 && !el.classList.contains('dash'));
}
new ResizeObserver(narrow).observe(tabsEl);

/* ---------- Tabs ziehen zum Sortieren ---------- */
function startDrag(e, el, id) {
  if (el.classList.contains('dash')) return;
  const x0 = e.clientX;
  let moved = false;
  const others = () => [...tabsEl.children].filter((c) => c.classList.contains('tab') && !c.classList.contains('leaving'));
  const move = (ev) => {
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) < 5) return;
    moved = true;
    el.classList.add('drag');
    el.style.transform = `translateX(${dx}px)`;
  };
  const up = (ev) => {
    removeEventListener('mousemove', move);
    removeEventListener('mouseup', up);
    if (!moved) return;
    const r = el.getBoundingClientRect();
    const mid = r.left + r.width / 2;
    let to = 0;
    others().forEach((c, i) => { if (c !== el) { const cr = c.getBoundingClientRect(); if (mid > cr.left + cr.width / 2) to = i + (others().indexOf(el) < i ? 0 : 1); } });
    el.classList.remove('drag');
    el.style.transform = '';
    api.send('b:move', id, Math.max(1, to));
  };
  addEventListener('mousemove', move);
  addEventListener('mouseup', up);
}

/* ---------- Adressleiste ---------- */
function showUrl() {
  const u = st.url || '';
  addr.value = u;
  omni.classList.toggle('empty', !u);
  omni.classList.toggle('secure', u.startsWith('https://'));
  pretty.textContent = '';
  if (!u) return;
  try {
    const p = new URL(u);
    const host = p.hostname.replace(/^www\./, '');
    const b = document.createElement('b');
    b.textContent = host;
    pretty.appendChild(b);
    const rest = (p.pathname === '/' ? '' : p.pathname) + p.search;
    if (rest) pretty.appendChild(document.createTextNode(rest));
  } catch (e) { pretty.textContent = u; }
}
const omniRect = () => { const r = omni.getBoundingClientRect(); return { x: r.left - 4, y: 40 + 2 + 32 + 2, width: r.width + 8, height: 300 }; };
let typed = false, picked = false;
addr.addEventListener('focus', () => { api.send('b:warm'); omni.classList.add('focus'); setTimeout(() => addr.select(), 0); typed = false; });
addr.addEventListener('blur', () => { omni.classList.remove('focus'); showUrl(); setTimeout(() => { if (document.activeElement !== addr) api.send('b:popClose'); }, 260); });
addr.addEventListener('input', () => { typed = true; picked = false; omni.classList.toggle('empty', !addr.value); api.send('b:suggest', addr.value, omniRect()); });
addr.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); picked = true; api.send('b:sugKey', 'down'); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); picked = true; api.send('b:sugKey', 'up'); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    // Strg+Enter: „name“ -> www.name.com
    let v = addr.value.trim();
    if (e.ctrlKey && v && !/[.\s/]/.test(v)) v = `www.${v}.com`;
    if (picked) api.send('b:sugKey', 'enter'); else if (v) api.send('b:go', v);
    picked = false;
    addr.blur(); api.send('b:focusPage');
  } else if (e.key === 'Escape') { showUrl(); addr.blur(); api.send('b:focusPage'); }
});
api.on('b:focusAddress', () => { addr.focus(); });

/* ---------- Knöpfe ---------- */
$('newTab').addEventListener('click', () => api.send('b:new'));
$('back').addEventListener('click', () => api.send('b:back'));
$('fwd').addEventListener('click', () => api.send('b:fwd'));
$('reload').addEventListener('click', () => api.send('b:reload'));
$('star').addEventListener('click', () => api.send('b:bookmark'));
$('claude').addEventListener('click', () => api.send('b:claude'));
// Symbol von claude.ai zeigen, sobald es geladen ist (ohne Internet bleibt das eigene Zeichen)
{ const i = $('claude').querySelector('.cl'), ok = () => { i.hidden = false; $('claude').querySelector('svg').style.display = 'none'; }; if (i.complete && i.naturalWidth) ok(); else i.addEventListener('load', ok); }
$('shield').addEventListener('click', () => { const r = $('shield').getBoundingClientRect(); api.send('b:pop', 'shield', { x: Math.max(6, r.right - 300), y: 78, width: 320, height: 230 }, r.left + r.width / 2); });
// Mitte des Knopfs mitgeben: von dort wächst das Popup heraus
for (const [id, was] of [['menu', 'menu'], ['dl', 'downloads']]) $(id).addEventListener('click', () => { const r = $(id).getBoundingClientRect(); api.send('b:pop', was, null, r.left + r.width / 2); });
document.querySelectorAll('[data-win]').forEach((b) => b.addEventListener('click', () => api.send('win:' + b.dataset.win)));
$('strip').addEventListener('dblclick', (e) => { if (e.target.classList.contains('drag') || e.target === $('strip')) api.send('win:maximize'); });

api.on('b:state', (s) => { st = s; render(); });
api.on('b:layout', (l) => document.body.classList.toggle('full', !!l.full));
api.on('win:max', (m) => document.body.classList.toggle('max', !!m));
let toastT = null;
api.on('b:toast', (txt) => { const t = $('toast'); t.textContent = txt; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); });

/* ---------- Vorschau im normalen Browser ---------- */
function mockApi() {
  const h = {};
  setTimeout(() => (h['b:state'] || []).forEach((f) => f({
    tabs: [
      { id: 1, kind: 'dash', title: 'DashOS' },
      { id: 6, kind: 'web', title: 'Mathe üben', url: 'https://mathe.example/', group: 'g1' }, { id: 7, kind: 'web', title: 'Vokabeln', url: 'https://vokabeln.example/', group: 'g1', sleeping: true },
      { id: 8, kind: 'web', title: 'Kochen', url: 'https://kochen.example/', group: 'g2' },
      { id: 2, kind: 'web', title: 'YouTube Music', url: 'https://music.youtube.com/', audible: true, favicon: '' },
      { id: 3, kind: 'web', title: 'GitHub – DashOS', url: 'https://github.com/', loading: true },
      { id: 4, kind: 'web', title: 'Wetter Berlin', url: 'https://wetter.com/', sleeping: true },
      { id: 5, kind: 'newtab', title: 'Neuer Tab' }
    ],
    groups: [{ id: 'g1', name: 'Schule', color: '#4ed6a0', count: 2 }, { id: 'g2', name: 'Rezepte', color: '#ff9d42', closed: true, count: 1 }],
    active: 3, kind: 'web', url: 'https://github.com/example/projekt/releases', canBack: true, loading: true, blocked: 14, adblock: true, bookmarked: true,
    downloads: { total: 1, active: 1, progress: 0.6 }
  })), 50);
  return { send() {}, invoke: () => Promise.resolve(null), on: (c, f) => { (h[c] = h[c] || []).push(f); } };
}
