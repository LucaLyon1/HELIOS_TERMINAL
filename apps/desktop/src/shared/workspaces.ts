/** Workspace snapshots (DESIGN §10, UI_CATALOG §1): saved canvas layouts. */
import type { Spec } from '@json-render/core'

export const WORKSPACE_IPC = {
  save: 'workspace:save',
  list: 'workspace:list',
  load: 'workspace:load',
} as const

export interface WorkspaceSnapshot {
  name: string
  spec: Spec
  pinnedIds: string[]
}

export interface WorkspaceListItem {
  name: string
  savedAt: string // ISO timestamp
  cards: number
  pinned: number
}
