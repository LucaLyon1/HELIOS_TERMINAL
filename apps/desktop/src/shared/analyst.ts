/** Analyst turn (System 2) + layout router (System 1) contracts shared by main, preload and renderer. */
import type { Spec } from '@json-render/core'

export const ANALYST_IPC = {
  send: 'analyst:send',
  event: 'analyst:event',
  routerStatus: 'router:status',
  getRouterStatus: 'router:get-status',
} as const

export type ActiveDomain = 'macro' | 'company' | 'portfolio' | 'mixed'
export type RouterBackend = 'local-laya' | 'hosted-jev' | 'llm-fallback'

/** docs/UI_CATALOG §3 */
export interface LayoutDecisionInput {
  userQuery: string
  activeDomain: ActiveDomain
  pinnedWidgetIds: string[]
  existingWidgets: Array<{
    widgetId: string
    componentType: string
    pinned: boolean
    span: 1 | 2 | 3
  }>
  availableSlots: number
  candidates: Array<{
    candidateId: string
    componentType: string
    artifactId?: string
    artifactTitle: string
    summaryStats: Record<string, unknown>
  }>
}

export interface PatchOp {
  op: 'add' | 'replace' | 'remove'
  path: string
  value?: unknown
}

/** docs/UI_CATALOG §3 */
export interface LayoutDecisionOutput {
  mode: 'patch' | 'replace_unpinned'
  selectedCandidateIds: string[]
  layoutPatch: PatchOp[]
  routerBackend: RouterBackend
  confidence?: number
}

export interface AnalystRequest {
  turnId: string
  text: string
  canvas: { spec: Spec | null; pinnedIds: string[] }
}

export interface ArtifactChip {
  artifactId: string
  title: string
  kind: string
}

export type StatusState = 'running' | 'done' | 'warn' | 'failed'

export type AnalystEvent =
  | {
      turnId: string
      type: 'status'
      id: string
      state: StatusState
      text: string
      ms?: number
    }
  | { turnId: string; type: 'text'; delta: string }
  | { turnId: string; type: 'artifacts'; items: ArtifactChip[] }
  | {
      turnId: string
      type: 'layout'
      decision: LayoutDecisionOutput
      newIds: string[]
    }
  | {
      turnId: string
      type: 'canvas'
      /** Close ops from close_cards (pinned never touched); empty → empty state. */
      ops: PatchOp[]
      closedIds: string[]
      empty: boolean
    }
  | { turnId: string; type: 'done'; ms: number }
  | { turnId: string; type: 'error'; message: string }

export interface RouterStatus {
  laya:
    | { state: 'disabled' }
    | {
        state: 'downloading'
        received: number
        total: number | null
        file: string
      }
    | { state: 'loading' }
    | { state: 'ready' }
    | { state: 'error'; message: string }
  /** Backend + mode of the last routed turn, for the status line (DESIGN §9.8). */
  last: {
    backend: RouterBackend
    mode: string
    cards: number
    confidence?: number
  } | null
}
