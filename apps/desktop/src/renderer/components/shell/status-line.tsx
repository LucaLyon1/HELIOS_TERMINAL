import type { BackendStatus } from 'shared/backend'

export function StatusLine({ status }: { status: BackendStatus }) {
  return (
    <footer className="flex h-5.5 shrink-0 items-center justify-between border-t border-line bg-bg-1 px-3 font-mono text-micro text-text-lo">
      <span>PHASE 0 · SHELL</span>
      <span>{status.url ?? '—'}</span>
    </footer>
  )
}
