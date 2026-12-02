import { BodyError, BodySkeleton } from 'renderer/components/canvas/body-states'
import { useArtifact } from 'renderer/hooks/use-artifact'
import type { HealthData } from 'renderer/lib/types'
import { cn } from 'renderer/lib/utils'
import type { PropsOf } from 'shared/catalogSchema'

/** Segment colour follows the score band Python assigned (DESIGN §7.7). */
function segmentClass(band: number): string {
  if (band >= 4) return 'bg-positive'
  if (band === 3) return 'bg-amber'
  return 'bg-negative'
}

/** metric · value · 5-step segmented meter · label. */
export function CompanyHealthScorecard({
  props,
}: {
  props: PropsOf<'CompanyHealthScorecard'>
}) {
  const state = useArtifact(props.artifactId)
  if (state.status === 'loading') return <BodySkeleton shape="table" />
  if (state.status === 'error')
    return (
      <BodyError
        detail={state.detail}
        message={state.message}
        onRetry={state.retry}
      />
    )
  const data = state.artifact.data as unknown as HealthData

  return (
    <ul className="flex flex-col px-3 py-2">
      {data.metrics.map(m => {
        const band = m.band ?? 0 // Python decides; e.g. n/m negative EBITDA is band 1
        return (
          <li
            className="grid h-8 grid-cols-[1fr_auto_auto_3.5rem] items-center gap-3 border-b border-line last:border-b-0"
            key={m.key}
            title={m.reason ?? undefined}
          >
            <span className="truncate text-table text-text-mid">{m.label}</span>
            <span
              className={cn(
                'font-mono text-table tabular-nums',
                m.status === 'ok' ? 'text-text-hi' : 'text-text-lo'
              )}
            >
              {m.display}
            </span>
            <span
              aria-label={band ? `band ${band} of 5` : 'no band'}
              className="flex gap-0.5"
              role="img"
            >
              {[1, 2, 3, 4, 5].map(i => (
                <span
                  className={cn(
                    'h-2.5 w-3 rounded-[1px]',
                    i <= band ? segmentClass(band) : 'bg-bg-3'
                  )}
                  key={i}
                />
              ))}
            </span>
            <span className="text-right font-mono text-micro uppercase text-text-lo">
              {m.band_label ?? (m.status === 'unavailable' ? 'n/a' : 'n/m')}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
