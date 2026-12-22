// DashOS – Sprachbefehle mit eigener Offline-Spracherkennung (Vosk, deutsch)
// „Hey Dock, öffne Discord“ – läuft komplett auf dem PC, ohne Windows-Spracherkennung.
const { BrowserWindow, ipcMain, app } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// Programme aus Startmenü und Desktop sammeln
function collectApps() {
  const dirs = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(os.homedir(), 'Desktop'),
    path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop')
  ];
  const seen = new Map();
  const skip = /uninstall|deinstall|readme|hilfe|help|update|setup|website|handbuch|manual/i;
  function walk(dir, depth) {
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const d of list) {
      const full = path.join(dir, d.name);
      if (d.isDirectory() && depth < 3) walk(full, depth + 1);
      else if (/\.(lnk|url)$/i.test(d.name)) {
        const name = d.name.replace(/\.(lnk|url)$/i, '');
        const key = name.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
        if (!key || key.length > 32 || skip.test(name) || seen.has(key)) continue;
        seen.set(key, { key, name, path: full });
      }
    }
  }
  dirs.forEach((d) => walk(d, 0));
  return [...seen.values()];
}

let handlersSet = false;

function startVoice(dataDir, onEvent) {
  if (!handlersSet) {
    handlersSet = true;
    ipcMain.handle('voice:apps', () => collectApps());
  }
  const win = new BrowserWindow({
    show: false, width: 200, height: 100, skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  const st = { running: true, ready: false, error: null };
  const onEv = (e, ev) => {
    if (e.sender !== win.webContents) return;
    if (ev && ev.ready) { st.ready = true; st.error = null; }
    if (ev && ev.error) st.error = ev.error;
    onEvent(ev);
  };
  ipcMain.on('voice:event', onEv);
  win.loadFile(path.join(__dirname, 'src', 'voice.html'));
  win.webContents.on('render-process-gone', () => { if (!win.isDestroyed()) setTimeout(() => win.reload(), 1000); });
  return {
    stop() {
      st.running = false;
      ipcMain.removeListener('voice:event', onEv);
      if (!win.isDestroyed()) win.destroy();
    },
    get status() { return { ...st }; }
  };
}

function modelPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'models', 'vosk-de.tar.gz')
    : path.join(__dirname, 'models', 'vosk-de.tar.gz');
}

module.exports = { startVoice, modelPath };
