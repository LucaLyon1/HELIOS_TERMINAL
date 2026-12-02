import type { MouseEventParams, SeriesType, Time } from 'lightweight-charts'
import { LineStyle } from 'lightweight-charts'
import {
  AreaSeries,
  Chart,
  HistogramSeries,
  LineSeries,
  PriceLine,
  type SeriesApiRef,
  TimeScale,
  TimeScaleFitContentTrigger,
} from 'lightweight-charts-react-components'
import { useMemo, useRef, useState } from 'react'

import {
  baseChartOptions,
  seriesColor,
} from 'renderer/components/charts/chart-theme'
import { BodyError, BodySkeleton } from 'renderer/components/canvas/body-states'
import { useArtifact } from 'renderer/hooks/use-artifact'
import { cn } from 'renderer/lib/utils'
import { readTokens, withAlpha } from 'renderer/lib/tokens'
import type { TimeseriesData } from 'renderer/lib/types'
import type { PropsOf } from 'shared/catalogSchema'

const TIMEFRAMES = ['1Y', '3Y', '5Y', '10Y', 'MAX'] as const
type Timeframe = (typeof TIMEFRAMES)[number]

/** First visible date for a timeframe (view window only, values untouched). */
function cutoff(lastDate: string, tf: Timeframe): string {
  if (tf === 'MAX') return ''
  const d = new Date(`${lastDate}T00:00:00Z`)
  d.setUTCFullYear(d.getUTCFullYear() - Number.parseInt(tf, 10))
  return d.toISOString().slice(0, 10)
}

interface Hover {
  time: string
  rows: Array<{ label: string; color: string; value: string }>
}

