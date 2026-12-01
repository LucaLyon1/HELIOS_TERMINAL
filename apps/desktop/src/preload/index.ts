import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'

import { BACKEND_IPC, type BackendStatus } from 'shared/backend'

declare global {
  interface Window {
    terminal: typeof API
  }
}

const API = {
  getBackendUrl: (): Promise<string | null> =>
    ipcRenderer.invoke(BACKEND_IPC.getUrl),

  getBackendStatus: (): Promise<BackendStatus> =>
    ipcRenderer.invoke(BACKEND_IPC.getStatus),

  onBackendStatus: (callback: (status: BackendStatus) => void) => {
    const listener = (_: IpcRendererEvent, status: BackendStatus) =>
      callback(status)
    ipcRenderer.on(BACKEND_IPC.status, listener)
    return () => {
      ipcRenderer.removeListener(BACKEND_IPC.status, listener)
    }
  },

  restartBackend: (): Promise<void> => ipcRenderer.invoke(BACKEND_IPC.restart),
}

contextBridge.exposeInMainWorld('terminal', API)
