import { cn } from 'renderer/lib/utils'
import type { PropsOf } from 'shared/catalogSchema'

type Regime = 'Stagflation' | 'Reflation' | 'Deflation' | 'Goldilocks'

// DESIGN §7.4: top row = inflation heating; right column = growth accelerating.
const QUADRANTS: Regime[] = [
  'Stagflation',
  'Reflation',
  'Deflation',
  'Goldilocks',
]
const REGIME_STYLE: Record<
  Regime,
  { text: string; active: string; dot: string }
> = {
  Goldilocks: {
    text: 'text-positive',
    active: 'border-positive bg-positive/12',
    dot: 'bg-positive',
  },
  Reflation: {
    text: 'text-amber',
    active: 'border-amber bg-amber/12',
    dot: 'bg-amber',
  },
  Stagflation: {
    text: 'text-negative',
    active: 'border-negative bg-negative/12',
    dot: 'bg-negative',
  },
  Deflation: {
    text: 'text-violet',
    active: 'border-violet bg-violet/12',
    dot: 'bg-violet',
  },
}

/** Display lookup from the enums, not a calculation. */
function activeRegime(growth: string, inflation: string): Regime {
  const right = growth === 'accelerating'
  const top = inflation === 'heating'
  if (top) return right ? 'Reflation' : 'Stagflation'
  return right ? 'Goldilocks' : 'Deflation'
}

export function MacroRegimeMatrixCard({
  props,
}: {
  props: PropsOf<'MacroRegimeMatrixCard'>
}) {
  const active = activeRegime(props.growthSignal, props.inflationSignal)
  const signals = [
    ['GROWTH', props.growthSignal],
    ['INFLATION', props.inflationSignal],
    ['LIQUIDITY', props.liquiditySignal],
  ]

  return (
    <div className="flex h-75 flex-col gap-3 p-3">
      <div className="flex min-h-0 flex-1 gap-2">
        <span className="font-mono text-micro text-text-lo [writing-mode:vertical-rl] rotate-180 text-center">
          INFLATION ↑
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-px bg-line">
            {QUADRANTS.map(q => {
              const on = q === active
              return (
                <div
                  aria-current={on || undefined}
                  className={cn(
                    'relative flex items-center justify-center bg-bg-1',
                    on && ['border', REGIME_STYLE[q].active]
                  )}
                  key={q}
                >
                  <span
                    className={cn(
                      on
                        ? 'text-body font-semibold text-text-hi'
                        : 'font-mono text-micro uppercase text-text-lo'
                    )}
                  >
                    {q}
                  </span>
                  {on && (
                    <span
                      aria-hidden
                      className={cn(
                        'absolute bottom-2 size-1.5 rounded-full',
                        REGIME_STYLE[q].dot
                      )}
                    />
                  )}
                </div>
              )
            })}
          </div>
          <div className="flex justify-between font-mono text-micro text-text-lo">
            <span>GROWTH ↓</span>
            <span>GROWTH ↑</span>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {signals.map(([k, v]) => (
          <span
            className="h-6 rounded-sm border border-line-strong px-2 font-mono text-micro leading-6 text-text-mid"
            key={k}
          >
            {k} · {v}
          </span>
        ))}
      </div>
      {props.summaryBullets.length > 0 && (
        <ul className="flex flex-col gap-1 text-body text-text-mid">
          {props.summaryBullets.map(b => (
            <li className="flex items-baseline gap-2" key={b}>
              <span
                aria-hidden
                className="size-1 shrink-0 translate-y-[-2px] bg-cyan"
              />
              {b}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
