// DashOS – Hauptprozess
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');

let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* im Dev-Modus egal */ }

const ICON = path.join(__dirname, 'build', 'icon.png');
const YT_URL = 'https://music.youtube.com/';
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

let dockWin = null;
let dashWin = null;
let musicWin = null;
let tray = null;
let quitting = false;
let updateState = { status: 'idle', version: null };

// Nur eine DashOS-Instanz gleichzeitig
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => openDashboard());
}

/* ---------------- Fenster ---------------- */

const DOCK_W = 380;
const DOCK_H = 480;

function placeDock() {
  if (!dockWin) return;
  const area = screen.getPrimaryDisplay().workArea;
  dockWin.setBounds({
    x: area.x,
    y: Math.round(area.y + area.height / 2 - DOCK_H / 2),
    width: DOCK_W,
    height: DOCK_H
  });
}

function createDock() {
  dockWin = new BrowserWindow({
    width: DOCK_W,
    height: DOCK_H,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  dockWin.setAlwaysOnTop(true, 'screen-saver');
  dockWin.setVisibleOnAllWorkspaces(true);
  dockWin.setIgnoreMouseEvents(true, { forward: true });
  dockWin.loadFile(path.join(__dirname, 'src', 'dock.html'));
  dockWin.once('ready-to-show', () => { placeDock(); dockWin.showInactive(); });

  screen.on('display-metrics-changed', placeDock);
  screen.on('display-added', placeDock);
  screen.on('display-removed', placeDock);
}

function createDashboard(show) {
  dashWin = new BrowserWindow({
    width: 1240,
    height: 780,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    show: false,
    backgroundColor: '#07080d',
    icon: ICON,
    title: 'DashOS',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  dashWin.loadFile(path.join(__dirname, 'src', 'dashboard.html'));
  dashWin.once('ready-to-show', () => { if (show) openDashboard(); });
  // Schließen = nur verstecken, das Dock bleibt aktiv
  dashWin.on('close', (e) => {
    if (!quitting) { e.preventDefault(); dashWin.webContents.send('dash:closing'); setTimeout(() => dashWin && dashWin.hide(), 260); }
  });
}

function openDashboard() {
  if (!dashWin) createDashboard(false);
  if (dashWin.isMinimized()) dashWin.restore();
  dashWin.show();
  dashWin.focus();
  dashWin.webContents.send('dash:opened');
}

function createMusic() {
  musicWin = new BrowserWindow({
    width: 1100,
    height: 760,
    show: false,
    title: 'YouTube Music – DashOS',
    icon: ICON,
    backgroundColor: '#030303',
    autoHideMenuBar: true,
    webPreferences: {
      partition: 'persist:ytmusic',
      backgroundThrottling: false
    }
  });
  musicWin.webContents.setUserAgent(CHROME_UA);
  musicWin.loadURL(YT_URL, { userAgent: CHROME_UA }).catch(() => {});
  musicWin.on('close', (e) => { if (!quitting) { e.preventDefault(); musicWin.hide(); } });
}

/* ---------------- YouTube Music ---------------- */

const READ_STATE = `(() => {
  const m = navigator.mediaSession && navigator.mediaSession.metadata;
  const v = document.querySelector('video');
  const art = m && m.artwork && m.artwork.length ? m.artwork[m.artwork.length - 1].src : '';
  return {
    ready: true,
    title: m ? m.title : '',
    artist: m ? m.artist : '',
    album: m ? m.album : '',
    art,
    playing: v ? !v.paused : false,
    time: v ? v.currentTime : 0,
    duration: v && isFinite(v.duration) ? v.duration : 0
  };
})()`;

const COMMANDS = {
  toggle: `(() => { const b = document.querySelector('#play-pause-button'); if (b) { b.click(); return; } const v = document.querySelector('video'); if (v) v.paused ? v.play() : v.pause(); })()`,
  next: `(() => { const b = document.querySelector('.next-button'); if (b) b.click(); })()`,
  prev: `(() => { const b = document.querySelector('.previous-button'); if (b) b.click(); })()`
};

let lastMusic = { ready: false };

async function pollMusic() {
  if (!musicWin || musicWin.isDestroyed()) return;
  try {
    lastMusic = await musicWin.webContents.executeJavaScript(READ_STATE, true);
  } catch (e) {
    lastMusic = { ready: false };
  }
  broadcast('music:state', lastMusic);
}

function runMusic(cmd, arg) {
  if (!musicWin) return;
  let js = COMMANDS[cmd];
  if (cmd === 'seek') js = `(() => { const v = document.querySelector('video'); if (v) v.currentTime = ${Number(arg) || 0}; })()`;
  if (!js) return;
  musicWin.webContents.executeJavaScript(js, true).catch(() => {});
  setTimeout(pollMusic, 250);
}

function broadcast(channel, data) {
  for (const w of [dockWin, dashWin]) {
    if (w && !w.isDestroyed()) w.webContents.send(channel, data);
  }
}

/* ---------------- Updates ---------------- */

function setUpdate(status, version) {
  updateState = { status, version: version || updateState.version };
  broadcast('update:state', updateState);
}

function setupUpdates() {
  if (!autoUpdater || !app.isPackaged) { setUpdate('dev'); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => setUpdate('checking'));
  autoUpdater.on('update-available', (i) => setUpdate('downloading', i.version));
  autoUpdater.on('update-not-available', () => setUpdate('latest'));
  autoUpdater.on('update-downloaded', (i) => setUpdate('ready', i.version));
  autoUpdater.on('error', () => setUpdate('error'));
  const check = () => autoUpdater.checkForUpdates().catch(() => setUpdate('error'));
  check();
  setInterval(check, 30 * 60 * 1000);
}

/* ---------------- IPC ---------------- */

ipcMain.on('dock:interactive', (_e, on) => {
  if (dockWin) dockWin.setIgnoreMouseEvents(!on, { forward: true });
});
ipcMain.on('dash:open', () => openDashboard());
ipcMain.on('win:minimize', () => dashWin && dashWin.minimize());
ipcMain.on('win:maximize', () => {
  if (!dashWin) return;
  dashWin.isMaximized() ? dashWin.unmaximize() : dashWin.maximize();
});
ipcMain.on('win:close', () => dashWin && dashWin.close());
ipcMain.on('music:cmd', (_e, cmd, arg) => runMusic(cmd, arg));
ipcMain.on('music:open', () => { if (musicWin) { musicWin.show(); musicWin.focus(); } });
ipcMain.on('app:quit', () => { quitting = true; app.quit(); });
ipcMain.on('update:install', () => {
  if (autoUpdater && updateState.status === 'ready') { quitting = true; autoUpdater.quitAndInstall(); }
});
ipcMain.on('update:check', () => {
  if (autoUpdater && app.isPackaged) autoUpdater.checkForUpdates().catch(() => setUpdate('error'));
});
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  autostart: app.getLoginItemSettings().openAtLogin,
  update: updateState,
  music: lastMusic
}));
ipcMain.handle('app:autostart', (_e, on) => {
  app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] });
  return app.getLoginItemSettings().openAtLogin;
});

/* ---------------- Start ---------------- */

function createTray() {
  const img = nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('DashOS');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Dashboard öffnen', click: openDashboard },
    { label: 'YouTube Music öffnen', click: () => musicWin && musicWin.show() },
    { type: 'separator' },
    { label: 'DashOS beenden', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('double-click', openDashboard);
}

app.whenReady().then(() => {
  const startedHidden = process.argv.includes('--hidden');
  createMusic();
  createDock();
  createDashboard(!startedHidden);
  createTray();
  setupUpdates();
  setInterval(pollMusic, 1000);

  // Beim ersten Start Autostart einschalten
  if (app.isPackaged && !app.getLoginItemSettings().openAtLogin && !process.argv.includes('--no-autostart')) {
    app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  }
});

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', (e) => { /* DashOS läuft im Hintergrund weiter */ });
