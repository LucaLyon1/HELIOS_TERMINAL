import { useEffect, useRef, useState } from 'react'

import { CanvasView } from 'renderer/components/canvas/canvas-view'
import { buildDemoSpec } from 'renderer/components/canvas/demo-workspace'
import { cn } from 'renderer/lib/utils'
import { canvasStore, useCanvas } from 'renderer/state/canvas-store'
import type { BackendStatus } from 'shared/backend'
import { ENVIRONMENT } from 'shared/constants'

/** Zone C: Dynamic Research Canvas (DESIGN §6, §9, §12). */
export function ResearchCanvas({ status }: { status: BackendStatus }) {
  const down = status.state === 'disconnected'
  const canvas = useCanvas()
  const [demo, setDemo] = useState<'idle' | 'building' | string>('idle')

  const loadDemo = async () => {
    setDemo('building')
    try {
      const next = await buildDemoSpec()
      canvasStore.setSpec(next, next.elements[next.root].children ?? [])
      setDemo('idle')
    } catch (err) {
      setDemo(`Demo failed: ${(err as Error).message}`)
    }
  }

  const hasCards = !!canvas.spec?.root
  const connected = status.state === 'connected'

  // `npm run dev:demo`: preload the demo once the backend is healthy (no LLM call).
  const autoLoaded = useRef(false)
  useEffect(() => {
    if (!connected || autoLoaded.current) return
    autoLoaded.current = true
    window.terminal.getLaunchOptions().then(o => {
      if (o.demo && !canvasStore.get().spec) void loadDemo()
    })
  }, [connected])

  // Dev builds: Ctrl+Shift+D clears the canvas and rebuilds the demo (replays the
  // appearance animation).
  useEffect(() => {
    if (!ENVIRONMENT.IS_DEV) return
    const onKey = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        !e.shiftKey ||
        e.key.toLowerCase() !== 'd'
      )
        return
      e.preventDefault()
      canvasStore.clear()
      void loadDemo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <main aria-label="Research canvas" className="flex min-w-0 flex-1 flex-col">
      {down && (
        <div
          className="border-b border-danger bg-bg-2 px-4 py-2 text-body text-text-hi"
          role="alert"
        >
          Python backend unavailable — cards show last loaded data.
          {status.error && (
            <span className="ml-2 font-mono text-micro text-text-lo">
              {status.error}
            </span>
          )}
        </div>
      )}

      {hasCards || canvas.composing ? (
        <div
          className={cn('min-h-0 flex-1 overflow-y-auto', down && 'opacity-60')}
        >
          <CanvasView
            composing={canvas.composing}
            highlight={canvas.highlight}
            newIds={canvas.newIds}
            onClose={canvasStore.close}
            onTogglePin={canvasStore.togglePin}
            pinned={canvas.pinned}
            spec={canvas.spec}
          />
        </div>
      ) : (
        <div
          className={cn(
            'flex flex-1 flex-col items-center justify-center gap-2 p-4',
            down && 'opacity-60'
          )}
        >
          <span className="font-mono text-micro uppercase tracking-[0.08em] text-text-lo">
            Research canvas
          </span>
          <span className="text-lead text-text-mid">
            Ask a question in the rail to compose a workspace.
          </span>
          {ENVIRONMENT.IS_DEV && (
            <button
              className="mt-4 h-9 rounded-md border border-dashed border-line-strong px-4 font-mono text-micro text-text-mid hover:border-cyan-dim hover:text-text-hi disabled:opacity-40"
              data-testid="load-demo"
              disabled={status.state !== 'connected' || demo === 'building'}
              onClick={loadDemo}
              type="button"
            >
              {demo === 'building' ? 'COMPOSING…' : 'DEV · LOAD DEMO WORKSPACE'}
            </button>
          )}
          {demo !== 'idle' && demo !== 'building' && (
            <span className="font-mono text-micro text-danger">{demo}</span>
          )}
        </div>
      )}
    </main>
  )
}
