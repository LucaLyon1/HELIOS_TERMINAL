import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { app } from 'electron'
import treeKill from 'tree-kill'

import type { BackendStatus } from 'shared/backend'
import { ENVIRONMENT, PLATFORM } from 'shared/constants'
import { waitFor } from 'shared/utils'

const HOST = '127.0.0.1'
const DEV_PORT = 8000
const HEALTH_TIMEOUT_MS = 90_000 // the first `uv run` may have to sync the venv
const HEALTH_POLL_MS = 500
const HEALTH_REQUEST_TIMEOUT_MS = 2_000
const MONITOR_INTERVAL_MS = 5_000
const POSIX_KILL_GRACE_MS = 3_000
const KILL_WAIT_MS = 5_000

type Listener = (status: BackendStatus) => void

let child: ChildProcess | null = null
let monitor: NodeJS.Timeout | null = null
let startToken = 0 // bumped by stop/restart to cancel an in-flight start
let status: BackendStatus = {
  state: 'starting',
  url: null,
  port: null,
  log: [],
  error: null,
}
const listeners = new Set<Listener>()

export function getBackendStatus(): BackendStatus {
  return status
}

export function getBackendUrl(): string | null {
  return status.state === 'connected' ? status.url : null
}

export function onBackendStatus(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function startBackend(): Promise<void> {
  const token = ++startToken
  update({ state: 'starting', url: null, port: null, log: [], error: null })

  const skipSpawn = process.env.SKIP_PYTHON_SPAWN === '1'
  let port = DEV_PORT
  if (skipSpawn) {
    log(`SKIP_PYTHON_SPAWN=1 · expecting uvicorn on port ${port}`)
  } else {
    try {
      port = await pickPort()
    } catch (err) {
      fail(`no free localhost port: ${(err as Error).message}`)
      return
    }
    if (token !== startToken) return
    log(`port ${port}`)
  }

  const url = `http://${HOST}:${port}`
  update({ url, port })
  if (!skipSpawn) spawnUvicorn(port)

  log('waiting for /health …')
  const deadline = Date.now() + HEALTH_TIMEOUT_MS
  let lastProblem = 'no response'
  while (
    Date.now() < deadline &&
    token === startToken &&
    status.state === 'starting'
  ) {
    const probe = await probeHealth(url)
    if (token !== startToken || status.state !== 'starting') return
    if (probe.ok) {
      log('/health ok')
      log(`duckdb ok · ${probe.duckdbPath}`)
      update({ state: 'connected' })
      startMonitor(url, token)
      return
    }
    lastProblem = probe.problem
    await waitFor(HEALTH_POLL_MS)
  }

  if (token === startToken && status.state === 'starting') {
    fail(`/health not OK after ${HEALTH_TIMEOUT_MS / 1000}s: ${lastProblem}`)
  }
}

export async function stopBackend(): Promise<void> {
  startToken++
  stopMonitor()
  const proc = child
  child = null // detach first so the exit handler ignores this intentional stop
  if (!proc?.pid || proc.exitCode !== null || proc.signalCode !== null) return
  log(`stopping python process tree (pid ${proc.pid})`)
  await killTree(proc, proc.pid)
}

export async function restartBackend(): Promise<void> {
  await stopBackend()
  await startBackend()
}

/** Kill the Python tree on will-quit / SIGINT / SIGTERM so no uvicorn survives Electron. */
export function installBackendShutdownHooks(): void {
  app.on('will-quit', event => {
    if (!child) return
    event.preventDefault()
    void stopBackend().finally(() => app.quit())
  })

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void stopBackend().finally(() => app.exit(0))
    })
  }
}

function spawnUvicorn(port: number): void {
  // Dev/preview layout: <repo>/apps/desktop is the app path, the API lives in <repo>/apps/api.
  const apiDir = resolve(app.getAppPath(), '..', 'api')
  const args = [
    'run',
    'uvicorn',
    'app.main:app',
    '--host',
    HOST,
    '--port',
    String(port),
  ]
  log(`spawning uv ${args.join(' ')}`)

  const proc = spawn('uv', args, {
    cwd: apiDir,
    windowsHide: true,
    // POSIX: own process group, so the whole tree can be signalled via -pid.
    detached: !PLATFORM.IS_WINDOWS,
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
  })
  child = proc

  proc.stdout?.on('data', chunk => process.stdout.write(`[api] ${chunk}`))
  proc.stderr?.on('data', chunk => process.stderr.write(`[api] ${chunk}`))
  proc.on('error', err => {
    if (child !== proc) return
    child = null
    fail(`failed to spawn uv (is it on PATH?): ${err.message}`)
  })
  proc.on('exit', (code, signal) => {
    if (child !== proc) return
    child = null
    fail(`uvicorn exited unexpectedly (${signal ?? `code ${code}`})`)
  })
}

