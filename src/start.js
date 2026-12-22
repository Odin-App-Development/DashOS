// DashOS – Startmenü: Programme suchen, rechnen, im Web suchen
const api = window.dash || mockApi();
const $ = (id) => document.getElementById(id);
const q = $('q'), grid = $('grid'), extra = $('extra');

let apps = [];
let pins = [];      // Pfade der angehefteten Programme
let shown = [];     // sichtbare Einträge (Zeilen oben + Programme)
let sel = 0;
const iconCache = new Map();

/* ---------- Öffnen / Schließen ---------- */
function show() {
  q.value = '';
  render();
  document.body.classList.remove('open');
  void document.body.offsetWidth;
  document.body.classList.add('open');
  setTimeout(() => q.focus(), 30);
  Promise.all([api.invoke('start:apps'), api.invoke('start:pins')]).then(([list, p]) => {
    if (Array.isArray(list)) apps = list;
    if (Array.isArray(p)) pins = p;
    render();
  }).catch(() => {});
  api.invoke('app:info').then((i) => { if (i && i.settings && i.settings.name) $('hello').textContent = i.settings.name; }).catch(() => {});
}
function hide() { closeCtx(); document.body.classList.remove('open'); setTimeout(() => api.send('start:hide'), 180); }
api.on('start:show', show);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); if (ctx.classList.contains('show')) closeCtx(); else hide(); }
  else if (e.key === 'Enter') { e.preventDefault(); run(shown[Math.max(0, sel)]); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
    if (document.activeElement === q && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && q.value) return;
    e.preventDefault();
    const rowsN = shown.filter((s) => s.row).length;
    let step = (e.key === 'ArrowDown' || e.key === 'ArrowUp') ? 6 : 1;
    if (sel < rowsN) step = 1;
    const d = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? step : -step;
    sel = Math.max(0, Math.min(shown.length - 1, (sel < 0 ? -1 : sel) + d));
    mark();
  }
});

/* ---------- Rechnen (ohne eval) ---------- */
function calc(text) {
  let s = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!s || !/[\d]/.test(s) || !/[+\-*/^%x×÷()]|von/.test(s)) return null;
  s = s.replace(/(\d),(\d)/g, '$1.$2').replace(/[x×]/g, '*').replace(/÷|:/g, '/');
  // "15%von80" -> 15/100*80
  s = s.replace(/(\d+(?:\.\d+)?)%von(\d+(?:\.\d+)?)/g, '($1/100*$2)');
  if (/[^0-9.+\-*/^%()]/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  function num() {
    if (peek() === '(') { i++; const v = expr(); if (s[i] !== ')') throw 0; i++; return v; }
    if (peek() === '-') { i++; return -num(); }
    if (peek() === '+') { i++; return num(); }
    const m = /^\d*\.?\d+/.exec(s.slice(i));
    if (!m) throw 0;
    i += m[0].length;
    let v = parseFloat(m[0]);
    if (peek() === '%') { i++; v /= 100; }
    return v;
  }
  function pow() { let b = num(); if (peek() === '^') { i++; b = Math.pow(b, pow()); } return b; }
  function term() { let v = pow(); while (peek() === '*' || peek() === '/') { const o = s[i++]; const r = pow(); v = o === '*' ? v * r : v / r; } return v; }
  function expr() { let v = term(); while (peek() === '+' || peek() === '-') { const o = s[i++]; const r = term(); v = o === '+' ? v + r : v - r; } return v; }
  try {
    const v = expr();
    if (i !== s.length || !isFinite(v)) return null;
    return Math.round(v * 1e10) / 1e10;
  } catch (e) { return null; }
}
const fmt = (v) => v.toLocaleString('de-DE', { maximumFractionDigits: 10 });

/* ---------- Suche ---------- */
function score(name, query) {
  const n = name.toLowerCase(), t = query.toLowerCase();
  if (n.startsWith(t)) return 100 - n.length / 100;
  if (n.split(/[\s\-_.]+/).some((w) => w.startsWith(t))) return 80 - n.length / 100;
  if (n.includes(t)) return 60 - n.length / 100;
  // Anfangsbuchstaben: "vsc" -> Visual Studio Code
  const ini = n.split(/[\s\-_.]+/).map((w) => w[0]).join('');
  if (ini.startsWith(t)) return 50;
  // Buchstaben in Reihenfolge
  let j = 0;
  for (const c of n) if (c === t[j]) j++;
  return j === t.length ? 20 - n.length / 100 : 0;
}

