export type BackendState = 'starting' | 'connected' | 'disconnected'

export interface BackendStatus {
  state: BackendState
  /** http://127.0.0.1:<port>, known once a port has been chosen */
  url: string | null
  port: number | null
  /** Real pythonManager startup steps, shown by the boot sequence */
  log: string[]
  error: string | null
}

export const BACKEND_IPC = {
  getUrl: 'backend:get-url',
  getStatus: 'backend:get-status',
  restart: 'backend:restart',
  status: 'backend:status',
  /** Dev launch flags (e.g. TERMINAL_DEMO=1 from `npm run dev:demo`). */
  launchOptions: 'app:launch-options',
} as const

export interface LaunchOptions {
  /** Preload the demo workspace once the backend is healthy (no LLM involved). */
  demo: boolean
}
