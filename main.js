// DashOS – Hauptprozess
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, shell, session, desktopCapturer, protocol, net: enet, clipboard, nativeImage: NI } = require('electron');
const { pathToFileURL } = require('url');

// eigenes Protokoll, damit die Spracherkennung ihr Modell laden kann
protocol.registerSchemesAsPrivileged([{ scheme: 'dashos', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const path = require('path');
const fs = require('fs');
const os = require('os');
const { startMedia } = require('./media');
const { startVoice, modelPath } = require('./voice');
const { getWeather, getLyrics, getCover } = require('./services');
const { startDesk } = require('./desk');

/* ---------------- Protokoll + Absturzschutz ---------------- */
const LOG = () => path.join(app.getPath('userData'), 'dashos.log');
function log(...a) {
  try {
    const line = `[${new Date().toLocaleString('de-DE')}] ${a.map((x) => (x && x.stack) || String(x)).join(' ')}\n`;
    fs.appendFileSync(LOG(), line);
  } catch (e) { /* egal */ }
}
process.on('uncaughtException', (e) => log('Fehler:', e));
process.on('unhandledRejection', (e) => log('Fehler (async):', e));

let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* im Dev-Modus egal */ }

const ICON = path.join(__dirname, 'build', 'icon.png');
const YT_URL = 'https://music.youtube.com/';

let dockWin = null;
let dashWin = null;
let splashWin = null;
let taskWin = null;
let lyricsWin = null;
let audioWin = null;
let desk = null;
let wallWins = [];
let fullscreen = false;
let media = null;
let voice = null;
let tray = null;
let quitting = false;
let updateState = { status: 'idle', version: null, percent: 0 };

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => openDashboard());
}

/* ---------------- Einstellungen ---------------- */

const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');
const DEFAULTS = {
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
  voice: true,
  countdown: { label: 'Silvester', date: '' },
  lyrics: false
};
let settings = { ...DEFAULTS };

function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf8')) }; } catch (e) { settings = { ...DEFAULTS }; }
  if (!settings.name) {
    const u = os.userInfo().username || '';
    settings.name = u.charAt(0).toUpperCase() + u.slice(1);
  }
}
function saveSettings() {
  try { fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(settings, null, 2)); } catch (e) { /* egal */ }
  broadcast('settings', settings);
}

/* ---------------- Fenster ---------------- */

const DOCK_W = 380;
const DOCK_H = 480;

function dockDisplay() {
  const all = screen.getAllDisplays();
  return all.find((d) => String(d.id) === String(settings.dockDisplay)) || screen.getPrimaryDisplay();
}

function placeDock() {
  if (!dockWin) return;
  const area = dockDisplay().workArea;
  dockWin.setBounds({
    x: area.x + area.width - DOCK_W,
    y: Math.round(area.y + area.height / 2 - DOCK_H / 2),
    width: DOCK_W,
    height: DOCK_H
  });
}

