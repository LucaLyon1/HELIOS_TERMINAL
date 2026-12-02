import { Sparkline } from 'renderer/components/data/sparkline'
import { useArtifact } from 'renderer/hooks/use-artifact'
import { cn } from 'renderer/lib/utils'
import type { Point } from 'renderer/lib/types'
import type { PropsOf } from 'shared/catalogSchema'

export const TREND_GLYPH = { up: '▲', down: '▼', flat: '▬' } as const
export const SENTIMENT_TEXT = {
  positive: 'text-positive',
  negative: 'text-negative',
  neutral: 'text-neutral',
} as const

/** DESIGN §7.1: trend sets the glyph, sentiment sets the colour; never derived from each other. */
export function KpiStatCard({ props }: { props: PropsOf<'KpiStatCard'> }) {
  const state = useArtifact(
    props.sparklineSeriesKey ? props.artifactId : undefined
  )
  const spark =
    state.status === 'ready' && props.sparklineSeriesKey
      ? (state.artifact.data[props.sparklineSeriesKey] as Point[] | undefined)
      : undefined

  return (
    <div className="flex h-28 flex-col justify-between p-3">
      <span className="font-mono text-micro font-medium uppercase tracking-[0.08em] text-text-lo">
        {props.label}
      </span>
      <span className="num text-kpi font-medium text-text-hi">
        {props.valueFormatted}
      </span>
      <span className={cn('num text-table', SENTIMENT_TEXT[props.sentiment])}>
        <span aria-hidden>{TREND_GLYPH[props.trend]}</span>
        <span className="sr-only">trend {props.trend}</span>{' '}
        {props.deltaFormatted ?? ''}
      </span>
      {spark && (
        <Sparkline
          className="h-4 w-full"
          points={spark}
          sentiment={props.sentiment}
        />
      )}
    </div>
  )
}
