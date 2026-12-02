import * as Slider from '@radix-ui/react-slider'
import { RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { BodyError, BodySkeleton } from 'renderer/components/canvas/body-states'
import { useArtifact } from 'renderer/hooks/use-artifact'
import { ApiError, recomputeDcf } from 'renderer/lib/api'
import type { DcfGrid } from 'renderer/lib/types'
import { cn } from 'renderer/lib/utils'
import type { PropsOf } from 'shared/catalogSchema'

type InputKey = 'wacc' | 'terminal_growth' | 'growth'
type Inputs = DcfGrid['inputs']

const SLIDERS: Array<{ key: InputKey; label: string; step: number }> = [
  { key: 'wacc', label: 'WACC', step: 0.25 },
  { key: 'terminal_growth', label: 'Terminal growth', step: 0.25 },
  { key: 'growth', label: 'Stage-1 growth (5Y)', step: 0.5 },
]

/**
 * Heatmap colour from Python's upside (value / price − 1). Presentation only:
 * the displayed numbers are Python's strings (DESIGN §7.7, design §3).
 */
function cellTone(upside: number | null): string {
  if (upside == null) return 'bg-bg-2'
  if (upside <= -0.3) return 'bg-negative/40'
  if (upside <= -0.1) return 'bg-negative/20'
  if (upside < 0.1) return 'bg-bg-2'
  if (upside < 0.3) return 'bg-positive/20'
  return 'bg-positive/40'
}

function DcfSlider({
  label,
  value,
  bounds,
  step,
  onChange,
  onCommit,
}: {
  label: string
  value: number
  bounds: [number, number]
  step: number
  onChange: (v: number) => void
  onCommit: (v: number) => void
}) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr_3.5rem] items-center gap-3">
      <span className="font-mono text-micro uppercase text-text-lo">
        {label}
      </span>
      <Slider.Root
        className="relative flex h-4 touch-none select-none items-center"
        max={bounds[1]}
        min={bounds[0]}
        onValueChange={([v]) => onChange(v)}
        onValueCommit={([v]) => onCommit(v)}
        step={step}
        value={[value]}
      >
        <Slider.Track className="relative h-0.5 grow rounded-full bg-line-strong">
          <Slider.Range className="absolute h-full rounded-full bg-cyan-dim" />
        </Slider.Track>
        <Slider.Thumb
          aria-label={label}
          className="block size-3 rounded-full border border-bg-0 bg-cyan outline-none focus-visible:ring-2 focus-visible:ring-cyan-dim"
        />
      </Slider.Root>
      {/* The slider's own position, not a computed figure. */}
      <span className="text-right font-mono text-table tabular-nums text-text-hi">
        {value.toFixed(2)}%
      </span>
    </div>
  )
}

/** WACC × terminal-growth grid with sliders recomputed by Python (DESIGN §7.7). */
export function DCFMatrixCard({ props }: { props: PropsOf<'DCFMatrixCard'> }) {
  const state = useArtifact(props.artifactId)
  const base =
    state.status === 'ready'
      ? (state.artifact.data as unknown as DcfGrid)
      : null
  const price =
    state.status === 'ready'
      ? String(state.artifact.summary_stats.price ?? '—')
      : '—'

  const [grid, setGrid] = useState<DcfGrid | null>(null)
  const [inputs, setInputs] = useState<Inputs | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    if (base) {
      setGrid(base)
      setInputs(base.inputs)
    }
  }, [base])

  if (state.status === 'loading' || !grid || !inputs || !base)
    return state.status === 'error' ? (
      <BodyError
        detail={state.detail}
        message={state.message}
        onRetry={state.retry}
      />
    ) : (
      <BodySkeleton shape="table" />
    )

  const commit = async (next: Inputs) => {
    const mine = ++seq.current
    setPending(true)
    setError(null)
    try {
      const res = await recomputeDcf(props.ticker, next)
      if (mine === seq.current) setGrid(res) // drop out-of-order replies
    } catch (err) {
      if (mine === seq.current)
        setError(
          err instanceof ApiError ? err.detail || err.message : String(err)
        )
    } finally {
      if (mine === seq.current) setPending(false)
    }
  }

  const changed = SLIDERS.some(s => inputs[s.key] !== base.inputs[s.key])
  const reset = () => {
    seq.current++ // ignore any in-flight recompute
    setInputs(base.inputs)
    setGrid(base)
    setPending(false)
    setError(null)
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-baseline gap-6">
        {[
          ['Value / share', grid.value_display],
          ['Price', price],
          ['Upside', grid.upside_display],
        ].map(([k, v]) => (
          <div className="flex flex-col" key={k}>
            <span className="font-mono text-micro uppercase text-text-lo">
              {k}
            </span>
            <span
              className={cn(
                'font-mono text-lead tabular-nums text-text-hi',
                k === 'Upside' &&
                  grid.upside != null &&
                  (grid.upside < 0 ? 'text-negative' : 'text-positive')
              )}
            >
              {v}
            </span>
          </div>
        ))}
        <button
          className="ml-auto flex items-center gap-1 font-mono text-micro uppercase text-text-lo hover:text-text-hi disabled:opacity-40"
          disabled={!changed}
          onClick={reset}
          title="Back to the analyst's base case (slider changes are not saved with the workspace)"
          type="button"
        >
          <RotateCcw aria-hidden className="size-3" /> Reset
        </button>
      </div>

      <table
        aria-busy={pending}
        className={cn(
          'w-full border-collapse transition-opacity duration-[120ms]',
          pending && 'animate-pulse opacity-60'
        )}
      >
        <thead>
          <tr>
            <th className="h-7 pr-2 text-left font-mono text-micro font-medium uppercase text-text-lo">
              WACC ↓ · g →
            </th>
            {grid.growth_labels.map(g => (
              <th
                className="h-7 px-2 text-right font-mono text-micro font-medium text-text-lo"
                key={g}
              >
                {g}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.cells.map((row, r) => (
            <tr key={grid.wacc_labels[r]}>
              <th className="pr-2 text-left font-mono text-micro font-medium text-text-lo">
                {grid.wacc_labels[r]}
              </th>
              {row.map((c, col) => (
                <td
                  className={cn(
                    'h-8 border border-bg-1 px-2 text-right font-mono text-table tabular-nums',
                    c.value == null
                      ? 'bg-bg-2 text-text-lo'
                      : cn(cellTone(c.upside), 'text-text-hi'),
                    r === grid.base.row &&
                      col === grid.base.col &&
                      'outline outline-1 -outline-offset-1 outline-cyan'
                  )}
                  key={grid.growth_labels[col]}
                  title={
                    c.value == null
                      ? c.reason
                      : c.upside != null
                        ? `${c.upside_display} vs price`
                        : undefined
                  }
                >
                  {c.display}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-col gap-2">
        {SLIDERS.map(s => (
          <DcfSlider
            bounds={base.bounds[s.key]}
            key={s.key}
            label={s.label}
            onChange={v => setInputs({ ...inputs, [s.key]: v })}
            onCommit={v => commit({ ...inputs, [s.key]: v })}
            step={s.step}
            value={inputs[s.key]}
          />
        ))}
      </div>
      {error && (
        <span className="font-mono text-micro text-danger" role="alert">
          Recompute failed: {error}
        </span>
      )}
      <span className="font-mono text-micro text-text-lo">
        Range {grid.range_display} · values recomputed by Python
      </span>
    </div>
  )
}
