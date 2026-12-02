import { useCallback, useEffect, useState } from 'react'

import { ApiError, cachedArtifact, fetchArtifact } from 'renderer/lib/api'
import type { Artifact } from 'renderer/lib/types'

export type ArtifactState =
  | { status: 'loading' }
  | { status: 'ready'; artifact: Artifact }
  | { status: 'error'; message: string; detail: string }

/** Fetch an artifact's full payload (arrays included) for rendering. */
export function useArtifact(
  id: string | undefined
): ArtifactState & { retry: () => void } {
  // Prefetched artifacts render immediately: no skeleton frame, no size change later.
  const [state, setState] = useState<ArtifactState>(() => {
    const hit = id ? cachedArtifact(id) : undefined
    return hit ? { status: 'ready', artifact: hit } : { status: 'loading' }
  })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id) return
    const hit = cachedArtifact(id)
    if (hit) {
      setState({ status: 'ready', artifact: hit })
      return
    }
    let live = true
    setState({ status: 'loading' })
    fetchArtifact(id).then(
      artifact => live && setState({ status: 'ready', artifact }),
      (err: unknown) => {
        if (!live) return
        const e =
          err instanceof ApiError ? err : new ApiError(String(err), null, '')
        setState({ status: 'error', message: e.message, detail: e.detail })
      }
    )
    return () => {
      live = false
    }
  }, [id, attempt])

  const retry = useCallback(() => setAttempt(n => n + 1), [])
  return { ...state, retry }
}