async function killTree(proc: ChildProcess, pid: number): Promise<void> {
  const exited = new Promise<void>(res => proc.once('exit', () => res()))

  if (PLATFORM.IS_WINDOWS) {
    // tree-kill runs `taskkill /pid <pid> /T /F`; fall back to calling it directly.
    if (await treeKillAsync(pid, 'SIGKILL')) await taskkill(pid)
    await Promise.race([exited, waitFor(KILL_WAIT_MS)])
    return
  }

  await treeKillAsync(pid, 'SIGTERM')
  const deadline = Date.now() + POSIX_KILL_GRACE_MS
  while (groupAlive(pid) && Date.now() < deadline) await waitFor(100)
  if (groupAlive(pid)) {
    await treeKillAsync(pid, 'SIGKILL')
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {
      // group already gone
    }
  }
  await Promise.race([exited, waitFor(KILL_WAIT_MS)])
}

function treeKillAsync(pid: number, signal: string): Promise<Error | null> {
  return new Promise(res => treeKill(pid, signal, err => res(err ?? null)))
}

function taskkill(pid: number): Promise<void> {
  return new Promise(res =>
    execFile(
      'taskkill',
      ['/PID', String(pid), '/T', '/F'],
      { windowsHide: true },
      () => res()
    )
  )
}

function groupAlive(pgid: number): boolean {
  try {
    process.kill(-pgid, 0)
    return true
  } catch {
    return false
  }
}

async function pickPort(): Promise<number> {
  if (ENVIRONMENT.IS_DEV && (await listenOnce(DEV_PORT)) !== null) {
    return DEV_PORT
  }
  if (ENVIRONMENT.IS_DEV) log(`port ${DEV_PORT} busy · using an ephemeral port`)
  const port = await listenOnce(0)
  if (port === null) throw new Error('could not bind 127.0.0.1')
  return port
}

/** Bind and release `port` on localhost; resolves the bound port, or null if unavailable. */
function listenOnce(port: number): Promise<number | null> {
  return new Promise(res => {
    const server = createServer()
    server.once('error', () => res(null))
    server.listen(port, HOST, () => {
      const address = server.address()
      const bound = typeof address === 'object' && address ? address.port : null
      server.close(() => res(bound))
    })
  })
}

type HealthProbe =
  | { ok: true; duckdbPath: string }
  | { ok: false; problem: string }

async function probeHealth(url: string): Promise<HealthProbe> {
  try {
    const res = await fetch(`${url}/health`, {
      signal: AbortSignal.timeout(HEALTH_REQUEST_TIMEOUT_MS),
    })
    const body = (await res.json()) as {
      duckdb?: { path?: string; error?: string | null }
    }
    if (res.ok) return { ok: true, duckdbPath: body.duckdb?.path ?? '?' }
    return {
      ok: false,
      problem: `HTTP ${res.status} ${body.duckdb?.error ?? ''}`.trim(),
    }
  } catch (err) {
    return { ok: false, problem: (err as Error).message }
  }
}

function startMonitor(url: string, token: number): void {
  stopMonitor()
  monitor = setInterval(async () => {
    const probe = await probeHealth(url)
    if (token !== startToken) return
    const next = probe.ok ? 'connected' : 'disconnected'
    if (next === status.state) return
    update({
      state: next,
      error: probe.ok ? null : `/health failed: ${probe.problem}`,
    })
  }, MONITOR_INTERVAL_MS)
}

function stopMonitor(): void {
  if (monitor) clearInterval(monitor)
  monitor = null
}

function fail(error: string): void {
  stopMonitor()
  log(`× ${error}`)
  update({ state: 'disconnected', error })
}

function log(line: string): void {
  console.log(`[python] ${line}`)
  update({ log: [...status.log, line] })
}

function update(patch: Partial<BackendStatus>): void {
  status = { ...status, ...patch }
  for (const listener of listeners) listener(status)
}
