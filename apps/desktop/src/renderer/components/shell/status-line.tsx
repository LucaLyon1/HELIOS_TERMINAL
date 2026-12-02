import { useRouterStatus } from 'renderer/hooks/use-router-status'
import { cn } from 'renderer/lib/utils'
import type { RouterStatus } from 'shared/analyst'
import type { BackendStatus } from 'shared/backend'

function layaLabel(laya: RouterStatus['laya']): { text: string; tone: string } {
  switch (laya.state) {
    case 'disabled':
      return { text: 'LAYA OFF', tone: 'text-text-lo' }
    case 'downloading':
      return {
        text: laya.total
          ? `LAYA ↓ ${Math.floor((laya.received / laya.total) * 100)}%`
          : 'LAYA ↓',
        tone: 'text-cyan',
      }
    case 'loading':
      return { text: 'LAYA LOADING', tone: 'text-cyan' }
    case 'ready':
      return { text: 'LAYA READY', tone: 'text-positive' }
    case 'error':
      return { text: 'LAYA ERROR', tone: 'text-amber' }
  }
}

/** Status line (DESIGN §3, §9.8): router backend + mode of the last turn. */
export function StatusLine({ status }: { status: BackendStatus }) {
  const router = useRouterStatus()
  const laya = router ? layaLabel(router.laya) : null
  const last = router?.last

  return (
    <footer className="flex h-5.5 shrink-0 items-center gap-4 border-t border-line bg-bg-1 px-3 font-mono text-micro text-text-lo">
      <span>PHASE 1</span>
      <span data-testid="router-last">
        {last
          ? `${last.backend} · ${last.mode} · ${last.cards} cards${last.confidence != null ? ` · ${last.confidence.toFixed(2)} conf` : ''}`
          : 'router idle'}
      </span>
      {laya && (
        <span
          className={cn(laya.tone)}
          data-testid="laya-status"
          title={
            router?.laya.state === 'error' ? router.laya.message : undefined
          }
        >
          {laya.text}
        </span>
      )}
      <span className="ml-auto">{status.url ?? '—'}</span>
    </footer>
  )
}

/** 2px progress bar under the pulse bar while the Laya bundle downloads (DESIGN §12). */
export function LayaProgress() {
  const router = useRouterStatus()
  const laya = router?.laya
  if (laya?.state !== 'downloading' && laya?.state !== 'loading') return null
  const pct =
    laya.state === 'downloading' && laya.total
      ? (laya.received / laya.total) * 100
      : 100
  return (
    <div aria-hidden className="h-0.5 shrink-0 bg-bg-1">
      <div
        className="h-full bg-cyan transition-[width] duration-200"
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}
