import { usePulse } from 'renderer/hooks/use-pulse'
import type { BackendStatus } from 'shared/backend'
import { BackendBadge } from './backend-badge'
import { PulseItem } from './pulse-item'

// Placeholder labels until the first /api/macro/pulse response arrives.
const LABELS = [
  'US 10Y',
  'EURO AAA 10Y',
  'EUR/USD',
  'S&P 500',
  'EURO STOXX 50',
  'CAC 40',
]

/** Fixed Zone A (DESIGN §4). Values, deltas and sentiment all come from Python. */
export function PulseBar({
  status,
  onRetry,
}: {
  status: BackendStatus
  onRetry: () => void
}) {
  const pulse = usePulse(status.state)
  const items = pulse.status === 'ready' ? pulse.items : null

  return (
    <section
      aria-label="Macro pulse bar"
      className="flex h-11 shrink-0 items-stretch border-b border-line bg-bg-1"
    >
      <div
        aria-live="polite"
        className="flex min-w-0 flex-1 divide-x divide-line overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]"
      >
        {items
          ? items.map(item => (
              <PulseItem item={item} key={item.key} label={item.label} />
            ))
          : LABELS.map(label => (
              <PulseItem item={undefined} key={label} label={label} />
            ))}
      </div>
      {pulse.status === 'error' && (
        <div
          className="flex shrink-0 items-center border-l border-line px-3 font-mono text-micro text-danger"
          title={pulse.message}
        >
          PULSE ERROR
        </div>
      )}
      <BackendBadge onRetry={onRetry} status={status} />
    </section>
  )
}
