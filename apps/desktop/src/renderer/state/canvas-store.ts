/** Research Canvas state (Zone C): spec, pinned ids, NEW markers, composing flag. */
import { applySpecPatch, type Spec } from '@json-render/core'
import { useSyncExternalStore } from 'react'

import type { PatchOp } from 'shared/analyst'

export interface CanvasState {
  spec: Spec | null
  pinned: ReadonlySet<string>
  newIds: ReadonlySet<string>
  composing: boolean
  /** Artifact id briefly outlined when its chip is hovered in the rail (DESIGN §5). */
  highlight: string | null
  /** Name of the saved snapshot this canvas came from or was saved as (title bar). */
  workspaceName: string | null
}

let state: CanvasState = {
  spec: null,
  pinned: new Set(),
  newIds: new Set(),
  composing: false,
  highlight: null,
  workspaceName: null,
}
let highlightTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(patch: Partial<CanvasState>) {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

export const canvasStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  setSpec(spec: Spec, newIds: string[] = []) {
    set({ spec, newIds: new Set(newIds) })
  },
  /** Apply a router patch (RFC 6902). Pinned widgets are protected in main already. */
  applyPatch(ops: PatchOp[], newIds: string[]) {
    let next: Spec = structuredClone(state.spec ?? { root: '', elements: {} })
    for (const op of ops)
      next = applySpecPatch(next, op as Parameters<typeof applySpecPatch>[1])
    set({ spec: next, newIds: new Set(newIds), composing: false })
  },
  /** Replace the canvas with a saved snapshot. */
  restore(spec: Spec, pinnedIds: string[], name: string) {
    set({
      spec,
      pinned: new Set(pinnedIds),
      newIds: new Set(),
      composing: false,
      workspaceName: name,
    })
  },
  /** Back to the empty canvas (the analyst closed every card; nothing was pinned). */
  clear() {
    set({ spec: null, pinned: new Set(), newIds: new Set(), composing: false })
  },
  setWorkspaceName(workspaceName: string) {
    set({ workspaceName })
  },
  highlight(artifactId: string) {
    clearTimeout(highlightTimer)
    set({ highlight: artifactId })
    highlightTimer = setTimeout(() => set({ highlight: null }), 1200)
  },
  setComposing(composing: boolean) {
    set({ composing })
  },
  togglePin(id: string) {
    const pinned = new Set(state.pinned)
    pinned.has(id) ? pinned.delete(id) : pinned.add(id)
    set({ pinned })
  },
  /** The user may close any card, pinned or not (DESIGN §6.3). */
  close(id: string) {
    const spec = state.spec
    if (!spec) return
    const root = spec.elements[spec.root]
    const { [id]: _removed, ...elements } = spec.elements
    const pinned = new Set(state.pinned)
    pinned.delete(id)
    // Last card closed: back to the empty state (a lone section header is not a workspace).
    const remaining = (root.children ?? []).filter(
      k => k !== id && elements[k] && elements[k].type !== 'SectionHeader'
    )
    if (remaining.length === 0) return canvasStore.clear() // called unbound (onClose={canvasStore.close})
    set({
      spec: {
        ...spec,
        elements: {
          ...elements,
          [spec.root]: {
            ...root,
            children: (root.children ?? []).filter(k => k !== id),
          },
        },
      },
      pinned,
    })
  },
}

export function useCanvas(): CanvasState {
  return useSyncExternalStore(canvasStore.subscribe, canvasStore.get)
}
