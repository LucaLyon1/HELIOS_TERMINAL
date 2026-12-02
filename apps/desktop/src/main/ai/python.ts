/** Main-process client for the Python sidecar (dynamic port from pythonManager). */
import { getBackendUrl } from '../pythonManager'

export async function callPython<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const base = getBackendUrl()
  if (!base) throw new Error('Python backend not connected')
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(120_000),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: unknown }
    const detail =
      typeof body.detail === 'string'
        ? body.detail
        : JSON.stringify(body.detail)
    throw new Error(`HTTP ${res.status}: ${detail}`)
  }
  return (await res.json()) as T
}
