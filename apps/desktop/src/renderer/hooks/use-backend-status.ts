import { useEffect, useState } from 'react'

import type { BackendStatus } from 'shared/backend'

const INITIAL: BackendStatus = {
  state: 'starting',
  url: null,
  port: null,
  log: [],
  error: null,
}

/** Live Python backend status pushed from the main process over the preload bridge. */
export function useBackendStatus(): BackendStatus {
  const [status, setStatus] = useState<BackendStatus | null>(null)

  useEffect(() => {
    const unsubscribe = window.terminal.onBackendStatus(setStatus)
    // Catch up on anything emitted before we subscribed; a pushed event wins.
    void window.terminal
      .getBackendStatus()
      .then(s => setStatus(prev => prev ?? s))
    return unsubscribe
  }, [])

  return status ?? INITIAL
}