export function TimeSeriesChartCard({
  props,
}: {
  props: PropsOf<'TimeSeriesChartCard'>
}) {
  const state = useArtifact(props.artifactId)
  const [tf, setTf] = useState<Timeframe>(props.defaultTimeframe)
  const [hover, setHover] = useState<Hover | null>(null)
  const refs = useRef(new Map<string, SeriesApiRef<SeriesType> | null>())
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

  const data = state.artifact.data as unknown as TimeseriesData
  const unavailable =
    (state.artifact.summary_stats.unavailable as
      | Array<{ key: string }>
      | undefined) ?? []
  const lines = props.series.flatMap((s, i) => {
    const found = data.series.find(d => d.key === s.key)
    return found
      ? [
          {
            ...s,
            unit: found.unit,
            points: found.points,
            color: seriesColor(t, i, s.color),
          },
        ]
      : []
  })
  if (lines.length === 0)
    return (
      <BodyError
        detail={`series keys: ${props.series.map(s => s.key).join(', ')}`}
        message="Series not found in artifact"
      />
    )

  // ISO dates sort lexically; the latest last-observation anchors the timeframe.
  const lastDate =
    lines
      .map(l => l.points.at(-1)?.[0] ?? '')
      .sort()
      .at(-1) ?? ''

  const from = cutoff(lastDate, tf)
  const hasLeft = lines.some(l => l.axis === 'left')
  const hasRight = lines.some(l => l.axis !== 'left')
  const options = baseChartOptions(t, { left: hasLeft, right: hasRight })

  const onCrosshairMove = (param: MouseEventParams<Time>) => {
    if (!param.time || !param.point) return setHover(null)
    const rows = lines.flatMap(l => {
      const api = refs.current.get(l.key)?.api()
      const point = api ? param.seriesData.get(api) : undefined
      if (
        !api ||
        !point ||
        !('value' in point) ||
        typeof point.value !== 'number'
      )
        return []
      return [
        {
          label: l.label,
          color: l.color,
          value: api.priceFormatter().format(point.value),
        },
      ]
    })
    setHover({ time: String(param.time), rows })
  }

  return (
    <div className="flex h-80 flex-col gap-2 p-3">
      <div className="flex items-center justify-between gap-3">
        <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 font-mono text-micro text-text-mid">
          {lines.map(l => (
            <li className="flex items-center gap-1.5" key={l.key}>
              <span
                aria-hidden
                className="h-0.5 w-3"
                style={{ background: l.color }}
              />
              {l.label}
              <span className="text-text-lo">{l.unit}</span>
            </li>
          ))}
          {unavailable.map(u => (
            <li className="text-amber" key={u.key}>
              {u.key} unavailable
            </li>
          ))}
        </ul>
        <fieldset className="m-0 flex min-w-0 shrink-0 rounded-sm border border-line p-0">
          <legend className="sr-only">Timeframe</legend>
          {TIMEFRAMES.map(f => (
            <button
              aria-pressed={f === tf}
              className={cn(
                'h-6 px-2 font-mono text-micro text-text-lo hover:text-text-hi',
                f === tf && 'bg-bg-3 text-cyan hover:text-cyan'
              )}
              key={f}
              onClick={() => setTf(f)}
              type="button"
            >
              {f}
            </button>
          ))}
        </fieldset>
      </div>

      <div className="relative min-h-0 flex-1">
        <Chart
          containerProps={{ className: 'h-full w-full' }}
          onCrosshairMove={onCrosshairMove}
          options={options}
        >
          {lines.map((l, i) => {
            const points = l.points.filter(p => p[0] >= from)
            const common = {
              ref: (r: SeriesApiRef<SeriesType> | null) =>
                void refs.current.set(l.key, r),
            }
            const scale = {
              priceScaleId: l.axis === 'left' ? 'left' : 'right',
              priceLineVisible: false,
            }
            const zero = props.showZeroLine && i === 0 && (
              <PriceLine
                options={{
                  color: withAlpha(t['text-lo'], 0.5),
                  lineWidth: 1,
                  lineStyle: LineStyle.Solid,
                  axisLabelVisible: false,
                }}
                price={0}
              />
            )
            if (props.chartMode === 'histogram')
              return (
                <HistogramSeries
                  {...common}
                  data={points.map(([time, value]) => ({
                    time,
                    value,
                    color: withAlpha(
                      value >= 0 ? t.positive : t.negative,
                      0.85
                    ),
                  }))}
                  key={l.key}
                  options={scale}
                >
                  {zero}
                </HistogramSeries>
              )
            const series = points.map(([time, value]) => ({ time, value }))
            if (props.chartMode === 'area')
              return (
                <AreaSeries
                  {...common}
                  data={series}
                  key={l.key}
                  options={{
                    ...scale,
                    lineColor: l.color,
                    topColor: withAlpha(l.color, 0.2),
                    bottomColor: withAlpha(l.color, 0),
                    lineWidth: i === 0 ? 2 : 1,
                  }}
                >
                  {zero}
                </AreaSeries>
              )
            return (
              <LineSeries
                {...common}
                data={series}
                key={l.key}
                options={{
                  ...scale,
                  color: l.color,
                  lineWidth: i === 0 ? 2 : 1,
                }}
              >
                {zero}
              </LineSeries>
            )
          })}
          <TimeScale>
            <TimeScaleFitContentTrigger deps={[tf]} />
          </TimeScale>
        </Chart>
        {hover && hover.rows.length > 0 && (
          <div className="pointer-events-none absolute top-1 left-1 z-10 rounded-md border border-line-strong bg-bg-3 px-2 py-1 font-mono text-micro text-text-mid shadow-popover">
            <div className="text-text-lo">{hover.time}</div>
            {hover.rows.map(r => (
              <div className="flex items-center gap-1.5" key={r.label}>
                <span
                  aria-hidden
                  className="size-1.5 rounded-full"
                  style={{ background: r.color }}
                />
                <span>{r.label}</span>
                <span className="ml-auto pl-3 text-text-hi">{r.value}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="sr-only">
        {lines
          .map(l => `${l.label}: last observation ${l.points.at(-1)?.[0]}`)
          .join('; ')}
      </p>
    </div>
  )
}
