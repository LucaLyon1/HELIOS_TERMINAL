import { useEffect, useState } from 'react'

import { AnalystRail } from 'renderer/components/rail/analyst-rail'
import { BootScreen } from 'renderer/components/shell/boot-screen'
import { PulseBar } from 'renderer/components/shell/pulse-bar'
import { ResearchCanvas } from 'renderer/components/shell/research-canvas'
import { LayaProgress, StatusLine } from 'renderer/components/shell/status-line'
import { TitleBar } from 'renderer/components/shell/title-bar'
import {
  WorkspaceDialog,
  type WorkspaceDialogMode,
} from 'renderer/components/shell/workspace-dialog'
import { useBackendStatus } from 'renderer/hooks/use-backend-status'
import { analystStore } from 'renderer/state/analyst-store'

export function MainScreen() {
  const status = useBackendStatus()
  // The boot sequence only plays on launch; later restarts show in the badge.
  const [booted, setBooted] = useState(false)
  const [dialog, setDialog] = useState<WorkspaceDialogMode | null>(null)

  useEffect(() => {
    if (status.state !== 'starting') setBooted(true)
  }, [status.state])

  useEffect(() => analystStore.connect(), [])

  // Ctrl/⌘+S save, Ctrl/⌘+O open (DESIGN §10).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      const key = e.key.toLowerCase()
      if (key !== 's' && key !== 'o') return
      e.preventDefault()
      setDialog(key === 's' ? 'save' : 'open')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const retry = () => void window.terminal.restartBackend()

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-bg-0 font-sans text-body text-text-mid">
      <TitleBar onWorkspace={setDialog} />
      <PulseBar onRetry={retry} status={status} />
      <LayaProgress />
      <div className="flex min-h-0 flex-1">
        <AnalystRail connected={status.state === 'connected'} />
        <ResearchCanvas status={status} />
      </div>
      <StatusLine status={status} />
      <BootScreen done={booted} status={status} />
      {dialog && (
        <WorkspaceDialog mode={dialog} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}
