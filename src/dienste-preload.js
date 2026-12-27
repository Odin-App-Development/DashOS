// Schmale Schnittstelle für die DashOS-Dienste
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dienst', {
  post: (was, o) => ipcRenderer.invoke('dienst:post', String(was), o),
  lesezeichen: (l) => ipcRenderer.invoke('dienst:lesezeichen', l || null),
  frag: (w, x) => ipcRenderer.invoke('dienst:frag', String(w), x),
  zeit: () => ipcRenderer.invoke('dienst:zeit'),
  zeitAuf: (l) => ipcRenderer.send('dienst:zeitAuf', l),
  tun: (w) => ipcRenderer.send('dienst:tun', String(w)),
  oeffnen: (was) => ipcRenderer.send('dienst:oeffnen', String(was)),
  auf: (cb) => ipcRenderer.on('dienst:zu', (_e, w) => cb(w))
});
