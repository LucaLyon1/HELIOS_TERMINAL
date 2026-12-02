import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'

import {
  ANALYST_IPC,
  type AnalystEvent,
  type AnalystRequest,
  type RouterStatus,
} from 'shared/analyst'
import {
  BACKEND_IPC,
  type BackendStatus,
  type LaunchOptions,
} from 'shared/backend'
import {
  WORKSPACE_IPC,
  type WorkspaceListItem,
  type WorkspaceSnapshot,
} from 'shared/workspaces'

function subscribe<T>(channel: string, callback: (payload: T) => void) {
  const listener = (_: IpcRendererEvent, payload: T) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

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

  getLaunchOptions: (): Promise<LaunchOptions> =>
    ipcRenderer.invoke(BACKEND_IPC.launchOptions),

  /** Start an analyst turn; progress arrives through onAnalystEvent. */
  sendAnalyst: (req: AnalystRequest): Promise<void> =>
    ipcRenderer.invoke(ANALYST_IPC.send, req),
  onAnalystEvent: (callback: (event: AnalystEvent) => void) =>
    subscribe(ANALYST_IPC.event, callback),
  getRouterStatus: (): Promise<RouterStatus> =>
    ipcRenderer.invoke(ANALYST_IPC.getRouterStatus),
  onRouterStatus: (callback: (status: RouterStatus) => void) =>
    subscribe(ANALYST_IPC.routerStatus, callback),

  saveWorkspace: (snap: WorkspaceSnapshot): Promise<void> =>
    ipcRenderer.invoke(WORKSPACE_IPC.save, snap),
  listWorkspaces: (): Promise<WorkspaceListItem[]> =>
    ipcRenderer.invoke(WORKSPACE_IPC.list),
  loadWorkspace: (name: string): Promise<WorkspaceSnapshot | null> =>
    ipcRenderer.invoke(WORKSPACE_IPC.load, name),
}

contextBridge.exposeInMainWorld('terminal', API)
