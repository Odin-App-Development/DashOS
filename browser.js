// DashOS – der Browser: Tabs, schlafende Tabs, Werbeblocker, Claude-Seitenleiste
const {
  BrowserWindow, WebContentsView, powerMonitor, ipcMain, session, shell, clipboard, app, net: enet, dialog, utilityProcess, safeStorage
} = require('electron');
const path = require('path');
const fs = require('fs');
const { fileURLToPath } = require('url');

const CHROME_H = 84;          // Tabs (40) + Werkzeugleiste (44)
const CLAUDE_W = 440;         // Claude-Seitenleiste
const SLEEP_MIN_DEFAULT = 10; // Tabs schlafen nach 10 Minuten im Hintergrund

const SEARCH = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  bing: 'https://www.bing.com/search?q=',
  ecosia: 'https://www.ecosia.org/search?q='
};

function createBrowser(d) {
  // d: { src, preload, dataDir, icon, log, settings(), saveSettings(), onDashLoad(), sendToDash(), onClose() }
  const log = d.log;
  // Geht das Fenster zu, wird alles hier wieder abgemeldet: sonst lässt es sich nicht neu öffnen
  const weg = [];
  const ipc = {
    on(ch, fn) { ipcMain.on(ch, fn); weg.push(() => ipcMain.removeListener(ch, fn)); },
    handle(ch, fn) { ipcMain.handle(ch, fn); weg.push(() => ipcMain.removeHandler(ch)); }
  };
  const immer = (fn, ms) => { const t = setInterval(fn, ms); weg.push(() => clearInterval(t)); };
  const file = (n) => path.join(d.dataDir, n);
  const readJson = (n, def) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch (e) { return def; } };
  const writeJson = (n, v) => { try { fs.writeFileSync(file(n) + '.tmp', JSON.stringify(v)); fs.renameSync(file(n) + '.tmp', file(n)); } catch (e) { log('Speichern ' + n, e); } };

  /* ---------- Websitzung: wie Chrome, sparsam, mit Werbeblocker ---------- */
  const web = session.fromPartition('persist:web');
  const chromeUA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
  web.setUserAgent(chromeUA);
  try { web.setSpellCheckerLanguages(['de-DE', 'en-US']); } catch (e) { /* egal */ }

  // Werbung und Tracker blocken – spart viel CPU, RAM und Akku
  const blockedBy = new Map(); // webContentsId -> Anzahl
  let blocker = null;
  async function startBlocker() {
    try {
      const { ElectronBlocker } = require('@ghostery/adblocker-electron');
      // ältere Electron-Versionen: Preload-Registrierung nachrüsten
      if (!web.registerPreloadScript) {
        web.registerPreloadScript = (o) => { web.setPreloads(web.getPreloads().concat(o.filePath)); return o.filePath; };
        web.unregisterPreloadScript = (id) => web.setPreloads(web.getPreloads().filter((p) => p !== id));
      }
      const cache = file('adblock.bin');
      blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking((u, o) => enet.fetch(u, o), {
        path: cache,
        read: fs.promises.readFile,
        write: fs.promises.writeFile
      });
      blocker.on('request-blocked', (req) => {
        const id = req.tabId;
        if (id == null) return;
        blockedBy.set(id, (blockedBy.get(id) || 0) + 1);
        pushStateSoon();
      });
      // Seiten, auf denen der Werbeblocker aus ist, gar nicht erst prüfen
      const vorher = blocker.onBeforeRequest, kopf = blocker.onHeadersReceived, kosm = blocker.onInjectCosmeticFilters;
      blocker.onBeforeRequest = (x, cb) => (x.resourceType === 'mainFrame' || freieTabs.has(x.webContentsId) ? cb({}) : vorher(x, cb));
      blocker.onHeadersReceived = (x, cb) => (freieTabs.has(x.webContentsId) ? cb({}) : kopf(x, cb));
      blocker.onInjectCosmeticFilters = async (e, url, msg) => (freieTabs.has(e.sender.id) ? undefined : kosm(e, url, msg));
      if (d.settings().adblock !== false) blockerAn();
      if (priv) privBlocker();
      log('Werbeblocker bereit');
    } catch (e) { log('Werbeblocker:', e); }
  }
  // Antwort-Kopfzeilen braucht der Blocker nur bei Seiten, nicht bei jedem Bild und Skript: spart viel Hin und Her
  const NUR_SEITEN = { urls: ['<all_urls>'], types: ['mainFrame', 'subFrame'] };
  function blockerAn() {
    blocker.enableBlockingInSession(web);
    web.webRequest.onHeadersReceived(NUR_SEITEN, (x, cb) => blocker.onHeadersReceived(x, cb));
  }
  // Werbeblocker für einzelne Seiten aus (gilt auch für Unterseiten wie m.beispiel.de)
  const freieTabs = new Set(); // webContents-Ids, auf denen gerade nichts geblockt wird
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const istFrei = (host) => !!host && (d.settings().adblockOff || []).some((h) => host === h || host.endsWith('.' + h));
  function setFrei(host, frei) {
    const alt = d.settings().adblockOff || [];
    d.saveSettings({ adblockOff: frei ? [...new Set([...alt, host])].slice(-300) : alt.filter((h) => host !== h && !host.endsWith('.' + h)) });
    for (const t of tabs) if (t.kind === 'web' && t.view) {
      const jetzt = istFrei(hostOf(t.url)), id = t.view.webContents.id;
      if (jetzt === freieTabs.has(id)) continue;
      if (jetzt) freieTabs.add(id); else freieTabs.delete(id);
      t.view.webContents.reload();
    }
    pushState();
  }
  function setAdblock(on) {
    if (!blocker) return;
    try { if (on) blockerAn(); else blocker.disableBlockingInSession(web); } catch (e) { log('Werbeblocker umschalten:', e); }
    if (priv) privBlocker();
  }

  /* ---------- Verlauf, Lesezeichen, Berechtigungen ---------- */
  let history = readJson('history.json', []);
  let bookmarks = readJson('bookmarks.json', []);
  let perms = readJson('permissions.json', {});
  let histT = null;
  const altWeg = () => { const n = d.settings().historyDays; if (!n) return; const ab = Date.now() - n * 864e5, l = history.length; history = history.filter((h) => h.t >= ab); if (history.length !== l) writeJson('history.json', history); };
  altWeg();
  function addHistory(url, title) {
    if (!/^https?:/.test(url)) return;
    const last = history[history.length - 1];
    if (last && last.url === url) { last.title = title || last.title; last.t = Date.now(); }
    else history.push({ url, title: title || url, t: Date.now() });
    if (history.length > 6000) history = history.slice(-5000);
    clearTimeout(histT);
    histT = setTimeout(() => writeJson('history.json', history), 2000);
  }
  function topSites(n) {
    const count = new Map();
    for (const h of history.slice(-3000)) {
      let host; try { host = new URL(h.url).origin; } catch (e) { continue; }
      const c = count.get(host) || { url: host + '/', title: h.title, n: 0 };
      c.n++; if (h.title) c.title = h.title;
      count.set(host, c);
    }
    const hidden = new Set(d.settings().hiddenTiles || []);
    return [...count.values()].filter((c) => !hidden.has(c.url)).sort((a, b) => b.n - a.n).slice(0, n).map(({ url, title }) => ({ url, title }));
  }

  /* ---------- Fenster ---------- */
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600,
    frame: false, show: false, backgroundColor: '#0b0b0d', icon: d.icon, title: 'DashOS',
    webPreferences: { preload: d.preload }
  });
  win.loadFile(path.join(d.src, 'browser.html'));

  // Popups über der Webseite (Vorschläge, Menüs, Suchen): eigene durchsichtige Ebene
  const pop = new WebContentsView({ webPreferences: { preload: d.preload } });
  pop.setBackgroundColor('#00000000');
  pop.webContents.loadFile(path.join(d.src, 'browser-pop.html'));
  let popOpen = null, popAnker = null; // popAnker: Mitte des Knopfs, aus dem das Popup wächst
  let popGone = { kind: null, t: 0 }; // zuletzt durch Wegklicken geschlossen

  // Claude-Seitenleiste (claude.ai mit deinem Konto)
  let claude = null;
  let claudeOpen = false;

  const tabs = [];
  let nextId = 1;
  let activeId = 0;
  let htmlFull = false;
  let altView = null, altU = null, altRuhe = 0, altT = 0;
  const aus = require(path.join(d.src, 'ausbau.js')).createAusbau({
    readJson, writeJson, hostOf, log, active: () => active(), tabs: () => tabs, sichtbar: (t) => !win.isDestroyed() && win.isVisible() && !win.isMinimized() && imBild(t),
    toast: (x) => { if (!win.isDestroyed()) win.webContents.send('b:toast', x); }, leiste: (c, x) => { if (!win.isDestroyed()) win.webContents.send(c, x); }, pop: (k, x) => openPop(k, x), fetch: (u, x) => web.fetch(u, x), oeffne: (u) => { if (win.isMinimized()) win.restore(); win.show(); newTab({ url: u }); }, datei: (...x) => aus.datei(...x)
  });
  aus.datei = (name, daten, woher) => { name = name.replace(/[\\/:*?"<>|]/g, '_'); const x = path.extname(name); let p = path.join(dlOrdner(), name), n = 1; while (fs.existsSync(p)) p = path.join(dlOrdner(), `${path.basename(name, x)} (${n++})${x}`); fs.writeFileSync(p, daten); downloads.unshift({ id: Date.now() + Math.random(), name: path.basename(p), path: p, url: '', host: woher, total: daten.length, got: daten.length, state: 'completed' }); dlMerken(); pushState(); };
  weg.push(() => aus.aus());
  const closed = []; // zuletzt geschlossene Tabs

  const byId = (id) => tabs.find((t) => t.id === id);
  const active = () => byId(activeId);
  const byWc = (wc) => tabs.find((t) => t.view && t.view.webContents === wc);

  // Eigene Seiten, die mit unserer kleinen Schnittstelle sprechen
  const SEITEN = { dienste: 'DashOS-Dienste', zeit: 'Zeitreise', neu: 'Was ist neu', alle: 'Alle Tabs', bib: 'Bibliothek', klang: 'Klangwelt', skizze: 'Skizze', tag: 'Dein Tag', lesen: 'Lesestapel', funde: 'Fundstücke' };
  const sicht = () => tabs.filter((t) => aus.R.ist(t));
  const partnerVon = (t) => (t && t.partner && byId(t.partner)) || null;
  const imBild = (t) => !!t && (t.id === activeId || (active() || {}).partner === t.id);
  let teilung = .5;
  /* ---------- Tabs ---------- */
  function makeView(kind, privat) {
    if (kind === 'dash') return new WebContentsView({ webPreferences: { preload: d.preload } });
    if (kind === 'newtab') return new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload-newtab.js'), sandbox: true } });
    if (kind === 'build') return new WebContentsView({ webPreferences: { sandbox: true } });
    if (SEITEN[kind]) return new WebContentsView({ webPreferences: { sandbox: true, preload: path.join(d.src, 'dienste-preload.js') } });
    if (kind === 'weather' || kind === 'news') return new WebContentsView({ webPreferences: { session: weatherSession(), sandbox: true, autoplayPolicy: 'no-user-gesture-required', preload: path.join(d.src, 'tv-preload.js') } });
    // ohne Herkunfts-Sperre, sonst lehnt der Testserver den Upload ab. Die Seite ist unsere eigene und darf per CSP nur dorthin.
    if (kind === 'speed') return new WebContentsView({ webPreferences: { session: speedSession(), sandbox: true, webSecurity: false } });
    if (!privat && spare) { const v = spare; spare = null; clearTimeout(spareT); return v; }
    return webView(privat ? privSession() : web);
  }
  const webView = (ses) => new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true, backgroundThrottling: true } });

  // Tippt gleich jemand eine Adresse? Dann steht die Webansicht schon bereit und muss nicht erst starten.
  // Nach 90 Sekunden ohne Nutzung wird sie wieder weggeworfen, damit sie keinen Speicher belegt.
  let spare = null, spareT = null;
  function warm() {
    if (win.isDestroyed()) return;
    try { web.preconnect({ url: new URL(SEARCH[d.settings().searchEngine] || SEARCH.google).origin, numSockets: 2 }); } catch (e) { /* egal */ }
    if (!spare) { spare = webView(web); spare.webContents.dashosWarm = true; spare.webContents.loadURL('about:blank').catch(() => {}); }
    clearTimeout(spareT);
    spareT = setTimeout(cool, 90000);
  }
  function cool() { clearTimeout(spareT); if (!spare) return; const v = spare; spare = null; try { v.webContents.close(); } catch (e) { /* egal */ } }
  weg.push(cool);

  // Wetter-App und Nachrichten: eigene Sitzung, merkt sich nur die gespeicherten Orte. Wetterdienste und RSS-Feeds dürfen von unserer Seite gelesen werden.
  // Zwischen Wetter und Wetterbericht darf die Seite selbst wechseln, sonst nirgendwohin
  const eigene = (url) => { try { const u = new URL(url); return u.protocol === 'file:' && ['weather.html', 'tv.html'].some((f) => path.normalize(fileURLToPath(u)) === path.join(d.src, f)); } catch (e) { return false; } };
  const TOOLS = ['speed', 'build', 'weather', 'news', ...Object.keys(SEITEN)];
  let weatherSes = null;
  function weatherSession() {
    if (weatherSes) return weatherSes;
    weatherSes = session.fromPartition('persist:wetter');
    weatherSes.webRequest.onHeadersReceived({ urls: ['https://api.brightsky.dev/*', 'https://*.open-meteo.com/*', 'https://www.zdfheute.de/*', 'https://www.t-online.de/*', 'https://images.t-online.de/*', 'https://api.frankfurter.dev/*', 'https://earthquake.usgs.gov/*', 'https://de.wikipedia.org/*'] }, (x, cb) => {
      const h = {};
      for (const [k, v] of Object.entries(x.responseHeaders || {})) if (!/^access-control-allow-origin$/i.test(k)) h[k] = v;
      cb({ responseHeaders: { ...h, 'Access-Control-Allow-Origin': ['*'] } });
    });
    return weatherSes;
  }

  // Der Speedtest misst mit den offenen Testservern von Cloudflare, in einer eigenen leeren Sitzung
  let speedSes = null;
  function speedSession() {
    if (speedSes) return speedSes;
    speedSes = session.fromPartition('speedtest');
    speedSes.webRequest.onHeadersReceived({ urls: ['https://speed.cloudflare.com/*'] }, (x, cb) => {
      const h = {};
      for (const [k, v] of Object.entries(x.responseHeaders || {})) if (!/^timing-allow-origin$/i.test(k)) h[k] = v;
      cb({ responseHeaders: { ...h, 'Timing-Allow-Origin': ['*'] } });
    });
    return speedSes;
  }

  /* ---------- Inkognito: eigene Sitzung nur im Arbeitsspeicher ---------- */
  // Alle Inkognito-Tabs teilen sie sich; mit dem letzten Tab wird alles gelöscht
  let priv = null, privNr = 0, privPerms = {};
  function privSession() {
    if (priv) return priv;
    priv = session.fromPartition('inkognito-' + (++privNr)); // ohne „persist:“ landet nichts auf der Festplatte
    priv.dashosPrivat = true;
    priv.setUserAgent(chromeUA);
    try { priv.setSpellCheckerLanguages(['de-DE', 'en-US']); } catch (e) { /* egal */ }
    priv.on('will-download', onPrivDownload);
    setupPerms(priv, () => privPerms);
    privBlocker();
    return priv;
  }
  // Der Werbeblocker kann sich nur in einer Sitzung selbst anmelden, hier deshalb von Hand
  function privBlocker() {
    const on = !!blocker && d.settings().adblock !== false, alle = { urls: ['<all_urls>'] };
    try {
      priv.webRequest.onHeadersReceived(NUR_SEITEN, on ? (x, cb) => blocker.onHeadersReceived(x, cb) : null);
      priv.webRequest.onBeforeRequest(alle, on ? (x, cb) => blocker.onBeforeRequest(x, cb) : null);
    } catch (e) { log('Werbeblocker (Inkognito):', e); }
  }
  function endPriv() {
    if (!priv || tabs.some((t) => t.priv)) return;
    const s = priv;
    priv = null; privPerms = {};
    BrowserWindow.getAllWindows().forEach((w) => { if (w.webContents.session === s) w.destroy(); }); // offene Anmelde-Fenster
    for (let i = downloads.length - 1; i >= 0; i--) if (downloads[i].priv) downloads.splice(i, 1);
    s.clearStorageData().catch(() => {}); s.clearCache().catch(() => {}); s.clearAuthCache().catch(() => {});
    if (!win.isDestroyed()) win.webContents.send('b:toast', 'Inkognito beendet, alles gelöscht');
  }
  const newPrivTab = () => newTab({ priv: true });

  function newTab({ url = '', kind, wohin = '', activate = true, after = null, title, priv: privat = false } = {}) {
    kind = kind || (url ? 'web' : 'newtab');
    const t = { id: nextId++, kind, wohin, priv: !!privat, url: url || '', title: title || (kind === 'newtab' ? (privat ? 'Inkognito' : 'Neuer Tab') : kind === 'dash' ? 'DashOS' : kind === 'speed' ? 'Speedtest' : kind === 'build' ? 'Webseitenbauer' : kind === 'weather' ? 'Wetter' : kind === 'news' ? 'Nachrichten' : SEITEN[kind] || ''), favicon: '', loading: false, audible: false, muted: false, sleeping: false, lastActive: Date.now(), zoom: kind === 'web' || kind === 'newtab' ? grundZoom() : 1, canBack: false, canFwd: false, error: null };
    const at = after != null ? tabs.findIndex((x) => x.id === after) + 1 : tabs.length;
    const nach = after != null && byId(after);
    t.raum = (nach && nach.kind !== 'dash' && nach.raum) || aus.R.jetzt();
    t.group = nach && !t.priv && !nach.priv ? nach.group || null : null; // Links aus einer Gruppe bleiben in der Gruppe
    tabs.splice(at || tabs.length, 0, t);
    ordnen();
    wake(t);
    if (activate) activate_(t.id); else pushState();
    return t;
  }

  function wake(t) {
    if (t.view) return;
    t.view = makeView(t.kind, t.priv);
    t.sleeping = false;
    const wc = t.view.webContents;
    if (t.kind === 'web') t.view.setBackgroundColor('#ffffff');
    else t.view.setBackgroundColor('#0b0b0d');
    wireView(t);
    if (t.kind === 'dash') wc.loadFile(path.join(d.src, 'dashboard.html'), { query: { tab: '1', welt: aus.o.welt } });
    else if (SEITEN[t.kind]) wc.loadFile(path.join(d.src, t.kind + '.html'), { hash: t.wohin || '', query: { welt: aus.o.welt } });
    else if (t.kind === 'speed' || t.kind === 'build') wc.loadFile(path.join(d.src, t.kind === 'speed' ? 'speed.html' : 'builder.html'), { query: { welt: aus.o.welt } });
    else if (t.kind === 'weather' || t.kind === 'news') { const o = d.weatherPlace(); wc.loadFile(path.join(d.src, t.kind === 'news' ? 'tv.html' : 'weather.html'), { query: o ? { welt: aus.o.welt, name: String(o.name || ''), lat: String(o.lat), lon: String(o.lon) } : { welt: aus.o.welt } }); }
    else if (t.kind === 'newtab') wc.loadFile(path.join(d.src, 'newtab.html'), { query: t.priv ? { privat: '1' } : { welt: aus.o.welt } });
    else wc.loadURL(t.url).catch(() => {});
    if (t.muted) wc.setAudioMuted(true);
  }

  // Schlafen: Seite komplett entladen, nur Titel/Symbol/Adresse bleiben
  const toent = (t) => { try { return !!(t.view && (t.audible || t.view.webContents.isCurrentlyAudible())); } catch (e) { return false; } };
  function sleep(t) {
    if (!t.view || t.kind === 'dash' || imBild(t)) return;
    try { win.contentView.removeChildView(t.view); } catch (e) { /* war nicht dran */ }
    try { t.view.webContents.close(); } catch (e) { /* egal */ }
    t.view = null;
    t.sleeping = true;
    t.loading = false;
    pushState();
  }
  immer(() => {
    const mins = +(d.settings().sleepAfter ?? SLEEP_MIN_DEFAULT);
    if (!mins) return;
    const limit = Date.now() - mins * 60000;
    for (const t of tabs) {
      if (t.view && t.kind === 'web' && t.id !== activeId && !t.audible && t.lastActive < limit) sleep(t);
    }
  }, 30000);

  function activate_(id) {
    const t = byId(id);
    if (!t) return;
    const prev = active(), pp = partnerVon(prev), neben = pp === t;
    if (t.kind !== 'dash' && t.raum && t.raum !== aus.R.jetzt()) aus.R.setz(t.raum);
    if (searchFx && searchFx.id !== id) endSearch();
    if (prev && prev !== t) { prev.lastActive = Date.now(); if (pp) pp.lastActive = Date.now(); if (!neben) for (const v of [prev.view, prev.alt, pp && pp.view]) if (v) try { win.contentView.removeChildView(v); v.setVisible(false); // unsichtbar heißt für die Seite: keine Animationen mehr rechnen
      } catch (e) { /* egal */ } }
    activeId = id;
    const gr = t.group && groups.find((g) => g.id === t.group);
    if (gr && gr.closed) { gr.closed = false; saveGroups(); }
    t.lastActive = Date.now();
    wake(t);
    const p2 = partnerVon(t); if (p2 && !neben) { wake(p2); win.contentView.addChildView(p2.view, 0); }
    t.view.setVisible(true); if (p2) p2.view.setVisible(true);
    if (!neben) win.contentView.addChildView(t.view, 0);
    layout();
    setTimeout(() => { if (activeId === id) aus.knips(t); }, 1300);
    syncHint();
    if (t.kind === 'dash') t.view.webContents.executeJavaScript("dispatchEvent(new Event('focus'))").catch(() => {});
    if (t.kind === 'newtab' && !t.priv) warm();
    if (win.isFocused()) t.view.webContents.focus();
    closePop();
    pushState();
  }

  function closeTab(id) {
    const i = tabs.findIndex((x) => x.id === id);
    const t = tabs[i];
    if (!t || t.kind === 'dash') return;
    if (t.kind === 'web' && t.url && !t.priv) closed.push({ url: t.url, title: t.title, at: i });
    if (closed.length > 25) closed.shift();
    tabs.splice(i, 1); aus.vergiss(t);
    const pa = partnerVon(t); if (pa) pa.partner = null;
    for (const v of [t.view, t.alt]) if (v) { try { win.contentView.removeChildView(v); } catch (e) { /* egal */ } try { v.webContents.close(); } catch (e) { /* egal */ } }
    if (activeId === id) {
      // lieber in derselben Gruppe bleiben und keine zugeklappte Gruppe aufreißen
      const offen = (x) => x && !versteckt(x) && sicht().includes(x);
      const next = pa || [tabs[i], tabs[i - 1]].find((x) => offen(x) && t.group && x.group === t.group) || tabs.slice(i).find(offen) || tabs.slice(0, i).reverse().find(offen) || tabs[0];
      activeId = 0;
      if (next) activate_(next.id);
    } else if (pa) layout();
    if (t.priv) endPriv();
    pushState();
  }

  /* ---------- Zwei Seiten nebeneinander ---------- */
  function teilen(id) {
    const a = active(), z = byId(id); if (!a || !z || a === z) return; if (a.kind === 'dash' || z.kind === 'dash') { win.webContents.send('b:toast', 'Das Dashboard bleibt allein'); return; } if (a.priv !== z.priv) { win.webContents.send('b:toast', 'Inkognito und normale Tabs bleiben getrennt'); return; }
    einzeln(true); const alt = partnerVon(z); if (alt) alt.partner = null; a.partner = z.id; z.partner = a.id; z.raum = a.raum; if (z.group !== a.group) z.group = a.group; const i = tabs.indexOf(z); tabs.splice(i, 1); tabs.splice(tabs.indexOf(a) + 1, 0, z); ordnen();
    wake(z); z.view.setVisible(true); win.contentView.addChildView(z.view, 0); layout(); pushState(); saveSession(); setTimeout(() => aus.knips(z), 1500);
  }
  function einzeln(still) { const a = active(), z = partnerVon(a); if (!z) return; a.partner = z.partner = null; if (z.view) { z.view.setVisible(true); try { win.contentView.removeChildView(z.view); } catch (e) { /* war nicht dran */ } } if (!still) { layout(); pushState(); saveSession(); } }
  function teilenNeu() { const a = active(); if (partnerVon(a)) { einzeln(); return; } if (!a || a.kind === 'dash') { win.webContents.send('b:toast', 'Öffne zuerst eine Seite'); return; } const n = newTab({ after: a.id, activate: false, priv: a.priv }); teilen(n.id); activate_(n.id); }
  function raumAuf(id) { if (!aus.R.setz(id)) return; const l = sicht().filter((t) => t.kind !== 'dash'), z = l.find((t) => t.id === aus.R.letzter()) || l.sort((x, y) => (y.lastActive || 0) - (x.lastActive || 0))[0]; if (z) activate_(z.id); else newTab(); pushState(); }

  /* ---------- Tab-Gruppen ---------- */
  const FARBEN = ['#2f6bff', '#3cc8f0', '#4ed6a0', '#ff9d42', '#ff6fa5', '#9a7bff'];
  let groups = readJson('groups.json', []).filter((g) => g && g.id && FARBEN.includes(g.color));
  const saveGroups = () => writeJson('groups.json', groups);
  let bereit = false; // erst wenn die letzte Sitzung wieder da ist, dürfen leere Gruppen weg
  const versteckt = (t) => !!t.group && groups.some((g) => g.id === t.group && g.closed);
  // Tabs einer Gruppe stehen immer nebeneinander; leere Gruppen verschwinden
  function ordnen() {
    const neu = [];
    for (const t of tabs) {
      if (neu.includes(t)) continue;
      if (t.group && !groups.some((g) => g.id === t.group)) t.group = null;
      if (t.group) neu.push(...tabs.filter((x) => x.group === t.group)); else neu.push(t);
    }
    tabs.splice(0, tabs.length, ...neu);
    if (!bereit) return;
    const n = groups.length;
    groups = groups.filter((g) => tabs.some((t) => t.group === g.id));
    if (n !== groups.length) saveGroups();
  }
  function newGroup(t) {
    const frei = FARBEN.find((c) => !groups.some((g) => g.color === c)) || FARBEN[groups.length % FARBEN.length];
    const g = { id: 'g' + Date.now().toString(36), name: '', color: frei, closed: false };
    groups.push(g); setGroup(t, g.id);
    return g;
  }
  function setGroup(t, id) {
    if (!t || t.kind === 'dash' || t.priv) return;
    // neuer Platz: hinter dem letzten Tab der Gruppe (bzw. hinter der alten Gruppe)
    const ziel = id || t.group;
    t.group = null;
    const i = tabs.indexOf(t); tabs.splice(i, 1);
    let letzter = -1; tabs.forEach((x, n) => { if (ziel && x.group === ziel) letzter = n; });
    tabs.splice(letzter >= 0 ? letzter + 1 : i, 0, t);
    t.group = id || null;
    ordnen(); saveGroups(); saveSession(); pushState();
  }
  function toggleGroup(id) {
    const g = groups.find((x) => x.id === id);
    if (!g) return;
    g.closed = !g.closed;
    if (g.closed) {
      const a = active();
      if (a && a.group === id) { const i = tabs.indexOf(a), n = tabs.slice(i).concat(tabs.slice(0, i).reverse()).find((x) => !versteckt(x)); activate_(n.id); }
      // Zugeklappt heißt: braucht gerade keiner. Also schlafen legen, außer es läuft Ton.
      tabs.filter((t) => t.group === id && t.kind === 'web' && !t.audible).forEach(sleep);
    }
    saveGroups(); pushState();
  }
  function openGroup(id, x) {
    const g = groups.find((y) => y.id === id);
    if (g) openPop('group', { id: g.id, name: g.name, color: g.color, colors: FARBEN, closed: g.closed, count: tabs.filter((t) => t.group === id).length }, { x: Math.max(6, x || 110), y: 40, width: 280, height: 300 });
  }
  function groupAction(id, what, val) {
    const g = groups.find((y) => y.id === id);
    if (!g) return;
    const drin = tabs.filter((t) => t.group === id);
    if (what === 'name') { g.name = String(val || '').slice(0, 30); saveGroups(); pushState(); return; }
    if (what === 'color' && FARBEN.includes(val)) { g.color = val; saveGroups(); pushState(); return; }
    closePop();
    if (what === 'new') newTab({ after: drin[drin.length - 1].id });
    else if (what === 'toggle') toggleGroup(id);
    else if (what === 'ungroup') { drin.forEach((t) => { t.group = null; }); ordnen(); saveSession(); pushState(); }
    else if (what === 'close') drin.forEach((t) => closeTab(t.id));
  }

  /* ---------- Hinweis: YouTube mag keine Werbeblocker ---------- */
  let hint = null, hintSkip = false;
  const YT = /(^|\.)youtube\.com$/;
  const brauchtHinweis = (t) => !!t && t.kind === 'web' && !hintSkip && !!blocker && d.settings().adblock !== false && YT.test(hostOf(t.url)) && !istFrei(hostOf(t.url));
  function syncHint() {
    const t = active(), soll = !win.isDestroyed() && brauchtHinweis(t);
    if (!soll) {
      if (hint) { const v = hint; hint = null; try { win.contentView.removeChildView(v); v.webContents.close(); } catch (e) { /* egal */ } }
      return;
    }
    if (!hint) {
      hint = new WebContentsView({ webPreferences: { preload: d.preload } });
      hint.setBackgroundColor('#1e2f52');
      hint.webContents.on('before-input-event', (e, input) => { if (shortcut(input)) e.preventDefault(); });
      hint.webContents.loadFile(path.join(d.src, 'adhint.html'));
      win.contentView.addChildView(hint, Math.min(1, win.contentView.children.length));
    }
    if (t.view) { hint.setBounds(t.view.getBounds()); t.view.webContents.setAudioMuted(true); }
  }
  ipc.on('hint:choice', (e, aus) => {
    if (!hint || e.sender !== hint.webContents) return;
    const t = active();
    if (aus) setFrei('youtube.com', true); else hintSkip = true; // „Trotzdem versuchen“ gilt bis zum nächsten Start
    syncHint();
    tabs.forEach((x) => { if (x.view && x.kind === 'web') x.view.webContents.setAudioMuted(!!x.muted); });
    if (t && t.view) t.view.webContents.focus();
  });

  /* ---------- Suchanimation: liegt über der Seite, bis die Ergebnisse da sind ---------- */
  let searchFx = null;
  function endSearch() {
    if (!searchFx) return;
    const v = searchFx; searchFx = null;
    clearTimeout(v.t);
    try { win.contentView.removeChildView(v.view); v.view.webContents.close(); } catch (e) { /* egal */ }
    const t = active(); if (t && t.view && win.isFocused() && !popOpen) t.view.webContents.focus();
  }
  function playSearch(t, text, url, go) {
    endSearch();
    const view = new WebContentsView({ webPreferences: { preload: d.preload } });
    view.setBackgroundColor('#00000000');
    if (t.view) view.setBounds(t.view.getBounds()); // Größe schon vor dem Laden
    const fx = searchFx = { view, id: t.id, t: 0 };
    let host = ''; try { host = new URL(url).hostname; } catch (e) { /* egal */ }
    // Die Seite lädt sofort los, die Animation legt sich nur darüber: kein Warten mehr
    const zeigen = go();
    let da = false, los = false, weg2 = false, t0 = 0;
    const fertig = () => { da = true; if (!los || weg2 || searchFx !== fx) return; weg2 = true; setTimeout(() => { if (searchFx === fx && !view.webContents.isDestroyed()) view.webContents.send('search:leave'); }, Math.max(20, 150 - (Date.now() - t0))); };
    if (t.view) { t.view.webContents.once('dom-ready', fertig); t.view.webContents.once('did-fail-load', fertig); }
    const start = () => {
      if (los) return; los = true; t0 = Date.now();
      const hier = searchFx === fx && t.view && t.id === activeId && tabs.includes(t);
      if (hier && !da) { win.contentView.addChildView(view); }
      zeigen();
      if (searchFx !== fx) return;
      if (!hier || da) { endSearch(); return; } // Seite war schneller: gar keine Animation
      view.setBounds(t.view.getBounds());
      fx.t = setTimeout(() => { fertig(); setTimeout(() => { if (searchFx === fx) endSearch(); }, 700); }, 1400); // hängt nie fest
    };
    view.webContents.once('did-finish-load', start);
    view.webContents.on('render-process-gone', () => { start(); endSearch(); });
    setTimeout(start, 250);
    view.webContents.loadFile(path.join(d.src, 'search.html'), { query: { q: text.slice(0, 120), host } });
  }
  ipc.on('search:done', (e) => { if (searchFx && e.sender === searchFx.view.webContents) endSearch(); });
  const isSearch = (url) => url.startsWith(SEARCH[d.settings().searchEngine] || SEARCH.google);

  function navigate(t, text) {
    const url = toUrl(text);
    if (!url) return;
    // Suche aus dem aktiven Tab: mit Animation öffnen
    if (t.id === activeId && t.kind !== 'dash' && isSearch(url) && d.settings().searchFx !== false) {
      let frage = String(text).trim();
      if (/^https?:/i.test(frage)) try { frage = new URL(frage).searchParams.get('q') || ''; } catch (e) { /* egal */ }
      playSearch(t, frage, url, () => openUrlIn(t, url, true));
      return;
    }
    openUrlIn(t, url);
  }
  // spaeter = true: Seite lädt schon, gezeigt wird sie erst beim Aufruf der zurückgegebenen Funktion
  function openUrlIn(t, url, spaeter) {
    const nix = () => {};
    if (!tabs.includes(t)) return nix;
    if (t.kind !== 'web') {
      // Neuer-Tab-Seite wird zur Webseite: neue, abgeschottete Ansicht
      if (t.kind === 'dash') { newTab({ url }); return nix; }
      t.alt = t.view; t.view = null;
      t.kind = 'web';
      t.url = url;
      wake(t);
      const tausch = () => {
        const v = t.alt; t.alt = null;
        if (v) { try { win.contentView.removeChildView(v); } catch (e) { /* egal */ } try { v.webContents.close(); } catch (e) { /* egal */ } }
        if (t.id === activeId && t.view && tabs.includes(t)) { win.contentView.addChildView(t.view, 0); layout(); syncHint(); t.view.webContents.focus(); } else if (imBild(t) && t.view) { win.contentView.addChildView(t.view, 0); layout(); }
      };
      if (!spaeter) tausch();
      pushState();
      return spaeter ? tausch : nix;
    }
    t.url = url;
    t.error = null;
    if (!t.view) wake(t); else t.view.webContents.loadURL(url).catch(() => {});
    pushState();
    return nix;
  }

  function toUrl(text) {
    text = String(text || '').trim();
    if (!text) return '';
    if (/^(https?|file|about|chrome|data|view-source):/i.test(text)) return text;
    if (/^localhost(:\d+)?(\/|$)/i.test(text) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(text)) return 'http://' + text;
    if (!/\s/.test(text) && /^[^/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(text)) return 'https://' + text;
    return (SEARCH[d.settings().searchEngine] || SEARCH.google) + encodeURIComponent(text);
  }

  /* ---------- Ereignisse einer Webseite ---------- */
  function wireView(t) {
    const wc = t.view.webContents;
    wc.on('before-input-event', (e, input) => { if (shortcut(input)) e.preventDefault(); });
    wc.on('focus', () => { if (t.id !== activeId && (active() || {}).partner === t.id) { activeId = t.id; t.lastActive = Date.now(); syncHint(); closePop(); pushState(); } });
    wc.on('did-stop-loading', () => setTimeout(() => aus.knips(t), 900));
    if (t.kind !== 'web') {
      if (t.kind === 'dash') { wc.on('did-finish-load', () => d.onDashLoad(wc)); }
      if (['weather', 'news'].includes(t.kind)) wc.on('page-title-updated', (_e, title) => { t.title = title; t.kind = title === 'Nachrichten' ? 'news' : 'weather'; pushState(); });
      if (TOOLS.includes(t.kind)) { wc.on('will-navigate', (e, url) => { if (!(['weather', 'news'].includes(t.kind) && eigene(url))) e.preventDefault(); }); wc.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) newTab({ url }); else if (url.startsWith('dashos:dienste/')) openTool('dienste', url.slice(15)); return { action: 'deny' }; }); }
      if (t.kind === 'newtab') {
        wc.on('will-navigate', (e, url) => { e.preventDefault(); navigate(t, url); });
        wc.setWindowOpenHandler(({ url }) => { newTab({ url, priv: t.priv }); return { action: 'deny' }; });
      }
      return;
    }
    // Neue Fenster: Tabs; echte Popups (z. B. „Mit Google anmelden“) bleiben Popups
    wc.setWindowOpenHandler(({ url, disposition }) => {
      if (disposition === 'new-window') {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: { width: 520, height: 680, parent: win, autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: { session: t.priv ? privSession() : web, sandbox: true } }
        };
      }
      newTab({ url, activate: disposition !== 'background-tab', after: t.id, priv: t.priv });
      return { action: 'deny' };
    });
    // Vor jeder neuen Seite festlegen, ob hier geblockt wird
    wc.on('did-start-navigation', (det) => { if (det.isMainFrame && !det.isSameDocument) { if (istFrei(hostOf(det.url))) freieTabs.add(wc.id); else freieTabs.delete(wc.id); } });
    if (istFrei(hostOf(t.url))) freieTabs.add(wc.id);
    const wcId = wc.id;
    wc.once('destroyed', () => { freieTabs.delete(wcId); blockedBy.delete(wcId); });
    wc.on('did-start-loading', () => { t.loading = true; pushState(); });
    wc.on('did-stop-loading', () => { t.loading = false; pushState(); });
    wc.on('page-title-updated', (_e, title) => { if (t.error || wc.getURL().startsWith('file:')) { t.title = hostOf(t.url) || t.title; pushState(); return; } t.title = title; if (!t.priv) addHistory(t.url, title); pushState(); });
    wc.on('page-favicon-updated', (_e, icons) => { if (t.priv) return; t.favicon = (icons || [])[0] || ''; pushState(); });
    const onNav = () => {
      const u = wc.getURL();
      if (!u.startsWith('file:')) { t.url = u; t.error = null; }
      t.canBack = wc.navigationHistory.canGoBack();
      t.canFwd = wc.navigationHistory.canGoForward();
      blockedBy.delete(wc.id);
      if (!t.error && !t.priv && !u.startsWith('file:')) addHistory(t.url, t.title);
      pushState();
    };
    // Größe gilt auch für neue und wieder aufgeweckte Tabs
    if (t.kind === 'web') { wc.on('dom-ready', () => { if (!wc.isDestroyed() && !wc.getURL().startsWith('file:')) { wz.seiteDa(t); aus.seiteDa(t); } }); wc.on('did-start-navigation', (n) => { if (n.isMainFrame && !n.isSameDocument && /^https?:/.test(n.url) && wz.verboten(n.url)) { t.url = n.url; setImmediate(() => { if (!wc.isDestroyed()) { t.gesperrt = n.url; const f = wz.fokus(); if (f) wc.loadFile(path.join(d.src, 'fokus.html'), { query: { bis: String(f.bis), dauer: String(f.dauer), h: hostOf(n.url) } }); } }); } }); }
    if (t.kind === 'web') wc.on('dom-ready', () => { if (!wc.isDestroyed() && Math.abs(wc.getZoomFactor() - t.zoom) > .01) wc.setZoomFactor(t.zoom); });
    wc.on('did-navigate', () => {
      if (wc.dashosWarm) { if (wc.getURL() === 'about:blank') return; wc.dashosWarm = false; wc.navigationHistory.clear(); } // leere Startseite nicht im Zurück-Knopf
      t.favicon = ''; onNav(); if (t.id === activeId) syncHint();
    });
    wc.on('did-navigate-in-page', (_e, _u, main) => { if (main && !(wc.dashosWarm && wc.getURL() === 'about:blank')) onNav(); });
    wc.on('audio-state-changed', (e) => { t.audible = !!e.audible; pushState(); });
    wc.on('did-fail-load', (_e, code, desc, url, main) => {
      if (!main || code === -3) return; // -3 = abgebrochen, normal
      t.error = { code, desc, url }; if (/^https?:/.test(url)) t.url = url; t.title = hostOf(url) || 'Fehler';
      wc.loadFile(path.join(d.src, 'error.html'), { query: { code: String(code), desc: String(desc), url: String(url), welt: aus.o.welt } });
    });
    wc.on('enter-html-full-screen', () => { htmlFull = true; win.setFullScreen(true); layout(); });
    wc.on('leave-html-full-screen', () => { htmlFull = false; win.setFullScreen(false); layout(); });
    wc.on('found-in-page', (_e, r) => sendPop('find:result', { n: r.activeMatchOrdinal, total: r.matches }));
    wc.on('context-menu', (_e, p) => contextMenu(t, p));
    wc.on('render-process-gone', (_e, det) => { log('Tab abgestürzt:', det.reason); t.error = { code: -1, desc: 'Seite abgestürzt', url: t.url }; pushState(); });
  }

  /* ---------- Tastenkürzel (überall gleich) ---------- */
  function shortcut(i) {
    if (i.type !== 'keyDown') return false;
    const c = i.control || i.meta, k = (i.key || '').toLowerCase();
    const t = active();
    const wc = t && t.view && t.view.webContents;
    if (c && i.shift && k === 'n') { newPrivTab(); return true; }
    if (c && !i.shift && k === 't') { newTab(); setTimeout(() => focusAddress(), 60); return true; }
    if (c && i.shift && k === 't') { reopen(); return true; }
    if (c && k === 'w') { if (t) closeTab(t.id); return true; }
    if (c && (k === 'l' || k === 'e') || (i.alt && k === 'd')) { focusAddress(); return true; }
    if (c && k === 'tab') { cycle(i.shift ? -1 : 1); return true; }
    if (c && /^[1-9]$/.test(k)) { const n = +k, sl = sicht(); const tt = n === 9 ? sl[sl.length - 1] : sl[n - 1]; if (tt) activate_(tt.id); return true; }
    if ((c && k === 'r') || k === 'f5') { if (wc) (i.shift || (c && k === 'f5')) ? wc.reloadIgnoringCache() : wc.reload(); return true; }
    if (i.alt && k === 'arrowleft') { if (wc && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); return true; }
    if (i.alt && k === 'arrowright') { if (wc && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); return true; }
    if (c && k === 'f') { openFind(); return true; }
    if (c && (k === '+' || k === '=')) { zoom(t, 0.1); return true; }
    if (c && k === '-') { zoom(t, -0.1); return true; }
    if (c && k === '0') { zoom(t, 0); return true; }
    if (c && k === 'd') { toggleBookmark(); return true; }
    if (c && k === 'k' && !i.shift) { openSchnell(); return true; }
    if (c && i.shift && k === 'a') { openTool('alle'); return true; }
    if (c && i.shift && k === 's') { teilenNeu(); return true; }
    if (c && i.shift && k === 'l') { aus.tu('stapeln'); return true; }
    if (c && (k === '#' || k === '/')) { aus.tu('tasten'); return true; }
    if (c && i.alt && (k === 'arrowdown' || k === 'arrowup')) { const l = aus.R.liste(), n = l.findIndex((x) => x.an); raumAuf(l[(n + (k === 'arrowdown' ? 1 : -1) + l.length) % l.length].id); return true; }
    if (c && k === 'j') { openPop('downloads'); return true; }
    if (c && k === 'h') { if (i.shift) openTool('bib', 'verlauf'); else openPop('history'); return true; }
    if (c && i.shift && k === 'k') { toggleClaude(); return true; }
    if (k === 'f11') { win.setFullScreen(!win.isFullScreen()); return true; }
    if (k === 'f12' || (c && i.shift && k === 'i')) { if (wc && (t.kind === 'web' || d.settings().dev)) wc.toggleDevTools(); return true; }
    if (k === 'escape' && popOpen) { closePop(); return true; }
    return false;
  }
  function cycle(dir) {
    const da = sicht().filter((x) => !versteckt(x) || x.id === activeId), i = da.findIndex((x) => x.id === activeId);
    const n = da[(i + dir + da.length) % da.length];
    if (n) activate_(n.id);
  }
  function reopen() {
    const c = closed.pop();
    if (c) newTab({ url: c.url, title: c.title });
  }
  function grundZoom() { const z = +d.settings().zoom; return z >= .5 && z <= 2 ? z : 1; }
  function zoom(t, step) {
    if (!t || !t.view) return;
    t.zoom = step === 0 ? grundZoom() : Math.max(0.3, Math.min(3, Math.round((t.zoom + step) * 10) / 10));
    t.view.webContents.setZoomFactor(t.zoom);
    pushState();
  }
  function focusAddress() { win.webContents.focus(); win.webContents.send('b:focusAddress'); }

  /* ---------- Lesezeichen ---------- */
  function isBookmarked(url) { return bookmarks.some((b) => b.url === url); }
  function toggleBookmark() {
    const t = active();
    if (!t || t.kind !== 'web' || !t.url) return;
    if (isBookmarked(t.url)) bookmarks = bookmarks.filter((b) => b.url !== t.url);
    else bookmarks.unshift({ url: t.url, title: t.title || t.url, favicon: t.favicon || '' });
    writeJson('bookmarks.json', bookmarks);
    pushState();
  }

  /* ---------- Downloads ---------- */
  const downloads = readJson('downloads.json', []).filter((x) => x && x.path && x.state !== 'progressing').slice(0, 50);
  const dlMerken = () => writeJson('downloads.json', downloads.filter((x) => !x.priv && x.state !== 'progressing').map(({ item, ...x }) => x));
  const dlZeigen = () => { if (popOpen === 'downloads') pop.webContents.send('pop:show', { kind: 'downloads', list: dlList(), update: true }); };
  const dlOrdner = () => { const o = d.settings().downloadDir; try { if (o && fs.statSync(o).isDirectory()) return o; } catch (e) { /* Ordner ist weg */ } return app.getPath('downloads'); };
  const onPrivDownload = (e, item) => onDownload(e, item, null, true);
  const onDownload = (_e, item, _wc, privat) => {
    const dir = dlOrdner();
    let name = item.getFilename(), p = path.join(dir, name), n = 1;
    while (fs.existsSync(p)) { const ext = path.extname(name); p = path.join(dir, `${path.basename(name, ext)} (${n++})${ext}`); }
    const fragen = !!d.settings().downloadAsk;
    if (fragen) item.setSaveDialogOptions({ defaultPath: p }); else item.setSavePath(p);
    const url = /^https?:/.test(item.getURL()) ? item.getURL() : '';
    const dl = { id: Date.now() + Math.random(), name: path.basename(p), path: p, url, host: hostOf(url), total: item.getTotalBytes(), got: 0, state: 'progressing', item, priv: privat === true };
    downloads.unshift(dl);
    while (downloads.length > 50) { const i = downloads.findLastIndex((x) => x.state !== 'progressing'); if (i < 0) break; downloads.splice(i, 1); }
    const refresh = () => { pushStateSoon(); dlZeigen(); };
    const pfad = () => { const q = item.getSavePath(); if (q) { dl.path = q; dl.name = path.basename(q); } };
    let t0 = Date.now(), b0 = 0;
    item.on('updated', (_e2, st) => {
      pfad(); dl.got = item.getReceivedBytes(); dl.total = item.getTotalBytes(); dl.paused = item.isPaused() || st === 'interrupted';
      const dt = (Date.now() - t0) / 1000;
      if (dt >= 1) { const r = (dl.got - b0) / dt; dl.rate = dl.rate ? dl.rate * .6 + r * .4 : r; t0 = Date.now(); b0 = dl.got; }
      refresh();
    });
    item.once('done', (_e2, st) => { pfad(); dl.state = st; dl.got = dl.total = item.getReceivedBytes() || dl.total; delete dl.item; delete dl.rate; dl.paused = false; refresh(); dlMerken(); });
    pushState();
  };
  web.on('will-download', onDownload);
  // Fertige Seiten aus dem Webseitenbauer landen genauso in der Download-Liste
  if (session.defaultSession !== web) { session.defaultSession.on('will-download', onDownload); weg.push(() => session.defaultSession.removeListener('will-download', onDownload)); }
  weg.push(() => web.removeListener('will-download', onDownload));
  const dlList = () => downloads.map(({ item, ...x }) => ({ ...x, weg: x.state === 'completed' && !fs.existsSync(x.path) }));
  function dlTun(was, id) {
    if (was === 'dl-folder') { shell.openPath(dlOrdner()); return; }
    const raus = (f) => { for (let i = downloads.length - 1; i >= 0; i--) if (downloads[i].state !== 'progressing' && f(downloads[i])) downloads.splice(i, 1); dlMerken(); pushState(); dlZeigen(); };
    if (was === 'dl-clear') { raus(() => true); return; }
    const x = downloads.find((y) => y.id === id);
    if (!x) return;
    if (was === 'dl-open' || was === 'dl-show') { if (!fs.existsSync(x.path)) { dlZeigen(); return; } if (was === 'dl-show') shell.showItemInFolder(x.path); else if (x.state === 'completed') shell.openPath(x.path); }
    else if (was === 'dl-forget') raus((y) => y === x);
    else if (was === 'dl-retry' && x.url) { const wo = x.priv ? priv : web; raus((y) => y === x); if (wo) wo.downloadURL(x.url); }
    else if (x.item) {
      if (was === 'dl-cancel') x.item.cancel();
      if (was === 'dl-pause') x.item.pause();
      if (was === 'dl-resume') x.item.resume();
      if (x.item) { x.paused = x.item.isPaused(); dlZeigen(); }
    }
  }

  /* ---------- Berechtigungen (Kamera, Mikro, Standort, Mitteilungen) ---------- */
  const ASK = { media: 'Kamera/Mikrofon', geolocation: 'Standort', notifications: 'Mitteilungen', 'clipboard-read': 'Zwischenablage lesen', midi: 'MIDI-Geräte', idleDetection: 'Aktivität', 'window-management': 'Fensterverwaltung' };
  const ALWAYS = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write', 'speaker-selection']);
  const pending = [];
  function setupPerms(ses, merk) {
  ses.setPermissionRequestHandler((wc, perm, cb, det) => {
    if (ALWAYS.has(perm)) return cb(true);
    if (!ASK[perm]) return cb(false);
    let origin = ''; try { origin = new URL(det.requestingUrl || wc.getURL()).origin; } catch (e) { return cb(false); }
    const key = origin + '|' + perm;
    if (key in merk()) return cb(!!merk()[key]);
    pending.push({ merk, key, origin, perm, label: ASK[perm], cb });
    if (pending.length === 1) showPerm();
  });
  ses.setPermissionCheckHandler((_wc, perm, origin) => ALWAYS.has(perm) || !!merk()[origin + '|' + perm]);
  }
  setupPerms(web, () => perms);
  function showPerm() {
    const p = pending[0];
    if (!p) return;
    openPop('perm', { origin: p.origin, label: p.label });
  }
  function answerPerm(allow, remember) {
    const p = pending.shift();
    if (!p) return;
    if (remember) { p.merk()[p.key] = allow; if (p.merk() === perms) writeJson('permissions.json', perms); }
    p.cb(!!allow);
    closePop();
    if (pending.length) setTimeout(showPerm, 300);
  }

  /* ---------- Layout ---------- */
  function layout() {
    const [w, h] = win.getContentSize();
    const t = active();
    const cw = claudeOpen && !htmlFull ? Math.min(CLAUDE_W, Math.round(w * 0.42)) : 0;
    const p = partnerVon(t), zwei = !!(p && p.view && t.view && !htmlFull); let tx = 0;
    if (p && p.view) p.view.setVisible(!htmlFull);
    if (zwei) {
      const W = w - cw; tx = Math.round(W * teilung); const [l, re] = tabs.indexOf(t) < tabs.indexOf(p) ? [t, p] : [p, t];
      l.view.setBounds({ x: 0, y: CHROME_H, width: tx - 5, height: h - CHROME_H }); re.view.setBounds({ x: tx + 5, y: CHROME_H, width: W - tx - 5, height: h - CHROME_H });
    } else if (t && t.view) {
      t.view.setBounds(htmlFull ? { x: 0, y: 0, width: w, height: h } : { x: 0, y: CHROME_H, width: w - cw, height: h - CHROME_H });
    }
    if (hint && t && t.view) hint.setBounds(t.view.getBounds());
    if (searchFx && t && t.view && searchFx.id === t.id) searchFx.view.setBounds(t.view.getBounds());
    if (claude) {
      if (cw) claude.setBounds({ x: w - cw, y: CHROME_H, width: cw, height: h - CHROME_H });
      claude.setVisible(!!cw);
    }
    win.webContents.send('b:layout', { claude: cw, full: htmlFull, teil: zwei ? tx : 0 });
  }
  win.on('resize', layout);
  win.on('maximize', () => win.webContents.send('win:max', true));
  win.on('unmaximize', () => win.webContents.send('win:max', false));
  win.on('focus', () => { if (altView) { altView.webContents.focus(); return; } const t = active(); if (t && t.view && !popOpen) t.view.webContents.focus(); });

  /* ---------- Zustand an die Leiste ---------- */
  let stateT = null;
  function pushStateSoon() { if (!stateT) stateT = setTimeout(pushState, 120); }
  function pushState() {
    altOben();
    if (win.isDestroyed()) return;
    clearTimeout(stateT); stateT = null;
    if (win.isDestroyed()) return;
    const t = active();
    win.webContents.send('b:state', {
      raum: aus.R.liste(), welt: aus.o.welt, teilt: !!partnerVon(t), fehler: !!(t && t.error),
      tabs: sicht().map((x) => ({ paar: x.partner || 0, id: x.id, kind: x.kind, title: x.title, url: x.url, favicon: x.favicon, loading: x.loading, audible: x.audible, muted: x.muted, sleeping: x.sleeping, priv: x.priv, group: x.group || null })),
      groups: groups.filter((g) => tabs.some((x) => x.group === g.id && aus.R.ist(x))).map((g) => ({ ...g, count: tabs.filter((x) => x.group === g.id).length })),
      priv: !!(t && t.priv),
      active: activeId,
      url: t ? (t.kind === 'web' ? t.url : '') : '',
      kind: t ? t.kind : '',
      canBack: !!(t && t.canBack), canFwd: !!(t && t.canFwd), loading: !!(t && t.loading),
      bookmarked: !!(t && t.url && isBookmarked(t.url)), notiz: !!(t && t.kind === 'web' && wz.hatNotiz(t.url)),
      blocked: t && t.view ? (blockedBy.get(t.view.webContents.id) || 0) : 0,
      zoom: t ? t.zoom : 1,
      adblock: d.settings().adblock !== false,
      siteOff: !!(t && t.kind === 'web' && istFrei(hostOf(t.url))),
      claude: claudeOpen,
      downloads: { active: downloads.filter((x) => x.state === 'progressing').length, total: downloads.length, progress: downloads.filter((x) => x.state === 'progressing').reduce((a, x) => a + (x.total ? x.got / x.total : 0), 0) }
    });
  }

  /* ---------- Popup-Ebene ---------- */
  function openPop(kind, data, rect, anker) {
    if (!win.contentView.children.includes(pop)) win.contentView.addChildView(pop);
    else { win.contentView.removeChildView(pop); win.contentView.addChildView(pop); } // ganz nach oben
    const [w, h] = win.getContentSize();
    // Standardplätze
    const R = rect || {
      downloads: { x: w - 404, y: CHROME_H - 6, width: 398, height: 470, luft: 24 },
      history: { x: w - 460, y: CHROME_H - 6, width: 450, height: Math.min(560, h - CHROME_H) },
      menu: { x: w - 314, y: CHROME_H - 6, width: 308, height: 560, luft: 24 },
      shield: { x: w - 460, y: CHROME_H - 6, width: 320, height: 210 },
      qr: { x: (w - 320) / 2, y: CHROME_H + 14, width: 320, height: 430 },
      notiz: { x: Math.max(6, w - 470), y: CHROME_H - 6, width: 350, height: 300 },
      fokus: { x: (w - 380) / 2, y: CHROME_H + 14, width: 380, height: 460 },
      roentgen: { x: (w - 440) / 2, y: CHROME_H + 14, width: 440, height: 520 },
      mischer: { x: w - 420, y: CHROME_H - 6, width: 410, height: 460 },
      welten: { x: (w - 620) / 2, y: CHROME_H + 14, width: 620, height: 420 },
      raeume: { x: 8, y: 40, width: 320, height: 460 },
      tasten: { x: (w - 620) / 2, y: CHROME_H + 14, width: 620, height: 560 },
      find: { x: w - 380, y: CHROME_H - 2, width: 370, height: 64 },
      perm: { x: 110, y: CHROME_H - 6, width: 380, height: 170 }
    }[kind] || { x: 0, y: CHROME_H, width: 300, height: 300 };
    const r = { x: Math.max(0, Math.round(R.x)), y: Math.round(R.y), width: Math.round(R.width), height: Math.round(Math.min(R.height, h - R.y)) };
    pop.setBounds(r);
    popOpen = kind;
    const extra = kind === 'downloads' ? { list: dlList() } : kind === 'history' ? { list: history.slice(-300).reverse() } : kind === 'shield' ? shieldInfo() : kind === 'menu' ? { zoom: (active() || {}).zoom || 1, grund: grundZoom(), adblock: d.settings().adblock !== false, dev: !!d.settings().dev, bookmarks: bookmarks.slice(0, 12) } : {};
    pop.webContents.send('pop:show', { kind, ...extra, ...(data || {}), anker: anker == null ? null : anker - r.x, luft: R.luft || 0, w: r.width, h: r.height });
    if (kind !== 'suggest' && kind !== 'vorschau') pop.webContents.focus();
  }
  function shieldInfo() {
    const t = active();
    return { host: t && t.kind === 'web' ? hostOf(t.url) : '', siteOff: !!t && istFrei(hostOf(t.url)), adblock: d.settings().adblock !== false, count: t && t.view ? blockedBy.get(t.view.webContents.id) || 0 : 0 };
  }
  function closePop() {
    if (!popOpen) return;
    const was = popOpen;
    popOpen = null;
    pop.webContents.send('pop:hide');
    setTimeout(() => { if (!popOpen) try { win.contentView.removeChildView(pop); } catch (e) { /* egal */ } }, 230);
    if (was === 'find') { const t = active(); if (t && t.view) t.view.webContents.stopFindInPage('clearSelection'); }
    if (was === 'perm' && pending.length) { /* nicht beantwortet = ablehnen */ const p = pending.shift(); p.cb(false); }
    win.webContents.send('b:popClosed', was);
  }
  const sendPop = (c, x) => { if (popOpen) pop.webContents.send(c, x); };
  pop.webContents.on('blur', () => { if (popOpen && popOpen !== 'suggest' && popOpen !== 'vorschau' && popOpen !== 'perm' && popOpen !== 'ai') { const k = popOpen; setTimeout(() => { if (popOpen === k && !pop.webContents.isFocused()) { closePop(); popGone = { kind: k, t: Date.now() }; } }, 60); } });
  pop.webContents.on('before-input-event', (e, input) => { if (shortcut(input)) e.preventDefault(); });
  function openFind() { openPop('find'); }

  /* ---------- Rechtsklick auf Webseiten ---------- */
  function contextMenu(t, p) {
    const items = [];
    if (p.linkURL) items.push(['link-tab', 'Link in neuem Tab öffnen'], ...(t.priv ? [] : [['link-priv', 'Link in Inkognito-Tab öffnen']]), ['link-teil', 'Link daneben öffnen'], ['link-copy', 'Link kopieren']);
    if (p.mediaType === 'image' && p.srcURL) items.push(['img-tab', 'Bild in neuem Tab öffnen'], ['img-copy', 'Bild kopieren'], ['img-save', 'Bild speichern'], ...(t.priv ? [] : [['img-fund', 'Zu den Fundstücken']]));
    if (p.selectionText) items.push(['copy', 'Kopieren'], ['search', `„${p.selectionText.trim().slice(0, 24)}${p.selectionText.trim().length > 24 ? '…' : ''}“ suchen`], ['claude-sel', 'Mit Claude erklären'], ['claude-tr', 'Mit Claude übersetzen']);
    if (p.selectionText && !t.priv) items.push(['text-fund', 'Zu den Fundstücken']);
    if (p.isEditable) items.push(['paste', 'Einfügen'], ['cut', 'Ausschneiden'], ['selectall', 'Alles auswählen']);
    if (!items.length) items.push(['back', 'Zurück'], ['reload', 'Neu laden'], ...(t.priv ? [] : [['stapeln', 'Auf den Lesestapel']]), ['claude-page', 'Seite mit Claude zusammenfassen'], ['bookmark', isBookmarked(t.url) ? 'Lesezeichen entfernen' : 'Lesezeichen setzen']);
    items.push(['inspect', 'Untersuchen']);
    const [w, h] = win.getContentSize();
    const H = items.length * 36 + 14, W = 250;
    const vb = t.view.getBounds();
    let x = vb.x + p.x, y = vb.y + p.y;
    if (x + W > w) x = w - W - 6;
    if (y + H > h) y = h - H - 6;
    ctxParams = { t, p };
    openPop('ctx', { items }, { x, y, width: W, height: H });
  }
  let ctxParams = null;
  function ctxAction(id) {
    const c = ctxParams; closePop();
    if (!c) return;
    const { t, p } = c;
    const wc = t.view && t.view.webContents;
    if (!wc) return;
    switch (id) {
      case 'link-tab': newTab({ url: p.linkURL, activate: false, after: t.id, priv: t.priv }); break;
      case 'link-priv': newTab({ url: p.linkURL, after: t.id, priv: true }); break;
      case 'link-teil': { const n = newTab({ url: p.linkURL, activate: false, after: t.id, priv: t.priv }); teilen(n.id); break; }
      case 'img-fund': aus.fund({ bild: p.srcURL }, t); break;
      case 'text-fund': aus.fund({ text: p.selectionText }, t); break;
      case 'stapeln': aus.tu('stapeln'); break;
      case 'link-copy': clipboard.writeText(p.linkURL); break;
      case 'img-tab': newTab({ url: p.srcURL, after: t.id, priv: t.priv }); break;
      case 'img-copy': wc.copyImageAt(p.x, p.y); break;
      case 'img-save': wc.downloadURL(p.srcURL); break;
      case 'copy': wc.copy(); break;
      case 'paste': wc.paste(); break;
      case 'cut': wc.cut(); break;
      case 'selectall': wc.selectAll(); break;
      case 'search': newTab({ url: toUrl(p.selectionText.trim()), after: t.id, priv: t.priv }); break;
      case 'claude-sel': ask('Erklärung', `Erkläre mir das bitte kurz:\n\n„${p.selectionText.trim().slice(0, 4000)}“\n\n(von ${t.url})`); break;
      case 'claude-tr': ask('Übersetzung', `Übersetze ins Deutsche (wenn es schon Deutsch ist, ins Englische). Nur die Übersetzung:\n\n${p.selectionText.trim().slice(0, 4000)}`); break;
      case 'claude-page': summarizePage(); break;
      case 'back': if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); break;
      case 'reload': wc.reload(); break;
      case 'bookmark': toggleBookmark(); break;
      case 'inspect': wc.inspectElement(p.x, p.y); break;
    }
  }

  /* ---------- Claude ---------- */
  function ensureClaude() {
    if (claude) return;
    claude = new WebContentsView({ webPreferences: { partition: 'persist:web', sandbox: true } });
    claude.setBackgroundColor('#262624');
    claude.webContents.loadURL('https://claude.ai/new');
    claude.webContents.setWindowOpenHandler(({ url }) => { newTab({ url }); return { action: 'deny' }; });
    claude.webContents.on('before-input-event', (e, input) => { if (shortcut(input)) e.preventDefault(); });
    win.contentView.addChildView(claude);
  }
  function toggleClaude(force) {
    claudeOpen = force != null ? !!force : !claudeOpen;
    if (claudeOpen) ensureClaude();
    layout();
    pushState();
    if (claudeOpen) claude.webContents.focus();
  }
  // Text in das Eingabefeld von claude.ai schreiben (und absenden)
  async function askClaude(text, send = true) {
    toggleClaude(true);
    const wc = claude.webContents;
    const run = async () => {
      try {
        // Neuer Chat, damit die Frage nicht in einem alten Gespräch landet
        if (!/claude\.ai\/new/.test(wc.getURL())) { await wc.loadURL('https://claude.ai/new'); }
        const ok = await wc.executeJavaScript(`(async () => {
          for (let i = 0; i < 40; i++) {
            const el = document.querySelector('[contenteditable="true"].ProseMirror, div[contenteditable="true"]');
            if (el) {
              el.focus();
              document.execCommand('insertText', false, ${JSON.stringify(text)});
              ${send ? `await new Promise(r => setTimeout(r, 350));
              const b = document.querySelector('button[aria-label*="Send"], button[aria-label*="senden"], button[aria-label*="Nachricht senden"]');
              if (b && !b.disabled) b.click();` : ''}
              return true;
            }
            await new Promise(r => setTimeout(r, 250));
          }
          return false;
        })()`, true);
        if (!ok) { clipboard.writeText(text); win.webContents.send('b:toast', 'Text kopiert – in Claude einfügen (Strg+V)'); }
      } catch (e) { clipboard.writeText(text); win.webContents.send('b:toast', 'Text kopiert – in Claude einfügen (Strg+V)'); }
    };
    if (wc.isLoading()) wc.once('did-stop-loading', run); else run();
  }
  /* ---------- Sofort-KI über die Claude-API (wenn ein Schlüssel eingetragen ist) ---------- */
  let aiSeq = 0;
  const hasKey = () => !!(d.settings().claudeKey || '').trim();
  async function aiAnswer(title, prompt, followUp) {
    const seq = ++aiSeq;
    const [w] = win.getContentSize();
    const cw = claudeOpen ? Math.min(CLAUDE_W, Math.round(w * 0.42)) : 0;
    openPop('ai', { title, loading: true, followUp }, { x: w - cw - 470, y: CHROME_H - 6, width: 460, height: 220 });
    let text = '';
    try {
      const res = await enet.fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': d.settings().claudeKey.trim(), 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: d.settings().claudeModel || 'claude-haiku-5-5',
          max_tokens: 1500,
          stream: true,
          system: 'Du bist die KI im DashOS-Browser. Antworte auf Deutsch, kurz, klar und gut gegliedert (Markdown erlaubt: **fett**, Listen). Keine Einleitungsfloskeln.',
          messages: [{ role: 'user', content: prompt }]
        })
      });
      if (!res.ok) {
        const err = await res.text().catch(() => '');
        const msg = res.status === 401 ? 'Der Claude-Schlüssel stimmt nicht. Bitte in den Einstellungen prüfen.' : res.status === 429 ? 'Gerade zu viele Anfragen – kurz warten.' : `Claude antwortet nicht (Fehler ${res.status}).`;
        log('KI-Fehler', res.status, err.slice(0, 200));
        if (seq === aiSeq) sendPop('ai:done', { error: msg });
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done || seq !== aiSeq) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = block.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === 'content_block_delta' && ev.delta && ev.delta.text) { text += ev.delta.text; sendPop('ai:chunk', ev.delta.text); }
          } catch (e) { /* unvollständig */ }
        }
      }
      if (seq === aiSeq) sendPop('ai:done', { text });
    } catch (e) {
      log('KI:', e.message);
      if (seq === aiSeq) sendPop('ai:done', { error: 'Keine Verbindung zu Claude.' });
    }
  }
  // Alles, was „Claude fragen“ heißt, läuft hier durch: mit Schlüssel sofort, sonst Seitenleiste
  function ask(title, prompt) {
    if (hasKey()) aiAnswer(title, prompt, prompt);
    else askClaude(prompt);
  }

  async function pageText(t) {
    try {
      return await t.view.webContents.executeJavaScript(`(() => {
        const m = document.querySelector('article, main') || document.body;
        return (m.innerText || '').replace(/\\n{3,}/g, '\\n\\n').slice(0, 14000);
      })()`, true);
    } catch (e) { return ''; }
  }
  async function summarizePage() {
    const t = active();
    if (!t || t.kind !== 'web' || !t.view) { toggleClaude(true); return; }
    const txt = await pageText(t);
    ask('Zusammenfassung', `Fasse mir diese Webseite kurz und übersichtlich auf Deutsch zusammen (die wichtigsten Punkte als Liste):\n\nTitel: ${t.title}\nAdresse: ${t.url}\n\n${txt}`);
  }

  /* ---------- Vorschläge für die Adressleiste ---------- */
  let sugSeq = 0;
  async function suggest(q, rect) {
    const seq = ++sugSeq;
    q = String(q || '').trim();
    if (!q) { if (popOpen === 'suggest') closePop(); return; }
    const low = q.toLowerCase();
    const seen = new Set();
    const local = [];
    for (const b of bookmarks) if ((b.url + ' ' + b.title).toLowerCase().includes(low) && !seen.has(b.url)) { seen.add(b.url); local.push({ type: 'bookmark', url: b.url, title: b.title }); }
    for (let i = history.length - 1; i >= 0 && local.length < 6; i--) {
      const h = history[i];
      if ((h.url + ' ' + h.title).toLowerCase().includes(low) && !seen.has(h.url)) { seen.add(h.url); local.push({ type: 'history', url: h.url, title: h.title }); }
    }
    const an = aus.antwort(q);
    const show = (web) => {
      if (seq !== sugSeq) return;
      const items = [...(an ? [{ type: 'antwort', ...an }] : []), { type: 'go', text: q, url: toUrl(q) }].concat(local.slice(0, 5), web.slice(0, 5).filter((s) => s.toLowerCase() !== low).map((s) => ({ type: 'search', text: s, url: toUrl(s) })));
      items.push({ type: 'claude', text: q });
      openPop('suggest', { items }, { x: rect.x, y: rect.y, width: rect.width, height: Math.min(items.length * 44 + 16 + (an ? 58 : 0), 520) });
    };
    show([]);
    if (d.settings().suggest === false) return; // nur eigener Verlauf und Lesezeichen
    if (active() && active().priv) return; // Inkognito: Getipptes nicht schon vorher an Google schicken
    if (/^https?:|^[^\s]+\.[a-z]{2,}(\/|$)/i.test(q)) return;
    await new Promise((r) => setTimeout(r, 90)); // nicht bei jedem Buchstaben fragen
    if (seq !== sugSeq) return;
    try {
      const r = await enet.fetch('https://suggestqueries.google.com/complete/search?client=chrome&hl=de&q=' + encodeURIComponent(q));
      const j = await r.json();
      show(Array.isArray(j[1]) ? j[1] : []);
    } catch (e) { /* offline: nur lokale Vorschläge */ }
  }

  /* ---------- IPC von der Leiste und den Popups ---------- */
  const fromChrome = (e) => e.sender === win.webContents;
  const fromPop = (e) => e.sender === pop.webContents;
  const fromNewtab = (e) => { const t = byWc(e.sender); return t && t.kind === 'newtab' ? t : null; };
  const H = {
    'b:new': () => { newTab(); setTimeout(focusAddress, 60); },
    'b:activate': (id) => activate_(id),
    'b:close': (id) => closeTab(id),
    'b:warm': warm,
    'b:move': (id, to) => {
      const i = tabs.findIndex((x) => x.id === id); if (i < 1 || to < 1) return;
      const [t] = tabs.splice(i, 1), sl = sicht(); to = Math.min(to, sl.length); const ziel = sl[to]; to = ziel ? tabs.indexOf(ziel) : tabs.length; tabs.splice(to, 0, t);
      // zwischen zwei Tabs einer Gruppe abgelegt = gehört dazu; ganz woanders = raus
      const l = tabs[to - 1], re = tabs[to + 1];
      if (!t.priv) { if (l && re && l.group && l.group === re.group) t.group = l.group; else if (t.group && !(l && l.group === t.group) && !(re && re.group === t.group) && tabs.some((x) => x !== t && x.group === t.group)) t.group = null; }
      ordnen(); pushState();
    },
    'b:raum': (id) => { closePop(); raumAuf(id); },
    'b:teilen': (id) => { if (id) teilen(id); else teilenNeu(); },
    'b:teilung': (x) => { const [w] = win.getContentSize(); teilung = Math.max(.22, Math.min(.78, x / w)); layout(); },
    'b:vorschau': (id, x) => {
      const t = id && byId(id); if (!t || imBild(t) || (popOpen && popOpen !== 'vorschau')) { if (popOpen === 'vorschau') closePop(); return; }
      const [w] = win.getContentSize(), bild = aus.bilder.get(t.id) || ''; openPop('vorschau', { titel: t.title, host: t.kind === 'web' ? hostOf(t.url) : 'DashOS', bild, schlaeft: !!t.sleeping, ton: !!t.audible }, { x: Math.max(6, Math.min(x, w - 290)), y: 44, width: 284, height: bild ? 236 : 74 });
    },
    'b:werkzeug2': (w) => { closePop(); if (TOOLS.includes(w)) openTool(w); },
    'b:welt': (w) => welt(w),
    'b:ton': (id, x) => aus.ton(id, x || {}),
    'b:raumNeu': (n) => { const id = aus.R.neu(n); if (id) { closePop(); raumAuf(id); } },
    'b:raumAendern': (id, x) => { aus.R.aendern(id, x || {}); pushState(); },
    'b:raumWeg': (id) => { if (aus.R.weg(id)) { closePop(); pushState(); saveSession(); } },
    'b:timerAus': () => aus.A.timerAus(),
    'b:groupToggle': (id) => toggleGroup(id),
    'b:groupMenu': (id, x) => openGroup(id, x),
    'b:go': (text) => { const x = aus.antwort(text); if (x && x.timer) { aus.timerAn(x.timer); closePop(); win.webContents.send('b:toast', 'Timer läuft: ' + x.gross); return; } const t = active(); if (t) navigate(t, text); closePop(); },
    'b:back': () => { const wc = active() && active().view && active().view.webContents; if (wc && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); },
    'b:fwd': () => { const wc = active() && active().view && active().view.webContents; if (wc && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); },
    'b:reload': () => { const t = active(); if (!t) return; if (t.error && t.view) { t.view.webContents.loadURL(t.error.url); return; } if (t.view) t.loading ? t.view.webContents.stop() : t.view.webContents.reload(); },
    'b:home': () => { const t = tabs.find((x) => x.kind === 'dash'); if (t) activate_(t.id); },
    'b:mute': (id) => { const t = byId(id); if (!t) return; t.muted = !t.muted; if (t.view) t.view.webContents.setAudioMuted(t.muted); pushState(); },
    'b:bookmark': toggleBookmark,
    'b:claude': () => toggleClaude(),
    'b:summarize': summarizePage,
    'b:suggest': (q, rect) => suggest(q, rect),
    'b:sugKey': (dir) => sendPop('sug:key', dir),
    'b:pop': (kind, rect, anker) => {
      if (kind === 'schnell') { if (popGone.kind === 'schnell' && Date.now() - popGone.t < 350) { popGone.kind = null; return; } openSchnell(); return; }
      if (popOpen === kind) { closePop(); return; }
      if (popGone.kind === kind && Date.now() - popGone.t < 350) { popGone.kind = null; return; }
      openPop(kind, null, rect, anker);
      if (Number.isFinite(anker)) popAnker = anker;
    },
    'b:popClose': () => closePop(),
    'b:tabMenu': (id, rect) => { tabMenuId = id; tabMenuX = rect && rect.x; const tm = byId(id); const gi = tm && !tm.priv ? [...groups.filter((g) => g.id !== tm.group).slice(0, 5).map((g) => ['t-g:' + g.id, 'In Gruppe „' + (g.name || 'Ohne Namen') + '“']), ['t-gnew', 'In neue Gruppe'], ...(tm.group ? [['t-gout', 'Aus der Gruppe nehmen']] : [])] : []; if (rect) rect.height = (7 + gi.length) * 36 + 14; openPop('ctx', { items: [...(id !== activeId ? [['t-teil', 'Daneben zeigen']] : []), ...gi, ['t-reload', 'Neu laden'], ['t-dup', 'Duplizieren'], ['t-mute', byId(id) && byId(id).muted ? 'Ton an' : 'Stummschalten'], ['t-sleep', 'Schlafen legen'], ['t-close', 'Schließen'], ['t-others', 'Andere Tabs schließen']] }, rect); },
    'b:popHin': () => {},
    'b:focusPage': () => { closePop(); const t = active(); if (t && t.view) t.view.webContents.focus(); }
  };
  let tabMenuId = null, tabMenuX = 0;
  for (const [ch, fn] of Object.entries(H)) ipc.on(ch, (e, ...a) => { if (fromChrome(e) || fromPop(e)) fn(...a); });

  ipc.on('pop:size', (e, h) => {
    if (!fromPop(e) || !popOpen || popOpen === 'suggest') return;
    const b = pop.getBounds();
    const [, wh] = win.getContentSize();
    pop.setBounds({ ...b, height: Math.max(60, Math.min(+h || b.height, wh - b.y - 8)) });
  });
  function menuTun(a, b) {
    const t = active();
    if (a === 'schnell') { closePop(); setTimeout(openSchnell, 60); return; }
    if (a.startsWith('w:')) { closePop(); setTimeout(() => werk(a.slice(2)), 60); return; }
      if (a === 'history' || a === 'downloads' || a === 'find') { openPop(a, null, null, popAnker); return; }
      closePop();
      if (a === 'newtab') newTab();
      else if (a === 'privat') newPrivTab();
      else if (TOOLS.includes(a)) openTool(a);
      else if (a === 'dash') activate_(dashTab.id);
      else if (a === 'zoomin') zoom(t, 0.1);
      else if (a === 'zoomout') zoom(t, -0.1);
      else if (a === 'zoomreset') zoom(t, 0);
      else if (a === 'print' && t && t.view) t.view.webContents.print();
      else if (a === 'devtools' && t && t.view) t.view.webContents.toggleDevTools();
      else if (a === 'settings') d.openSettings();
      else if (a === 'adblock') { const on = d.settings().adblock === false; d.saveSettings({ adblock: on }); setAdblock(on); pushState(); }
      else if (a === 'sleepall') tabs.forEach((x) => { if (x.id !== activeId) sleep(x); });
      else if (a === 'clear') clearData();
      else if (a === 'claude') toggleClaude(true);
      else if (a === 'artifacts') newTab({ url: 'https://claude.ai/artifacts' });
      else if (a === 'summarize') summarizePage();
      else if (a === 'bm' && b) newTab({ url: b });
  }
  ipc.on('pop:action', (e, kind, a, b, c) => {
    if (!fromPop(e)) return;
    const t = active();
    if (kind === 'ctx') {
      if (String(a).startsWith('t-')) {
        const tt = byId(tabMenuId); closePop();
        if (!tt) return;
        if (a === 't-teil') teilen(tt.id);
        if (a === 't-gnew') { const g = newGroup(tt); setTimeout(() => openGroup(g.id, tabMenuX), 190); }
        if (a === 't-gout') setGroup(tt, null);
        if (String(a).startsWith('t-g:')) setGroup(tt, a.slice(4));
        if (a === 't-reload' && tt.view) tt.view.webContents.reload();
        if (a === 't-dup' && tt.kind === 'web') newTab({ url: tt.url, after: tt.id, priv: tt.priv });
        if (a === 't-mute') H['b:mute'](tt.id);
        if (a === 't-sleep') sleep(tt);
        if (a === 't-close') closeTab(tt.id);
        if (a === 't-others') tabs.filter((x) => x.id !== tt.id && x.kind !== 'dash').forEach((x) => closeTab(x.id));
        return;
      }
      ctxAction(a);
    } else if (kind === 'go') { closePop(); if (t) navigate(t, a); }
    else if (kind === 'newtab') { closePop(); newTab({ url: a, priv: !!(t && t.priv) }); }
    else if (kind === 'claude') { if (popOpen !== 'ai') closePop(); setTimeout(() => ask('Claude', a), popOpen ? 170 : 0); }
    else if (kind === 'ai-chat') { closePop(); askClaude(a); }
    else if (kind === 'ai-copy') { clipboard.writeText(String(a || '')); }
    else if (kind === 'find') { if (t && t.view) { if (a) t.view.webContents.findInPage(a, { forward: b !== false, findNext: true }); else t.view.webContents.stopFindInPage('clearSelection'); } }
    else if (kind === 'perm') answerPerm(a, b);
    else if (kind === 'group') groupAction(a, b, c);
    else if (kind === 'shield') {
      if (a === 'site') { const h = t && hostOf(t.url); if (h) { setFrei(h, !istFrei(h)); syncHint(); } }
      if (a === 'global') { const on = d.settings().adblock === false; d.saveSettings({ adblock: on }); setAdblock(on); pushState(); syncHint(); if (t && t.kind === 'web' && t.view) t.view.webContents.reload(); }
      if (popOpen === 'shield') pop.webContents.send('pop:show', { kind: 'shield', ...shieldInfo(), update: true });
    }
    else if (String(kind).startsWith('dl-')) dlTun(kind, a);
    else if (kind === 'befehl') befehl(a);
    else if (kind === 'notiz') wz.notizSetz(a);
    else if (kind === 'fokus') { closePop(); if (a) wz.fokusAn(a, b); else wz.fokusAus(); }
    else if (kind === 'timer') { const n = +a; if (n > 0 && n <= 86400) aus.timerAn(n); }
    else if (kind === 'toast') win.webContents.send('b:toast', String(a).slice(0, 80));
    else if (kind === 'kopier') clipboard.writeText(String(a || ''));
    else if (kind === 'menu') {
      // Zoom und Werbeblocker: Menü bleibt offen
      if (a === 'zoomin' || a === 'zoomout' || a === 'zoomreset') { zoom(t, a === 'zoomin' ? 0.1 : a === 'zoomout' ? -0.1 : 0); return; }
      if (a === 'adblock') { const on = d.settings().adblock === false; d.saveSettings({ adblock: on }); setAdblock(on); pushState(); return; }
      menuTun(a, b);
    }
  });

  // Neuer-Tab-Seite (eingeschränkte Schnittstelle)
  const START_TILES = [['https://www.youtube.com/', 'YouTube'], ['https://claude.ai/', 'Claude'], ['https://de.wikipedia.org/', 'Wikipedia'], ['https://www.netflix.com/', 'Netflix'], ['https://www.tiktok.com/', 'TikTok'], ['https://www.roblox.com/', 'Roblox']];
  const hostKey = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  ipc.handle('nt:data', (e) => {
    const nt = fromNewtab(e);
    if (!nt) return null;
    if (nt.priv) return { privat: true, engine: d.settings().searchEngine || 'google' };
    const s = d.settings();
    const tiles = bookmarks.slice(0, 8).map((b) => ({ url: b.url, title: b.title }));
    for (const x of topSites(12)) if (tiles.length < 8 && !tiles.some((y) => y.url === x.url)) tiles.push(x);
    // Am Anfang ist noch nichts da: ein paar bekannte Seiten vorschlagen
    for (const [url, title] of START_TILES) if (tiles.length < 6 && !(s.hiddenTiles || []).includes(url) && !tiles.some((y) => hostKey(y.url) === hostKey(url))) tiles.push({ url, title });
    const artifacts = bookmarks.filter((b) => /claude\.(ai|site)\/.*artifact/i.test(b.url)).slice(0, 8).map((b) => ({ url: b.url, title: b.title }));
    return { name: s.name || '', tiles: tiles.filter((x) => !artifacts.some((y) => y.url === x.url)), artifacts, ai: hasKey(), recent: history.slice(-6).reverse(), weather: d.weather(), tabs: { all: tabs.length - 1, sleeping: tabs.filter((x) => x.sleeping).length }, engine: s.searchEngine || 'google' };
  });
  ipc.on('nt:page', (e, page) => { const t = fromNewtab(e); if (!t) return; if (TOOLS.includes(page)) openTool(page); });
  const openTool = (kind, wohin) => { const t = tabs.find((x) => x.kind === kind); if (t) { activate_(t.id); if (wohin && t.view) t.view.webContents.send('dienst:zu', wohin); } else newTab({ kind, wohin }); dropPruefen(); };
  ipc.on('nt:go', (e, text) => { const t = fromNewtab(e); if (t) navigate(t, text); });
  ipc.on('nt:open', (e, url) => { const t = fromNewtab(e); if (t && /^https?:/.test(url)) navigate(t, url); });
  ipc.on('nt:claude', (e, text) => { if (fromNewtab(e)) ask('Claude', String(text || '').slice(0, 8000)); });
  ipc.on('nt:removeTile', (e, url) => {
    if (!fromNewtab(e)) return;
    bookmarks = bookmarks.filter((b) => b.url !== url);
    writeJson('bookmarks.json', bookmarks);
    d.saveSettings({ hiddenTiles: [...(d.settings().hiddenTiles || []), url].slice(-50) });
  });

  async function clearData() {
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Löschen', 'Abbrechen'], defaultId: 1, cancelId: 1, title: 'Browserdaten löschen', message: 'Verlauf, Cookies und Cache löschen?', detail: 'Du wirst auf allen Webseiten abgemeldet.' });
    if (r.response !== 0) return;
    history = []; writeJson('history.json', history);
    await web.clearStorageData();
    await web.clearCache();
    win.webContents.send('b:toast', 'Browserdaten gelöscht');
  }

  /* ---------- Start ---------- */
  win.webContents.on('before-input-event', (e, input) => { if (shortcut(input)) e.preventDefault(); });
  win.webContents.on('did-finish-load', () => { pushState(); layout(); });
  const dashTab = newTab({ kind: 'dash', activate: true });
  // letzte Sitzung wiederherstellen (schlafend, lädt erst beim Anklicken)
  const saved = readJson('session.json', []);
  if (d.settings().startWith !== 'new') for (const s of saved) if (s && /^https?:/.test(s.url)) {
    const t = { id: nextId++, kind: 'web', url: s.url, title: s.title || s.url, favicon: s.favicon || '', loading: false, audible: false, muted: false, sleeping: true, lastActive: 0, zoom: grundZoom(), canBack: false, canFwd: false, view: null, error: null, group: s.group || null };
    t.raum = aus.R.liste().some((r) => r.id === s.raum) ? s.raum : aus.R.liste()[0].id;
    tabs.push(t);
  }
  bereit = true;
  ordnen();
  immer(saveSession, 15000);
  immer(altWeg, 6 * 3600000);
  function saveSession() { writeJson('session.json', tabs.filter((t) => t.kind === 'web' && t.url && !t.priv).map((t) => ({ url: t.url, title: t.title, favicon: t.favicon, active: t.id === activeId, raum: t.raum, group: t.group || undefined }))); }

  // Fenster zu (läuft mit Dock im Hintergrund weiter): Inkognito nicht heimlich offen lassen
  win.on('hide', () => tabs.filter((t) => t.priv).forEach((t) => closeTab(t.id)));

  /* ---------- Intro beim Öffnen ---------- */
  let introView = null;
  function endIntro() {
    if (!introView) return;
    const v = introView; introView = null;
    win.removeListener('resize', fitIntro);
    try { win.contentView.removeChildView(v); v.webContents.close(); } catch (e) { /* egal */ }
    const t = active(); if (t && t.view) t.view.webContents.focus();
  }
  const fitIntro = () => { if (introView) { const [w, h] = win.getContentSize(); introView.setBounds({ x: 0, y: 0, width: w, height: h }); } };
  function playIntro(long) {
    if (introView || win.isDestroyed()) return;
    introView = new WebContentsView({ webPreferences: { preload: d.preload } });
    introView.setBackgroundColor('#00000000');
    introView.webContents.on('render-process-gone', endIntro);
    introView.webContents.loadFile(path.join(d.src, 'intro.html'), { query: { lang: long ? '1' : '0' } });
    win.contentView.addChildView(introView);
    fitIntro();
    win.on('resize', fitIntro);
    introView.webContents.once('did-finish-load', () => { if (introView) introView.webContents.focus(); });
    const v = introView; setTimeout(() => { if (introView === v) endIntro(); }, 12000); // hängt nie fest
  }
  // Update-Führung: kleiner Film nach jedem größeren Update (Szenen in src/film-daten.js), dahinter wartet „Was ist neu“
  function filmUpdate(danach) {
    if (introView || win.isDestroyed()) return; const v = introView = new WebContentsView({ webPreferences: { preload: d.preload } });
    v.setBackgroundColor('#1c2d50'); v.webContents.on('render-process-gone', endIntro); v.webContents.on('did-fail-load', endIntro); v.webContents.loadFile(path.join(d.src, 'film.html')); win.contentView.addChildView(v); fitIntro(); win.on('resize', fitIntro);
    v.webContents.once('did-finish-load', () => { if (introView === v) v.webContents.focus(); if (danach) { openTool('neu'); if (introView === v) { win.contentView.addChildView(v); v.webContents.focus(); } } });
  }
  ipc.on('film:tun', (e, w) => { if (introView && e.sender === introView.webContents) { endIntro(); wunsch(w); } });
  /* ---------- Eine neue Version ist da: diese hier wird nicht mehr unterstützt ---------- */
  const altFit = () => { if (altView) { const [w, h] = win.getContentSize(); altView.setBounds({ x: 0, y: 0, width: w, height: h }); } };
  function altOben() { if (altView && win.contentView.children.at(-1) !== altView) win.contentView.addChildView(altView); }
  function altZu() { if (!altView) return; const v = altView; altView = null; win.removeListener('resize', altFit); try { win.contentView.removeChildView(v); v.webContents.close(); } catch (e) { /* egal */ } const t = active(); if (t && t.view) t.view.webContents.focus(); }
  function altPruefen() {
    clearTimeout(altT); const noetig = altU && altU.alt && (altU.status === 'ready' || altU.status === 'downloading'); if (!noetig) { altZu(); return; }
    if (altView) { altView.webContents.send('update:state', altU); altOben(); return; }
    // nicht mitten im Tippen, im Vollbild oder im Intro dazwischengehen
    const spaeter = Math.max(altRuhe - Date.now(), introView || htmlFull || !win.isVisible() || (win.isFocused() && powerMonitor.getSystemIdleTime() < 3) ? 2000 : 0); if (spaeter > 0) { altT = setTimeout(altPruefen, spaeter); return; }
    closePop(); altView = new WebContentsView({ webPreferences: { preload: d.preload } }); altView.setBackgroundColor('#5a5e65'); altView.webContents.on('render-process-gone', altZu);
    altView.webContents.loadFile(path.join(d.src, 'alt.html')); win.contentView.addChildView(altView); altFit(); win.on('resize', altFit); if (win.isFocused()) altView.webContents.focus();
  }
  const vonAlt = (e) => altView && e.sender === altView.webContents;
  ipc.on('alt:da', (e) => { if (vonAlt(e)) e.sender.send('update:state', altU); });
  ipc.on('alt:spaeter', (e) => { if (vonAlt(e)) { altRuhe = Date.now() + 10 * 60000; altZu(); altPruefen(); } });
  ipc.on('intro:done', (e) => { if (introView && e.sender === introView.webContents) endIntro(); });
  /* ---------- DashOS-Dienste: Postfach und Lesezeichen abgleichen ---------- */
  let post = null;
  const vomDienst = (e) => e.senderFrame === e.sender.mainFrame && tabs.some((t) => SEITEN[t.kind] && t.view && t.view.webContents === e.sender);
  ipc.handle('dienst:post', async (e, was, o) => {
    if (!vomDienst(e)) return null;
    try {
      post = post || require(path.join(d.src, 'post.js')).createPost({ dir: d.dataDir, safe: safeStorage, fetch: (u, x) => enet.fetch(u, x), log });
      const r = await post.tu(was, o);
      if (was !== 'anhang') return { r };
      const x = path.extname(r.name); let p = path.join(dlOrdner(), r.name), n = 1;
      while (fs.existsSync(p)) p = path.join(dlOrdner(), `${path.basename(r.name, x)} (${n++})${x}`);
      fs.writeFileSync(p, r.daten);
      downloads.unshift({ id: Date.now() + Math.random(), name: path.basename(p), path: p, url: '', host: 'Postfach', total: r.daten.length, got: r.daten.length, state: 'completed' }); dlMerken(); pushState();
      return { r: path.basename(p) };
    } catch (x) { return { fehler: String((x && x.message) || 'Das hat nicht geklappt.').slice(0, 300) }; }
  });
  ipc.handle('dienst:lesezeichen', (e, l) => {
    if (!vomDienst(e)) return null;
    if (Array.isArray(l)) { const da = new Set(bookmarks.map((b) => b.url)); for (const b of l.slice(0, 2000)) if (b && /^https?:/.test(b.url) && !da.has(b.url)) { da.add(b.url); bookmarks.push({ url: String(b.url).slice(0, 2000), title: String(b.title || b.url).slice(0, 300), favicon: '' }); } writeJson('bookmarks.json', bookmarks); pushState(); }
    return bookmarks.map((b) => ({ url: b.url, title: b.title }));
  });
  ipc.on('dienst:oeffnen', (e, was) => { if (!vomDienst(e)) return; if (TOOLS.includes(was)) openTool(was); else if (/^https:\/\//.test(was)) newTab({ url: was }); });
  weg.push(() => { if (post) post.aus(); });
  ipc.handle('dienst:zeit', (e) => (vomDienst(e) ? wz.zeit() : null));
  ipc.on('dienst:zeitAuf', (e, l) => { if (!vomDienst(e) || !Array.isArray(l)) return; const da = new Set(tabs.map((t) => t.url)), x = l.filter((u) => /^https?:\/\//.test(u)); x.slice(0, 60).forEach((u, i) => { if (x.length === 1 || !da.has(u)) newTab({ url: u, activate: x.length === 1 || !i }); }); });
  ipc.on('dienst:tun', (e, w) => { if (vomDienst(e)) wunsch(w); });
  function wunsch(w) { if (w === 'schnell') openSchnell(); else if (w === 'film') filmUpdate(); else { const m = /^([twmx]):([a-z]+)(?:\/([a-z/]+))?$/i.exec(String(w)); if (!m) return; const [, a, b, c] = m; if (a === 't' && b === 'dash') activate_(dashTab.id); else if (a === 't' && b === 'settings') d.openSettings(); else if (a === 't' && b === 'schnell') openSchnell(); else if (a === 't' && TOOLS.includes(b)) openTool(b, c); else if (a === 'm' && b === 'newtab') newTab(); else if (a === 'm' && b === 'adresse') { newTab(); setTimeout(focusAddress, 80); } else if (a === 'w' && ['raeume', 'mischer', 'tasten'].includes(b)) werk(b); else if (a === 'x' && b === 'teilen') { newTab(); teilenNeu(); } } }

  /* ---------- KI-Stimme für Nachrichten und Wetterbericht ---------- */
  const sender = () => tabs.filter((t) => (t.kind === 'news' || t.kind === 'weather') && t.view);
  const vomSender = (e) => sender().some((t) => t.view.webContents === e.sender);
  const stimme = require(path.join(d.src, 'stimme.js')).createStimme({
    dir: d.dataDir, log, fetch: (u) => enet.fetch(u), fork: (f) => utilityProcess.fork(f, [], { serviceName: 'DashOS Stimme' }),
    melde: (s) => sender().forEach((t) => t.view.webContents.send('tv:stand', s))
  });
  ipc.handle('tv:stand', (e) => (vomSender(e) ? stimme.stand() : null));
  ipc.handle('tv:sprich', (e, text, eilig) => (vomSender(e) ? stimme.sprich(text, eilig) : null));
  ipc.on('tv:hol', (e) => { if (vomSender(e)) stimme.hol(); });
  ipc.on('tv:leer', (e) => { if (vomSender(e)) stimme.leer(); });
  weg.push(() => stimme.aus());

  /* ---------- Ausbau: Räume, Vorschau, Wächter und mehr ---------- */
  function welt(w) { if (!aus.welt(w)) return; for (const t of tabs) if (t.view && t.kind !== 'web' && !t.priv) t.view.webContents.executeJavaScript(`document.documentElement.dataset.welt=${JSON.stringify(w)};dispatchEvent(new Event('welt'))`).catch(() => {}); pushState(); }
  // Fragen unserer eigenen Seiten
  const FRAG = {
    tabs: () => { aus.knips(active()); return { raeume: aus.R.liste(), farben: aus.R.farben, gruppen: groups, tabs: tabs.filter((t) => t.kind !== 'dash' && t.kind !== 'alle' && !t.priv).map((t) => ({ id: t.id, titel: t.title, url: t.kind === 'web' ? t.url : '', host: t.kind === 'web' ? hostOf(t.url) : 'DashOS', icon: t.favicon, raum: t.raum, gruppe: t.group, schlaeft: t.sleeping, ton: t.audible, paar: t.partner || 0, bild: aus.bilder.get(t.id) || '', zuletzt: t.lastActive })) }; },
    tabAuf: (x) => activate_(+x.id), tabZu: (x) => closeTab(+x.id), tabRaum: (x) => { const t = byId(+x.id); if (t && aus.R.liste().some((r) => r.id === x.raum)) { const p = partnerVon(t); t.raum = x.raum; t.group = null; if (p) p.raum = x.raum; saveSession(); pushState(); } },
    tabNeben: (x) => { activate_(+x.a); teilen(+x.b); }, raumNeu: (x) => aus.R.neu(x.name), raumAendern: (x) => { aus.R.aendern(x.id, x); pushState(); }, raumWeg: (x) => { const r = aus.R.weg(x.id); pushState(); saveSession(); return r; }, raumAuf: (x) => raumAuf(x.id),
    verlauf: () => history.slice(-5000).map((h) => [h.url, h.title, h.t]), verlaufWeg: (x) => { const l = history.length; history = x.alles ? [] : history.filter((h) => !(x.t && h.t === x.t) && !(x.host && hostOf(h.url) === x.host) && !(x.von && h.t >= x.von && h.t < x.bis)); writeJson('history.json', history); return l - history.length; },
    lesezeichen: () => bookmarks.map((b) => ({ url: b.url, titel: b.title, icon: b.favicon || '' })), lzWeg: (x) => { bookmarks = bookmarks.filter((b) => b.url !== x.url); writeJson('bookmarks.json', bookmarks); pushState(); }, lzName: (x) => { const b = bookmarks.find((y) => y.url === x.url); if (b && String(x.titel || '').trim()) { b.title = String(x.titel).trim().slice(0, 200); writeJson('bookmarks.json', bookmarks); } }, lzReihe: (x) => { if (Array.isArray(x.urls)) { const p = new Map(x.urls.map((u, i) => [u, i])); bookmarks.sort((a, b) => (p.get(a.url) ?? 1e9) - (p.get(b.url) ?? 1e9)); writeJson('bookmarks.json', bookmarks); } },
    downloads: () => dlList().map(({ priv: _p, ...x }) => x), dl: (x) => { if (/^dl-(open|show|forget|retry|cancel|pause|resume|clear|folder)$/.test(x.was)) dlTun(x.was, x.id); },
    auf: (x) => { if (/^https?:/.test(x.url)) { if (x.hier) navigate(active(), x.url); else newTab({ url: x.url }); } }, welt: (x) => (x.w ? welt(x.w) : aus.o.welt), banner: () => aus.o.banner || 0,
    speichern: async (x) => { const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(x.bild || '')); if (!m || m[1].length > 4e7) return false; aus.datei(String(x.name || 'Skizze').slice(0, 60) + '.png', Buffer.from(m[1], 'base64'), 'DashOS'); return true; },
    status: async () => Promise.all([['Konto und Forms', 'https://dashos-dienste.pages.dev/api/f/studio'], ['Pages', 'https://dashos-seiten.pages.dev/'], ['Meet', 'https://odin-app-development.github.io/DashOS/meet.html'], ['Wegwerf-Adressen', 'https://api.mail.tm/domains']].map(async ([name, u]) => { const t0 = Date.now(); try { const r = await enet.fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(9000) }); return { name, ok: r.status < 500 && (r.ok || r.status === 404 && name === 'Pages'), ms: Date.now() - t0 }; } catch (e) { return { name, ok: false, ms: 0 }; } }))
  };
  ipc.handle('dash:heute', (e) => { const t = byWc(e.sender); if (!t || t.kind !== 'dash') { log('dash:heute', 'fremd'); return null; } const h0 = new Date(); h0.setHours(0, 0, 0, 0); const st = Array(24).fill(0); for (let i = history.length - 1; i >= 0 && history[i].t >= +h0; i--) st[new Date(history[i].t).getHours()]++; const w = aus.frag('waechter').filter((x) => x.neu), ra = aus.R.liste(); return { stunden: st, tabs: tabs.filter((x) => x.kind !== 'dash' && !x.priv).length, raum: ra.length > 1 ? ra.find((x) => x.an).name : '', stapel: aus.frag('stapel').filter((x) => (x.gelesen || 0) < .95).length, neu: w.length ? { n: w.length, host: hostOf(w[0].url) } : null }; });
  ipc.handle('dash:ausbau', (e, x) => { const t = byWc(e.sender); if (!t || t.kind !== 'dash') return null; if (x && x.welt) welt(x.welt); if (x && typeof x.cookieWeg === 'boolean' && x.cookieWeg !== (aus.o.cookieWeg !== false)) aus.tu('cookies'); if (x && typeof x.dunkelAlle === 'boolean' && x.dunkelAlle !== !!aus.o.dunkelAlle) aus.tu('dunkelAlle'); if (x && typeof x.googleStil === 'boolean' && x.googleStil !== (aus.o.googleStil !== false)) aus.tu('googleStil'); return { googleStil: aus.o.googleStil !== false, welt: aus.o.welt, welten: aus.WELTEN, cookieWeg: aus.o.cookieWeg !== false, banner: aus.o.banner || 0, dunkelAlle: !!aus.o.dunkelAlle }; });
  ipc.on('dash:zu', (e, k, wo) => { const t = byWc(e.sender); if (t && t.kind === 'dash' && TOOLS.includes(k)) openTool(k, String(wo || '')); });
  ipc.handle('dienst:frag', async (e, was, x) => { if (!vomDienst(e)) return null; try { if (Object.prototype.hasOwnProperty.call(FRAG, was)) return await FRAG[was](x || {}); const r = aus.frag(was, x); return r === undefined ? null : r; } catch (y) { log('Frage ' + was, y); return null; } });

  /* ---------- Werkzeuge für Webseiten ---------- */
  const spielt = new Map();
  const wz = require(path.join(d.src, 'werkzeug.js')).createWerkzeug({
    readJson, writeJson, hostOf, log, stimme, active, tabs: () => tabs, sicht: () => sicht(), neu: () => pushState(),
    toast: (t) => win.webContents.send('b:toast', t), leiste: (c, x) => win.webContents.send(c, x), pop: (k, x) => openPop(k, x),
    spiel: (nr, a) => new Promise((ok) => { spielt.set(nr, ok); win.webContents.send('b:ton', { nr, rate: a.rate, ton: a.ton }); setTimeout(ok, a.ton.length / a.rate * 1000 + 4000); }),
    zwischen: (i) => clipboard.writeImage(i),
    datei: (...x) => aus.datei(...x),
    schliess: (id) => closeTab(id), gruppe: (name, l) => { const g = newGroup(l[0]); g.name = name; l.slice(1).forEach((t) => setGroup(t, g.id)); pushState(); },
    sperr: (t, f) => { t.gesperrt = t.url; t.view.webContents.loadFile(path.join(d.src, 'fokus.html'), { query: { bis: String(f.bis), dauer: String(f.dauer), h: hostOf(t.url) } }); },
    fokusEnde: () => tabs.forEach((t) => { if (t.gesperrt && t.view) { const u = t.gesperrt; t.gesperrt = null; t.view.webContents.loadURL(u).catch(() => {}); } })
  });
  weg.push(() => wz.aus());
  ipc.on('b:tonFertig', (e, nr) => { if (fromChrome(e) && spielt.has(nr)) { spielt.get(nr)(); spielt.delete(nr); } });
  const werk = (w) => (aus.hat(w) ? aus : wz).tu(w);
  ipc.on('b:werkzeug', (e, w) => { if (fromChrome(e) || fromPop(e)) werk(w); });
  immer(() => wz.knips(), 60000); setTimeout(() => wz.knips(), 20000);
  // Schnellsuche (Strg+K): alles, was DashOS kann, dazu offene Tabs und Lesezeichen
  const BEFEHLE = [['t:alle', 'Alle Tabs', 'Jeder Tab als Bild, nach Räumen sortiert', 'grid'], ['x:teilen', 'Zwei Seiten nebeneinander', 'Bildschirm teilen oder wieder zusammen', 'teil'], ['w:raeume', 'Räume', 'Schule, Zocken, Basteln: jeder Raum hat eigene Tabs', 'raum'], ['w:stapeln', 'Auf den Lesestapel', 'Text mitnehmen, geht auch ohne Internet', 'stapel'], ['w:wache', 'Seite bewachen', 'Meldet sich, wenn hier etwas Neues steht', 'auge'], ['w:roentgen', 'Röntgenblick', 'Farben, Schriften und Gewicht der Seite', 'roentgen'], ['w:dunkel', 'Diese Seite dunkel', 'Oder wieder hell', 'moon'], ['w:dunkelAlle', 'Alle Webseiten dunkel', 'Ein und aus', 'moon'], ['w:mischer', 'Ton und Tempo', 'Lautstärke und Geschwindigkeit je Tab', 'ton'], ['w:ganz', 'Ganze Seite fotografieren', 'Von oben bis unten in einem Bild', 'foto'], ['w:cookies', 'Cookie-Banner automatisch ablehnen', 'Ein und aus', 'shield'], ['w:tasten', 'Alle Tastenkürzel', '', 'tasten'], ['t:bib', 'Bibliothek', 'Verlauf, Lesezeichen und Downloads', 'buecher'], ['t:lesen', 'Lesestapel', 'Deine Texte für später', 'stapel'], ['t:funde', 'Fundstücke', 'Bilder und Texte, die du gesammelt hast', 'fund'], ['t:klang', 'Klangwelt', 'Regen, Wellen, Feuer: misch dir deine Ruhe', 'ton'], ['t:skizze', 'Skizze', 'Endlose Fläche zum Zeichnen', 'stift'], ['t:tag', 'Dein Tag', 'Rückblick als kleine Show', 'history'],['w:lesen', 'Lesemodus', 'Nur der Text, ohne Drumherum', 'lines'], ['w:vorlesen', 'Seite vorlesen', 'Thorsten liest dir vor', 'ton'], ['w:foto', 'Bildschirmfoto', 'Speichern und kopieren', 'foto'], ['w:pip', 'Video im kleinen Fenster', 'Bleibt immer im Vordergrund', 'pip'], ['w:qr', 'QR-Code zu dieser Seite', 'Mit dem Handy scannen', 'qr'], ['w:notiz', 'Notiz an diese Seite', 'Ist beim nächsten Besuch wieder da', 'stift'], ['w:umbauen', 'Seite umbauen', 'Wegklicken, was dich stört', 'besen'], ['w:umbauWeg', 'Umbau zurücknehmen', 'Zeigt wieder die ganze Seite', 'reset'], ['w:aufraeumen', 'Tabs aufräumen', 'Gruppen bauen, doppelte schließen', 'besen'], ['w:fokus', 'Fokus-Modus', 'Ablenkende Seiten warten', 'fokus'], ['t:zeit', 'Zeitreise', 'Welche Tabs waren wann offen?', 'history'], ['t:dienste', 'DashOS-Dienste', 'Postfach, Forms, Pages, Meet', 'dienste'], ['t:news', 'Nachrichten', 'Die Sendung von heute', 'news'], ['t:weather', 'Wetter', 'Radar und Aussichten', 'weather'], ['t:speed', 'Speedtest', 'Wie schnell ist dein Internet?', 'speed'], ['t:build', 'Webseitenbauer', 'Deine eigene Seite', 'site'], ['t:neu', 'Was ist neu', 'Alles aus DashOS 1.0', 'claude'], ['m:newtab', 'Neuer Tab', '', 'plus'], ['m:privat', 'Neuer Inkognito-Tab', '', 'mask'], ['x:zurueck', 'Geschlossenen Tab zurückholen', '', 'reset'], ['x:stumm', 'Alle Tabs stummschalten', '', 'ton'], ['m:sleepall', 'Alle Tabs schlafen legen', '', 'moon'], ['m:downloads', 'Downloads', '', 'download'], ['m:history', 'Verlauf', '', 'history'], ['m:print', 'Drucken', '', 'print'], ['m:settings', 'Einstellungen', '', 'settings'], ['m:clear', 'Browserdaten löschen', '', 'trash']];
  function openSchnell() { if (popOpen === 'schnell') { closePop(); return; } const [w, h] = win.getContentSize(), W = Math.min(640, w - 40); openPop('schnell', { befehle: BEFEHLE, tabs: tabs.filter((t) => t.id !== activeId && t.kind === 'web' && !!t.priv === !!(active() || {}).priv).map((t) => ({ id: t.id, title: t.title, url: t.url })), verlauf: (active() || {}).priv ? [] : [...new Map(history.slice(-1500).map((x) => [x.url, x])).values()].slice(-400).reverse().map((x) => ({ url: x.url, title: x.title })), bm: bookmarks.slice(0, 200).map((x) => ({ url: x.url, title: x.title })) }, { x: (w - W) / 2, y: CHROME_H + 14, width: W, height: Math.min(520, h - CHROME_H - 30) }); }
  function befehl(id) {
    const [a, b] = String(id).split(':'); closePop();
    if (a === 'w') setTimeout(() => werk(b), 60); else if (a === 't') openTool(b); else if (a === 'tab') activate_(+b); else if (a === 'm') menuTun(b);
    else if (b === 'teilen') teilenNeu(); else if (b === 'zurueck') reopen(); else if (b === 'stumm') { const an = tabs.some((t) => t.view && t.audible && !t.muted); tabs.forEach((t) => { if (t.view && t.kind !== 'dash') { t.muted = an; t.view.webContents.setAudioMuted(an); } }); pushState(); }
  }

  /* ---------- Tropfen „Nachrichten anzeigen“: löst sich beim Öffnen aus der Adressleiste ---------- */
  let drop = null, dropZuletzt = 0, dropT = null;
  function dropWeg() {
    clearTimeout(dropT);
    if (!drop) return;
    const v = drop; drop = null;
    try { win.contentView.removeChildView(v); v.webContents.close(); } catch (e) { /* egal */ }
  }
  const heute = () => new Date().toDateString();
  function dropZeigen(rest = 25) {
    clearTimeout(dropT);
    if (drop || win.isDestroyed() || !win.isVisible() || d.settings().newsDrop === false || Date.now() - dropZuletzt < 30 * 60000 || readJson('tropfen.json', {}).nicht === heute()) return;
    const t = active();
    if (introView || htmlFull || popOpen || (t && (t.priv || TOOLS.includes(t.kind)))) { if (rest) dropT = setTimeout(dropZeigen, 800, rest - 1); return; }
    win.webContents.executeJavaScript('(() => { const r = document.getElementById("omni").getBoundingClientRect(); return [r.left + r.width / 2, r.bottom]; })()').then(([x, y]) => {
      if (drop || win.isDestroyed()) return;
      dropZuletzt = Date.now();
      drop = new WebContentsView({ webPreferences: { preload: d.preload } });
      drop.setBackgroundColor('#00000000');
      drop.setBounds({ x: Math.round(x - 150), y: Math.round(y - 5), width: 300, height: 106 });
      drop.webContents.on('render-process-gone', dropWeg);
      drop.webContents.loadFile(path.join(d.src, 'drop.html'));
      win.contentView.addChildView(drop);
    }).catch((e) => log('Tropfen:', e));
  }
  const dropPruefen = () => { const t = active(); if (drop && (d.settings().newsDrop === false || (t && TOOLS.includes(t.kind)))) dropWeg(); };
  const vomTropfen = (e) => drop && e.sender === drop.webContents;
  ipc.on('drop:auf', (e) => { if (vomTropfen(e)) { dropWeg(); openTool('news'); } });
  ipc.on('drop:weg', (e) => { if (vomTropfen(e)) dropWeg(); });
  ipc.on('drop:heute', (e) => { if (vomTropfen(e)) { dropWeg(); writeJson('tropfen.json', { nicht: heute() }); } });
  win.on('show', () => { clearTimeout(dropT); dropT = setTimeout(dropZeigen, 1500); });
  for (const n of ['resize', 'hide']) win.on(n, dropWeg);
  weg.push(dropWeg);

  startBlocker();
  win.on('closed', () => {
    weg.forEach((f) => { try { f(); } catch (e) { /* egal */ } });
    clearTimeout(stateT);
    try { if (blocker) blocker.disableBlockingInSession(web); } catch (e) { /* war aus */ }
    tabs.forEach((t) => { try { if (t.view) t.view.webContents.close(); } catch (e) { /* schon weg */ } });
    // Alles andere, was am Fenster hing, auch wirklich freigeben
    for (const v of [pop, hint, claude, introView, altView, drop, ...tabs.map((t) => t.alt)]) try { if (v && !v.webContents.isDestroyed()) v.webContents.close(); } catch (e) { /* schon weg */ }
    log('Browser-Fenster geschlossen');
  });

  return {
    win,
    dashTab,
    dashWC: () => dashTab.view && dashTab.view.webContents,
    playIntro,
    // nach einem kurzen Neustart wieder denselben Tab zeigen
    showLastTab() { const i = saved.findIndex((s) => s && s.active); const t = i >= 0 && tabs.find((x) => x.kind === 'web' && x.url === saved[i].url); if (t) activate_(t.id); return !!t; },
    darfWechseln: (wc, url) => tabs.some((t) => ['weather', 'news'].includes(t.kind) && t.view && t.view.webContents === wc) && eigene(url),
    showDash() { activate_(dashTab.id); },
    // zuletzt benutzter Tab, sonst ein neuer
    showBrowser() { const t = tabs.filter((x) => x.kind !== 'dash' && !x.priv).sort((a, c) => c.lastActive - a.lastActive)[0]; if (t) activate_(t.id); else newTab(); },
    showNewTab() { const t = tabs.find((x) => x.kind === 'newtab' && !x.priv); if (t) activate_(t.id); else newTab(); },
    isDashActive: () => activeId === dashTab.id,
    openUrl(url) { newTab({ url }); },
    // vorhandenen Tab mit dieser Seite nach vorne holen, sonst neu öffnen
    focusOrOpen(url) {
      let host = ''; try { host = new URL(url).host; } catch (e) { /* egal */ }
      const t = tabs.find((x) => x.kind === 'web' && !x.priv && x.url && (() => { try { return new URL(x.url).host === host; } catch (e) { return false; } })());
      if (t) activate_(t.id); else newTab({ url });
    },
    isWebContents: (wc) => tabs.some((t) => t.kind === 'web' && t.view && t.view.webContents === wc) || (claude && claude.webContents === wc),
    layout, pushState, saveSession, toggleClaude, askClaude,
    allViews: () => [win.webContents, pop.webContents].concat(tabs.filter((t) => t.view && t.kind !== 'web').map((t) => t.view.webContents)),
    setAdblock,
    clearData,
    dropPruefen, openTool, filmUpdate,
    update: (u) => { win.webContents.send('b:update', u); altU = u; altPruefen(); },
    resetPerms() { perms = {}; writeJson('permissions.json', perms); win.webContents.send('b:toast', 'Alle Erlaubnisse zurückgesetzt'); },
    clearHistory(tage) { clearTimeout(histT); const ab = tage ? Date.now() - tage * 864e5 : Infinity; history = history.filter((h) => h.t >= ab); writeJson('history.json', history); },
    sleepAll(leise) { tabs.forEach((x) => { if (x.id !== activeId && !(leise && toent(x))) sleep(x); }); },
    // Läuft hier noch etwas, das nicht abbrechen darf?
    beschaeftigt: () => tabs.some(toent) || downloads.some((x) => x.state === 'progressing') || aus.timerLaeuft(),
    async testKey() {
      if (!hasKey()) return { ok: false, msg: 'Kein Schlüssel eingetragen' };
      try {
        const r = await enet.fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': d.settings().claudeKey.trim(), 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: d.settings().claudeModel || 'claude-haiku-5-5', max_tokens: 5, messages: [{ role: 'user', content: 'Hi' }] }) });
        return r.ok ? { ok: true, msg: 'Verbunden' } : { ok: false, msg: r.status === 401 ? 'Schlüssel ungültig' : `Fehler ${r.status}` };
      } catch (e) { return { ok: false, msg: 'Keine Verbindung' }; }
    },
    openTool, syncHint,
    stats: () => ({ tabs: tabs.length, awake: tabs.filter((t) => t.view).length, sleeping: tabs.filter((t) => !t.view).length, blocked: [...blockedBy.values()].reduce((a, b) => a + b, 0) })
  };
}

module.exports = { createBrowser, CHROME_H };
