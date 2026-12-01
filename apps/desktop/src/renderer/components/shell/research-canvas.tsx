import type { BackendStatus } from 'shared/backend'
import { cn } from 'renderer/lib/utils'

/** Zone C empty state (DESIGN §12). The json-render canvas lands in Phase 1. */
export function ResearchCanvas({ status }: { status: BackendStatus }) {
  const down = status.state === 'disconnected'

  return (
    <main aria-label="Research canvas" className="flex min-w-0 flex-1 flex-col">
      {down && (
        <div
          className="border-b border-danger bg-bg-2 px-4 py-2 text-body text-text-hi"
          role="alert"
        >
          Python backend unavailable
          {status.error && (
            <span className="ml-2 font-mono text-micro text-text-lo">
              {status.error}
            </span>
          )}
        </div>
      )}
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
      </div>
    </main>
  )
}