function createDock() {
  dockWin = new BrowserWindow({
    width: DOCK_W, height: DOCK_H,
    frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, hasShadow: false,
    show: false, alwaysOnTop: true, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  dockWin.setAlwaysOnTop(true, 'screen-saver');
  dockWin.setVisibleOnAllWorkspaces(true);
  dockWin.setIgnoreMouseEvents(true, { forward: true });
  dockWin.loadFile(path.join(__dirname, 'src', 'dock.html'));
  guard(dockWin, 'Dock');
  placeDock();

  screen.on('display-metrics-changed', placeDock);
  screen.on('display-added', placeDock);
  screen.on('display-removed', placeDock);
}

function showDock() {
  if (!dockWin) return;
  placeDock();
  dockWin.showInactive();
  dockWin.webContents.send('dock:appear');
}

// Schwarzer Kreis in der Mitte, der flüssig zum Dock schwebt
function createSplash(text) {
  const area = screen.getPrimaryDisplay().workArea;
  splashWin = new BrowserWindow({
    x: area.x, y: area.y, width: area.width, height: area.height,
    frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    hasShadow: false, alwaysOnTop: true, focusable: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  splashWin.setAlwaysOnTop(true, 'screen-saver');
  splashWin.setIgnoreMouseEvents(true);
  splashWin.loadFile(path.join(__dirname, 'src', 'splash.html'), { query: { text } });
  splashWin.once('ready-to-show', () => splashWin.showInactive());
  // Sicherheitsnetz, falls etwas hängt
  setTimeout(finishSplash, 6000);
}

function finishSplash() {
  if (splashWin && !splashWin.isDestroyed()) splashWin.destroy();
  splashWin = null;
  if (fullscreen) return;
  if (dockWin && !dockWin.isVisible()) showDock();
  createTaskbar();
  if (settings.lyricsWidget) createLyricsWin();
}

// Falls ein Fenster abstürzt: neu laden statt beenden
function guard(win, name) {
  win.webContents.on('render-process-gone', (_e, d) => {
    log(`${name} abgestürzt:`, d.reason);
    if (!win.isDestroyed()) setTimeout(() => win.reload(), 500);
  });
  win.on('unresponsive', () => log(`${name} reagiert nicht`));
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
  const width = Math.max(140, Math.min(820, (settings.taskbarWidth || 250) + extra));
  return { x: b.x + b.width - width, y: b.y + b.height - barH - TASK_POP, width, height: barH + TASK_POP, barH };
}

function placeTaskbar() {
  if (!taskWin || taskWin.isDestroyed()) return;
  const r = taskbarRect();
  if (!r) { taskWin.hide(); return; }
  taskWin.setBounds({ x: r.x, y: r.y, width: r.width, height: r.height });
  taskWin.webContents.send('taskbar:size', r.barH);
}

function createTaskbar() {
  if (taskWin || !settings.taskbar || process.platform !== 'win32') return;
  taskWin = new BrowserWindow({
    width: 250, height: 380, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, hasShadow: false, show: false,
    alwaysOnTop: true, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  taskWin.setAlwaysOnTop(true, 'screen-saver');
  taskWin.setIgnoreMouseEvents(true, { forward: true });
  taskWin.loadFile(path.join(__dirname, 'src', 'taskbar.html'));
  guard(taskWin, 'Leiste');
  taskWin.once('ready-to-show', () => { placeTaskbar(); if (!fullscreen && taskbarRect()) taskWin.showInactive(); });
  taskWin.on('closed', () => { taskWin = null; });
}

function destroyTaskbar() {
  if (taskWin && !taskWin.isDestroyed()) taskWin.destroy();
  taskWin = null;
}

// Windows holt die Taskleiste manchmal nach vorne: wir bleiben drüber
setInterval(() => {
  if (taskWin && !taskWin.isDestroyed() && taskWin.isVisible()) {
    taskWin.setAlwaysOnTop(true, 'screen-saver');
    taskWin.moveTop();
  }
}, 1500);

// Bei Vollbild (Spiele, Videos) Dock und Anzeige ausblenden
function setFullscreen(fs) {
  if (fs === fullscreen) return;
  fullscreen = fs;
  wallWins.forEach((w) => { if (!w.isDestroyed()) w.webContents.send('wall:pause', fs); });
  for (const w of [dockWin, taskWin, lyricsWin]) {
    if (!w || w.isDestroyed()) continue;
    if (fs) w.hide(); else if (!splashWin) w.showInactive();
  }
}

/* ---------------- Lyrics als schwebendes Fenster ---------------- */

const LYRIC_SIZES = { s: [360, 56], m: [440, 150], l: [620, 280], xl: [1100, 148] };

function lyricsBounds(mode, center) {
  const [w, h] = LYRIC_SIZES[mode] || LYRIC_SIZES.s;
  const area = screen.getPrimaryDisplay().workArea;
  let cx, cy;
  if (center) { cx = center.x; cy = center.y; }
  else if (settings.lyricsPos) { cx = settings.lyricsPos.x; cy = settings.lyricsPos.y; }
  else { cx = area.x + area.width / 2; cy = area.y + area.height - 120; }
  const x = Math.round(Math.max(area.x, Math.min(area.x + area.width - w, cx - w / 2)));
  const y = Math.round(Math.max(area.y, Math.min(area.y + area.height - h, cy - h / 2)));
  return { x, y, width: w, height: h };
}

function createLyricsWin() {
  if (lyricsWin) return;
  const mode = settings.lyricsMode || 's';
  lyricsWin = new BrowserWindow({
    ...lyricsBounds(mode), frame: false, transparent: true, resizable: false, maximizable: false,
    minimizable: false, skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  lyricsWin.setAlwaysOnTop(true, 'floating');
  lyricsWin.loadFile(path.join(__dirname, 'src', 'lyrics.html'), { query: { mode } });
  guard(lyricsWin, 'Lyrics');
  lyricsWin.once('ready-to-show', () => { if (!fullscreen) lyricsWin.showInactive(); });
  let saveT = null;
  lyricsWin.on('moved', () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      if (!lyricsWin) return;
      const b = lyricsWin.getBounds();
      settings.lyricsPos = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      saveSettings();
    }, 300);
  });
  lyricsWin.on('closed', () => { lyricsWin = null; });
}

function setLyricsWidget(on) {
  if (on) createLyricsWin();
  else if (lyricsWin) { lyricsWin.destroy(); lyricsWin = null; }
}

/* ---------------- Musik mithören (für lebendige Lyrics) ---------------- */

function createAudio() {
  if (audioWin || process.platform !== 'win32') return;
  audioWin = new BrowserWindow({
    show: false, width: 200, height: 100, skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  audioWin.loadFile(path.join(__dirname, 'src', 'audio.html'));
  guard(audioWin, 'Audio');
  audioWin.on('closed', () => { audioWin = null; });
}
function setReactive(on) {
  if (on) createAudio();
  else if (audioWin) { audioWin.destroy(); audioWin = null; }
}
ipcMain.on('audio:level', (_e, lv) => {
  for (const w of [dashWin, lyricsWin]) {
    if (w && !w.isDestroyed() && w.isVisible()) w.webContents.send('audio:level', lv);
  }
});
ipcMain.on('audio:error', (_e, m) => log('Audio-Mithören:', m));

/* ---------------- Live-Hintergrund ---------------- */

const hwndOf = (w) => { const b = w.getNativeWindowHandle(); return b.length >= 8 ? b.readBigUInt64LE(0).toString() : String(b.readUInt32LE(0)); };

function destroyWallpapers() {
  wallWins.forEach((w) => { if (!w.isDestroyed()) w.destroy(); });
  wallWins = [];
}

function createWallpapers() {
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
    w.loadFile(path.join(__dirname, 'src', 'wallpaper.html'), { query: { style: settings.wallpaper } });
    guard(w, 'Hintergrund');
    w.once('ready-to-show', () => {
      w.showInactive();
      const r = phys[i];
      desk.send('behind', hwndOf(w), r.x - ox, r.y - oy, r.width, r.height);
    });
    wallWins.push(w);
  });
}

function setWallpaper(style) {
  const wasOff = !wallWins.length;
  if (style === 'off') { destroyWallpapers(); if (desk) desk.send('resetwall'); return; }
  if (wasOff) createWallpapers();
  else wallWins.forEach((w) => !w.isDestroyed() && w.webContents.send('wall:style', style));
}

/* ---------------- Runde Ecken fürs Dashboard ---------------- */

let roundT = null;
function roundDash() {
  if (!desk || !dashWin || dashWin.isDestroyed()) return;
  clearTimeout(roundT);
  roundT = setTimeout(() => {
    if (!dashWin || dashWin.isDestroyed()) return;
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
function pollSys() {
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

let clips = [];
let clipId = 0;
let lastClip = '';
let ignoreClip = '';
function clipList() {
  return clips.map((c) => ({ id: c.id, type: c.type, text: c.type === 'text' ? c.text.slice(0, 2000) : '', thumb: c.thumb || '', time: c.time, pinned: c.pinned, size: c.size || '' }));
}
function pushClips() { broadcast('clips', clipList()); }
function pollClipboard() {
  if (!settings.clipboard) return;
  try {
    const formats = clipboard.availableFormats();
    if (formats.some((f) => f.startsWith('image/'))) {
      const img = clipboard.readImage();
      if (img.isEmpty()) return;
      const sz = img.getSize();
      const sig = 'img:' + sz.width + 'x' + sz.height + ':' + img.toBitmap().length;
      if (sig === lastClip || sig === ignoreClip) { lastClip = sig; return; }
      lastClip = sig;
      const thumb = img.resize({ width: Math.min(360, sz.width) }).toDataURL();
      addClip({ type: 'image', img, thumb, size: `${sz.width} × ${sz.height}` });
    } else {
      const text = clipboard.readText();
      if (!text || !text.trim()) return;
      const sig = 'txt:' + text;
      if (sig === lastClip || sig === ignoreClip) { lastClip = sig; return; }
      lastClip = sig;
      addClip({ type: 'text', text });
    }
  } catch (e) { /* egal */ }
}
function addClip(c) {
  if (c.type === 'text') clips = clips.filter((x) => !(x.type === 'text' && x.text === c.text));
  clips.unshift({ ...c, id: ++clipId, time: Date.now(), pinned: false });
  const pinned = clips.filter((x) => x.pinned);
  const rest = clips.filter((x) => !x.pinned).slice(0, 30);
  clips = [...rest, ...pinned].sort((a, b) => (b.pinned - a.pinned) || (b.time - a.time));
  pushClips();
}
ipcMain.handle('clips:list', () => clipList());
ipcMain.on('clips:copy', (_e, id) => {
  const c = clips.find((x) => x.id === id);
  if (!c) return;
  if (c.type === 'text') { ignoreClip = 'txt:' + c.text; clipboard.writeText(c.text); }
  else { const sz = c.img.getSize(); ignoreClip = 'img:' + sz.width + 'x' + sz.height + ':' + c.img.toBitmap().length; clipboard.writeImage(c.img); }
  lastClip = ignoreClip;
  c.time = Date.now();
  clips.sort((a, b) => (b.pinned - a.pinned) || (b.time - a.time));
  pushClips();
});
ipcMain.on('clips:pin', (_e, id) => { const c = clips.find((x) => x.id === id); if (c) { c.pinned = !c.pinned; clips.sort((a, b) => (b.pinned - a.pinned) || (b.time - a.time)); pushClips(); } });
ipcMain.on('clips:delete', (_e, id) => { clips = clips.filter((x) => x.id !== id); pushClips(); });
ipcMain.on('clips:clear', () => { clips = clips.filter((x) => x.pinned); pushClips(); });

ipcMain.handle('displays:list', () => {
  const prim = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), name: `Bildschirm ${i + 1}${d.id === prim ? ' (Haupt)' : ''}`, size: `${Math.round(d.size.width * d.scaleFactor)} × ${Math.round(d.size.height * d.scaleFactor)}` }));
});

/* ---------------- Netzwerk ---------------- */

const { exec } = require('child_process');
let net = null;
function pollNet() {
  if (process.platform !== 'win32') return;
  exec('chcp 65001 >nul & netsh wlan show interfaces', { windowsHide: true, encoding: 'utf8' }, (err, out) => {
    const txt = out || '';
    const ssid = (txt.match(/^\s*SSID\s*:\s*(.+)$/m) || [])[1];
    const sig = (txt.match(/^\s*Signal\s*:\s*(\d+)\s*%/m) || [])[1];
    const lan = Object.values(os.networkInterfaces()).flat().some((i) => i && !i.internal && i.family === 'IPv4' && !i.address.startsWith('169.254'));
    if (ssid) net = { online: true, type: 'wifi', ssid: ssid.trim(), signal: +sig || 0 };
    else if (lan) net = { online: true, type: 'lan' };
    else net = { online: false };
    broadcast('net', net);
  });
}

function createDashboard(show) {
  dashWin = new BrowserWindow({
    width: 1240, height: 780, minWidth: 900, minHeight: 600,
    frame: false, show: false, backgroundColor: '#f2f2f3', icon: ICON, title: 'DashOS',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  dashWin.loadFile(path.join(__dirname, 'src', 'dashboard.html'));
  guard(dashWin, 'Dashboard');
  ['show', 'resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'].forEach((ev) => dashWin.on(ev, roundDash));
  dashWin.on('maximize', () => dashWin.webContents.send('win:max', true));
  dashWin.on('unmaximize', () => dashWin.webContents.send('win:max', false));
  dashWin.once('ready-to-show', () => { if (show) openDashboard(); });
  dashWin.on('close', (e) => {
    if (!quitting) { e.preventDefault(); dashWin.webContents.send('dash:closing'); setTimeout(() => dashWin && dashWin.hide(), 260); }
  });
}

function openDashboard(page) {
  if (!dashWin) createDashboard(false);
  if (dashWin.isMinimized()) dashWin.restore();
  dashWin.show();
  dashWin.focus();
  dashWin.webContents.send('dash:opened', page || null);
}

function broadcast(channel, data) {
  for (const w of [dockWin, dashWin, taskWin, lyricsWin]) {
    if (w && !w.isDestroyed()) w.webContents.send(channel, data);
  }
}

/* ---------------- Musik + Lyrics ---------------- */

let lastMusic = { ready: false };
let lastTrackKey = '';
let lyrics = { key: '', lines: [], plain: '' };

function cleanTrack(m) {
  let title = (m.title || '').trim();
  let artist = (m.artist || '').trim();
  if ((!artist || /youtube/i.test(artist)) && title.includes(' - ')) {
    const [a, ...rest] = title.split(' - ');
    artist = a.trim();
    title = rest.join(' - ').trim();
  }
  title = title.replace(/\s*[\(\[](official|offizielles|lyric|audio|video|music video|hd|4k)[^\)\]]*[\)\]]/gi, '').trim();
  return { title, artist };
}

const covers = new Map(); // Song -> Cover-Bild aus dem Internet

// Neuer Song wird erst übernommen, wenn er ~1 Sekunde stabil ist (kein Flackern beim Wechsel)
let candKey = '';
let candSince = 0;
let stableState = null;

async function onMusic(state) {
  if (typeof state.fs === 'boolean') setFullscreen(state.fs);
  let key = state.ready && state.title ? `${state.title}|${state.artist}` : '';
  if (key !== lastTrackKey) {
    if (key !== candKey) { candKey = key; candSince = Date.now(); }
    if (Date.now() - candSince < 1100 && lastTrackKey) {
      // solange noch der alte Song angezeigt wird, nur Lautstärke & Co. aktualisieren
      if (stableState) broadcast('music:state', { ...stableState, volume: state.volume, fs: state.fs, playing: stableState.playing });
      return;
    }
  }
  if (!key && lastTrackKey && Date.now() - candSince < 2500) return;
  if (key && covers.get(key)) state = { ...state, art: covers.get(key) };
  lastMusic = state;
  stableState = state;
  broadcast('music:state', state);
  if (!key) { lastTrackKey = ''; return; }
  if (key === lastTrackKey) return;
  lastTrackKey = key;

  // Cover suchen (kurz warten, damit die Song-Info gleich mit Bild kommt)
  if (!covers.has(key)) {
    covers.set(key, '');
    const t0 = cleanTrack(state);
    const cover = await Promise.race([
      getCover(t0.artist, t0.title).catch((e) => { log('Cover:', e.message); return ''; }),
      new Promise((r) => setTimeout(() => r(null), 1500))
    ]);
    if (cover) covers.set(key, cover);
    else if (cover === null) getCover(t0.artist, t0.title).then((c) => { if (c) { covers.set(key, c); onMusic(lastMusic); } }).catch(() => {});
    if (covers.get(key)) { state = { ...state, art: covers.get(key) }; lastMusic = state; broadcast('music:state', state); }
  }
  if (lastTrackKey !== key) return;
  broadcast('music:track', state);
  lyrics = { key, lines: [], plain: '', loading: true };
  broadcast('lyrics', lyrics);
  const t = cleanTrack(state);
  const res = await getLyrics(t.artist, t.title, state.duration).catch(() => null);
  if (lastTrackKey !== key) return;
  lyrics = { key, lines: res ? res.lines : [], plain: res ? res.plain : '', level: res ? res.level : '', source: res ? res.source : '', loading: false };
  if (res && res.cover && !covers.get(key)) { covers.set(key, res.cover); onMusic({ ...lastMusic }); }
  broadcast('lyrics', lyrics);
}

/* ---------------- Wetter ---------------- */

let weather = null;
async function refreshWeather() {
  weather = await getWeather(settings.city).catch(() => null);
  broadcast('weather', weather);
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
    case 'toggle': media && media.send('toggle'); say = lastMusic.playing ? 'Pause' : 'Play'; break;
    case 'volup': media && media.send('volstep', 0.1); say = 'Lauter'; break;
    case 'voldown': media && media.send('volstep', -0.1); say = 'Leiser'; break;
  }
  if (say) broadcast('voice:heard', { text: say });
}

function setVoice(on) {
  if (on && !voice) voice = startVoice(app.getPath('userData'), onVoice);
  if (!on && voice) { voice.stop(); voice = null; broadcast('voice:status', { off: true }); }
}

/* ---------------- Updates ---------------- */

function setUpdate(status, extra) {
  updateState = { ...updateState, status, ...(extra || {}) };
  broadcast('update:state', updateState);
}

function setupUpdates() {
  if (!autoUpdater || !app.isPackaged) { setUpdate('dev'); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => setUpdate('checking'));
  autoUpdater.on('update-available', (i) => setUpdate('downloading', { version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => setUpdate('downloading', { percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-not-available', () => setUpdate('latest'));
  autoUpdater.on('update-downloaded', (i) => setUpdate('ready', { version: i.version, percent: 100 }));
  autoUpdater.on('error', () => setUpdate('error'));
  const check = () => autoUpdater.checkForUpdates().catch(() => setUpdate('error'));
  setTimeout(check, 4000);
  setInterval(check, 30 * 60 * 1000);
}

function installUpdate() {
  if (autoUpdater && updateState.status === 'ready') {
    quitting = true;
    autoUpdater.quitAndInstall(true, true); // leise installieren und danach neu starten
  }
}

/* ---------------- IPC ---------------- */

ipcMain.on('dock:interactive', (_e, on) => {
  if (dockWin) dockWin.setIgnoreMouseEvents(!on, { forward: true });
});
ipcMain.on('splash:done', finishSplash);
ipcMain.on('taskbar:interactive', (_e, on) => { if (taskWin) taskWin.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('open:settings', (_e, what) => shell.openExternal(what === 'network' ? 'ms-settings:network-status' : 'ms-settings:'));
ipcMain.on('log:open', () => shell.openPath(LOG()));
ipcMain.on('lyricsWin:mode', (_e, mode) => {
  if (!lyricsWin || !LYRIC_SIZES[mode]) return;
  const b = lyricsWin.getBounds();
  settings.lyricsMode = mode;
  lyricsWin.setBounds(lyricsBounds(mode, { x: b.x + b.width / 2, y: b.y + b.height / 2 }), true);
  saveSettings();
});
ipcMain.on('lyricsWin:close', () => { settings.lyricsWidget = false; saveSettings(); setLyricsWidget(false); });
ipcMain.on('dash:open', (_e, page) => openDashboard(page));
ipcMain.on('win:minimize', () => dashWin && dashWin.minimize());
ipcMain.on('win:maximize', () => { if (dashWin) dashWin.isMaximized() ? dashWin.unmaximize() : dashWin.maximize(); });
ipcMain.on('win:close', () => dashWin && dashWin.close());
ipcMain.on('win:fullscreen', () => {
  if (!dashWin) return;
  dashWin.setFullScreen(!dashWin.isFullScreen());
  setTimeout(() => dashWin && dashWin.webContents.send('win:fullscreen', dashWin.isFullScreen()), 300);
});
ipcMain.on('music:cmd', (_e, cmd, arg) => media && media.send(cmd, arg));
ipcMain.on('music:open', () => shell.openExternal(YT_URL));
ipcMain.on('explorer:open', () => shell.openPath(os.homedir()));
ipcMain.on('app:quit', () => { quitting = true; app.quit(); });
ipcMain.on('update:install', installUpdate);
ipcMain.on('update:check', () => {
  if (autoUpdater && app.isPackaged) autoUpdater.checkForUpdates().catch(() => setUpdate('error'));
});
ipcMain.on('weather:refresh', refreshWeather);
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  autostart: app.getLoginItemSettings().openAtLogin,
  update: updateState,
  music: lastMusic,
  settings,
  weather,
  lyrics,
  net,
  sys,
  clips: clipList()
}));
ipcMain.handle('app:autostart', (_e, on) => {
  app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] });
  return app.getLoginItemSettings().openAtLogin;
});
ipcMain.handle('settings:set', (_e, patch) => {
  const cityChanged = patch && 'city' in patch && patch.city !== settings.city;
  settings = { ...settings, ...patch };
  saveSettings();
  if (patch && 'voice' in patch) setVoice(!!settings.voice);
  if (cityChanged) refreshWeather();
  if (patch && 'taskbar' in patch) { if (settings.taskbar) createTaskbar(); else destroyTaskbar(); }
  if (patch && 'taskbarWidth' in patch) placeTaskbar();
  if (patch && 'reactive' in patch) setReactive(!!settings.reactive);
  if (patch && 'wallpaper' in patch) setWallpaper(settings.wallpaper);
  if (patch && 'dockDisplay' in patch) placeDock();
  if (patch && 'taskbarStyle' in patch && desk) desk.send('tb', settings.taskbarStyle | 0);
  if (patch && 'roundDash' in patch) roundDash();
  if (patch && 'clipboard' in patch && !settings.clipboard) { clips = []; pushClips(); }
  if (patch && ('tbWidgets' in patch || 'tbOrder' in patch)) placeTaskbar();
  if (patch && 'lyricsWidget' in patch) setLyricsWidget(!!settings.lyricsWidget);
  if (patch && 'lyricsMode' in patch && lyricsWin) { lyricsWin.webContents.send('lyricsWin:setMode', settings.lyricsMode); const b = lyricsWin.getBounds(); lyricsWin.setBounds(lyricsBounds(settings.lyricsMode, { x: b.x + b.width / 2, y: b.y + b.height / 2 }), true); }
  return settings;
});

/* ---------------- Start ---------------- */

function createTray() {
  const img = nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('DashOS');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Dashboard öffnen', click: () => openDashboard() },
    { label: 'YouTube Music öffnen', click: () => shell.openExternal(YT_URL) },
    { label: 'Lyrics auf dem Bildschirm', type: 'checkbox', checked: !!settings.lyricsWidget, click: (i) => { settings.lyricsWidget = i.checked; saveSettings(); setLyricsWidget(i.checked); } },
    { type: 'separator' },
    { label: 'DashOS beenden', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('double-click', () => openDashboard());
}

app.whenReady().then(() => {
  loadSettings();
  log(`DashOS ${app.getVersion()} gestartet`, process.argv.slice(1).join(' '));
  protocol.handle('dashos', (req) => {
    const u = new URL(req.url);
    if (u.hostname === 'model') return enet.fetch(pathToFileURL(modelPath()).toString());
    return new Response('nicht gefunden', { status: 404 });
  });
  // Ton vom PC mithören (Loopback) – nur für das Audio-Fenster
  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    if (!audioWin || req.frame !== audioWin.webContents.mainFrame) { cb({}); return; }
    desktopCapturer.getSources({ types: ['screen'] }).then((src) => cb({ video: src[0], audio: 'loopback' })).catch(() => cb({}));
  });
  screen.on('display-metrics-changed', placeTaskbar);
  screen.on('display-added', placeTaskbar);
  screen.on('display-removed', placeTaskbar);
  pollNet();
  setInterval(pollNet, 10000);

  // Nach einem Update zeigt der Start-Kreis die neue Version
  let splashText = 'DashOS';
  if (settings.lastVersion && settings.lastVersion !== app.getVersion()) splashText = `Aktualisiert · v${app.getVersion()}`;
  settings.lastVersion = app.getVersion();
  saveSettings();

  createDock();
  createSplash(splashText);
  createDashboard(false);
  createTray();
  setupUpdates();

  media = startMedia(app.getPath('userData'), onMusic);
  setVoice(!!settings.voice);
  setReactive(!!settings.reactive);
  desk = startDesk(app.getPath('userData'), (d) => {
    if (d.net) { sys = { ...sys, down: d.net.down, up: d.net.up }; }
  });
  if (settings.taskbarStyle) desk.send('tb', settings.taskbarStyle | 0);
  createWallpapers();
  const reWall = () => { if (wallWins.length) setTimeout(createWallpapers, 800); };
  screen.on('display-added', reWall);
  screen.on('display-removed', reWall);
  screen.on('display-metrics-changed', (_e, _d, changed) => { if (changed.includes('bounds') || changed.includes('scaleFactor')) reWall(); });
  pollSys();
  setInterval(pollSys, 1000);
  setInterval(pollClipboard, 800);
  refreshWeather();
  setInterval(refreshWeather, 20 * 60 * 1000);


  if (app.isPackaged && !app.getLoginItemSettings().openAtLogin && !process.argv.includes('--no-autostart')) {
    app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  }
});

app.on('before-quit', () => {
  log('DashOS wird beendet');
  quitting = true;
  if (desk) { desk.send('tb', 0); if (wallWins.length) desk.send('resetwall'); setTimeout(() => desk && desk.stop(), 400); }
  destroyWallpapers();
  if (media) media.stop();
  if (voice) voice.stop();
});
app.on('window-all-closed', () => { /* DashOS läuft im Hintergrund weiter */ });
app.on('child-process-gone', (_e, d) => log('Hilfsprozess weg:', d.type, d.reason));
