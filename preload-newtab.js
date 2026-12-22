// Eingeschränkte Schnittstelle nur für die Neuer-Tab-Seite
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nt', {
  data: () => ipcRenderer.invoke('nt:data'),
  go: (text) => ipcRenderer.send('nt:go', String(text || '')),
  open: (url) => ipcRenderer.send('nt:open', String(url || '')),
  claude: (text) => ipcRenderer.send('nt:claude', String(text || '')),
  removeTile: (url) => ipcRenderer.send('nt:removeTile', String(url || ''))
});
