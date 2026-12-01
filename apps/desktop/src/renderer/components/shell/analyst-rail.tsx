const MODULE_CHIPS = [
  { label: 'MACRO', phase: 1 },
  { label: 'COMPANY', phase: 2 },
  { label: 'PORTFOLIO', phase: 3 },
  { label: 'NEWS', phase: 4 },
]

/** Fixed Zone B placeholder. The analyst thread and composer go live in Phase 1. */
export function AnalystRail() {
  return (
    <aside
      aria-label="Analyst rail"
      className="flex w-90 shrink-0 flex-col border-r border-line bg-bg-1"
    >
      <div className="flex gap-2 border-b border-line p-3">
        {MODULE_CHIPS.map(({ label, phase }) => (
          <button
            className="h-6 rounded-sm border border-line-strong px-2 font-mono text-micro uppercase text-text-mid disabled:opacity-40"
            disabled
            key={label}
            title={`Phase ${phase}`}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-1 p-6 text-center">
        <span className="font-mono text-micro uppercase tracking-[0.08em] text-text-lo">
          Analyst rail
        </span>
        <span className="text-body text-text-mid">
          The analyst arrives in Phase 1.
        </span>
      </div>

      <div className="border-t border-line p-3">
        <div className="flex items-start gap-2 rounded-md border border-line-strong bg-bg-2 px-3 py-2 opacity-60">
          <span aria-hidden className="font-mono text-body text-cyan">
            ›
          </span>
          <textarea
            aria-label="Ask the analyst"
            className="flex-1 resize-none bg-transparent text-body text-text-hi outline-none placeholder:text-text-lo"
            disabled
            placeholder="Ask about US vs Eurozone macro…"
            rows={2}
          />
        </div>
      </div>
    </aside>
  )
}
