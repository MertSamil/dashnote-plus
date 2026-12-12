'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dashAPI', {
  load: () => ipcRenderer.invoke('dn:load'),
  save: (partial) => ipcRenderer.invoke('dn:save', partial),
  onExternalChange: (cb) => ipcRenderer.on('dn:external', (_e, partial) => cb(partial)),
  http: (req) => ipcRenderer.invoke('dn:http', req),
  openSticky: (id) => ipcRenderer.invoke('dn:openSticky', id),
  closeSelf: () => ipcRenderer.invoke('dn:closeSelf'),
  win: (action, arg) => ipcRenderer.invoke('dn:win', action, arg),
  openDataFolder: () => ipcRenderer.invoke('dn:openDataFolder'),
  openExternal: (url) => ipcRenderer.invoke('dn:openExternal', url),
  cloud: {
    status: () => ipcRenderer.invoke('cloud:status'),
    setClient: (p, id, secret) => ipcRenderer.invoke('cloud:setClient', p, id, secret),
    connect: (p) => ipcRenderer.invoke('cloud:connect', p),
    disconnect: () => ipcRenderer.invoke('cloud:disconnect'),
    backupNow: () => ipcRenderer.invoke('cloud:backupNow'),
    list: () => ipcRenderer.invoke('cloud:list'),
    restore: (n) => ipcRenderer.invoke('cloud:restore', n),
    setAuto: (on) => ipcRenderer.invoke('cloud:setAuto', on)
  },
  onPower: (cb) => ipcRenderer.on('dn:power', (_e, state) => cb(state)),
  onNewSticky: (cb) => ipcRenderer.on('dn:newSticky', () => cb()),
  notify: (p) => ipcRenderer.invoke('dn:notify', p),
  onNotifyAction: (cb) => ipcRenderer.on('dn:notifyAction', (_e, a) => cb(a)),
  trayState: (p) => ipcRenderer.invoke('dn:trayState', p),
  onTrayAction: (cb) => ipcRenderer.on('dn:trayAction', (_e, a) => cb(a))
});
