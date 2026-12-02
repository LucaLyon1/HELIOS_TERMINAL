import { useEffect, useState } from 'react'

import { ApiError, getJson } from 'renderer/lib/api'
import type { PulseItem } from 'renderer/lib/types'
import type { BackendState } from 'shared/backend'

const REFRESH_MS = 60_000

export type PulseState =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; items: PulseItem[] }
  | { status: 'error'; message: string }

/** Pulse bar data; refreshes every minute while the backend is connected. */
export function usePulse(backend: BackendState): PulseState {
  const [state, setState] = useState<PulseState>({ status: 'idle' })

  useEffect(() => {
    if (backend !== 'connected') return
    let live = true
    const load = () =>
      getJson<PulseItem[]>('/api/macro/pulse').then(
        items => live && setState({ status: 'ready', items }),
        (err: unknown) =>
          live &&
          setState(prev =>
            // keep the last good values on a failed refresh
            prev.status === 'ready'
              ? prev
              : {
                  status: 'error',
                  message: err instanceof ApiError ? err.detail : String(err),
                }
          )
      )
    setState(prev => (prev.status === 'ready' ? prev : { status: 'loading' }))
    void load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [backend])

  return state
}
