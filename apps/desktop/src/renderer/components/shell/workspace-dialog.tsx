import { type FormEvent, useEffect, useRef, useState } from 'react'

import { canvasStore } from 'renderer/state/canvas-store'
import type { WorkspaceListItem } from 'shared/workspaces'

export type WorkspaceDialogMode = 'save' | 'open'

const savedAtLabel = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

/** Save / Open workspace snapshots (DESIGN §10, Ctrl/⌘+S and Ctrl/⌘+O). */
export function WorkspaceDialog({
  mode,
  onClose,
}: {
  mode: WorkspaceDialogMode
  onClose: () => void
}) {
  const { spec, pinned, workspaceName } = canvasStore.get()
  const [name, setName] = useState(workspaceName ?? '')
  const [items, setItems] = useState<WorkspaceListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => input.current?.focus(), [])

  useEffect(() => {
    if (mode !== 'open') return
    window.terminal
      .listWorkspaces()
      .then(setItems)
      .catch(err => setError((err as Error).message))
  }, [mode])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!spec || !trimmed) return
    try {
      await window.terminal.saveWorkspace({
        name: trimmed,
        spec,
        pinnedIds: [...pinned],
      })
      canvasStore.setWorkspaceName(trimmed)
      onClose()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const open = async (item: string) => {
    try {
      const snap = await window.terminal.loadWorkspace(item)
      if (!snap) throw new Error(`Snapshot "${item}" no longer exists`)
      canvasStore.restore(snap.spec, snap.pinnedIds, snap.name)
      onClose()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="absolute inset-0 z-40 flex items-start justify-center bg-bg-0/60 pt-24">
      <div
        aria-label={mode === 'save' ? 'Save workspace' : 'Open workspace'}
        aria-modal
        className="flex w-105 flex-col gap-3 rounded-md border border-line-strong bg-bg-3 p-4 shadow-popover"
        role="dialog"
      >
        <span className="font-mono text-micro uppercase tracking-[0.08em] text-text-lo">
          {mode === 'save' ? 'Save workspace' : 'Open workspace'}
        </span>

        {mode === 'save' &&
          (spec?.root ? (
            <form className="flex gap-2" onSubmit={save}>
              <input
                aria-label="Workspace name"
                className="h-8 flex-1 rounded-sm border border-line-strong bg-bg-1 px-2 text-body text-text-hi outline-none placeholder:text-text-lo focus:border-cyan-dim"
                onChange={e => setName(e.target.value)}
                placeholder="Workspace name"
                ref={input}
                value={name}
              />
              <button
                className="h-8 rounded-sm border border-line-strong px-3 font-mono text-micro text-text-mid hover:border-cyan-dim hover:text-text-hi disabled:opacity-40"
                disabled={!name.trim()}
                type="submit"
              >
                SAVE
              </button>
            </form>
          ) : (
            <span className="text-body text-text-mid">
              The canvas is empty, so there is nothing to save yet.
            </span>
          ))}

        {mode === 'open' &&
          (items === null ? (
            !error && <span className="text-body text-text-lo">Loading…</span>
          ) : items.length === 0 ? (
            <span className="text-body text-text-mid">
              No saved workspaces yet.
            </span>
          ) : (
            <ul className="flex max-h-80 flex-col overflow-y-auto">
              {items.map(item => (
                <li key={item.name}>
                  <button
                    className="flex w-full items-baseline gap-3 rounded-sm px-2 py-1.5 text-left hover:bg-bg-2"
                    onClick={() => open(item.name)}
                    type="button"
                  >
                    <span className="flex-1 truncate text-body text-text-hi">
                      {item.name}
                    </span>
                    <span className="font-mono text-micro text-text-lo">
                      {item.cards} cards · {item.pinned} pinned ·{' '}
                      {savedAtLabel(item.savedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ))}

        {error && (
          <span className="font-mono text-micro text-danger">{error}</span>
        )}
      </div>
    </div>
  )
}
