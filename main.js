// DashOS – Hauptprozess
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { startMedia } = require('./media');
const { startVoice } = require('./voice');
const { getWeather, getLyrics } = require('./services');

let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* im Dev-Modus egal */ }

const ICON = path.join(__dirname, 'build', 'icon.png');
const YT_URL = 'https://music.youtube.com/';

let dockWin = null;
let dashWin = null;
let splashWin = null;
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

function placeDock() {
  if (!dockWin) return;
  const area = screen.getPrimaryDisplay().workArea;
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
  if (dockWin && !dockWin.isVisible()) showDock();
}

function createDashboard(show) {
  dashWin = new BrowserWindow({
    width: 1240, height: 780, minWidth: 900, minHeight: 600,
    frame: false, show: false, backgroundColor: '#f2f2f3', icon: ICON, title: 'DashOS',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  dashWin.loadFile(path.join(__dirname, 'src', 'dashboard.html'));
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
  for (const w of [dockWin, dashWin]) {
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

async function onMusic(state) {
  lastMusic = state;
  broadcast('music:state', state);
  if (!state.ready || !state.title) return;
  const key = `${state.title}|${state.artist}`;
  if (key === lastTrackKey) return;
  lastTrackKey = key;
  broadcast('music:track', state);
  lyrics = { key, lines: [], plain: '', loading: true };
  broadcast('lyrics', lyrics);
  const t = cleanTrack(state);
  const res = await getLyrics(t.artist, t.title, state.duration).catch(() => null);
  if (lastTrackKey !== key) return;
  lyrics = { key, lines: res ? res.lines : [], plain: res ? res.plain : '', loading: false };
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
  if (ev.error || ev.ready) { broadcast('voice:status', ev); return; }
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
ipcMain.on('dash:open', (_e, page) => openDashboard(page));
ipcMain.on('win:minimize', () => dashWin && dashWin.minimize());
ipcMain.on('win:maximize', () => { if (dashWin) dashWin.isMaximized() ? dashWin.unmaximize() : dashWin.maximize(); });
ipcMain.on('win:close', () => dashWin && dashWin.close());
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
  lyrics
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
    { type: 'separator' },
    { label: 'DashOS beenden', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('double-click', () => openDashboard());
}

app.whenReady().then(() => {
  loadSettings();
  const startedHidden = process.argv.includes('--hidden');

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
  refreshWeather();
  setInterval(refreshWeather, 20 * 60 * 1000);

  if (!startedHidden) setTimeout(() => openDashboard(), 2600);

  if (app.isPackaged && !app.getLoginItemSettings().openAtLogin && !process.argv.includes('--no-autostart')) {
    app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  }
});

app.on('before-quit', () => {
  quitting = true;
  if (media) media.stop();
  if (voice) voice.stop();
});
app.on('window-all-closed', () => { /* DashOS läuft im Hintergrund weiter */ });
