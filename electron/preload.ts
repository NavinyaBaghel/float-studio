import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('floatDesktop', {
  isDesktop: true,
  platform: process.platform,
  openFolderDialog: (): Promise<string | null> => ipcRenderer.invoke('float:open-folder'),
  getInfo: (): Promise<{ isDesktop: boolean; version: string; platform: string }> =>
    ipcRenderer.invoke('float:get-info'),
});
