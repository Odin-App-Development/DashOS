// Eingeschränkte Schnittstelle nur für die Neuer-Tab-Seite
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nt', {
  data: () => ipcRenderer.invoke('nt:data'),
  go: (text) => ipcRenderer.send('nt:go', String(text || '')),
  open: (url) => ipcRenderer.send('nt:open', String(url || '')),
  claude: (text) => ipcRenderer.send('nt:claude', String(text || '')),
  music: () => ipcRenderer.invoke('nt:music'),
  media: (cmd) => ipcRenderer.send('nt:media', String(cmd)),
  note: (text) => ipcRenderer.invoke('nt:note', String(text || '')),
  noteDone: (id) => ipcRenderer.invoke('nt:noteDone', String(id)),
  page: (p) => ipcRenderer.send('nt:page', String(p)),
  removeTile: (url) => ipcRenderer.send('nt:removeTile', String(url || ''))
});
