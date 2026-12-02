import { Crosshair } from 'lucide-react'

import { cn } from 'renderer/lib/utils'
import { useCanvas } from 'renderer/state/canvas-store'
import type { WorkspaceDialogMode } from './workspace-dialog'

const IS_MAC = process.platform === 'darwin'
const MOD = IS_MAC ? '⌘' : 'Ctrl+'

export function TitleBar({
  onWorkspace,
}: {
  onWorkspace: (mode: WorkspaceDialogMode) => void
}) {
  const { workspaceName } = useCanvas()
  const button =
    'app-no-drag h-6 rounded-sm px-2 font-mono text-micro text-text-lo hover:bg-bg-2 hover:text-text-hi'
  return (
    <header
      className={cn(
        'app-drag flex h-8 shrink-0 items-center gap-2 border-b border-line bg-bg-1 px-3',
        // clear the macOS traffic lights (76px) / the Windows-Linux overlay controls (3×46px)
        IS_MAC ? 'pl-19' : 'pr-38'
      )}
    >
      <Crosshair aria-hidden className="size-4 text-cyan" strokeWidth={1.5} />
      <span className="font-mono text-micro font-medium tracking-[0.08em] text-text-hi">
        TERMINAL
      </span>
      <span className="text-body text-text-mid">
        {workspaceName ?? 'Untitled workspace'}
      </span>
      <div className="ml-auto flex gap-1">
        <button
          className={button}
          onClick={() => onWorkspace('open')}
          title={`Open workspace (${MOD}O)`}
          type="button"
        >
          OPEN
        </button>
        <button
          className={button}
          onClick={() => onWorkspace('save')}
          title={`Save workspace (${MOD}S)`}
          type="button"
        >
          SAVE
        </button>
      </div>
    </header>
  )
}
