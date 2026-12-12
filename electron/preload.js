'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dashAPI', {
  load: () => ipcRenderer.invoke('dn:load'),
  save: (partial) => ipcRenderer.invoke('dn:save', partial),
  onExternalChange: (cb) => ipcRenderer.on('dn:external', (_e, partial) => cb(partial)),
  openSticky: (id) => ipcRenderer.invoke('dn:openSticky', id),
  closeSelf: () => ipcRenderer.invoke('dn:closeSelf'),
  win: (action, arg) => ipcRenderer.invoke('dn:win', action, arg),
  openDataFolder: () => ipcRenderer.invoke('dn:openDataFolder'),
  openExternal: (url) => ipcRenderer.invoke('dn:openExternal', url),
  openCapture: () => ipcRenderer.invoke('dn:openCapture'),
  readClipboard: () => ipcRenderer.invoke('dn:readClipboard'),
  pickFiles: (opts) => ipcRenderer.invoke('dn:pickFiles', opts),
  openPath: (req) => ipcRenderer.invoke('dn:openPath', req),
  onNewSticky: (cb) => ipcRenderer.on('dn:newSticky', () => cb()),
  notify: (p) => ipcRenderer.invoke('dn:notify', p),
  onNotifyAction: (cb) => ipcRenderer.on('dn:notifyAction', (_e, a) => cb(a)),
  trayState: (p) => ipcRenderer.invoke('dn:trayState', p),
  onTrayAction: (cb) => ipcRenderer.on('dn:trayAction', (_e, a) => cb(a))
});
