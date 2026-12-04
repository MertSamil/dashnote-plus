'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dashAPI', {
  load: () => ipcRenderer.invoke('dn:load'),
  save: (partial) => ipcRenderer.invoke('dn:save', partial),
  onExternalChange: (cb) => ipcRenderer.on('dn:external', (_e, partial) => cb(partial)),
  http: (req) => ipcRenderer.invoke('dn:http', req),
  openSticky: (id) => ipcRenderer.invoke('dn:openSticky', id),
  closeSelf: () => ipcRenderer.invoke('dn:closeSelf'),
  openDataFolder: () => ipcRenderer.invoke('dn:openDataFolder'),
  openExternal: (url) => ipcRenderer.invoke('dn:openExternal', url),
  onNewSticky: (cb) => ipcRenderer.on('dn:newSticky', () => cb())
});
