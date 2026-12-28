// DashOS – Hauptprozess
const liveApp = require('./live-app');
if (liveApp.boot()) return; // neuerer Live-Code läuft stattdessen
const {
  app, BrowserWindow, dialog, ipcMain, screen, Tray, Menu, nativeImage, shell, session, desktopCapturer,
  protocol, net: enet, clipboard, globalShortcut, crashReporter, powerMonitor, Notification
} = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { exec } = require('child_process');

// eigenes Protokoll, damit die Spracherkennung ihr Modell laden kann
protocol.registerSchemesAsPrivileged([{ scheme: 'dashos', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

/* ---------------- Nur eine DashOS gleichzeitig ---------------- */
// Muss ganz oben stehen: eine zweite Instanz startet NICHTS, sondern beendet sich sofort.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.exit(0);

const { startMedia } = require('./media');
const { startVoice, modelPath } = require('./voice');
const { getWeather, getLyrics, getCover } = require('./services');
const { createBrowser } = require('./browser');
const { startDesk } = require('./desk');

/* ---------------- Protokoll + Absturzschutz ---------------- */
const DATA = () => app.getPath('userData');
const LOG = () => path.join(DATA(), 'dashos.log');
function log(...a) {
  try {
    const line = `[${new Date().toLocaleString('de-DE')}] ${a.map((x) => (x && x.stack) || String(x)).join(' ')}\n`;
    // Protokoll klein halten
    try { if (fs.statSync(LOG()).size > 2 * 1024 * 1024) fs.renameSync(LOG(), LOG() + '.alt'); } catch (e) { /* neu */ }
    fs.appendFileSync(LOG(), line);
  } catch (e) { /* egal */ }
}
process.on('uncaughtException', (e) => log('Fehler:', e));
process.on('unhandledRejection', (e) => log('Fehler (async):', e));
try { crashReporter.start({ uploadToServer: false }); } catch (e) { /* egal */ }

let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* im Dev-Modus egal */ }

const ICON = path.join(__dirname, 'build', 'icon.png');
const YT_URL = 'https://music.youtube.com/';
const DEV_HASH = '695354485072ddd2937262b3a930df70c8e5e487fe07183d11f173241ca4385c';
const AUTOSTART = { args: ['--hidden'] };

let dockWin = null;
let dashWin = null;   // Browser-Fenster (Dashboard ist sein erster Tab)
let browser = null;
const dashWC = () => (browser && browser.dashWC()) || null;
let splashWin = null;
let taskWin = null;
let lyricsWin = null;
let audioWin = null;
let startWin = null;
let barWin = null;
let desk = null;
let wallWins = [];
let fullscreen = false;
let splashDone = false;
let media = null;
let voice = null;
let tray = null;
let quitting = false;
let updateState = { status: 'idle', version: null, percent: 0 };

// Zweiter Start (oder ein Link aus einem anderen Programm): DashOS nach vorne, Link als Tab
const urlArg = (argv) => (argv || []).find((a) => /^https?:\/\//i.test(a));
if (gotLock) app.on('second-instance', (_e, argv) => {
  // Gerade beim Beenden? Dann nicht das halb geschlossene DashOS wecken, sondern frisch starten
  if (quitting) { app.relaunch({ args: ['--live-show'] }); app.exit(0); return; }
  openDashboard();
  const u = urlArg(argv);
  if (u && browser) browser.openUrl(u);
});

/* ---------------- Einstellungen (sicher gespeichert) ---------------- */

const SETTINGS_FILE = () => path.join(DATA(), 'settings.json');
const DEFAULTS = {
  intro: true,           // kurzes Intro beim Öffnen
  extras: false,         // Dock, Taskleiste, Hintergrund, Sprache: erst wenn man sie einschaltet
  pet: true,
  taskbar: true,
  taskbarWidth: 250,
  lyricsWidget: false,
  lyricsOffset: 0,
  musicLayout: 'compact',
  wallpaper: 'off',
  dockDisplay: null,
  taskbarStyle: 0,
  tbWidgets: { cpu: true, ram: true, net: false, weather: true },
  tbOrder: ['weather', 'music', 'cpu', 'ram', 'net', 'disk', 'countdown'],
  clipboard: true,
  roundDash: true,
  reactive: true,
  lyricsTempo: 1,
  lyricsMode: 's',
  lyricsPos: null,
  name: '',
  city: '',
  voice: false,          // Mikrofon nur nach Zustimmung
  countdown: { label: 'Silvester', date: '' },
  lyrics: false,
  onboarded: false,
  dev: false,
  fest: '', // im Entwicklermodus gewählte Version, auf der DashOS bleibt
  vorab: false, // Vorabversionen laden, nur im Entwicklermodus
  devStart: false,
  taskbarMode: 'windows', // 'windows' | 'win11' | 'own'
  barPins: [],
  adblock: true,
  adblockOff: [], // Seiten, auf denen der Werbeblocker aus ist
  searchEngine: 'google',
  sleepAfter: 10,
  startWith: 'last',      // 'last' = Tabs vom letzten Mal, 'new' = neuer Tab
  zoom: 1,                // Größe der Webseiten in neuen Tabs
  searchFx: null,         // Animation beim Suchen (null = wie „intro“, bis man es selbst einstellt)
  suggest: true,          // Suchvorschläge aus dem Internet
  newsDrop: true,         // Tropfen „Nachrichten anzeigen“
  downloadDir: '',
  downloadAsk: false,
  historyDays: 0,         // 0 = Verlauf immer behalten
  historyExit: false,
  hiddenTiles: [],
  claudeKey: '',          // optional: eigener Claude-API-Schlüssel für Sofort-Antworten
  claudeModel: 'claude-haiku-5-5',
  startPins: null // null = noch nie angepasst -> Vorschläge
};
let settings = { ...DEFAULTS };

function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

// Datei erst unter neuem Namen schreiben, dann austauschen: ein Absturz mittendrin zerstört nichts
function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text);
  try { if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak'); } catch (e) { /* egal */ }
  fs.renameSync(tmp, file);
}

// Vorerst pausiert: Live-Hintergrund und Sprachbefehle lassen sich nicht einschalten
const PAUSED = { wallpaper: true, voice: true };

function cleanSettings(s) {
  const out = { ...DEFAULTS, ...s };
  if (PAUSED.wallpaper) out.wallpaper = 'off';
  if (PAUSED.voice) out.voice = false; if (!Array.isArray(out.adblockOff)) out.adblockOff = [];
  out.tbWidgets = { ...DEFAULTS.tbWidgets, ...(s.tbWidgets && typeof s.tbWidgets === 'object' ? s.tbWidgets : {}) };
  if (typeof out.searchFx !== 'boolean') out.searchFx = out.intro !== false;
  if (!['last', 'new'].includes(out.startWith)) out.startWith = 'last';
  if (!(out.zoom >= .5 && out.zoom <= 2)) out.zoom = 1;
  if (typeof out.downloadDir !== 'string') out.downloadDir = '';
  out.historyDays = Math.max(0, +out.historyDays || 0);
  out.countdown = { ...DEFAULTS.countdown, ...(s.countdown && typeof s.countdown === 'object' ? s.countdown : {}) };
  if (!Array.isArray(out.tbOrder)) out.tbOrder = DEFAULTS.tbOrder.slice();
  if (!['windows', 'win11', 'own'].includes(out.taskbarMode)) out.taskbarMode = 'windows';
  if (!Array.isArray(out.barPins)) out.barPins = [];
  if (typeof out.taskbarWidth !== 'number') out.taskbarWidth = DEFAULTS.taskbarWidth;
  out.taskbarWidth = Math.max(200, Math.min(520, out.taskbarWidth));
  return out;
}

function loadSettings() {
  let raw = null;
  let existed = false;
  try { raw = readJson(SETTINGS_FILE()); existed = true; } catch (e) {
    if (fs.existsSync(SETTINGS_FILE())) {
      log('Einstellungen beschädigt, nehme Sicherung');
      try { fs.renameSync(SETTINGS_FILE(), SETTINGS_FILE() + '.kaputt-' + Date.now()); } catch (x) { /* egal */ }
      try { raw = readJson(SETTINGS_FILE() + '.bak'); existed = true; } catch (x) { raw = null; }
    }
  }
  settings = cleanSettings(raw || {});
  // Wer DashOS schon benutzt hat, braucht keine Ersteinrichtung
  if (existed && raw && raw.onboarded === undefined) settings.onboarded = true;
  // Wer DashOS schon mit Dock benutzt, behält es
  if (existed && raw && raw.extras === undefined) settings.extras = settings.onboarded && !liveApp.zip();
  if (existed && raw && raw.voice === undefined) settings.voice = true;
  if (!settings.name) {
    const u = os.userInfo().username || '';
    settings.name = u.charAt(0).toUpperCase() + u.slice(1);
  }
}
function saveSettings() {
  try { writeAtomic(SETTINGS_FILE(), JSON.stringify(settings, null, 2)); } catch (e) { log('Einstellungen speichern:', e); }
  broadcast('settings', publicSettings());
  updateTrayMenu();
}
// Der Claude-Schlüssel verlässt das Hauptprogramm nie – Fenster sehen nur, ob einer da ist
const publicSettings = () => ({ ...settings, claudeKey: settings.claudeKey ? '•gespeichert' : '' });

/* ---------------- Fenster: gemeinsame Helfer ---------------- */

const alive = (w) => !!(w && !w.isDestroyed());

// Falls ein Fenster abstürzt: neu laden statt beenden
function guard(win, name, onLoad) {
  win.webContents.on('render-process-gone', (_e, d) => {
    log(`${name} abgestürzt:`, d.reason);
    setTimeout(() => { if (alive(win)) win.reload(); }, 500);
  });
  win.on('unresponsive', () => log(`${name} reagiert nicht`));
  if (onLoad) win.webContents.on('did-finish-load', () => { if (alive(win)) onLoad(); });
}

/* ---------------- Dock ---------------- */

const DOCK_W = 380;
const DOCK_H = 480;

function dockDisplay() {
  const all = screen.getAllDisplays();
  return all.find((d) => String(d.id) === String(settings.dockDisplay)) || screen.getPrimaryDisplay();
}

function placeDock() {
  if (!alive(dockWin)) return;
  const area = dockDisplay().workArea;
  dockWin.setBounds({
    x: area.x + area.width - DOCK_W,
    y: Math.round(area.y + area.height / 2 - DOCK_H / 2),
    width: DOCK_W,
    height: DOCK_H
  });
}

function createDock() {
  if (alive(dockWin) || !settings.extras) return;
  dockWin = new BrowserWindow({
    width: DOCK_W, height: DOCK_H,
    frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, closable: false, skipTaskbar: true, hasShadow: false,
    show: false, alwaysOnTop: true, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  dockWin.setAlwaysOnTop(true, 'screen-saver');
  dockWin.setVisibleOnAllWorkspaces(true);
  dockWin.setIgnoreMouseEvents(true, { forward: true });
  dockWin.loadFile(path.join(__dirname, 'src', 'dock.html'));
  // nach jedem (Neu-)Laden wieder sichtbar machen und durchklickbar starten
  guard(dockWin, 'Dock', () => {
    dockWin.setIgnoreMouseEvents(true, { forward: true });
    if (splashDone && !fullscreen) dockWin.webContents.send('dock:appear');
  });
  // Das Dock darf nie zugehen (Alt+F4, Strg+W …)
  dockWin.on('close', (e) => { if (!quitting) e.preventDefault(); });
  dockWin.on('closed', () => { dockWin = null; if (!quitting && settings.extras) { createDock(); if (splashDone) showDock(); } });
  placeDock();
}

function showDock() {
  if (!alive(dockWin)) return;
  placeDock();
  dockWin.showInactive();
  dockWin.webContents.send('dock:appear');
}

/* ---------------- Start-Animation ---------------- */

// Schwarzer Tropfen in der Mitte, der flüssig zum Dock schwebt
function createSplash(text) {
  const area = dockDisplay().workArea;
  splashWin = new BrowserWindow({
    x: area.x, y: area.y, width: area.width, height: area.height,
    frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    hasShadow: false, alwaysOnTop: true, focusable: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  splashWin.setAlwaysOnTop(true, 'screen-saver');
  splashWin.setIgnoreMouseEvents(true);
  // Ziel = Knubbel des Docks: rechter Rand, Mitte des Arbeitsbereichs
  splashWin.loadFile(path.join(__dirname, 'src', 'splash.html'), { query: { text, tx: String(area.width), ty: String(Math.round(area.height / 2)) } });
  splashWin.once('ready-to-show', () => { if (alive(splashWin) && !fullscreen) splashWin.showInactive(); });
  setTimeout(finishSplash, 6000); // Sicherheitsnetz
}

function finishSplash() {
  if (splashDone) return;
  splashDone = true;
  // erst das Dock zeigen, dann den Tropfen entfernen: kein Blinken
  if (!fullscreen) showAll();
  const s = splashWin;
  splashWin = null;
  setTimeout(() => { if (alive(s)) s.destroy(); }, 320);
}

// Alles sichtbar machen, was zum Desktop gehört
function showAll() {
  if (!settings.extras) return;
  if (!alive(dockWin)) createDock();
  showDock();
  if (settings.taskbarMode === 'own') {
    createBar();
    if (alive(barWin) && !barWin.isVisible()) barWin.showInactive();
  } else {
    createTaskbar();
    if (alive(taskWin) && taskbarRect() && !taskWin.isVisible()) taskWin.showInactive();
  }
  if (settings.lyricsWidget) { createLyricsWin(); if (alive(lyricsWin) && !lyricsWin.isVisible()) lyricsWin.showInactive(); }
}

/* ---------------- Eigene Anzeige unten rechts ---------------- */

const TASK_POP = 420; // Platz nach oben fürs Popup

function taskbarRect() {
  const d = screen.getPrimaryDisplay();
  const b = d.bounds, w = d.workArea;
  const barH = (b.y + b.height) - (w.y + w.height); // Taskleiste unten?
  if (barH < 24) return null;
  const wg = settings.tbWidgets || {};
  const W = { weather: 64, cpu: 64, ram: 64, net: 76, disk: 64, music: 168, countdown: 92 };
  const extra = Object.keys(W).filter((k) => wg[k]).reduce((a, k) => a + W[k], 0);
  const width = Math.max(200, Math.min(820, (settings.taskbarWidth || 250) + extra));
  return { x: b.x + b.width - width, y: b.y + b.height - barH - TASK_POP, width, height: barH + TASK_POP, barH };
}

function placeTaskbar() {
  if (!alive(taskWin)) return;
  const r = taskbarRect();
  if (!r) { taskWin.hide(); return; }
  taskWin.setBounds({ x: r.x, y: r.y, width: r.width, height: r.height });
  taskWin.webContents.send('taskbar:size', r.barH);
  if (splashDone && !fullscreen && !taskWin.isVisible()) taskWin.showInactive();
}

function createTaskbar() {
  if (alive(taskWin) || !settings.extras || !settings.taskbar || settings.taskbarMode === 'own' || process.platform !== 'win32') return;
  taskWin = new BrowserWindow({
    width: 250, height: 380, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, hasShadow: false, show: false,
    alwaysOnTop: true, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  taskWin.setAlwaysOnTop(true, 'screen-saver');
  taskWin.setIgnoreMouseEvents(true, { forward: true });
  taskWin.loadFile(path.join(__dirname, 'src', 'taskbar.html'));
  guard(taskWin, 'Leiste', () => {
    taskWin.setIgnoreMouseEvents(true, { forward: true });
    const r = taskbarRect();
    if (r) taskWin.webContents.send('taskbar:size', r.barH);
  });
  taskWin.once('ready-to-show', placeTaskbar);
  taskWin.on('close', (e) => { if (!quitting) e.preventDefault(); });
  taskWin.on('closed', () => { taskWin = null; });
}

function destroyTaskbar() {
  if (alive(taskWin)) taskWin.destroy();
  taskWin = null;
}

// Windows holt die Taskleiste manchmal nach vorne: wir bleiben drüber
setInterval(() => {
  if (alive(taskWin) && taskWin.isVisible()) {
    taskWin.setAlwaysOnTop(true, 'screen-saver');
    taskWin.moveTop();
  }
}, 1500);

/* ---------------- Vollbild (Spiele, Videos) ---------------- */

let lastMediaAt = Date.now(), spielT = null;
function setFullscreen(fs) {
  if (fs === fullscreen) return;
  fullscreen = fs;
  wallWins.forEach((w) => { if (alive(w)) w.webContents.send('wall:pause', fs); });
  clearTimeout(spielT);
  if (fs) {
    // Ein Spiel oder Film füllt den Bildschirm: Tabs im Hintergrund geben CPU und Speicher frei
    spielT = setTimeout(() => { if (fullscreen && browser && alive(dashWin) && !dashWin.isFocused()) browser.sleepAll(true); }, 10000);
    for (const w of [dockWin, taskWin, lyricsWin, barWin]) if (alive(w)) w.hide();
  } else if (splashDone) {
    showAll();
    if (updateState.status === 'ready') scheduleAutoInstall();
  }
}
// Hängt der Musik-Helfer, darf das Dock nicht für immer versteckt bleiben
setInterval(() => {
  if (fullscreen && Date.now() - lastMediaAt > 10000) {
    log('Vollbild-Signal veraltet, zeige Dock wieder');
    setFullscreen(false);
    if (media && media.restart) media.restart();
  }
}, 3000);

/* ---------------- Lyrics als schwebendes Fenster ---------------- */

const LYRIC_SIZES = { s: [360, 56], m: [440, 150], l: [620, 280], xl: [1100, 148] };

function lyricsBounds(mode, center) {
  const [w, h] = LYRIC_SIZES[mode] || LYRIC_SIZES.s;
  let cx, cy;
  if (center) { cx = center.x; cy = center.y; }
  else if (settings.lyricsPos) { cx = settings.lyricsPos.x; cy = settings.lyricsPos.y; }
  else { const a = screen.getPrimaryDisplay().workArea; cx = a.x + a.width / 2; cy = a.y + a.height - 120; }
  // auf dem Bildschirm bleiben, auf dem das Fenster gerade ist
  const area = screen.getDisplayNearestPoint({ x: Math.round(cx), y: Math.round(cy) }).workArea;
  const x = Math.round(Math.max(area.x, Math.min(area.x + area.width - w, cx - w / 2)));
  const y = Math.round(Math.max(area.y, Math.min(area.y + area.height - h, cy - h / 2)));
  return { x, y, width: w, height: h };
}

function createLyricsWin() {
  if (alive(lyricsWin)) return;
  const mode = settings.lyricsMode || 's';
  lyricsWin = new BrowserWindow({
    ...lyricsBounds(mode), frame: false, transparent: true, resizable: false, maximizable: false,
    minimizable: false, skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  lyricsWin.setAlwaysOnTop(true, 'floating');
  lyricsWin.loadFile(path.join(__dirname, 'src', 'lyrics.html'), { query: { mode } });
  guard(lyricsWin, 'Lyrics');
  lyricsWin.once('ready-to-show', () => { if (alive(lyricsWin) && !fullscreen && splashDone) lyricsWin.showInactive(); });
  let saveT = null;
  lyricsWin.on('moved', () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      if (!alive(lyricsWin)) return;
      const b = lyricsWin.getBounds();
      settings.lyricsPos = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      saveSettings();
    }, 300);
  });
  lyricsWin.on('closed', () => {
    lyricsWin = null;
    if (!quitting && settings.lyricsWidget) { settings.lyricsWidget = false; saveSettings(); }
  });
}

function setLyricsWidget(on) {
  on = on && !!settings.extras;
  if (on) createLyricsWin();
  else if (alive(lyricsWin)) { lyricsWin.destroy(); lyricsWin = null; }
}

/* ---------------- Musik mithören (für lebendige Lyrics) ---------------- */

function createAudio() {
  if (alive(audioWin) || !settings.extras || process.platform !== 'win32') return;
  audioWin = new BrowserWindow({
    show: false, width: 200, height: 100, skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  audioWin.loadFile(path.join(__dirname, 'src', 'audio.html'));
  guard(audioWin, 'Audio');
  audioWin.on('closed', () => { audioWin = null; });
}
/* ---------------- Sparsam sein: Was man nicht sieht, rechnet nicht ---------------- */

const sieht = (w) => alive(w) && w.isVisible() && !(w.isMinimized && w.isMinimized());
const dashOffen = () => sieht(dashWin) && !!browser && browser.isDashActive();
let hoerT = null, taktAlt = 0, netzAlt = null;
// Mithören kostet am meisten: nur, wenn Musik läuft und man die Lyrics auch sieht
function hoeren() {
  const an = !!(settings.reactive && settings.extras && lastMusic.playing && !fullscreen && (sieht(lyricsWin) || dashOffen()));
  if (an) { clearTimeout(hoerT); hoerT = null; if (!alive(audioWin)) setReactive(true); }
  else if (alive(audioWin) && !hoerT) hoerT = setTimeout(() => { hoerT = null; setReactive(false); }, 8000);
}
const leiste = (...k) => sieht(taskWin) && k.some((x) => (settings.tbWidgets || {})[x]);
function sparen() {
  hoeren();
  const spielt = !!lastMusic.playing, t = spielt ? (dashOffen() || sieht(lyricsWin) ? 1000 : 2000) : 3000;
  if (media && t !== taktAlt) { taktAlt = t; media.send('takt', t); }
  const n = dashOffen() || leiste('net');
  if (desk && n !== netzAlt) { netzAlt = n; desk.send('netz', n ? 'on' : 'off'); }
}
function setReactive(on) {
  if (on) createAudio();
  else if (alive(audioWin)) { audioWin.destroy(); audioWin = null; }
}
ipcMain.on('audio:level', (_e, lv) => {
  if (alive(lyricsWin) && lyricsWin.isVisible()) lyricsWin.webContents.send('audio:level', lv);
  const wc = dashWC();
  if (wc && alive(dashWin) && dashWin.isVisible() && browser.isDashActive()) wc.send('audio:level', lv);
});
ipcMain.on('audio:error', (_e, m) => log('Audio-Mithören:', m));

/* ---------------- Live-Hintergrund ---------------- */

const hwndOf = (w) => { const b = w.getNativeWindowHandle(); return b.length >= 8 ? b.readBigUInt64LE(0).toString() : String(b.readUInt32LE(0)); };
const wallPending = new Map(); // hwnd -> { win, timer }

function destroyWallpapers() {
  wallWins.forEach((w) => { if (alive(w)) w.destroy(); });
  wallWins = [];
  wallPending.forEach((p) => clearTimeout(p.timer));
  wallPending.clear();
}

function createWallpapers() {
  if (PAUSED.wallpaper) { destroyWallpapers(); return; }
  destroyWallpapers();
  if (!desk || settings.wallpaper === 'off' || process.platform !== 'win32') return;
  const displays = screen.getAllDisplays();
  const phys = displays.map((d) => screen.dipToScreenRect(null, d.bounds));
  const ox = Math.min(...phys.map((r) => r.x)), oy = Math.min(...phys.map((r) => r.y));
  displays.forEach((d, i) => {
    const w = new BrowserWindow({
      x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
      frame: false, show: false, skipTaskbar: true, focusable: false, resizable: false, movable: false,
      hasShadow: false, backgroundColor: '#0c0c0e',
      webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
    });
    w.setIgnoreMouseEvents(true);
    w.setOpacity(0); // unsichtbar, bis es sicher hinter den Desktop-Symbolen sitzt
    w.loadFile(path.join(__dirname, 'src', 'wallpaper.html'), { query: { style: settings.wallpaper } });
    guard(w, 'Hintergrund');
    w.on('closed', () => { wallWins = wallWins.filter((x) => x !== w); });
    w.once('ready-to-show', () => {
      if (!alive(w) || !desk) return;
      w.showInactive();
      const r = phys[i];
      const hwnd = hwndOf(w);
      const timer = setTimeout(() => { // keine Antwort: lieber weg als den Desktop verdecken
        wallPending.delete(hwnd);
        log('Hintergrund: keine Antwort vom Helfer');
        if (alive(w)) w.destroy();
      }, 8000);
      wallPending.set(hwnd, { win: w, timer });
      desk.send('behind', hwnd, r.x - ox, r.y - oy, r.width, r.height);
    });
    wallWins.push(w);
  });
}

function onBehind(b) {
  const p = wallPending.get(String(b.hwnd));
  if (!p) return;
  clearTimeout(p.timer);
  wallPending.delete(String(b.hwnd));
  if (!alive(p.win)) return;
  if (b.ok) p.win.setOpacity(1);
  else { log('Hintergrund konnte nicht hinter die Symbole gesetzt werden'); p.win.destroy(); }
}

function setWallpaper(style) {
  if (style === 'off') { destroyWallpapers(); if (desk) desk.send('resetwall'); return; }
  const live = wallWins.filter(alive);
  if (!live.length) createWallpapers();
  else live.forEach((w) => w.webContents.send('wall:style', style));
}

/* ---------------- Runde Ecken fürs Dashboard ---------------- */

let roundT = null;
function roundDash() {
  if (!desk || !alive(dashWin)) return;
  clearTimeout(roundT);
  roundT = setTimeout(() => {
    if (!alive(dashWin)) return;
    const flat = !settings.roundDash || dashWin.isMaximized() || dashWin.isFullScreen();
    desk.send('round', hwndOf(dashWin), flat ? 0 : 14);
  }, 80);
}

/* ---------------- PC-Status ---------------- */

let sys = {};
let prevCpu = null;
function cpuTimes() {
  return os.cpus().reduce((a, c) => { const t = c.times; a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a; }, { idle: 0, total: 0 });
}
let sysAn = 0;
function pollSys(immer) {
  if (immer !== true && !dashOffen() && !leiste('cpu', 'ram', 'net', 'disk')) return; // sieht gerade niemand
  if (Date.now() - sysAn > 5000) prevCpu = null; sysAn = Date.now();
  const now = cpuTimes();
  let cpu = 0;
  if (prevCpu) { const dt = now.total - prevCpu.total; cpu = dt > 0 ? Math.round((1 - (now.idle - prevCpu.idle) / dt) * 100) : 0; }
  prevCpu = now;
  const total = os.totalmem(), free = os.freemem();
  let disk = null;
  try {
    const st = fs.statfsSync(process.platform === 'win32' ? 'C:\\' : '/');
    disk = { total: st.blocks * st.bsize, free: st.bavail * st.bsize };
  } catch (e) { /* egal */ }
  sys = {
    ...sys, cpu, ram: Math.round((1 - free / total) * 100), ramUsed: total - free, ramTotal: total,
    disk, uptime: os.uptime(), cpuName: (os.cpus()[0] || {}).model, cores: os.cpus().length
  };
  broadcast('sys', sys);
}

/* ---------------- Zwischenablage-Verlauf ---------------- */

const CLIP_MAX = 30;
const CLIP_BYTES = 120 * 1024 * 1024;
let clips = [];
let clipId = 0;
let lastSig = '';
let clipSeq = -1;

function clipList() {
  return clips.map((c) => ({ id: c.id, type: c.type, text: c.type === 'text' ? c.text.slice(0, 2000) : '', thumb: c.thumb || '', time: c.time, pinned: c.pinned, size: c.size || '' }));
}
function pushClips() { broadcast('clips', clipList()); }
const sortClips = () => clips.sort((a, b) => (b.pinned - a.pinned) || (b.time - a.time));

// Liest die Zwischenablage nur, wenn sie sich wirklich geändert hat (Windows meldet das über den Helfer)
function readClipboard() {
  if (!settings.clipboard) return;
  try {
    const formats = clipboard.availableFormats();
    const text = formats.some((f) => f.startsWith('text/')) ? clipboard.readText() : '';
    if (text && text.trim()) {
      const sig = 'txt:' + crypto.createHash('sha1').update(text).digest('hex');
      if (sig === lastSig) return;
      lastSig = sig;
      addClip({ type: 'text', text, sig });
      return;
    }
    if (formats.some((f) => f.startsWith('image/'))) {
      const img = clipboard.readImage();
      if (img.isEmpty()) return;
      const sz = img.getSize();
      const small = img.resize({ width: Math.min(360, sz.width) });
      const sig = 'img:' + sz.width + 'x' + sz.height + ':' + crypto.createHash('sha1').update(small.toBitmap()).digest('hex');
      if (sig === lastSig) return;
      lastSig = sig;
      const png = img.toPNG();
      addClip({ type: 'image', png, bytes: png.length, thumb: small.toDataURL(), size: `${sz.width} × ${sz.height}`, sig });
    }
  } catch (e) { log('Zwischenablage:', e.message); }
}
function addClip(c) {
  clips = clips.filter((x) => x.sig !== c.sig);
  clips.unshift({ ...c, id: ++clipId, time: Date.now(), pinned: false });
  sortClips();
  // Anzahl und Speicher begrenzen (angeheftete bleiben)
  let unpinned = 0, bytes = 0;
  clips = clips.filter((x) => {
    if (x.pinned) return true;
    unpinned++; bytes += x.bytes || 0;
    return unpinned <= CLIP_MAX && bytes <= CLIP_BYTES;
  });
  pushClips();
}
ipcMain.handle('clips:list', () => clipList());
ipcMain.on('clips:copy', (_e, id) => {
  const c = clips.find((x) => x.id === id);
  if (!c) return;
  lastSig = c.sig; // nicht als neuen Eintrag zählen
  if (c.type === 'text') clipboard.writeText(c.text);
  else clipboard.writeImage(nativeImage.createFromBuffer(c.png));
  c.time = Date.now();
  sortClips();
  pushClips();
});
ipcMain.on('clips:pin', (_e, id) => { const c = clips.find((x) => x.id === id); if (c) { c.pinned = !c.pinned; sortClips(); pushClips(); } });
ipcMain.on('clips:delete', (_e, id) => { clips = clips.filter((x) => x.id !== id); pushClips(); });
ipcMain.on('clips:clear', () => { clips = clips.filter((x) => x.pinned); pushClips(); });

ipcMain.handle('displays:list', () => {
  const prim = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), name: `Bildschirm ${i + 1}${d.id === prim ? ' (Haupt)' : ''}`, size: `${Math.round(d.size.width * d.scaleFactor)} × ${Math.round(d.size.height * d.scaleFactor)}` }));
});

/* ---------------- Netzwerk ---------------- */

let net = null, netAn = 0;
const VIRTUAL = /virtual|vpn|vethernet|hyper-v|vmware|virtualbox|tap|tun|loopback|bluetooth|wsl|docker/i;
function pollNet() {
  if (process.platform !== 'win32') return; netAn = Date.now();
  exec('chcp 65001 >nul & netsh wlan show interfaces', { windowsHide: true, encoding: 'utf8', timeout: 8000 }, (err, out) => {
    const txt = out || '';
    const ssid = (txt.match(/^\s*SSID\s*:\s*(.+)$/m) || [])[1];
    const sig = (txt.match(/^\s*Signal\s*:\s*(\d+)\s*%/m) || [])[1];
    const lan = Object.entries(os.networkInterfaces()).some(([name, list]) => !VIRTUAL.test(name) &&
      (list || []).some((i) => !i.internal && i.family === 'IPv4' && !i.address.startsWith('169.254')));
    if (ssid) net = { online: true, type: 'wifi', ssid: ssid.trim(), signal: +sig || 0 };
    else if (lan) net = { online: true, type: 'lan' };
    else net = { online: false };
    broadcast('net', net);
  });
}

/* ---------------- Dashboard ---------------- */

let hideDashT = null, ruheT = null;
// Browser zu heißt auch wirklich zu: Nach 20 Sekunden wird alles entladen und der Speicher ist frei.
// Nur wenn noch Ton, ein Download oder ein Timer läuft, wartet DashOS damit. Die Tabs sind gemerkt.
function ruhe() {
  if (!alive(dashWin) || dashWin.isVisible() || !settings.extras) return;
  if (browser && browser.beschaeftigt()) { ruheT = setTimeout(ruhe, 30000); return; }
  try { browser.saveSession(); } catch (e) { /* egal */ }
  dashWin.destroy();
}
function createDashboard(show) {
  browser = createBrowser({
    src: path.join(__dirname, 'src'),
    preload: path.join(__dirname, 'preload.js'),
    dataDir: DATA(),
    icon: ICON,
    log,
    settings: () => settings,
    saveSettings: (patch) => { settings = cleanSettings({ ...settings, ...patch }); saveSettings(); },
    onDashLoad: () => {},
    openSettings: () => openDashboard('settings'),
    weather: () => (weather ? { temp: weather.temp, text: weather.text } : null),
    weatherPlace: () => (weather && isFinite(weather.lat) && isFinite(weather.lon) ? { name: weather.place, lat: weather.lat, lon: weather.lon } : null)
  });
  dashWin = browser.win;
  guard(dashWin, 'Browser-Leiste');
  ['show', 'resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'].forEach((ev) => dashWin.on(ev, roundDash));
  dashWin.once('ready-to-show', () => { if (show) openDashboard(); });
  dashWin.on('close', (e) => {
    if (quitting) return;
    // Nur Browser: Fenster zu heißt beendet. Mit Extras läuft DashOS im Hintergrund weiter.
    if (!settings.extras) { quitting = true; app.quit(); return; }
    e.preventDefault();
    const wc = dashWC();
    if (wc) wc.send('dash:closing');
    browser.saveSession();
    clearTimeout(hideDashT);
    hideDashT = setTimeout(() => { if (alive(dashWin)) { dashWin.hide(); clearTimeout(ruheT); ruheT = setTimeout(ruhe, 20000); } }, 200);
  });
  dashWin.on('closed', () => { dashWin = null; browser = null; });
}

// Browser öffnen; mit page (z. B. 'settings') direkt den DashOS-Tab auf dieser Seite
let introDone = false;
const INTRO = 1; // hochzählen, wenn alle die lange Fassung nochmal sehen sollen
function openDashboard(page) {
  clearTimeout(hideDashT); clearTimeout(ruheT); // Schließen gerade erst geklickt? Dann bleibt es offen
  if (!alive(dashWin)) { quitting = false; createDashboard(false); }
  if (dashWin.isMinimized()) dashWin.restore();
  const wasVisible = dashWin.isVisible();
  dashWin.show();
  dashWin.focus();
  sparen(); if (Date.now() - netAn > 10000) pollNet();
  const surfen = page === 'browser' && settings.onboarded; // vom Dock direkt zu den Tabs
  if (surfen) { if (!wasVisible || browser.isDashActive()) browser.showBrowser(); page = null; }
  else if (page || (!wasVisible && settings.extras) || !settings.onboarded) browser.showDash();
  if (!introDone) {
    introDone = true;
    const neu = settings.introSeen !== INTRO; // einmal die lange Fassung, danach nur noch kurz
    if (neu) { settings.introSeen = INTRO; saveSettings(); }
    // Nach einem größeren Update läuft einmal die Führung dazu; wer ganz neu ist, bekommt das normale Intro
    const FILM = '1.2', neues = settings.onboarded && settings.filmSeen !== FILM; if (settings.filmSeen !== FILM) { settings.filmSeen = FILM; saveSettings(); }
    if (neues) browser.filmUpdate(true);
    else if (settings.intro !== false && !process.argv.includes('--live-show')) browser.playIntro(neu);
  }
  const wc = dashWC();
  if (wc) wc.send('dash:opened', page || null);
}

const events = []; // Entwicklermodus: was gerade an die Fenster geschickt wird
let musikAlt = '';
function broadcast(channel, data) {
  // Läuft keine Musik, ist jede Meldung gleich: dann nichts verschicken
  if (channel === 'music:state') { const k = data && data.playing ? '' : JSON.stringify([data && data.ready, data && data.title, data && data.artist, data && data.volume, data && data.time, ((data && data.art) || '').length]); if (k && k === musikAlt) return; musikAlt = k; }
  if (settings.dev) {
    events.push({ t: Date.now(), ch: channel, size: (() => { try { return JSON.stringify(data).length; } catch (e) { return 0; } })() });
    if (events.length > 200) events.splice(0, events.length - 200);
  }
  for (const w of [dockWin, taskWin, lyricsWin, barWin, startWin]) {
    if (alive(w)) w.webContents.send(channel, data);
  }
  const wc = dashWC();
  if (wc && !wc.isDestroyed()) wc.send(channel, data);
}

/* ---------------- Musik + Lyrics ---------------- */

let lastMusic = { ready: false };
let lastTrackKey = '';
let lyrics = { key: '', lines: [], plain: '' };

function cleanTrack(m) {
  let title = (m.title || '').trim();
  let artist = (m.artist || '').trim();
  if ((!artist || /youtube|- topic$/i.test(artist)) && title.includes(' - ')) {
    const [a, ...rest] = title.split(' - ');
    artist = a.trim();
    title = rest.join(' - ').trim();
  }
  artist = artist.replace(/\s*-\s*topic$/i, '');
  title = title.replace(/\s*[\(\[](official|offizielles|lyric|audio|video|music video|hd|4k|visualizer)[^\)\]]*[\)\]]/gi, '').trim();
  return { title, artist };
}

const covers = new Map(); // Song -> Cover-Bild aus dem Internet

// Neuer Song wird erst übernommen, wenn er ~1 Sekunde stabil ist (kein Flackern beim Wechsel)
let candKey = null;
let candSince = 0;
let stableState = null;

function withCover(state, key) { return key && covers.get(key) ? { ...state, art: covers.get(key) } : state; }

let simulateUntil = 0;
async function onMusic(state) {
  lastMediaAt = Date.now();
  if (Date.now() < simulateUntil) return; // Entwicklermodus spielt gerade einen Test-Song
  if (typeof state.fs === 'boolean') setFullscreen(state.fs);
  const key = state.ready && state.title ? `${state.title}|${state.artist}` : '';
  if (key === lastTrackKey) {
    candKey = null; // kurzer Aussetzer vorbei
  } else {
    if (key !== candKey) { candKey = key; candSince = Date.now(); }
    const wait = key ? 1100 : 2500;
    if (lastTrackKey && Date.now() - candSince < wait) {
      // solange noch der alte Song angezeigt wird, nur Lautstärke aktualisieren
      if (stableState) broadcast('music:state', { ...stableState, volume: state.volume });
      return;
    }
  }
  state = withCover(state, key);
  lastMusic = state;
  stableState = state;
  broadcast('music:state', state);

  if (!key) {
    if (lastTrackKey) {
      lastTrackKey = '';
      lyrics = { key: '', lines: [], plain: '', level: '', source: '', loading: false };
      broadcast('lyrics', lyrics);
    }
    return;
  }
  if (key === lastTrackKey) return;
  lastTrackKey = key;
  candKey = null;

  // Cover suchen (kurz warten, damit die Song-Info gleich mit Bild kommt)
  const t0 = cleanTrack(state);
  if (!covers.has(key)) {
    covers.set(key, '');
    const found = getCover(t0.artist, t0.title).catch((e) => { log('Cover:', e.message); return ''; });
    const cover = await Promise.race([found, new Promise((r) => setTimeout(() => r(null), 1500))]);
    const apply = (c) => {
      if (!c) { covers.delete(key); return; } // später nochmal versuchen
      covers.set(key, c);
      if (lastTrackKey === key) { lastMusic = { ...lastMusic, art: c }; stableState = lastMusic; broadcast('music:state', lastMusic); }
    };
    if (cover === null) found.then(apply); else apply(cover);
  }
  if (lastTrackKey !== key) return;
  broadcast('music:track', lastMusic);
  lyrics = { key, lines: [], plain: '', level: '', source: '', loading: true };
  broadcast('lyrics', lyrics);
  const res = await getLyrics(t0.artist, t0.title, state.duration).catch(() => null);
  if (lastTrackKey !== key) return;
  lyrics = { key, lines: res ? res.lines : [], plain: res ? res.plain : '', level: res ? res.level : '', source: res ? res.source : '', loading: false };
  if (res && res.cover && !covers.get(key)) {
    covers.set(key, res.cover);
    lastMusic = { ...lastMusic, art: res.cover }; stableState = lastMusic;
    broadcast('music:state', lastMusic);
  }
  broadcast('lyrics', lyrics);
}

/* ---------------- Wetter ---------------- */

let weather = null;
let weatherRetry = null;
async function refreshWeather() {
  clearTimeout(weatherRetry);
  const w = await getWeather(settings.city).catch((e) => { log('Wetter:', e.message); return null; });
  if (w) { weather = w; broadcast('weather', weather); return; }
  if (!weather) broadcast('weather', null); // nur melden, wenn es noch nie Wetter gab
  weatherRetry = setTimeout(refreshWeather, 30000);
}

/* ---------------- Sprachbefehle ---------------- */

function onVoice(ev) {
  if (ev.error) log('Sprache:', ev.error, ev.detail || '');
  if (ev.error || ev.ready) { broadcast('voice:status', ev); return; }
  if (ev.wake || ev.listening) { broadcast('voice:heard', { text: 'Ich höre …', sub: 'Sag einen Befehl' }); return; }
  if (ev.unknown) { broadcast('voice:heard', { text: 'Nicht verstanden', sub: `„${ev.unknown}“` }); return; }
  if (!ev.cmd) return;
  let say = '';
  switch (ev.cmd) {
    case 'open':
      if (ev.target === 'explorer') { shell.openPath(os.homedir()); say = 'Explorer'; }
      else if (ev.target === 'dashboard') { openDashboard(); say = 'Dashboard'; }
      else if (ev.path) { shell.openPath(ev.path); say = ev.name; }
      say = say ? `Öffne ${say}` : '';
      break;
    case 'next': media && media.send('next'); say = 'Nächstes Lied'; break;
    case 'prev': media && media.send('prev'); say = 'Vorheriges Lied'; break;
    case 'play': media && media.send('play'); say = 'Play'; break;
    case 'pause': media && media.send('pause'); say = 'Pause'; break;
    case 'toggle': media && media.send('toggle'); say = lastMusic.playing ? 'Pause' : 'Play'; break;
    case 'volup': media && media.send('volstep', 0.1); say = 'Lauter'; break;
    case 'voldown': media && media.send('volstep', -0.1); say = 'Leiser'; break;
  }
  if (say) broadcast('voice:heard', { text: say });
}

function setVoice(on) {
  if (PAUSED.voice) on = false;
  if (on && !voice && settings.extras) voice = startVoice(DATA(), onVoice);
  if (!on && voice) { voice.stop(); voice = null; broadcast('voice:status', { off: true }); }
}

/* ---------------- Updates ---------------- */

function setUpdate(status, extra) {
  // Ein fertig geladenes Update bleibt "bereit", egal was danach passiert
  if (updateState.status === 'ready' && status !== 'ready') return;
  updateState = { ...updateState, status, ...(extra || {}) };
  broadcast('update:state', updateState);
  if (browser) browser.update(updateState);
}

/* Welche Versionen es gibt, steht in der Liste der Tags bei GitHub. Die ist klein und darf oft gelesen werden,
   deshalb schaut DashOS alle 20 Sekunden nach. Vorabversionen sieht nur, wer sie im Entwicklermodus einschaltet. */
const REPO_WEB = 'https://github.com/Odin-App-Development/DashOS';
const AB_VERSION = '1.1.0-beta.2'; // ältere kennen die Auswahl nicht und würden sofort wieder aktualisieren
let zuletzt = 0, gewaehlt = false, laut = false, sucht = false, pause = 0, fehl = 0;
const vorabAn = () => !!(settings.dev && settings.vorab);
const festAn = () => !!(settings.dev && settings.fest && settings.fest === app.getVersion());
async function versionen() {
  const r = await enet.fetch(REPO_WEB + '.git/info/refs?service=git-upload-pack', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('GitHub antwortet mit ' + r.status);
  const V = autoUpdater.currentVersion.constructor;
  return [...new Set([...(await r.text()).matchAll(/refs\/tags\/v(\d+\.\d+\.\d+(?:-[0-9a-z.]+)?)(?=\^|\s)/gi)].map((m) => m[1]))].map((v) => new V(v)).sort((a, b) => b.compare(a));
}
function ladeVersion(v, runter) {
  autoUpdater.allowDowngrade = !!runter;
  autoUpdater.setFeedURL({ provider: 'generic', url: `${REPO_WEB}/releases/download/v${v}`, channel: 'latest' });
  return autoUpdater.checkForUpdates();
}

async function checkUpdates(klick) {
  if (liveApp.zip()) { if (liveApp.jetzt) liveApp.jetzt(); return; }
  if (!autoUpdater || !app.isPackaged || sucht || updateState.status === 'ready' || updateState.status === 'downloading') return;
  if (festAn()) { setUpdate('fest'); return; }
  if (klick !== true && Date.now() < pause) return;
  if (klick !== true && !sieht(dashWin) && Date.now() - zuletzt < 300000) return; // Browser zu: alle fünf Minuten reicht
  zuletzt = Date.now();
  sucht = true; laut = klick === true; if (laut) setUpdate('checking');
  try {
    const l = (await versionen()).filter((v) => vorabAn() || !v.prerelease.length), n = l[0];
    if (n && n.compare(autoUpdater.currentVersion) > 0) await ladeVersion(n.version); else setUpdate('latest');
  } catch (e) { log('Update-Prüfung:', e && e.message); if (updateState.status !== 'ready') setUpdate(laut ? 'error' : 'latest'); }
  sucht = false;
}

function setupUpdates() {
  if (liveApp.zip()) { setUpdate('latest'); return; } // ohne Installation: live-app.js holt neue Versionen
  if (!autoUpdater || !app.isPackaged) { setUpdate('dev'); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => setUpdate('downloading', { version: i.version, percent: 0, alt: !gewaehlt }));
  autoUpdater.on('download-progress', (p) => setUpdate('downloading', { percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-not-available', () => { gewaehlt = false; setUpdate('latest'); });
  autoUpdater.on('update-downloaded', (i) => {
    fehl = 0; settings.fest = gewaehlt ? i.version : ''; saveSettings();
    setUpdate('ready', { version: i.version, percent: 100, alt: !gewaehlt });
    if (gewaehlt) showUpdateScreen(); else scheduleAutoInstall();
  });
  // Klappt etwas nicht, wird die Pause bis zum nächsten Versuch immer länger, damit nichts endlos neu lädt
  autoUpdater.on('error', (e) => { log('Update-Fehler:', e && e.message); quitting = false; pause = Date.now() + Math.min(600, 20 * 2 ** ++fehl) * 1000; setUpdate(laut || gewaehlt ? 'error' : 'latest'); gewaehlt = false; });
  setTimeout(checkUpdates, 4000);
  setInterval(checkUpdates, 20 * 1000); // alle 20 Sekunden nachsehen
}
// Eine bestimmte Version laden, auch eine ältere. DashOS bleibt dann dort, bis „Neueste“ gewählt wird
async function versionWaehlen(v) {
  if (!autoUpdater || !app.isPackaged || liveApp.zip() || sucht || updateState.status === 'downloading') return false;
  const da = (await versionen()).some((x) => x.version === v); if (!da || v === app.getVersion()) return false;
  gewaehlt = true; laut = true; clearTimeout(autoT); updateState = { status: 'idle' };
  ladeVersion(v, true).catch((e) => log('Version laden:', e && e.message)); return true;
}

/* Update installiert sich von selbst – aber nie mitten im Spiel/Video
   und nicht, während jemand gerade tippt oder klickt. */
let autoT = null;
let updWin = null;
function scheduleAutoInstall() {
  clearTimeout(autoT);
  if (updateState.status !== 'ready' || quitting) return;
  let idle = 999;
  try { idle = powerMonitor.getSystemIdleTime(); } catch (e) { /* egal */ }
  const fresh = process.uptime() < 90;           // gerade erst gestartet: sofort
  if (!fullscreen && (fresh || idle >= 20)) { showUpdateScreen(); return; }
  autoT = setTimeout(scheduleAutoInstall, 5000);
}
function showUpdateScreen(demo) {
  if (alive(updWin)) return;
  log('Update wird automatisch installiert:', updateState.version);
  const area = screen.getPrimaryDisplay().bounds;
  updWin = new BrowserWindow({
    x: area.x, y: area.y, width: area.width, height: area.height,
    frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    hasShadow: false, alwaysOnTop: true, focusable: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  updWin.setAlwaysOnTop(true, 'screen-saver');
  updWin.setIgnoreMouseEvents(true);
  updWin.loadFile(path.join(__dirname, 'src', 'update.html'), { query: { v: demo ? app.getVersion() : (updateState.version || ''), ...(demo ? { demo: '1' } : {}) } });
  updWin.once('ready-to-show', () => { if (alive(updWin)) updWin.showInactive(); });
  updWin.on('closed', () => { updWin = null; });
  // Sicherheitsnetz: installiert auch, wenn die Animation hängt (im Test nur schließen)
  setTimeout(() => { if (demo) { if (alive(updWin)) updWin.destroy(); } else installUpdate(); }, 9000);
}
ipcMain.on('update:go', () => installUpdate());
ipcMain.on('update:demoDone', () => { if (alive(updWin)) setTimeout(() => alive(updWin) && updWin.destroy(), 500); });

function neuStarten() {
  const offen = alive(dashWin) && dashWin.isVisible();
  app.relaunch({ args: offen ? ['--live-show'] : ['--hidden'] });
  quitting = true; app.quit();
}
// Ohne Installer gibt es kein Symbol: beim ersten Start eins auf den Desktop legen
function zipSymbol() {
  if (process.platform !== 'win32' || !liveApp.zip() || settings.zipSymbol === process.execPath) return;
  try { shell.writeShortcutLink(path.join(app.getPath('desktop'), 'DashOS.lnk'), { target: process.execPath, cwd: path.dirname(process.execPath), description: 'DashOS' }); settings.zipSymbol = process.execPath; saveSettings(); } catch (e) { log('Desktop-Symbol:', e); }
}

function installUpdate() {
  if (updateState.status !== 'ready' || quitting) return;
  log('Installiere Update', updateState.version);
  if (liveApp.zip()) { neuStarten(); return; }
  if (!autoUpdater) return;
  quitting = true;
  try { autoUpdater.quitAndInstall(true, true); } catch (e) { log('Update-Installation:', e); quitting = false; }
}

/* ---------------- Autostart ---------------- */

function autostartOn() { return app.getLoginItemSettings(AUTOSTART).openAtLogin; }
function setAutostart(on) { app.setLoginItemSettings({ openAtLogin: !!on, ...AUTOSTART }); }

/* ---------------- Notizen & To-dos ---------------- */

const NOTES_FILE = () => path.join(DATA(), 'notes.json');
function readNotes() {
  for (const f of [NOTES_FILE(), NOTES_FILE() + '.bak']) {
    try { const n = readJson(f); if (Array.isArray(n)) return n; } catch (e) { /* nächste */ }
  }
  return [];
}
ipcMain.handle('notes:get', () => readNotes());
ipcMain.on('notes:save', (_e, list) => saveNotes(list));
// die paar wichtigsten für den neuen Tab: offene Aufgaben zuerst
function saveNotes(list, melden) {
  if (!Array.isArray(list)) return;
  const clean = list.slice(0, 2000).map((n) => ({
    id: String(n.id || crypto.randomUUID()), kind: n.kind === 'todo' ? 'todo' : 'note',
    text: String(n.text || '').slice(0, 20000), done: !!n.done, pinned: !!n.pinned, time: +n.time || Date.now()
  }));
  try { writeAtomic(NOTES_FILE(), JSON.stringify(clean)); } catch (e) { log('Notizen speichern:', e); }
  if (melden) { const wc = dashWC(); if (wc) wc.send('notes:changed'); } // Dashboard zeigt es gleich mit
}

ipcMain.on('dash:tool', (e, kind) => { if (browser && dashWC() === e.sender && ['speed', 'build', 'weather', 'news', 'dienste', 'zeit', 'neu', 'alle', 'bib', 'klang', 'skizze', 'tag', 'lesen', 'funde'].includes(kind)) browser.openTool(kind); });

/* ---------------- Entwicklermodus ---------------- */

const tries = { n: 0, until: 0 };
ipcMain.handle('dev:unlock', (_e, pw) => {
  if (Date.now() < tries.until) return { ok: false, wait: true };
  const ok = typeof pw === 'string' && crypto.createHash('sha256').update('dashos-dev:' + pw).digest('hex') === DEV_HASH;
  if (!ok) { if (++tries.n >= 5) { tries.n = 0; tries.until = Date.now() + 30000; } return { ok: false }; }
  tries.n = 0;
  settings.dev = true;
  saveSettings();
  applyStartShortcut();
  log('Entwicklermodus entsperrt');
  return { ok: true };
});
ipcMain.handle('dev:lock', () => {
  settings.dev = false;
  settings.vorab = false; settings.fest = '';
  saveSettings();
  applyStartShortcut();
  return publicSettings();
});
const isDev = () => !!settings.dev;
ipcMain.handle('dev:vorab', (e, an) => {
  if (!devOk(e)) return null;
  if (typeof an === 'boolean') { settings.vorab = an; saveSettings(); log('Vorabversionen', an ? 'an' : 'aus'); if (an) checkUpdates(true); }
  return { an: vorabAn(), geht: !liveApp.zip(), version: app.getVersion() };
});
ipcMain.handle('dev:versionen', async (e) => {
  if (!devOk(e) || !autoUpdater || liveApp.zip()) return null;
  try { const l = (await versionen()).filter((v) => v.compare(AB_VERSION) >= 0).map((v) => v.version); return { l, ist: app.getVersion(), fest: festAn() }; } catch (x) { return null; }
});
ipcMain.handle('dev:version', async (e, v) => {
  if (!devOk(e)) return false;
  if (v === 'neueste') { settings.fest = ''; saveSettings(); checkUpdates(true); return true; }
  try { return await versionWaehlen(String(v)); } catch (x) { log('Version laden:', x && x.message); return false; }
});
const startAllowed = () => !!settings.extras && ((isDev() && settings.devStart) || settings.taskbarMode === 'own');
function winByName(name) {
  if (name === 'dashboard') return dashWC() ? { webContents: dashWC(), isDestroyed: () => dashWC().isDestroyed() } : null;
  return { browser: dashWin, dock: dockWin, taskbar: taskWin, lyrics: lyricsWin, start: startWin, audio: audioWin, bar: barWin }[name];
}
ipcMain.on('dev:devtools', (_e, name) => {
  if (!isDev()) return;
  const w = winByName(name);
  if (alive(w)) w.webContents.openDevTools({ mode: 'detach' });
});
ipcMain.on('dev:reload', () => {
  if (!isDev()) return;
  for (const w of [dockWin, taskWin, lyricsWin, startWin, barWin, ...wallWins]) if (alive(w)) w.reload();
  if (alive(dashWin)) setTimeout(() => { if (dashWC()) dashWC().reload(); if (alive(dashWin)) dashWin.webContents.reload(); }, 300);
});
ipcMain.on('dev:folder', () => { if (isDev()) shell.openPath(DATA()); });
ipcMain.on('dev:restartHelpers', () => {
  if (!isDev()) return;
  log('Hilfsprogramme werden neu gestartet');
  if (media && media.restart) media.restart();
  if (desk && desk.restart) desk.restart();
  if (voice) { setVoice(false); setVoice(!!settings.voice); }
});
ipcMain.handle('dev:status', () => {
  if (!isDev()) return null;
  const st = (h) => (h && h.status) || { running: !!h };
  const metrics = app.getAppMetrics();
  return {
    versions: { app: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
    platform: `${os.type()} ${os.release()}`,
    uptime: Math.round(process.uptime()),
    memoryMB: Math.round(metrics.reduce((a, m) => a + (m.memory ? m.memory.workingSetSize : 0), 0) / 1024),
    helpers: { media: st(media), desk: st(desk), voice: voice ? st(voice) : { running: false } },
    windows: [['Dashboard', dashWin], ['Dock', dockWin], ['Taskleiste', taskWin], ['Lyrics', lyricsWin], ['Startmenü', startWin], ['Eigene Taskleiste', barWin], ['Audio', audioWin]]
      .concat(wallWins.map((w, i) => [`Hintergrund ${i + 1}`, w]))
      .filter(([, w]) => alive(w)).map(([name, w]) => ({ name, visible: w.isVisible() })),
    fullscreen, update: updateState.status
  };
});

/* ---------------- Entwicklermodus: Werkzeuge ---------------- */

// Nur der DashOS-Tab darf diese Werkzeuge benutzen – und nur im Entwicklermodus
const devOk = (e) => isDev() && dashWC() && e.sender === dashWC();
const maskKey = (o) => ({ ...o, claudeKey: o.claudeKey ? '•gespeichert' : '' });

ipcMain.handle('dev:log', (e, lines) => {
  if (!devOk(e)) return '';
  try {
    const txt = fs.readFileSync(LOG(), 'utf8').split('\n');
    return txt.slice(-Math.max(20, Math.min(2000, +lines || 400))).join('\n');
  } catch (x) { return ''; }
});
ipcMain.handle('dev:logClear', (e) => {
  if (!devOk(e)) return false;
  try { fs.writeFileSync(LOG(), ''); log('Protokoll geleert (Entwicklermodus)'); return true; } catch (x) { return false; }
});

ipcMain.handle('dev:settingsRaw', (e) => (devOk(e) ? JSON.stringify(maskKey(settings), null, 2) : ''));
ipcMain.handle('dev:settingsSave', (e, text) => {
  if (!devOk(e)) return { ok: false, msg: 'Nicht erlaubt' };
  let obj;
  try { obj = JSON.parse(String(text)); } catch (x) { return { ok: false, msg: 'Kein gültiges JSON: ' + x.message }; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, msg: 'Muss ein Objekt { … } sein' };
  delete obj.dev; delete obj.lastVersion; delete obj.autostartInit;
  if (obj.claudeKey === '•gespeichert' || obj.claudeKey === undefined) delete obj.claudeKey;
  settings = cleanSettings({ ...settings, ...obj });
  saveSettings();
  return { ok: true, msg: 'Gespeichert – manche Änderungen wirken erst nach Neustart' };
});

// Arbeitsspeicher und CPU pro Prozess, mit Namen der Fenster
ipcMain.handle('dev:metrics', (e) => {
  if (!devOk(e)) return null;
  const names = new Map();
  const add = (wc, n) => { try { if (wc && !wc.isDestroyed()) names.set(wc.getOSProcessId(), n); } catch (x) { /* egal */ } };
  add(dockWin && dockWin.webContents, 'Dock'); add(taskWin && taskWin.webContents, 'Taskleiste'); add(lyricsWin && lyricsWin.webContents, 'Lyrics');
  add(barWin && barWin.webContents, 'Eigene Taskleiste'); add(startWin && startWin.webContents, 'Startmenü'); add(audioWin && audioWin.webContents, 'Audio');
  add(dashWin && dashWin.webContents, 'Browser-Leiste'); add(dashWC(), 'DashOS-Tab');
  wallWins.forEach((w, i) => add(w.webContents, `Hintergrund ${i + 1}`));
  try {
    require('electron').webContents.getAllWebContents().forEach((wc) => {
      const pid = wc.getOSProcessId();
      if (names.has(pid)) return;
      const raw = wc.getURL();
      const own = { 'intro.html': 'Intro', 'search.html': 'Suche', 'browser-pop.html': 'Browser-Popups', 'newtab.html': 'Neuer Tab', 'error.html': 'Fehlerseite', 'update.html': 'Update-Bildschirm', 'splash.html': 'Start-Tropfen' };
      const k = Object.keys(own).find((f) => raw.includes(f));
      let u = raw; try { u = new URL(raw).hostname || raw; } catch (x) { /* egal */ }
      names.set(pid, k ? own[k] : 'Tab: ' + (u || '?'));
    });
  } catch (x) { /* egal */ }
  const list = app.getAppMetrics().map((m) => ({
    pid: m.pid, type: m.type, name: names.get(m.pid) || ({ Browser: 'Hauptprogramm', GPU: 'Grafik', Utility: 'Hilfsdienst' }[m.type] || m.type),
    cpu: Math.round((m.cpu ? m.cpu.percentCPUUsage : 0) * 10) / 10,
    memMB: Math.round((m.memory ? m.memory.workingSetSize : 0) / 1024)
  })).sort((a, b) => b.memMB - a.memMB);
  return { list, totalMB: list.reduce((a, x) => a + x.memMB, 0), totalCPU: Math.round(list.reduce((a, x) => a + x.cpu, 0) * 10) / 10, sysCPU: sys.cpu, sysRAM: sys.ram };
});

ipcMain.handle('dev:browser', (e) => (devOk(e) && browser ? browser.stats() : null));
ipcMain.on('dev:browserAction', async (e, what) => {
  if (!devOk(e) || !browser) return;
  if (what === 'sleepall') browser.sleepAll && browser.sleepAll();
  if (what === 'clearCache') { try { await session.fromPartition('persist:web').clearCache(); } catch (x) { /* egal */ } }
  if (what === 'reloadAdblock') { try { fs.unlinkSync(path.join(DATA(), 'adblock.bin')); } catch (x) { /* egal */ } log('Werbeblocker-Listen werden beim nächsten Start neu geladen'); }
});

ipcMain.handle('dev:events', (e) => (devOk(e) ? events.slice(-120) : []));

// Abspielen: Start-Tropfen und Update-Bildschirm (ohne etwas zu installieren)
ipcMain.on('dev:play', (e, what) => {
  if (!devOk(e)) return;
  if (what === 'splash') {
    const area = dockDisplay().workArea;
    const w = new BrowserWindow({
      x: area.x, y: area.y, width: area.width, height: area.height, frame: false, transparent: true, resizable: false, movable: false,
      skipTaskbar: true, hasShadow: false, alwaysOnTop: true, focusable: false, show: false, webPreferences: { preload: path.join(__dirname, 'preload.js') }
    });
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setIgnoreMouseEvents(true);
    w.loadFile(path.join(__dirname, 'src', 'splash.html'), { query: { text: 'DashOS', tx: String(area.width), ty: String(Math.round(area.height / 2)) } });
    w.once('ready-to-show', () => w.showInactive());
    const done = (ev) => { if (ev.sender === w.webContents) { ipcMain.removeListener('splash:done', done); setTimeout(() => !w.isDestroyed() && w.destroy(), 320); } };
    ipcMain.on('splash:done', done);
    setTimeout(() => { ipcMain.removeListener('splash:done', done); if (!w.isDestroyed()) w.destroy(); }, 7000);
  }
  if (what === 'update') showUpdateScreen(true);
  // „Introducing DashOS“-Startanimation: lang (wie beim allerersten Start) oder kurz
  if ((what === 'intro' || what === 'introShort') && browser) browser.playIntro(what === 'intro');
});

// Simulieren: zum Testen von Dock, Taskleiste und Lyrics ohne echte Musik
ipcMain.on('dev:simulate', (e, what) => {
  if (!devOk(e)) return;
  if (what === 'song') {
    simulateUntil = Date.now() + 25000;
    const t0 = Date.now();
    const fake = { ready: true, title: 'Testsong', artist: 'DashOS Entwickler', album: 'Simulation', playing: true, duration: 25, position: 0, volume: lastMusic.volume != null ? lastMusic.volume : 0.5, art: '' };
    broadcast('music:track', fake);
    broadcast('lyrics', { key: 'sim', level: 'line', source: 'Simulation', loading: false, plain: '', lines: [0, 4, 8, 12, 16, 20].map((t, i) => ({ t, text: ['Das ist ein Test', 'Die Lyrics laufen mit', 'Alles ist simuliert', 'Gleich ist es vorbei', 'Noch ein bisschen', 'Fertig!'][i] })) });
    const tick = setInterval(() => {
      const pos = (Date.now() - t0) / 1000;
      if (pos > 25) { clearInterval(tick); simulateUntil = 0; return; }
      broadcast('music:state', { ...fake, position: pos });
    }, 500);
  }
  if (what === 'voice') broadcast('voice:heard', { text: 'Test-Befehl erkannt', sub: 'Entwicklermodus' });
  if (what === 'update') broadcast('update:state', { status: 'ready', version: '9.9.9', percent: 100, fake: true, alt: true });
  if (what === 'update' && browser) browser.update({ status: 'ready', version: '9.9.9', percent: 100, alt: true });
  if (what === 'updateEnd' && browser) browser.update(updateState);
  if (what === 'updateEnd') broadcast('update:state', updateState);
  if (what === 'fullscreen') { setFullscreen(true); setTimeout(() => setFullscreen(false), 5000); }
});

// Absturz-Test: prüft, ob sich ein Fenster selbst wieder fängt
ipcMain.on('dev:crash', (e, name) => {
  if (!devOk(e)) return;
  const w = name === 'dashboard' ? null : winByName(name);
  if (alive(w)) { log('Absturz-Test:', name); w.webContents.forcefullyCrashRenderer(); }
});

// Diagnose-Datei auf den Desktop (ohne Claude-Schlüssel)
ipcMain.handle('dev:diag', (e) => {
  if (!devOk(e)) return null;
  let logTxt = '';
  try { logTxt = fs.readFileSync(LOG(), 'utf8').split('\n').slice(-600).join('\n'); } catch (x) { /* egal */ }
  const m = app.getAppMetrics().map((x) => `${x.type} pid ${x.pid}: ${Math.round((x.memory ? x.memory.workingSetSize : 0) / 1024)} MB, CPU ${(x.cpu ? x.cpu.percentCPUUsage : 0).toFixed(1)} %`).join('\n');
  const txt = [
    `DashOS Diagnose – ${new Date().toLocaleString('de-DE')}`,
    `Version ${app.getVersion()} · Electron ${process.versions.electron} · Chrome ${process.versions.chrome} · ${os.type()} ${os.release()}`,
    `Laufzeit ${Math.round(process.uptime())} s · Vollbild ${fullscreen} · Update ${updateState.status}`,
    '', '== Einstellungen ==', JSON.stringify(maskKey(settings), null, 2),
    '', '== Prozesse ==', m,
    '', '== Browser ==', JSON.stringify(browser ? browser.stats() : null),
    '', '== Protokoll (letzte 600 Zeilen) ==', logTxt
  ].join('\n');
  let dir = app.getPath('desktop');
  if (!fs.existsSync(dir)) dir = app.getPath('downloads');
  if (!fs.existsSync(dir)) dir = DATA();
  const file = path.join(dir, `DashOS-Diagnose-${Date.now()}.txt`);
  try { fs.writeFileSync(file, txt); shell.showItemInFolder(file); return file; } catch (x) { return null; }
});

// Einrichtung beim nächsten Start wieder zeigen
ipcMain.on('dev:resetOnboarding', (e) => { if (devOk(e)) { settings.onboarded = false; saveSettings(); } });


/* ---------------- Eigene Taskleiste (ersetzt die von Windows) ---------------- */

const BAR_H = 48;      // sichtbare Leiste
const BAR_POP = 440;   // Platz nach oben für Popups (durchklickbar)
let barWinsRaw = [];
const icons = new Map(); // exe -> dataURL

// Bei Verknüpfungen (.lnk/.url) das Symbol des echten Programms holen – sonst kommt nur ein leeres Blatt
function iconSources(p) {
  const out = [];
  try {
    if (/\.lnk$/i.test(p) && process.platform === 'win32') {
      const l = shell.readShortcutLink(p);
      if (l.icon && fs.existsSync(l.icon)) out.push(l.icon);
      if (l.target && fs.existsSync(l.target)) out.push(l.target);
    } else if (/\.url$/i.test(p)) {
      const m = fs.readFileSync(p, 'utf8').match(/^IconFile=(.+)$/mi);
      if (m && fs.existsSync(m[1].trim())) out.push(m[1].trim());
    }
  } catch (e) { /* weiter mit der Datei selbst */ }
  out.push(p);
  return out;
}
async function iconFor(p) {
  if (!p) return '';
  if (icons.has(p)) return icons.get(p);
  let url = '';
  for (const src of iconSources(p)) {
    try {
      const img = await app.getFileIcon(src, { size: 'large' });
      if (img && !img.isEmpty()) { url = img.toDataURL(); break; }
    } catch (e) { /* nächste Quelle */ }
  }
  icons.set(p, url);
  return url;
}

function barDisplay() { return screen.getPrimaryDisplay(); }

function placeBar() {
  if (!alive(barWin)) return;
  const b = barDisplay().bounds;
  barWin.setBounds({ x: b.x, y: b.y + b.height - BAR_H - BAR_POP, width: b.width, height: BAR_H + BAR_POP });
  // unten Platz reservieren, damit maximierte Fenster die Leiste nicht verdecken (in echten Pixeln)
  if (desk && process.platform === 'win32') {
    const ph = screen.dipToScreenRect(null, b);
    const hPx = Math.round(BAR_H * barDisplay().scaleFactor);
    desk.send('appbar', hwndOf(barWin), ph.x, ph.y, ph.x + ph.width, ph.y + ph.height, hPx);
  }
}

function createBar() {
  if (alive(barWin)) return;
  barWin = new BrowserWindow({
    width: 800, height: BAR_H + BAR_POP, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, closable: false, skipTaskbar: true, hasShadow: false, show: false,
    alwaysOnTop: true, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  barWin.setAlwaysOnTop(true, 'screen-saver');
  barWin.setIgnoreMouseEvents(true, { forward: true });
  barWin.loadFile(path.join(__dirname, 'src', 'bar.html'));
  guard(barWin, 'Eigene Taskleiste', () => { barWin.setIgnoreMouseEvents(true, { forward: true }); sendBarWins(); });
  barWin.once('ready-to-show', () => { placeBar(); if (splashDone && !fullscreen) barWin.showInactive(); });
  barWin.on('close', (e) => { if (!quitting) e.preventDefault(); });
  barWin.on('closed', () => { barWin = null; });
}

function destroyBar() {
  if (desk) desk.send('appbar', 0, 0, 0, 0, 0, 0);
  if (alive(barWin)) barWin.destroy();
  barWin = null;
}

function setTaskbarMode(mode) {
  if (desk) desk.send('tbmode', mode);
  if (mode === 'own') {
    destroyTaskbar();
    if (splashDone) createBar();
  } else {
    destroyBar();
    if (splashDone && !fullscreen) { createTaskbar(); }
  }
  applyStartShortcut();
}

// Fenster nach Programm gruppieren, angeheftete Programme vorne
async function sendBarWins() {
  if (!alive(barWin)) return;
  const groups = new Map();
  for (const p of settings.barPins) {
    if (p && p.exe) groups.set(p.exe.toLowerCase(), { key: p.exe.toLowerCase(), exe: p.exe, name: p.name || path.basename(p.exe, '.exe'), pinned: true, wins: [] });
  }
  for (const w of barWinsRaw) {
    const key = (w.exe || ('pid:' + w.pid)).toLowerCase();
    if (!groups.has(key)) groups.set(key, { key, exe: w.exe, name: w.exe ? path.basename(w.exe, '.exe') : w.t, pinned: false, wins: [] });
    groups.get(key).wins.push({ h: w.h, t: w.t, act: w.act, min: w.min });
  }
  const list = [...groups.values()];
  for (const g of list) g.icon = await iconFor(g.exe);
  if (alive(barWin)) barWin.webContents.send('bar:apps', list);
}
function onWins(list) { barWinsRaw = Array.isArray(list) ? list : []; sendBarWins(); }

const validHwnd = (h) => typeof h === 'string' && /^\d+$/.test(h) && barWinsRaw.some((w) => w.h === h);
ipcMain.on('bar:interactive', (_e, on) => { if (alive(barWin)) barWin.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('bar:activate', (_e, h) => { if (desk && validHwnd(h)) desk.send('activate', h, 1); });
ipcMain.on('bar:focus', (_e, h) => { if (desk && validHwnd(h)) desk.send('activate', h, 0); });
ipcMain.on('bar:closeWin', (_e, h) => { if (desk && validHwnd(h)) desk.send('closewin', h); });
ipcMain.on('bar:launch', (_e, exe) => {
  if (typeof exe !== 'string') return;
  const known = settings.barPins.some((p) => p.exe === exe) || barWinsRaw.some((w) => w.exe === exe);
  if (known) shell.openPath(exe);
});
ipcMain.on('bar:pin', (_e, exe, name) => {
  if (typeof exe !== 'string' || !exe || settings.barPins.some((p) => p.exe === exe)) return;
  settings.barPins = [...settings.barPins, { exe, name: String(name || '').slice(0, 80) }];
  saveSettings(); sendBarWins();
});
ipcMain.on('bar:unpin', (_e, exe) => { settings.barPins = settings.barPins.filter((p) => p.exe !== exe); saveSettings(); sendBarWins(); });
ipcMain.on('bar:reorder', (_e, order) => {
  if (!Array.isArray(order)) return;
  const by = new Map(settings.barPins.map((p) => [p.exe, p]));
  settings.barPins = order.map((e) => by.get(e)).filter(Boolean).concat(settings.barPins.filter((p) => !order.includes(p.exe)));
  saveSettings(); sendBarWins();
});
ipcMain.on('bar:start', () => {
  if (!alive(startWin) || !startWin.isVisible()) toggleStart();
  else { startWin.hide(); if (alive(barWin)) barWin.webContents.send('bar:start', false); }
});
// Windows-Leiste 10 Sekunden zeigen (für den Infobereich mit Discord, Steam …), danach wieder eigene
let trayT = null;
ipcMain.on('bar:tray', () => {
  if (!desk || !alive(barWin)) return;
  clearTimeout(trayT);
  desk.send('showtray');
  barWin.hide();
  trayT = setTimeout(() => {
    if (settings.taskbarMode !== 'own') return;
    desk.send('hidetray');
    if (alive(barWin) && !fullscreen) { barWin.showInactive(); placeBar(); }
  }, 10000);
});
ipcMain.on('bar:desktop', () => { if (process.platform === 'win32') exec('powershell -NoProfile -Command "(New-Object -ComObject Shell.Application).ToggleDesktop()"', { windowsHide: true }); });

/* ---------------- Startmenü (Entwicklermodus oder eigene Taskleiste) ---------------- */

let startApps = null;
function collectStartApps() {
  if (startApps) return startApps;
  const dirs = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(os.homedir(), 'Desktop'),
    path.join(os.homedir(), 'OneDrive', 'Desktop'),
    path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop')
  ];
  const seen = new Map();
  const skip = /uninstall|deinstall|readme|hilfe|help|setup|website|handbuch|manual|license|lizenz|release notes|changelog/i;
  const skipDir = /^(startup|autostart|administrative tools|windows-verwaltungsprogramme|accessibility|eingabehilfen|system tools|systemprogramme|maintenance|wartung)$/i;
  const walk = (dir, depth) => {
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const d of list) {
      const full = path.join(dir, d.name);
      if (d.isDirectory() && depth < 3) { if (!skipDir.test(d.name)) walk(full, depth + 1); }
      else if (/\.(lnk|url)$/i.test(d.name)) {
        const name = d.name.replace(/\.(lnk|url)$/i, '');
        const key = name.toLowerCase();
        if (skip.test(name) || seen.has(key)) continue;
        seen.set(key, { key, name, path: full });
      }
    }
  };
  dirs.forEach((d) => walk(d, 0));
  startApps = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
  setTimeout(() => { startApps = null; }, 5 * 60 * 1000); // nach 5 Minuten neu einlesen
  return startApps;
}
const knownApp = (p) => (startApps || collectStartApps()).some((a) => a.path === p);

function createStartWin() {
  startWin = new BrowserWindow({
    width: 720, height: 520, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  startWin.setAlwaysOnTop(true, 'pop-up-menu');
  startWin.loadFile(path.join(__dirname, 'src', 'start.html'));
  guard(startWin, 'Startmenü');
  startWin.on('blur', () => { if (alive(startWin)) { startWin.hide(); if (alive(barWin)) barWin.webContents.send('bar:start', false); } });
  startWin.on('closed', () => { startWin = null; });
}
function toggleStart() {
  if (!startAllowed()) return;
  if (!alive(startWin)) createStartWin();
  if (startWin.isVisible()) { startWin.hide(); if (alive(barWin)) barWin.webContents.send('bar:start', false); return; }
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const own = settings.taskbarMode === 'own' && alive(barWin);
  startWin.setBounds({
    x: Math.round(area.x + (area.width - 720) / 2),
    y: own ? Math.round(area.y + area.height - 520 - 10) : Math.round(area.y + (area.height - 520) / 2),
    width: 720, height: 520
  });
  if (alive(barWin)) barWin.webContents.send('bar:start', true);
  const go = () => { startWin.show(); startWin.focus(); startWin.webContents.send('start:show'); };
  if (startWin.webContents.isLoading()) startWin.webContents.once('did-finish-load', go); else go();
}
function applyStartShortcut() {
  const want = startAllowed();
  // Windows-Taste öffnet dann das DashOS-Startmenü
  if (desk) desk.send('winkey', want ? 'on' : 'off');
  const has = globalShortcut.isRegistered('Control+Space');
  if (want && !has) {
    if (!globalShortcut.register('Control+Space', toggleStart)) log('Strg+Leertaste ist schon von einem anderen Programm belegt');
  } else if (!want && has) {
    globalShortcut.unregister('Control+Space');
    if (alive(startWin)) startWin.hide();
  }
}
ipcMain.handle('start:apps', () => (startAllowed() ? collectStartApps() : []));
ipcMain.handle('start:icon', async (_e, p) => {
  if (!startAllowed() || !knownApp(p)) return '';
  return iconFor(p);
});
ipcMain.on('start:open', (_e, p) => {
  if (!startAllowed() || !knownApp(p)) return;
  shell.openPath(p);
  if (alive(startWin)) startWin.hide();
});
ipcMain.on('start:web', (_e, text) => {
  if (!startAllowed() || typeof text !== 'string' || !text.trim()) return;
  // Websuche im eigenen Browser
  openDashboard();
  if (browser) browser.openUrl('https://www.google.com/search?q=' + encodeURIComponent(text.trim().slice(0, 500)));
  if (alive(startWin)) startWin.hide();
});
ipcMain.on('start:hide', () => { if (alive(startWin)) startWin.hide(); if (alive(barWin)) barWin.webContents.send('bar:start', false); });
ipcMain.handle('start:pins', () => {
  if (Array.isArray(settings.startPins)) return settings.startPins;
  // Vorschlag beim ersten Mal: bekannte Programme, die es auf dem PC gibt
  const want = ['google chrome', 'microsoft edge', 'firefox', 'discord', 'spotify', 'steam', 'roblox player', 'roblox studio', 'minecraft launcher', 'visual studio code', 'obs studio', 'claude', 'word', 'excel', 'whatsapp'];
  const apps = collectStartApps();
  return want.map((w) => apps.find((a) => a.key === w)).filter(Boolean).slice(0, 12).map((a) => a.path);
});
ipcMain.on('start:setPins', (_e, list) => {
  if (!Array.isArray(list)) return;
  const apps = collectStartApps();
  settings.startPins = list.filter((p) => typeof p === 'string' && apps.some((a) => a.path === p)).slice(0, 30);
  saveSettings();
});
ipcMain.on('start:action', (_e, name) => {
  if (!startAllowed()) return;
  if (alive(startWin)) startWin.hide();
  if (name === 'dashboard') openDashboard();
  else if (name === 'explorer') shell.openPath(os.homedir());
  else if (name === 'settings') openDashboard('settings');
  else if (name === 'lock' && process.platform === 'win32') exec('rundll32.exe user32.dll,LockWorkStation', { windowsHide: true });
  else if (name === 'quit-dashos') { quitting = true; app.quit(); }
});

/* ---------------- Browser-Einstellungen aus dem Dashboard ---------------- */
const fromDash = (e) => dashWC() && e.sender === dashWC();
// DashOS bei Windows als Browser anmelden (nur für den aktuellen Benutzer), dann die Windows-Auswahl öffnen
function registerAsBrowser() {
  if (process.platform !== 'win32') return;
  const exe = process.execPath;
  const q = (v) => '"' + String(v).replace(/"/g, '\\"') + '"';
  const base = 'HKCU\\Software\\Clients\\StartMenuInternet\\DashOS';
  const cmds = [
    ['HKCU\\Software\\Classes\\DashOSHTML', '', 'DashOS Webseite'],
    ['HKCU\\Software\\Classes\\DashOSHTML\\DefaultIcon', '', `${exe},0`],
    ['HKCU\\Software\\Classes\\DashOSHTML\\shell\\open\\command', '', `"${exe}" "%1"`],
    [base, '', 'DashOS'],
    [base + '\\DefaultIcon', '', `${exe},0`],
    [base + '\\shell\\open\\command', '', `"${exe}"`],
    [base + '\\Capabilities', 'ApplicationName', 'DashOS'],
    [base + '\\Capabilities', 'ApplicationDescription', 'Der cleane, sparsame Browser'],
    [base + '\\Capabilities', 'ApplicationIcon', `${exe},0`],
    [base + '\\Capabilities\\StartMenu', 'StartMenuInternet', 'DashOS'],
    [base + '\\Capabilities\\URLAssociations', 'http', 'DashOSHTML'],
    [base + '\\Capabilities\\URLAssociations', 'https', 'DashOSHTML'],
    [base + '\\Capabilities\\FileAssociations', '.html', 'DashOSHTML'],
    [base + '\\Capabilities\\FileAssociations', '.htm', 'DashOSHTML'],
    ['HKCU\\Software\\RegisteredApplications', 'DashOS', 'Software\\Clients\\StartMenuInternet\\DashOS\\Capabilities']
  ];
  let left = cmds.length;
  for (const [key, name, val] of cmds) {
    const args = name ? `/v ${q(name)}` : '/ve';
    exec(`reg add ${q(key)} ${args} /t REG_SZ /d ${q(val)} /f`, { windowsHide: true }, (err) => {
      if (err) log('Standardbrowser:', err.message);
      if (--left === 0) shell.openExternal('ms-settings:defaultapps?registeredAppUser=DashOS');
    });
  }
}
ipcMain.on('browser:default', (e) => { if (fromDash(e)) registerAsBrowser(); });
ipcMain.on('browser:clear', (e) => { if (fromDash(e) && browser) browser.clearData(); });
ipcMain.handle('ai:test', (e) => (fromDash(e) && browser ? browser.testKey() : { ok: false, msg: '' }));
ipcMain.handle('browser:stats', (e) => (fromDash(e) && browser ? browser.stats() : null));

/* ---------------- IPC ---------------- */

ipcMain.on('dock:interactive', (_e, on) => { if (alive(dockWin)) dockWin.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('splash:done', finishSplash);
ipcMain.on('taskbar:interactive', (_e, on) => { if (alive(taskWin)) taskWin.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('open:settings', (_e, what) => shell.openExternal(what === 'network' ? 'ms-settings:network-status' : 'ms-settings:'));
ipcMain.on('log:open', () => shell.openPath(LOG()));
ipcMain.on('lyricsWin:mode', (_e, mode) => {
  if (!alive(lyricsWin) || !LYRIC_SIZES[mode]) return;
  const b = lyricsWin.getBounds();
  settings.lyricsMode = mode;
  lyricsWin.setBounds(lyricsBounds(mode, { x: b.x + b.width / 2, y: b.y + b.height / 2 }), true);
  saveSettings();
});
ipcMain.on('lyricsWin:close', () => { settings.lyricsWidget = false; saveSettings(); setLyricsWidget(false); });
ipcMain.on('dash:open', (_e, page) => openDashboard(page));
ipcMain.on('win:minimize', () => alive(dashWin) && dashWin.minimize());
ipcMain.on('win:maximize', () => { if (alive(dashWin)) dashWin.isMaximized() ? dashWin.unmaximize() : dashWin.maximize(); });
ipcMain.on('win:close', () => alive(dashWin) && dashWin.close());
ipcMain.on('win:fullscreen', () => {
  if (!alive(dashWin)) return;
  dashWin.setFullScreen(!dashWin.isFullScreen());
  setTimeout(() => { if (dashWC()) dashWC().send('win:fullscreen', alive(dashWin) && dashWin.isFullScreen()); }, 300);
});
ipcMain.on('music:cmd', (_e, cmd, arg) => media && media.send(cmd, arg));
ipcMain.on('music:open', () => { openDashboard(); if (browser) browser.focusOrOpen(YT_URL); });
ipcMain.on('explorer:open', () => shell.openPath(os.homedir()));
ipcMain.on('app:quit', () => { quitting = true; app.quit(); });
ipcMain.on('update:install', () => { if (updateState.status === 'ready') showUpdateScreen(); });
ipcMain.on('update:check', () => checkUpdates(true));
ipcMain.on('b:updateFrag', () => { if (browser) browser.update(updateState); });
ipcMain.on('weather:refresh', refreshWeather);
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  autostart: autostartOn(),
  update: updateState,
  music: lastMusic,
  settings: publicSettings(),
  weather,
  lyrics,
  net,
  sys,
  clips: clipList()
}));
ipcMain.handle('app:autostart', (_e, on) => { setAutostart(on); return autostartOn(); });

const LOCKED_KEYS = ['dev', 'lastVersion', 'autostartInit'];
ipcMain.on('browser:resetPerms', (e) => { if (fromDash(e) && browser) browser.resetPerms(); });
ipcMain.handle('settings:pickDownloads', async (e) => {
  if (!fromDash(e)) return null;
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender) || dashWin, { title: 'Ordner für Downloads', defaultPath: settings.downloadDir || app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  settings = cleanSettings({ ...settings, downloadDir: r.filePaths[0] });
  saveSettings();
  return publicSettings();
});
ipcMain.handle('settings:set', (_e, patch) => {
  if (!patch || typeof patch !== 'object') return publicSettings();
  patch = { ...patch };
  LOCKED_KEYS.forEach((k) => delete patch[k]); // Entwicklermodus nur per Passwort
  if (patch.claudeKey === '•gespeichert') delete patch.claudeKey;
  if ('claudeKey' in patch) patch.claudeKey = String(patch.claudeKey || '').trim().slice(0, 300);
  const cityChanged = 'city' in patch && patch.city !== settings.city;
  settings = cleanSettings({ ...settings, ...patch });
  saveSettings();
  if ('extras' in patch) setExtras(!!settings.extras);
  if ('voice' in patch) setVoice(!!settings.voice);
  if (cityChanged) refreshWeather();
  if ('taskbar' in patch) { if (settings.taskbar) { createTaskbar(); } else destroyTaskbar(); }
  if ('taskbarWidth' in patch) placeTaskbar();
  if ('reactive' in patch) { if (settings.reactive) hoeren(); else setReactive(false); }
  if ('wallpaper' in patch) setWallpaper(settings.wallpaper);
  if ('dockDisplay' in patch) placeDock();
  if ('taskbarStyle' in patch && desk) desk.send('tb', settings.taskbarStyle | 0);
  if ('roundDash' in patch) roundDash();
  if ('clipboard' in patch && !settings.clipboard) { clips = []; pushClips(); }
  if ('tbWidgets' in patch || 'tbOrder' in patch) placeTaskbar();
  if ('lyricsWidget' in patch) setLyricsWidget(!!settings.lyricsWidget);
  if ('lyricsMode' in patch && alive(lyricsWin)) {
    lyricsWin.webContents.send('lyricsWin:setMode', settings.lyricsMode);
    const b = lyricsWin.getBounds();
    lyricsWin.setBounds(lyricsBounds(settings.lyricsMode, { x: b.x + b.width / 2, y: b.y + b.height / 2 }), true);
  }
  if ('devStart' in patch) applyStartShortcut();
  if ('newsDrop' in patch && browser) browser.dropPruefen();
  if ('historyDays' in patch && settings.historyDays && browser) browser.clearHistory(settings.historyDays);
  if ('adblock' in patch && browser) browser.setAdblock(settings.adblock !== false);
  if ('taskbarMode' in patch) setTaskbarMode(settings.taskbarMode);
  if ('barPins' in patch) sendBarWins();
  if (patch.onboarded && !settings.extras && browser) browser.showNewTab();
  return publicSettings();
});

/* ---------------- Tray ---------------- */

function updateTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Dashboard öffnen', click: () => openDashboard() },
    { label: 'YouTube Music öffnen', click: () => { openDashboard(); if (browser) browser.focusOrOpen(YT_URL); } },
    { label: 'Lyrics auf dem Bildschirm', type: 'checkbox', checked: !!settings.lyricsWidget, click: (i) => { settings.lyricsWidget = i.checked; saveSettings(); setLyricsWidget(i.checked); } },
    { type: 'separator' },
    { label: 'DashOS beenden', click: () => { quitting = true; app.quit(); } }
  ]));
}
function createTray() {
  if (tray) return;
  const img = nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('DashOS');
  updateTrayMenu();
  tray.on('double-click', () => openDashboard());
}

/* ---------------- Desktop-Extras (freiwillig) ---------------- */
// Ohne Extras ist DashOS nur ein Browser: kein Dock, keine Taskleiste, kein Helfer, kein Autostart.
function startExtras() {
  createTray();
  // Autostart nur EINMAL von selbst einschalten – danach entscheidet der Nutzer
  if (app.isPackaged && !settings.autostartInit) { setAutostart(true); settings.autostartInit = true; saveSettings(); }
  if (desk) return;
  desk = startDesk(DATA(), (d) => {
    if (d.net) sys = { ...sys, down: Math.max(0, d.net.down || 0), up: Math.max(0, d.net.up || 0) };
    if (d.behind) onBehind(d.behind);
    if (d.wins) onWins(d.wins);
    if (d.winkey) toggleStart();
    if (typeof d.clip === 'number' && d.clip !== clipSeq) { clipSeq = d.clip; readClipboard(); }
    if (d.explorer) { log('Explorer neu gestartet'); placeTaskbar(); placeBar(); if (settings.wallpaper !== 'off') setTimeout(createWallpapers, 1500); }
  });
  if (settings.taskbarStyle) desk.send('tb', settings.taskbarStyle | 0);
  if (PAUSED.wallpaper) desk.send('resetwall'); // falls vorher ein Live-Hintergrund lief: normalen Windows-Hintergrund zeigen
  if (settings.taskbarMode !== 'windows') desk.send('tbmode', settings.taskbarMode);
  createWallpapers();
  setVoice(!!settings.voice);
  netzAlt = null; sparen();
  applyStartShortcut();
}
function stopExtras() {
  setVoice(false);
  setReactive(false);
  setLyricsWidget(false);
  destroyTaskbar();
  destroyBar();
  applyStartShortcut();
  if (desk) {
    const old = desk;
    desk = null;
    old.send('winkey', 'off'); old.send('tbmode', 'windows'); old.send('tb', 0);
    if (wallWins.length) old.send('resetwall');
    if (old.shutdown) old.shutdown(); else old.stop();
  }
  destroyWallpapers();
  if (alive(startWin)) startWin.hide();
  if (alive(dockWin)) dockWin.destroy();
  dockWin = null;
  if (app.isPackaged) setAutostart(false);
  settings.autostartInit = false;
  if (tray) { tray.destroy(); tray = null; }
  clips = []; pushClips();
}
function setExtras(on) {
  if (!on) { stopExtras(); return; }
  splashDone = true;
  createDock();
  startExtras();
  dockWin.webContents.once('did-finish-load', () => { if (!fullscreen) showAll(); });
}

/* ---------------- Live-Modus (nur beim Bauen, siehe live.js) ---------------- */
function reloadUi() {
  const views = browser ? browser.allViews() : [];
  for (const w of [dockWin, taskWin, barWin, startWin, lyricsWin]) if (alive(w)) views.push(w.webContents);
  for (const wc of views) try { wc.reloadIgnoringCache(); } catch (e) { /* egal */ }
  log('Live: Oberfläche neu geladen');
}
function startLive(file) {
  setTimeout(() => openDashboard(), 1200);
  fs.watchFile(file, { interval: 700 }, () => {
    let was = ''; try { was = fs.readFileSync(file, 'utf8').split(' ')[0]; } catch (e) { return; }
    if (was === 'beenden') { quitting = true; app.quit(); }
    if (was !== 'neuladen') return;
    reloadUi();
  });
}

/* ---------------- Start ---------------- */

const RUN_MARK = () => path.join(DATA(), 'laeuft');

if (gotLock) {
  // Sicherheit: keine fremden Seiten in DashOS-Fenstern, keine neuen Fenster
  app.on('web-contents-created', (_e, wc) => {
    // Webseiten im Browser dürfen natürlich navigieren – nur DashOS-eigene Fenster nicht
    const isWeb = () => wc.session === session.fromPartition('persist:web') || wc.session.dashosPrivat === true;
    wc.on('will-navigate', (e, url) => { if (!isWeb() && !(browser && browser.darfWechseln(wc, url))) e.preventDefault(); });
    // Der Link zu Icons8 unter „Über DashOS“ ist erlaubt, sonst öffnen unsere Seiten keine Fenster
    if (!isWeb()) wc.setWindowOpenHandler(({ url }) => { if (/^https:\/\/icons8\.com\/?$/.test(url)) { if (browser && browser.openUrl) browser.openUrl(url); else shell.openExternal(url); } return { action: 'deny' }; });
  });

  app.whenReady().then(async () => {
    // Kopierschutz-Baustein (Widevine) für Netflix & Co. – gibt es nur in der castlabs-Version von Electron
    try {
      const { components } = require('electron');
      // im Hintergrund laden, damit der Start nicht wartet
      if (components && components.whenReady) components.whenReady().then(() => log('Widevine bereit:', JSON.stringify(components.status()))).catch((e) => log('Widevine:', e && e.message));
    } catch (e) { log('Widevine nicht verfügbar:', e.message); }
    Menu.setApplicationMenu(null); // keine versteckten Tastenkürzel wie Strg+W oder Strg+R
    loadSettings();
    if (fs.existsSync(RUN_MARK())) log('Hinweis: DashOS wurde beim letzten Mal nicht sauber beendet');
    try { fs.writeFileSync(RUN_MARK(), String(Date.now())); } catch (e) { /* egal */ }
    log(`DashOS ${app.getVersion()} gestartet`, process.argv.slice(1).join(' '));

    protocol.handle('dashos', (req) => {
      const u = new URL(req.url);
      if (u.hostname === 'model') return enet.fetch(pathToFileURL(modelPath()).toString());
      return new Response('nicht gefunden', { status: 404 });
    });
    // Ton vom PC mithören (Loopback) – nur für das Audio-Fenster
    session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
      if (!alive(audioWin) || req.frame !== audioWin.webContents.mainFrame) { cb({}); return; }
      desktopCapturer.getSources({ types: ['screen'] }).then((src) => cb({ video: src[0], audio: 'loopback' })).catch(() => cb({}));
    });

    const onScreens = () => { placeDock(); placeTaskbar(); placeBar(); };
    screen.on('display-metrics-changed', onScreens);
    screen.on('display-added', onScreens);
    screen.on('display-removed', onScreens);
    pollNet();
    setInterval(pollNet, 60000);

    // Nach einem Update zeigt der Start-Tropfen die neue Version
    let splashText = 'DashOS';
    if (settings.lastVersion && settings.lastVersion !== app.getVersion()) splashText = `Aktualisiert · v${app.getVersion()}`;
    settings.lastVersion = app.getVersion();
    saveSettings();

    if (settings.extras) { createDock(); createSplash(splashText); }
    // Nur Browser oder neue Nutzer: Fenster sofort zeigen
    // Mit Dock startet DashOS leise: Der Browser wird erst geladen, wenn man ihn öffnet
    if (!settings.extras || !settings.onboarded || urlArg(process.argv)) createDashboard(true);
    if (!settings.extras && settings.onboarded && !urlArg(process.argv)) browser.showNewTab();
    if (urlArg(process.argv)) setTimeout(() => browser && browser.openUrl(urlArg(process.argv)), 600);
    setupUpdates();

    media = startMedia(DATA(), onMusic);
    if (settings.extras) startExtras();
    const reWall = () => { if (settings.wallpaper !== 'off') setTimeout(createWallpapers, 800); };
    screen.on('display-added', reWall);
    screen.on('display-removed', reWall);
    screen.on('display-metrics-changed', (_e, _d, changed) => { if (changed.includes('bounds') || changed.includes('scaleFactor')) reWall(); });
    pollSys(true);
    setInterval(() => { sparen(); pollSys(); }, 1000);
    // Außerhalb von Windows gibt es kein Änderungs-Signal: ab und zu nachsehen
    if (process.platform !== 'win32') setInterval(() => { if (settings.extras) readClipboard(); }, 1500);
    refreshWeather();
    setInterval(refreshWeather, 20 * 60 * 1000);
    liveApp.start({
      selten: () => !sieht(dashWin), log, neuladen: reloadUi, neustart: neuStarten,
      bereit: (version) => { setUpdate('ready', { version, percent: 100 }); scheduleAutoInstall(); },
      zuAlt: (version) => { const n = new Notification({ title: `DashOS ${version} ist da`, body: 'Für diese Version brauchst du eine neue ZIP-Datei von der Webseite.' }); n.on('click', () => shell.openExternal('https://odin-app-development.github.io/DashOS/')); n.show(); }
    });
    zipSymbol();
    if (process.argv.includes('--live-show')) setTimeout(() => { openDashboard(); browser.showLastTab(); }, 300);
    if (!app.isPackaged && process.env.DASHOS_LIVE) startLive(process.env.DASHOS_LIVE);
  });

  app.on('before-quit', () => {
    // Hält etwas das Beenden auf (z. B. eine Webseite), bliebe DashOS unsichtbar hängen und ließe sich nicht mehr öffnen
    setTimeout(() => { if (quitting) { log('Beenden hing, wird erzwungen'); app.exit(0); } }, 4000);
    try { if (browser) { browser.saveSession(); if (settings.historyExit) browser.clearHistory(0); } } catch (e) { /* egal */ }
    if (!quitting) log('DashOS wird beendet');
    quitting = true;
    // Helfer räumen selbst auf (Taskleiste, Hintergrund) und beenden sich dann
    if (alive(barWin)) barWin.destroy();
    if (desk) { desk.send('tbmode', 'windows'); desk.send('tb', 0); if (wallWins.length) desk.send('resetwall'); if (desk.shutdown) desk.shutdown(); else desk.stop(); }
    destroyWallpapers();
    if (media) { if (media.shutdown) media.shutdown(); else media.stop(); }
    if (voice) voice.stop();
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    try { fs.unlinkSync(RUN_MARK()); } catch (e) { /* egal */ }
    log('DashOS sauber beendet');
  });
  app.on('window-all-closed', () => { /* DashOS läuft im Hintergrund weiter */ });
  app.on('child-process-gone', (_e, d) => log('Hilfsprozess weg:', d.type, d.reason, d.exitCode));
  app.on('render-process-gone', (_e, _wc, d) => log('Fenster-Prozess weg:', d.reason, d.exitCode));
}
