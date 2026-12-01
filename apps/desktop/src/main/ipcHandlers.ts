import { BrowserWindow, ipcMain } from 'electron'

import { BACKEND_IPC } from 'shared/backend'
import {
  getBackendStatus,
  getBackendUrl,
  onBackendStatus,
  restartBackend,
} from './pythonManager'

export function registerBackendIpc(): void {
  ipcMain.handle(BACKEND_IPC.getUrl, () => getBackendUrl())
  ipcMain.handle(BACKEND_IPC.getStatus, () => getBackendStatus())
  ipcMain.handle(BACKEND_IPC.restart, () => {
    void restartBackend()
  })

  onBackendStatus(status => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send(BACKEND_IPC.status, status)
      }
    }
  })
}
