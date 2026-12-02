/**
 * Local System 1 model (receptron/laya, ~1.7 GB ONNX, ~2 GB RAM). Downloaded in
 * the background on first launch into <repo>/data/models/laya; the router uses
 * llm-fallback until it is ready. LAYA_ENABLED=0 turns it off.
 */
import { resolve } from 'node:path'
import { app } from 'electron'
import type { Laya } from '@receptron/laya'

import type { RouterStatus } from 'shared/analyst'

type LayaStatus = RouterStatus['laya']

let laya: Laya | null = null
let status: LayaStatus = { state: 'disabled' }
const listeners = new Set<(s: LayaStatus) => void>()

function set(next: LayaStatus) {
  status = next
  for (const l of listeners) l(status)
}

export function getLaya(): Laya | null {
  return laya
}

export function getLayaStatus(): LayaStatus {
  return status
}

export function onLayaStatus(listener: (s: LayaStatus) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function startLaya(): Promise<void> {
  if (process.env.LAYA_ENABLED === '0') return set({ state: 'disabled' })
  const cacheDir = resolve(
    app.getAppPath(),
    '..',
    '..',
    'data',
    'models',
    'laya'
  )
  try {
    // Dynamic import: a native onnxruntime failure must not crash the app.
    const mod = await import('@receptron/laya')
    let lastEmit = 0
    set({ state: 'downloading', received: 0, total: null, file: '' })
    const modelDir = await mod.ensureBundle({
      cacheDir,
      onProgress: ({ file, received, total }) => {
        const now = Date.now()
        if (now - lastEmit < 500) return // throttle IPC traffic
        lastEmit = now
        set({ state: 'downloading', received, total, file })
      },
    })
    set({ state: 'loading' })
    laya = await mod.Laya.load({ modelDir })
    set({ state: 'ready' })
    console.log(`[laya] ready (${modelDir})`)
  } catch (err) {
    laya = null
    set({ state: 'error', message: (err as Error).message })
    console.error('[laya] unavailable, router will use llm-fallback:', err)
  }
}

export async function stopLaya(): Promise<void> {
  await laya?.close()
  laya = null
}
