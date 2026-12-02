import { Database } from 'lucide-react'

import { canvasStore } from 'renderer/state/canvas-store'
import type { Turn } from 'renderer/state/analyst-store'
import { StatusLog } from './status-log'

function scrollToCard(artifactId: string) {
  document
    .querySelector(`[data-artifact-id="${CSS.escape(artifactId)}"]`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

export function TurnView({ turn }: { turn: Turn }) {
  return (
    <div className="flex flex-col gap-3" data-testid="turn">
      <div className="max-w-[85%] self-end rounded-md bg-bg-3 px-3 py-2 text-body text-text-hi">
        {turn.question}
      </div>

      <div className="relative flex flex-col gap-2 pl-3">
        {/* 12px agent tick beside the first line only (DESIGN §5) */}
        <span aria-hidden className="absolute top-1 left-0 h-3 w-0.5 bg-cyan" />
        <StatusLog
          finished={turn.state !== 'running'}
          lines={turn.statuses}
          ms={turn.ms}
        />
        {turn.answer && (
          <p
            className="text-body whitespace-pre-wrap text-text-mid"
            data-testid="answer"
          >
            {turn.answer}
          </p>
        )}
        {turn.error && (
          <p className="font-mono text-micro text-danger" role="alert">
            {turn.error}
          </p>
        )}
        {turn.artifacts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {turn.artifacts.map(a => (
              <button
                className="flex h-6 max-w-full items-center gap-1 rounded-sm border border-line-strong px-1.5 font-mono text-micro text-text-mid hover:border-cyan-dim hover:text-text-hi"
                key={a.artifactId}
                onClick={() => scrollToCard(a.artifactId)}
                onFocus={() => canvasStore.highlight(a.artifactId)}
                onMouseEnter={() => canvasStore.highlight(a.artifactId)}
                title={a.artifactId}
                type="button"
              >
                <Database
                  aria-hidden
                  className="size-3 shrink-0"
                  strokeWidth={1.5}
                />
                <span className="truncate">{a.title}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
