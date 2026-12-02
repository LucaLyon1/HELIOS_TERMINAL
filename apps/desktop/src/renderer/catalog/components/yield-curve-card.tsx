import { LineStyle, type Time } from 'lightweight-charts'
import { Chart, LineSeries } from 'lightweight-charts-react-components'
import { useMemo } from 'react'

import { baseChartOptions } from 'renderer/components/charts/chart-theme'
import { BodyError, BodySkeleton } from 'renderer/components/canvas/body-states'
import { useArtifact } from 'renderer/hooks/use-artifact'
import { readTokens, withAlpha } from 'renderer/lib/tokens'
import type { YieldCurveData } from 'renderer/lib/types'
import type { PropsOf } from 'shared/catalogSchema'

const REGION_COLOR = ['cyan', 'amber'] as const

export function YieldCurveCard({
  props,
}: {
  props: PropsOf<'YieldCurveCard'>
}) {
  const state = useArtifact(props.artifactId)
  const t = useMemo(readTokens, [])

  if (state.status === 'loading') return <BodySkeleton shape="chart" />
  if (state.status === 'error')
    return (
      <BodyError
        detail={state.detail}
        message={state.message}
        onRetry={state.retry}
      />
    )

  const data = state.artifact.data as unknown as YieldCurveData
  const stats = state.artifact.summary_stats as Record<
    string,
    Record<string, string>
  >
  const regions = [...new Set(data.curves.map(c => c.region))]
  const unavailable =
    (state.artifact.summary_stats.unavailable as
      | Array<{ region: string }>
      | undefined) ?? []
  // props.curves selects which curves to draw; fall back to all if none match.
  const wanted = data.curves.filter(c =>
    props.curves.some(p => p.label === c.label && p.dateLabel === c.date_label)
  )
  const curves = wanted.length > 0 ? wanted : data.curves

  // DESIGN §7.3: tenors evenly spaced by category, not by maturity. The price-based
  // OptionsChart hard-codes numeric tick labels, so plot tenor i on placeholder date
  // slot i (the time scale spaces points by index) and label slots with tenors.
  const slot = (i: number) => `2000-01-${String(i + 1).padStart(2, '0')}`
  const tenorAt = new Map(data.tenors.map((tenor, i) => [slot(i), tenor]))
  const label = (time: Time) => tenorAt.get(String(time)) ?? ''
  const base = baseChartOptions(t, { left: false, right: true })
  const options = {
    ...base,
    localization: { locale: 'en-US', timeFormatter: label },
    timeScale: {
      ...base.timeScale,
      tickMarkFormatter: label,
      fixLeftEdge: true,
      fixRightEdge: true,
    },
  }

  return (
    <div className="flex h-75 flex-col gap-2 p-3">
      <ul className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-micro text-text-mid">
        {curves.map(c => {
          const color = t[REGION_COLOR[regions.indexOf(c.region) % 2]]
          return (
            <li
              className="flex items-center gap-1.5"
              key={`${c.region}-${c.which}`}
            >
              <span
                aria-hidden
                className="w-3 border-t-2"
                style={{
                  borderColor: color,
                  borderStyle: c.which === 'current' ? 'solid' : 'dashed',
                  opacity: c.which === 'current' ? 1 : 0.6,
                }}
              />
              {c.label} · {c.date_label}
            </li>
          )
        })}
      </ul>
      <div className="min-h-0 flex-1">
        <Chart
          containerProps={{ className: 'h-full w-full' }}
          options={options}
        >
          {curves.map(c => {
            const color = t[REGION_COLOR[regions.indexOf(c.region) % 2]]
            const current = c.which === 'current'
            return (
              <LineSeries
                data={c.values.map((value, i) => ({ time: slot(i), value }))}
                key={`${c.region}-${c.which}`}
                options={{
                  color: current ? color : withAlpha(color, 0.6),
                  lineWidth: current ? 2 : 1,
                  lineStyle: current ? LineStyle.Solid : LineStyle.Dashed,
                  pointMarkersVisible: current,
                  pointMarkersRadius: 2,
                  priceLineVisible: false,
                  lastValueVisible: current,
                }}
              />
            )
          })}
        </Chart>
      </div>
      <div className="flex gap-4 border-t border-line pt-2 font-mono text-micro text-text-lo">
        {regions.map(r => (
          <span key={r}>
            {stats[r]?.label ?? r} 2s10s{' '}
            <span className="text-text-hi">{stats[r]?.['2s10s'] ?? '—'}</span>
            {stats[r]?.['2s10s_1y_ago'] && (
              <> · 1Y ago {stats[r]['2s10s_1y_ago']}</>
            )}
          </span>
        ))}
        {unavailable.map(u => (
          <span className="text-amber" key={u.region}>
            {u.region} curve unavailable
          </span>
        ))}
      </div>
    </div>
  )
}