const SVG = {
  calc: '<svg viewBox="0 0 24 24"><rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M8.5 8h7M8.5 12.5h1M12 12.5h1M15 12.5h.5M8.5 16h1M12 16h1M15 16h.5"/></svg>',
  web: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/></svg>'
};

function render() {
  const text = q.value.trim();
  extra.textContent = '';
  grid.textContent = '';
  shown = [];
  if (text) {
    const v = calc(text);
    if (v != null) shown.push({ row: true, kind: 'calc', value: v, html: `${SVG.calc}<b>= ${fmt(v)}</b><small>Enter kopiert</small>` });
  }
  const list = text ? apps.map((a) => [a, score(a.name, text)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).map((x) => x[0]) : apps;
  if (text) shown.push({ row: true, kind: 'web', text, html: `${SVG.web}<span></span><small>Im Web suchen</small>` });
  // Bei Treffern kommt das erste Programm vor die Websuche
  const rows = shown.filter((s) => s.row);
  const appItems = list.slice(0, 120).map((a) => ({ app: a }));
  shown = rows.concat(appItems);
  if (text && appItems.length && !rows.some((r) => r.kind === 'calc')) {
    // Programm zuerst auswählen
    sel = rows.length;
  } else sel = 0;

  rows.forEach((r, idx) => {
    const b = document.createElement('button');
    b.className = 'row';
    b.innerHTML = r.html;
    if (r.kind === 'web') b.querySelector('span').textContent = `„${r.text}“`;
    b.style.animationDelay = idx * 30 + 'ms';
    b.addEventListener('click', () => run(r));
    b.addEventListener('mousemove', () => { sel = shown.indexOf(r); mark(); });
    r.el = b;
    extra.appendChild(b);
  });
  // Ohne Suche: erst Angeheftet, dann alle Programme von A bis Z mit Buchstaben
  if (!text) {
    const pinned = pins.map((p) => apps.find((a) => a.path === p)).filter(Boolean);
    const items = [];
    if (pinned.length) {
      items.push({ head: 'Angeheftet' });
      pinned.forEach((a) => items.push({ app: a, pinned: true }));
    }
    items.push({ head: 'Alle Programme' });
    let letterNow = '';
    apps.forEach((a) => {
      let L = a.name.charAt(0).toUpperCase();
      if (!/[A-ZÄÖÜ]/.test(L)) L = '#';
      // Buchstabe nur beim ersten Programm mit diesem Anfangsbuchstaben (kompakt, trotzdem geordnet)
      items.push({ app: a, mark: L !== letterNow ? L : '' });
      letterNow = L;
    });
    shown = rows.concat(items.filter((x) => x.app));
    sel = -1;
    let idx = 0;
    items.forEach((x) => {
      if (x.head) { const h = document.createElement('div'); h.className = 'sec'; h.textContent = x.head; grid.appendChild(h); return; }
      if (x.letter) { const h = document.createElement('div'); h.className = 'letterhead'; h.textContent = x.letter; grid.appendChild(h); return; }
      const t = tile(x, idx++);
      if (!x.pinned) { t.classList.add('li'); const m = document.createElement('i'); m.className = 'lm'; m.textContent = x.mark; t.prepend(m); }
      grid.appendChild(t);
    });
    $('label').textContent = '';
    $('label').hidden = true;
    $('empty').hidden = apps.length > 0;
    $('empty').textContent = 'Programme werden geladen …';
    mark();
    return;
  }
  $('label').hidden = false;
  appItems.forEach((it, idx) => grid.appendChild(tile(it, idx)));
  $('label').textContent = appItems.length ? 'Programme' : '';
  $('empty').hidden = !(!appItems.length && !rows.length);
  $('empty').textContent = 'Nichts gefunden';
  mark();
}

function tile(it, idx) {
    const a = it.app;
    const b = document.createElement('button');
    b.className = 'app';
    b.style.animationDelay = Math.min(idx, 24) * 14 + 'ms';
    const ic = iconCache.get(a.path);
    if (ic) { const img = document.createElement('img'); img.src = ic; img.alt = ''; b.appendChild(img); }
    else {
      const l = document.createElement('div'); l.className = 'letter'; l.textContent = a.name.charAt(0).toUpperCase(); b.appendChild(l);
      if (!iconCache.has(a.path)) {
        iconCache.set(a.path, '');
        api.invoke('start:icon', a.path).then((url) => {
          if (!url) return;
          iconCache.set(a.path, url);
          if (b.isConnected) { const img = document.createElement('img'); img.src = url; img.alt = ''; l.replaceWith(img); }
        }).catch(() => {});
      }
    }
    const s = document.createElement('span'); s.textContent = a.name; b.appendChild(s);
    b.title = a.name;
    b.addEventListener('click', () => run(it));
    b.addEventListener('mousemove', () => { if (shown[sel] !== it) { sel = shown.indexOf(it); mark(); } });
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); openCtx(a, e.clientX, e.clientY); });
    it.el = b;
    return b;
}

