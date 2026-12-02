import { useEffect, useState } from 'react'

import type { RouterStatus } from 'shared/analyst'

export function useRouterStatus(): RouterStatus | null {
  const [status, setStatus] = useState<RouterStatus | null>(null)
  useEffect(() => {
    const off = window.terminal.onRouterStatus(setStatus)
    void window.terminal
      .getRouterStatus()
      .then(s => setStatus(prev => prev ?? s))
    return off
  }, [])
  return status
}
