/** Card body loading / error states (DESIGN §12). No spinners. */

export function BodySkeleton({ shape }: { shape: 'chart' | 'table' | 'kpi' }) {
  const bars = { chart: 3, table: 5, kpi: 2 }[shape]
  return (
    <div
      aria-busy
      aria-label="Loading"
      className="relative flex h-full min-h-24 flex-col justify-end gap-3 overflow-hidden p-4"
      role="status"
    >
      {Array.from({ length: bars }, (_, i) => (
        <div
          className={
            shape === 'chart'
              ? 'h-px w-full bg-line opacity-60'
              : 'h-3 rounded-sm bg-bg-2'
          }
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder bars
          key={i}
          style={
            shape === 'kpi' ? { width: i === 0 ? '60%' : '35%' } : undefined
          }
        />
      ))}
      {shape === 'chart' && <div className="h-px w-full bg-line-strong" />}
      <div className="pointer-events-none absolute inset-x-0 h-px animate-scan bg-cyan-dim motion-reduce:hidden" />
    </div>
  )
}

export function BodyError({
  message,
  detail,
  onRetry,
}: {
  message: string
  detail: string
  onRetry?: () => void
}) {
  return (
    <div
      className="flex h-full min-h-24 flex-col items-start justify-center gap-1 p-4"
      role="alert"
    >
      <div className="flex items-center gap-2">
        <span aria-hidden className="font-mono text-body text-danger">
          ×
        </span>
        <span className="text-body text-text-hi">{message}</span>
      </div>
      <span className="font-mono text-micro break-all text-text-lo">
        {detail}
      </span>
      {onRetry && (
        <button
          className="mt-2 h-7 rounded-md border border-line-strong px-3 font-mono text-micro text-text-mid hover:bg-bg-2 hover:text-text-hi"
          onClick={onRetry}
          type="button"
        >
          Retry
        </button>
      )}
    </div>
  )
}
