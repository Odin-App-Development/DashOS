// DashOS – Hauptprozess
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, shell } = require('electron');
const { startMedia } = require('./media');
const path = require('path');

let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* im Dev-Modus egal */ }

const ICON = path.join(__dirname, 'build', 'icon.png');
const YT_URL = 'https://music.youtube.com/';

let dockWin = null;
let dashWin = null;
let media = null;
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

const DOCK_W = 160;
const DOCK_H = 420;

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
    backgroundColor: '#f3f5fa',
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

/* ---------------- Musik (alles, was auf dem PC läuft) ---------------- */

let lastMusic = { ready: false };

function broadcast(channel, data) {
  for (const w of [dockWin, dashWin]) {
    if (w && !w.isDestroyed()) w.webContents.send(channel, data);
  }
}

function runMusic(cmd, arg) {
  if (media) media.send(cmd, arg);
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
ipcMain.on('music:open', () => shell.openExternal(YT_URL));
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
    { label: 'YouTube Music öffnen', click: () => shell.openExternal(YT_URL) },
    { type: 'separator' },
    { label: 'DashOS beenden', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('double-click', openDashboard);
}

app.whenReady().then(() => {
  const startedHidden = process.argv.includes('--hidden');
  createDock();
  createDashboard(!startedHidden);
  createTray();
  setupUpdates();
  media = startMedia(app.getPath('userData'), (state) => {
    lastMusic = state;
    broadcast('music:state', state);
  });

  // Beim ersten Start Autostart einschalten
  if (app.isPackaged && !app.getLoginItemSettings().openAtLogin && !process.argv.includes('--no-autostart')) {
    app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  }
});

app.on('before-quit', () => { quitting = true; if (media) media.stop(); });
app.on('window-all-closed', (e) => { /* DashOS läuft im Hintergrund weiter */ });
