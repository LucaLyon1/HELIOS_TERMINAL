import { BrowserWindow } from 'electron'
import { join } from 'node:path'

import { createWindow } from 'lib/electron-app/factories/windows/create'
import { ENVIRONMENT, PLATFORM } from 'shared/constants'
import { displayName } from '~/package.json'

// Mirrors DESIGN tokens bg-0 / bg-1 / text-mid (renderer CSS can't reach native chrome).
const BG_0 = '#05070A'
const BG_1 = '#0A0E14'
const TEXT_MID = '#A3B3C2'
const TITLE_BAR_HEIGHT = 32

export async function MainWindow() {
  const window = createWindow({
    id: 'main',
    title: displayName,
    width: 1600,
    height: 1000,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    center: true,
    autoHideMenuBar: true,
    backgroundColor: BG_0, // no white flash on launch
    titleBarStyle: 'hidden',
    ...(PLATFORM.IS_MAC
      ? {}
      : {
          titleBarOverlay: {
            color: BG_1,
            symbolColor: TEXT_MID,
            height: TITLE_BAR_HEIGHT,
          },
        }),

    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  window.webContents.on('did-finish-load', () => {
    if (ENVIRONMENT.IS_DEV) {
      window.webContents.openDevTools({ mode: 'detach' })
    }

    window.show()
  })

  window.on('close', () => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.destroy()
    }
  })

  return window
}
