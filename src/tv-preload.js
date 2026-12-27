// Schmale Schnittstelle für Nachrichten und Wetterbericht: nur die KI-Stimme
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('stimme', {
  stand: () => ipcRenderer.invoke('tv:stand'),
  hol: () => ipcRenderer.send('tv:hol'),
  sprich: (text, eilig) => ipcRenderer.invoke('tv:sprich', String(text || ''), !!eilig),
  leer: () => ipcRenderer.send('tv:leer'),
  auf: (cb) => ipcRenderer.on('tv:stand', (_e, s) => cb(s))
});
