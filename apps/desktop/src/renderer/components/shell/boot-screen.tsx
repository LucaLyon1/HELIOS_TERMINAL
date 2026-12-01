import type { BackendStatus } from 'shared/backend'
import { cn } from 'renderer/lib/utils'

/** Launch-only log of the real pythonManager steps (DESIGN §11); fades out once startup settles. */
export function BootScreen({
  status,
  done,
}: {
  status: BackendStatus
  done: boolean
}) {
  return (
    <div
      aria-hidden={done}
      className={cn(
        'absolute inset-0 top-8 z-50 flex items-center justify-center bg-bg-0 transition-opacity duration-200 ease-out motion-reduce:transition-none',
        done && 'pointer-events-none opacity-0'
      )}
      data-testid="boot-screen"
    >
      <ol className="num flex min-w-96 flex-col gap-1 text-micro text-text-lo">
        {status.log.map((line, i) => {
          const last = i === status.log.length - 1
          const failed = line.startsWith('× ')
          const running = last && !done && !failed
          return (
            <li className="flex gap-2" key={`${i}-${line}`}>
              <span
                className={cn(
                  failed
                    ? 'text-danger'
                    : running
                      ? 'text-cyan'
                      : 'text-positive'
                )}
              >
                {failed ? '×' : running ? '›' : '✓'}
              </span>
              <span className={cn(last && 'text-text-mid')}>
                {failed ? line.slice(2) : line}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
