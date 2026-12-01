import type { BackendStatus } from 'shared/backend'
import { BackendBadge } from './backend-badge'

// Phase 0 placeholders: labels only. Live values arrive in Phase 1 from
// /api/macro/pulse; the renderer never invents numbers.
const PLACEHOLDER_LABELS = [
  'US 10Y',
  'EURO AAA 10Y',
  'EUR/USD',
  'S&P 500',
  'EURO STOXX 50',
  'CAC 40',
]

export function PulseBar({
  status,
  onRetry,
}: {
  status: BackendStatus
  onRetry: () => void
}) {
  return (
    <section
      aria-label="Macro pulse bar"
      className="flex h-11 shrink-0 items-stretch border-b border-line bg-bg-1"
    >
      <div className="flex min-w-0 flex-1 divide-x divide-line overflow-x-auto">
        {PLACEHOLDER_LABELS.map(label => (
          <div
            className="flex min-w-33 shrink-0 flex-col justify-center px-3"
            key={label}
          >
            <span className="font-mono text-micro font-medium uppercase tracking-[0.08em] text-text-lo">
              {label}
            </span>
            <span className="num text-body font-medium text-text-lo">—</span>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 items-center border-l border-line px-3">
        <span className="rounded-sm border border-pink px-1 font-mono text-micro text-pink">
          MOCK
        </span>
      </div>
      <BackendBadge onRetry={onRetry} status={status} />
    </section>
  )
}
