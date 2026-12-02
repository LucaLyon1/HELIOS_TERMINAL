/** Analyst Rail thread (Zone B), fed by main-process turn events over the preload bridge. */
import { useSyncExternalStore } from 'react'

import { prefetchArtifacts } from 'renderer/lib/api'
import type {
  AnalystEvent,
  ArtifactChip,
  PatchOp,
  StatusState,
} from 'shared/analyst'
import { canvasStore } from './canvas-store'

/** Canvas events apply in arrival order, even when a layout waits for its prefetch. */
let applyQueue: Promise<void> = Promise.resolve()
let pendingLayouts = 0

function artifactIdsIn(ops: PatchOp[]): string[] {
  return ops.flatMap(op => {
    const v = op.value as { props?: { artifactId?: unknown } } | undefined
    const id = op.op === 'add' ? v?.props?.artifactId : undefined
    return typeof id === 'string' ? [id] : []
  })
}

export interface StatusLine {
  id: string
  state: StatusState
  text: string
  ms?: number
}

export interface Turn {
  turnId: string
  question: string
  answer: string
  statuses: StatusLine[]
  artifacts: ArtifactChip[]
  state: 'running' | 'done' | 'error'
  error?: string
  ms?: number
}

let turns: Turn[] = []
const listeners = new Set<() => void>()

function update(turnId: string, fn: (t: Turn) => Turn) {
  turns = turns.map(t => (t.turnId === turnId ? fn(t) : t))
  for (const l of listeners) l()
}

function onEvent(e: AnalystEvent) {
  // Events for a turn this page never started (e.g. the page reloaded mid-turn) are
  // ignored, layout included, so the canvas never shows cards without their thread.
  if (!turns.some(t => t.turnId === e.turnId)) return
  switch (e.type) {
    case 'status':
      return update(e.turnId, t => {
        const line = { id: e.id, state: e.state, text: e.text, ms: e.ms }
        const exists = t.statuses.some(s => s.id === e.id)
        return {
          ...t,
          statuses: exists
            ? t.statuses.map(s => (s.id === e.id ? line : s))
            : [...t.statuses, line],
        }
      })
    case 'text':
      return update(e.turnId, t => ({ ...t, answer: t.answer + e.delta }))
    case 'artifacts':
      return update(e.turnId, t => ({ ...t, artifacts: e.items }))
    case 'canvas':
      applyQueue = applyQueue.then(() =>
        e.empty ? canvasStore.clear() : canvasStore.applyPatch(e.ops, [])
      )
      return
    case 'layout':
      // Prefetch the new cards' data, then place them: they animate in at final size.
      pendingLayouts++
      applyQueue = applyQueue.then(async () => {
        await prefetchArtifacts(artifactIdsIn(e.decision.layoutPatch))
        canvasStore.applyPatch(e.decision.layoutPatch, e.newIds)
        pendingLayouts--
      })
      return
    case 'done':
      if (pendingLayouts === 0) canvasStore.setComposing(false)
      return update(e.turnId, t => ({ ...t, state: 'done', ms: e.ms }))
    case 'error':
      canvasStore.setComposing(false)
      return update(e.turnId, t => ({ ...t, state: 'error', error: e.message }))
  }
}

let subscribed = false

export const analystStore = {
  get: () => turns,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  /** Call once at startup. */
  connect() {
    if (subscribed) return // lives for the whole renderer session
    subscribed = true
    window.terminal.onAnalystEvent(onEvent)
  },
  busy: () => turns.some(t => t.state === 'running'),
  send(text: string) {
    const question = text.trim()
    if (!question || analystStore.busy()) return
    const turnId = crypto.randomUUID()
    turns = [
      ...turns,
      {
        turnId,
        question,
        answer: '',
        statuses: [],
        artifacts: [],
        state: 'running',
      },
    ]
    for (const l of listeners) l()
    const { spec, pinned } = canvasStore.get()
    canvasStore.setComposing(true)
    void window.terminal
      .sendAnalyst({
        turnId,
        text: question,
        canvas: { spec, pinnedIds: [...pinned] },
      })
      .catch((err: unknown) =>
        onEvent({ turnId, type: 'error', message: String(err) })
      )
  },
}

export function useTurns(): Turn[] {
  return useSyncExternalStore(analystStore.subscribe, analystStore.get)
}
