import { useCallback, useEffect, useState } from 'react'

import { ApiError, fetchArtifact } from 'renderer/lib/api'
import type { Artifact } from 'renderer/lib/types'

export type ArtifactState =
  | { status: 'loading' }
  | { status: 'ready'; artifact: Artifact }
  | { status: 'error'; message: string; detail: string }

/** Fetch an artifact's full payload (arrays included) for rendering. */
export function useArtifact(
  id: string | undefined
): ArtifactState & { retry: () => void } {
  const [state, setState] = useState<ArtifactState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id) return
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
