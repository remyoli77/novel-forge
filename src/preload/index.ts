import { contextBridge, ipcRenderer } from 'electron';
import type { AppConfig } from '../shared/types';

contextBridge.exposeInMainWorld('qiqi', {
  getConfig: () => ipcRenderer.invoke('config:get') as Promise<AppConfig>,
  setConfig: (patch: Partial<AppConfig>) =>
    ipcRenderer.invoke('config:set', patch) as Promise<AppConfig>,
  minimize: () => ipcRenderer.send('window:minimize'),
  close: () => ipcRenderer.send('window:close'),
  toggleAlwaysOnTop: () => ipcRenderer.send('window:toggleAlwaysOnTop'),
  platform: process.platform
});