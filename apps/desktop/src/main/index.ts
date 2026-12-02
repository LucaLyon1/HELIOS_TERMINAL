import './env' // must run first: loads <repo>/.env (API keys stay in main)
import { app } from 'electron'

import { makeAppWithSingleInstanceLock } from 'lib/electron-app/factories/app/instance'
import { makeAppSetup } from 'lib/electron-app/factories/app/setup'
import { loadReactDevtools } from 'lib/electron-app/utils'
import { ENVIRONMENT } from 'shared/constants'
import { MainWindow } from './windows/main'
import { startLaya } from './ai/laya'
import {
  registerAnalystIpc,
  registerBackendIpc,
  registerWorkspaceIpc,
} from './ipcHandlers'
import { installBackendShutdownHooks, startBackend } from './pythonManager'

makeAppWithSingleInstanceLock(async () => {
  installBackendShutdownHooks()
  registerBackendIpc()
  registerAnalystIpc()
  registerWorkspaceIpc()
  void startBackend() // runs in parallel with window creation
  void startLaya() // background download/load; router uses llm-fallback until ready

  await app.whenReady()
  await makeAppSetup(MainWindow)

  if (ENVIRONMENT.IS_DEV) {
    // The template also reloaded the window 1 s after DevTools opened so React
    // DevTools attach on first load. When DevTools opened late, that reload hit
    // mid-turn and wiped the analyst thread (DECISIONS.md). Press Ctrl+R once if
    // React DevTools are needed.
    await loadReactDevtools()
  }
})
