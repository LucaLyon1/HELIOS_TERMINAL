import { Crosshair } from 'lucide-react'

import { cn } from 'renderer/lib/utils'

const IS_MAC = process.platform === 'darwin'

export function TitleBar() {
  return (
    <header
      className={cn(
        'app-drag flex h-8 shrink-0 items-center gap-2 border-b border-line bg-bg-1 px-3',
        IS_MAC && 'pl-19' // clear the macOS traffic lights (76px)
      )}
    >
      <Crosshair aria-hidden className="size-4 text-cyan" strokeWidth={1.5} />
      <span className="font-mono text-micro font-medium tracking-[0.08em] text-text-hi">
        TERMINAL
      </span>
      <span className="text-body text-text-mid">Untitled workspace</span>
    </header>
  )
}
