import { useEffect, useState } from 'react'

import { AnalystRail } from 'renderer/components/shell/analyst-rail'
import { BootScreen } from 'renderer/components/shell/boot-screen'
import { PulseBar } from 'renderer/components/shell/pulse-bar'
import { ResearchCanvas } from 'renderer/components/shell/research-canvas'
import { StatusLine } from 'renderer/components/shell/status-line'
import { TitleBar } from 'renderer/components/shell/title-bar'
import { useBackendStatus } from 'renderer/hooks/use-backend-status'

export function MainScreen() {
  const status = useBackendStatus()
  // The boot sequence only plays on launch; later restarts show in the badge.
  const [booted, setBooted] = useState(false)

  useEffect(() => {
    if (status.state !== 'starting') setBooted(true)
  }, [status.state])

  const retry = () => void window.terminal.restartBackend()

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-bg-0 font-sans text-body text-text-mid">
      <TitleBar />
      <PulseBar onRetry={retry} status={status} />
      <div className="flex min-h-0 flex-1">
        <AnalystRail />
        <ResearchCanvas status={status} />
      </div>
      <StatusLine status={status} />
      <BootScreen done={booted} status={status} />
    </div>
  )
}
