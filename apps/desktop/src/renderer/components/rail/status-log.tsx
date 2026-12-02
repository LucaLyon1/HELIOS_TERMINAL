import { useState } from 'react'

import { cn } from 'renderer/lib/utils'
import type { StatusLine } from 'renderer/state/analyst-store'

const GLYPH = {
  running: { char: '›', className: 'text-cyan' },
  done: { char: '✓', className: 'text-positive' },
  warn: { char: '!', className: 'text-amber' },
  failed: { char: '×', className: 'text-danger' },
} as const

/** Terminal-style progress log; collapses to one summary line when the turn ends (DESIGN §5). */
export function StatusLog({
  lines,
  finished,
  ms,
}: {
  lines: StatusLine[]
  finished: boolean
  ms?: number
}) {
  const [expanded, setExpanded] = useState(false)
  if (lines.length === 0) return null

  if (finished && !expanded) {
    const warn = lines.some(l => l.state === 'warn' || l.state === 'failed')
    return (
      <button
        className="self-start font-mono text-micro text-text-lo hover:text-text-mid"
        onClick={() => setExpanded(true)}
        type="button"
      >
        <span className={warn ? 'text-amber' : 'text-positive'}>
          {warn ? '!' : '✓'}
        </span>{' '}
        {lines.length} steps
        {ms != null && ` · ${(ms / 1000).toFixed(1)} s`}
      </button>
    )
  }

  return (
    <ol
      className="flex flex-col gap-0.5 font-mono text-micro text-text-lo"
      data-testid="status-log"
      onClick={() => finished && setExpanded(false)}
      onKeyDown={undefined}
    >
      {lines.map(l => (
        <li className="flex gap-2" key={l.id}>
          <span
            className={cn(
              GLYPH[l.state].className,
              l.state === 'running' && 'motion-safe:animate-pulse'
            )}
          >
            {GLYPH[l.state].char}
          </span>
          <span className="min-w-0 break-words">
            {l.text}
            {l.ms != null && (
              <span className="ml-1 text-text-lo">{l.ms} ms</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  )
}
