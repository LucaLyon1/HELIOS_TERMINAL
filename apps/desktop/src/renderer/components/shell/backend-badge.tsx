import type { BackendStatus } from 'shared/backend'
import { cn } from 'renderer/lib/utils'

const BASE =
  'app-no-drag flex h-full shrink-0 items-center gap-2 border-l border-line px-3 font-mono text-micro tracking-[0.08em]'

function Dot({ className }: { className: string }) {
  return <span aria-hidden className={cn('size-1.5 rounded-full', className)} />
}

export function BackendBadge({
  status,
  onRetry,
}: {
  status: BackendStatus
  onRetry: () => void
}) {
  if (status.state === 'disconnected') {
    return (
      <button
        className={cn(BASE, 'text-danger hover:bg-bg-2')}
        data-state="disconnected"
        data-testid="backend-badge"
        onClick={onRetry}
        title={status.error ?? undefined}
        type="button"
      >
        <Dot className="bg-danger" />
        BACKEND DOWN · RETRY
      </button>
    )
  }

  const connected = status.state === 'connected'
  return (
    <div
      className={cn(BASE, connected ? 'text-positive' : 'text-amber')}
      data-state={status.state}
      data-testid="backend-badge"
      role="status"
      title={status.url ?? undefined}
    >
      <Dot
        className={
          connected ? 'bg-positive' : 'bg-amber motion-safe:animate-pulse'
        }
      />
      {connected ? `CONNECTED :${status.port}` : 'STARTING PYTHON…'}
    </div>
  )
}
