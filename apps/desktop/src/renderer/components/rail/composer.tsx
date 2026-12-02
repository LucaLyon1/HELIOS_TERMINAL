import { useState } from 'react'

import { cn } from 'renderer/lib/utils'

export const SUGGESTIONS = [
  'Compare US vs Eurozone inflation, central bank rates, and yield curves right now',
  'How do France and Germany compare on inflation and unemployment?',
  'Where is the US in the macro cycle?',
]

export function Composer({
  disabled,
  showSuggestions,
  onSend,
}: {
  disabled: boolean
  showSuggestions: boolean
  onSend: (text: string) => void
}) {
  const [text, setText] = useState('')
  const send = (value: string) => {
    if (disabled || !value.trim()) return
    onSend(value)
    setText('')
  }

  return (
    <div className="flex flex-col gap-2 border-t border-line p-3">
      {showSuggestions && (
        <div className="flex flex-col gap-1.5">
          {SUGGESTIONS.map(s => (
            <button
              className="rounded-sm border border-dashed border-line-strong px-2 py-1 text-left text-table text-text-mid hover:border-cyan-dim hover:text-text-hi disabled:opacity-40"
              disabled={disabled}
              key={s}
              onClick={() => send(s)}
              type="button"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <div
        className={cn(
          'flex items-start gap-2 rounded-md border border-line-strong bg-bg-2 px-3 py-2',
          'focus-within:border-cyan-dim focus-within:ring-1 focus-within:ring-cyan-dim/40',
          disabled && 'opacity-60'
        )}
      >
        <span aria-hidden className="font-mono text-body text-cyan">
          ›
        </span>
        <textarea
          aria-label="Ask the analyst"
          className="flex-1 resize-none bg-transparent text-body text-text-hi outline-none placeholder:text-text-lo"
          data-testid="composer"
          disabled={disabled}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send(text)
            }
          }}
          placeholder="Ask about macro or a company (MSFT, SAP.DE)…"
          rows={2}
          value={text}
        />
      </div>
    </div>
  )
}
