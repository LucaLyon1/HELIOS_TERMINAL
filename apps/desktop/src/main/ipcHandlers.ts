import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { app, BrowserWindow, ipcMain } from 'electron'

import {
  ANALYST_IPC,
  type AnalystRequest,
  type RouterStatus,
} from 'shared/analyst'
import { BACKEND_IPC, type LaunchOptions } from 'shared/backend'
import { WORKSPACE_IPC, type WorkspaceSnapshot } from 'shared/workspaces'
import { getLayaStatus, onLayaStatus } from './ai/laya'
import { getLastRoute, runAnalystTurn } from './ai/orchestrator'
import {
  getBackendStatus,
  getBackendUrl,
  onBackendStatus,
  restartBackend,
} from './pythonManager'
import { openWorkspaceStore, type WorkspaceStore } from './workspaces'

export function registerBackendIpc(): void {
  ipcMain.handle(BACKEND_IPC.getUrl, () => getBackendUrl())
  ipcMain.handle(BACKEND_IPC.getStatus, () => getBackendStatus())
  ipcMain.handle(
    BACKEND_IPC.launchOptions,
    (): LaunchOptions => ({ demo: process.env.TERMINAL_DEMO === '1' })
  )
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

function routerStatus(): RouterStatus {
  return { laya: getLayaStatus(), last: getLastRoute() }
}

function broadcastRouterStatus(): void {
  const status = routerStatus()
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed())
      window.webContents.send(ANALYST_IPC.routerStatus, status)
  }
}

export function registerAnalystIpc(): void {
  ipcMain.handle(ANALYST_IPC.getRouterStatus, () => routerStatus())
  // Turn events stream back to the window that asked; keys never leave main.
  ipcMain.handle(ANALYST_IPC.send, (event, req: AnalystRequest) => {
    const sender = event.sender
    const tag = `[analyst ${req.turnId.slice(0, 8)}]`
    let replyChars = 0
    console.log(`${tag} start: ${req.text.slice(0, 80)}`)
    void runAnalystTurn(req, e => {
      if (!sender.isDestroyed()) sender.send(ANALYST_IPC.event, e)
      if (e.type === 'layout') broadcastRouterStatus()
      // Turn trace for diagnosis (text deltas are only counted).
      if (e.type === 'text') replyChars += e.delta.length
      else if (e.type === 'status')
        console.log(`${tag} ${e.state} ${e.text.slice(0, 120)}`)
      else if (e.type === 'layout')
        console.log(
          `${tag} layout ${e.decision.routerBackend} ${e.decision.mode} ${e.decision.layoutPatch.length} ops`
        )
      else if (e.type === 'canvas')
        console.log(
          `${tag} canvas closed ${e.closedIds.length}${e.empty ? ' (empty)' : ''}`
        )
      else if (e.type === 'done')
        console.log(`${tag} done in ${e.ms} ms, reply ${replyChars} chars`)
      else if (e.type === 'error') console.log(`${tag} error: ${e.message}`)
    })
  })
  onLayaStatus(broadcastRouterStatus)
}

let workspaces: WorkspaceStore | null = null

/** `<repo>/data/workspaces.db` (same data dir as the API, overridable via TERMINAL_DATA_DIR). */
function workspaceStore(): WorkspaceStore {
  if (!workspaces) {
    const dir =
      process.env.TERMINAL_DATA_DIR ??
      resolve(app.getAppPath(), '..', '..', 'data')
    mkdirSync(dir, { recursive: true })
    workspaces = openWorkspaceStore(resolve(dir, 'workspaces.db'))
  }
  return workspaces
}

export function registerWorkspaceIpc(): void {
  ipcMain.handle(WORKSPACE_IPC.save, (_, snap: WorkspaceSnapshot) =>
    workspaceStore().save(snap)
  )
  ipcMain.handle(WORKSPACE_IPC.list, () => workspaceStore().list())
  ipcMain.handle(WORKSPACE_IPC.load, (_, name: string) =>
    workspaceStore().load(name)
  )
}