/* ---------- Rechtsklick: Anheften / Lösen ---------- */
const ctx = document.createElement('div');
ctx.className = 'ctx';
document.body.appendChild(ctx);
function closeCtx() { ctx.classList.remove('show'); }
function openCtx(a, x, y) {
  const isPinned = pins.includes(a.path);
  ctx.textContent = '';
  const add = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.addEventListener('click', () => { closeCtx(); fn(); }); ctx.appendChild(b); };
  add('Öffnen', () => run({ app: a }));
  add(isPinned ? 'Lösen' : 'Anheften', () => {
    pins = isPinned ? pins.filter((p) => p !== a.path) : pins.concat(a.path);
    api.send('start:setPins', pins);
    render();
  });
  if (isPinned && pins.indexOf(a.path) > 0) add('Nach vorne', () => { pins = [a.path].concat(pins.filter((p) => p !== a.path)); api.send('start:setPins', pins); render(); });
  ctx.style.left = Math.min(x, innerWidth - 170) + 'px';
  ctx.style.top = Math.min(y, innerHeight - 130) + 'px';
  ctx.classList.add('show');
}
document.addEventListener('mousedown', (e) => { if (!ctx.contains(e.target)) closeCtx(); });
function mark() {
  shown.forEach((s, i) => s.el && s.el.classList.toggle('sel', i === sel));
  const cur = shown[sel];
  if (cur && cur.el && cur.el.scrollIntoView) cur.el.scrollIntoView({ block: 'nearest' });
}
q.addEventListener('input', render);

function run(item) {
  if (!item) return;
  if (item.kind === 'calc') {
    navigator.clipboard.writeText(String(item.value).replace('.', ',')).catch(() => {});
    item.el.querySelector('small').textContent = 'Kopiert';
    return;
  }
  if (item.kind === 'web') { api.send('start:web', item.text); hide(); return; }
  if (item.app) { api.send('start:open', item.app.path); hide(); }
}
document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => { api.send('start:action', b.dataset.act); hide(); }));

/* ---------- Vorschau im Browser ---------- */
function mockApi() {
  const names = ['Audacity', 'Blender', 'Claude', 'Discord', 'Editor', 'Excel', 'Explorer', 'GIMP', 'Google Chrome', 'Microsoft Edge', 'Minecraft Launcher', 'OBS Studio', 'Paint', 'PowerPoint', 'Rechner', 'Roblox Player', 'Roblox Studio', 'Snipping Tool', 'Spotify', 'Steam', 'Terminal', 'VLC media player', 'Visual Studio Code', 'Word', 'Xbox'];
  const handlers = {};
  setTimeout(() => (handlers['start:show'] || []).forEach((f) => f()), 50);
  return {
    send() {},
    on: (c, f) => { (handlers[c] = handlers[c] || []).push(f); },
    invoke: (c) => Promise.resolve(c === 'start:apps' ? names.map((n) => ({ key: n.toLowerCase(), name: n, path: n })) : c === 'start:pins' ? ['Google Chrome', 'Discord', 'Spotify', 'Steam', 'Roblox Studio', 'Visual Studio Code'] : c === 'app:info' ? { settings: { name: 'Alex' } } : '')
  };
}
