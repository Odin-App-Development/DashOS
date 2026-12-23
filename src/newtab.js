// DashOS – Neuer Tab
(() => {
  const mock = {
    data: async () => ({
      name: 'Mika',
      tiles: [
        ['https://www.youtube.com', 'YouTube'], ['https://mail.google.com', 'Gmail'], ['https://www.netflix.com', 'Netflix'],
        ['https://claude.ai', 'Claude'], ['https://github.com', 'GitHub'], ['https://de.wikipedia.org', 'Wikipedia']
      ].map(([url, title]) => ({ url, title })),
      recent: [],
      music: { title: 'Neon Rain', artist: 'Lumen Drive', playing: true, art: '' },
      notes: [{ id: 'a', kind: 'todo', text: 'Musterbericht fertig schreiben' }, { id: 'b', kind: 'todo', text: 'Geschenk einpacken' }, { id: 'c', kind: 'note', text: 'Radtour am See, danach Pizza' }],
      weather: { temp: 4, text: 'Leicht bewölkt' },
      engine: 'google',
      artifacts: [
        { url: 'https://claude.ai/public/artifacts/demo-1', title: 'Haushaltsplaner' },
        { url: 'https://claude.ai/public/artifacts/demo-2', title: 'Pomodoro-Timer mit Statistik' }
      ],
      ai: true
    }),
    go: (t) => console.log('go', t),
    open: (u) => console.log('open', u),
    claude: (t) => console.log('claude', t),
    music: async () => ({ title: 'Neon Rain', artist: 'Lumen Drive', playing: true, art: '' }), media: (c) => console.log('media', c), page: (p) => console.log('page', p),
    note: async (t) => [{ id: 'n', kind: 'note', text: t }], noteDone: async () => [],
    removeTile: (u) => console.log('removeTile', u)
  };
  const nt = window.nt || mock;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const privat = new URLSearchParams(location.search).has('privat');
  if (privat) { document.documentElement.classList.add('privat-tab'); document.title = 'Inkognito'; $('privat').hidden = false; $('clock').textContent = 'Inkognito'; $('q').placeholder = 'Suchen oder Adresse eingeben'; }

  let name = '';
  let timer;
  function tick() {
    if (privat) return;
    const now = new Date();
    const h = now.getHours();
    const hello = h >= 5 && h < 11 ? 'Guten Morgen' : h >= 11 && h < 18 ? 'Guten Tag' : h >= 18 && h < 22 ? 'Guten Abend' : 'Gute Nacht';
    $('clock').textContent = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    $('greet').textContent = name ? `${hello}, ${name}` : hello;
    clearTimeout(timer);
    timer = setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 20);
  }
  tick();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  // Suchen oder Claude fragen: umschalten per Klick oder Tab-Taste
  const q = $('q');
  const siteIcon = (host) => `https://www.google.com/s2/favicons?domain=${host}&sz=64`;
  const ENG = { google: ['Google', 'google.com'], duckduckgo: ['DuckDuckGo', 'duckduckgo.com'], bing: ['Bing', 'bing.com'], ecosia: ['Ecosia', 'ecosia.org'] };
  const putIcon = (id, host) => { const i = new Image(); i.alt = ''; i.onload = () => $(id).replaceChildren(i); i.src = siteIcon(host); };
  let claude = false;
  function setMode(on) {
    claude = on;
    $('mClaude').classList.toggle('on', on); $('mSearch').classList.toggle('on', !on);
    $('mClaude').setAttribute('aria-checked', String(on)); $('mSearch').setAttribute('aria-checked', String(!on));
    q.placeholder = on ? 'Frag Claude etwas' : 'Suchen oder Adresse eingeben';
    q.focus();
  }
  $('mClaude').addEventListener('click', () => setMode(true));
  $('mSearch').addEventListener('click', () => setMode(false));
  if (!privat) putIcon('clIco', 'claude.ai');
  const go = (other) => { const t = q.value.trim(); if (!t) { q.focus(); return; } if (claude !== !!other) nt.claude(t); else nt.go(t); };
  $('form').addEventListener('submit', (e) => { e.preventDefault(); go(); });
  q.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && e.shiftKey && !privat) { e.preventDefault(); go(true); }
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !privat && q.value.trim()) { e.preventDefault(); setMode(!claude); }
  });
  q.addEventListener('input', () => $('form').classList.toggle('full', !!q.value.trim()));
  q.focus();

  function tile(t, i) {
    let host = '';
    try { host = new URL(t.url).hostname; } catch (_) { /* ungültige Adresse */ }
    const title = t.title || host.replace(/^www\./, '') || t.url;

    const li = el('li', 'tile');
    li.style.setProperty('--i', i);
    const open = el('button', 'open');
    open.type = 'button';
    open.title = title;
    const icon = el('span', 'icon', title.charAt(0).toUpperCase());
    if (host) {
      const img = new Image();
      img.alt = '';
      img.onload = () => icon.replaceChildren(img);
      img.src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
    }
    open.append(icon, el('span', 'name', title));
    open.addEventListener('click', () => nt.open(t.url));

    const rm = el('button', 'rm');
    rm.type = 'button';
    rm.title = 'Entfernen';
    rm.setAttribute('aria-label', `${title} entfernen`);
    rm.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>';
    rm.addEventListener('click', () => { nt.removeTile(t.url); li.remove(); q.focus(); });

    li.append(open, rm);
    return li;
  }

  function pill(a, i) {
    const li = el('li');
    li.style.setProperty('--i', i);
    const b = el('button', 'pill');
    b.type = 'button';
    b.title = a.title || a.url;
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3c.8 4.9 2.6 6.7 7.5 7.5-4.9.8-6.7 2.6-7.5 7.5-.8-4.9-2.6-6.7-7.5-7.5C8.4 9.7 10.2 7.9 11 3zM18.5 16v5M16 18.5h5"/></svg>';
    b.append(el('span', null, a.title || 'Artifact'));
    b.addEventListener('click', () => nt.open(a.url));
    li.append(b);
    return li;
  }

  /* ---------- Kleines Dashboard: Musik, Notizen, Speedtest ---------- */
  let artNow = '';
  function showMusic(m) {
    const an = !!(m && m.title);
    $('music').classList.toggle('on', an);
    $('music').classList.toggle('playing', an && m.playing !== false);
    $('mTitle').textContent = an ? m.title : 'Gerade still';
    $('mArtist').textContent = an ? m.artist || '' : 'Spiel irgendwo Musik ab';
    const art = an ? m.art || '' : '';
    if (art !== artNow) { artNow = art; const i = $('art'); i.hidden = true; if (art) { i.onload = () => { i.hidden = false; }; i.src = art; } }
  }
  function showNotes(list) {
    list = list || [];
    $('nList').replaceChildren(...(list.length ? list.map((n) => {
      const li = el('li');
      if (n.kind === 'todo') { const b = el('button', 'ck'); b.type = 'button'; b.setAttribute('aria-label', `„${n.text}“ abhaken`); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12.500l4.200 4.200L19 7"/></svg>'; b.addEventListener('click', () => { li.classList.add('ok'); setTimeout(() => nt.noteDone(n.id).then(showNotes), 420); }); li.append(b); }
      const t = el('button', 'tx', n.text); t.type = 'button'; t.addEventListener('click', () => nt.page('notes')); li.append(t);
      return li;
    }) : [el('li', 'no', 'Noch keine Notizen. Mit [] am Anfang wird es eine Aufgabe.')]));
  }
  if (!privat) {
    document.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { nt.media(b.dataset.m); if (b.dataset.m === 'toggle') $('music').classList.toggle('playing'); setTimeout(poll, 900); }));
    $('mOpen').addEventListener('click', () => nt.page('music'));
    $('wSpeed').addEventListener('click', () => nt.page('speed'));
    $('wDash').addEventListener('click', () => nt.page('home'));
    $('nForm').addEventListener('submit', (e) => { e.preventDefault(); const t = $('nIn').value.trim(); if (!t) return; $('nIn').value = ''; nt.note(t).then(showNotes); });
  }
  // Nur nachsehen, solange der Tab wirklich zu sehen ist
  async function poll() { if (privat || document.hidden || !document.hasFocus()) return; try { showMusic(await nt.music()); } catch (e) { /* egal */ } }
  if (!privat) setInterval(poll, 3000);

  nt.data().then((d) => {
    if (!d) return;
    name = d.name || '';
    const en = ENG[d.engine] || ENG.google;
    $('engName').textContent = en[0];
    putIcon('engIco', en[1]);
    tick();
    if (d.weather) {
      const temp = d.weather.temp;
      $('weather').textContent = [temp == null ? '' : `${Math.round(temp)}°`, d.weather.text].filter(Boolean).join('  ·  ');
      $('weather').hidden = false;
    }
    $('tiles').replaceChildren(...(d.tiles || []).slice(0, 8).map(tile));
    const arts = d.artifacts || [];
    $('pills').replaceChildren(...arts.map(pill));
    $('artifacts').hidden = !arts.length;
    if (!privat) { showMusic(d.music); showNotes(d.notes); $('board').hidden = false; }
  }).catch((e) => console.error(e));
})();
