/** FastAPI client. The base URL comes from the main process (dynamic port). */
import type { Artifact, DcfGrid } from './types'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly detail: string
  ) {
    super(message)
  }
}

async function baseUrl(): Promise<string> {
  const url = await window.terminal.getBackendUrl()
  if (!url)
    throw new ApiError('Python backend not connected', null, 'no backend URL')
  return url
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${await baseUrl()}${path}`
  let res: Response
  try {
    res = await fetch(url, init)
  } catch (err) {
    throw new ApiError(
      'Backend unreachable',
      null,
      `${url}: ${(err as Error).message}`
    )
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: unknown }
    const detail =
      typeof body.detail === 'string'
        ? body.detail
        : JSON.stringify(body.detail)
    throw new ApiError(
      `Request failed (HTTP ${res.status})`,
      res.status,
      `${path} · ${detail}`
    )
  }
  return (await res.json()) as T
}

export function getJson<T>(path: string): Promise<T> {
  return request<T>(path)
}

export function postJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

// Artifact ids are content-addressed, so a cached artifact never goes stale.
const artifactCache = new Map<string, Promise<Artifact>>()

export function fetchArtifact(id: string): Promise<Artifact> {
  let pending = artifactCache.get(id)
  if (!pending) {
    pending = getJson<Artifact>(`/api/artifacts/${encodeURIComponent(id)}`)
    pending.catch(() => artifactCache.delete(id)) // allow retry after a failure
    artifactCache.set(id, pending)
  }
  return pending
}

/** DCF slider recompute (percent values); returns a new grid, no artifact. */
export function recomputeDcf(
  ticker: string,
  inputs: { wacc: number; terminal_growth: number; growth: number }
): Promise<DcfGrid> {
  return postJson<DcfGrid>(
    `/api/equity/${encodeURIComponent(ticker)}/dcf/recompute`,
    inputs
  )
}
