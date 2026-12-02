import { useEffect, useRef } from 'react'

import { cn } from 'renderer/lib/utils'
import { analystStore, useTurns } from 'renderer/state/analyst-store'
import { Composer } from './composer'
import { TurnView } from './turn-view'

const MODULE_CHIPS = [
  { label: 'MACRO', phase: 1 },
  { label: 'COMPANY', phase: 2 },
  { label: 'PORTFOLIO', phase: 3 },
  { label: 'NEWS', phase: 4 },
]
/** Modules built so far (Phase 2: company analysis). */
const LIVE_PHASE = 2

/** Fixed Zone B: Analyst Rail (DESIGN §5). */
export function AnalystRail({ connected }: { connected: boolean }) {
  const turns = useTurns()
  const busy = turns.some(t => t.state === 'running')
  const end = useRef<HTMLDivElement>(null)

  // Follow the conversation as it streams.
  const last = turns.at(-1)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [turns.length, last?.answer, last?.statuses.length])

  return (
    <aside
      aria-label="Analyst rail"
      className="flex w-90 shrink-0 flex-col border-r border-line bg-bg-1"
    >
      <div className="flex gap-2 border-b border-line p-3">
        {MODULE_CHIPS.map(({ label, phase }) => (
          <button
            aria-pressed={phase <= LIVE_PHASE}
            className={cn(
              'h-6 rounded-sm border px-2 font-mono text-micro uppercase disabled:opacity-40',
              phase <= LIVE_PHASE
                ? 'border-cyan-dim bg-bg-3 text-cyan'
                : 'border-line-strong text-text-mid'
            )}
            disabled={phase > LIVE_PHASE}
            key={label}
            title={
              phase <= LIVE_PHASE
                ? `${label.toLowerCase()} module`
                : `Phase ${phase}`
            }
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      <div
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-3"
        data-testid="thread"
      >
        {turns.length === 0 ? (
          <div className="m-auto flex flex-col items-center gap-1 text-center">
            <span className="font-mono text-micro uppercase tracking-[0.08em] text-text-lo">
              Analyst
            </span>
            <span className="text-body text-text-mid">
              Ask a macro question to compose the canvas.
            </span>
          </div>
        ) : (
          turns.map(t => <TurnView key={t.turnId} turn={t} />)
        )}
        <div ref={end} />
      </div>

      <Composer
        disabled={!connected || busy}
        onSend={analystStore.send}
        showSuggestions={turns.length === 0}
      />
    </aside>
  )
}
