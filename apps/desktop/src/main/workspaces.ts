/**
 * Workspace snapshots in a local SQLite file (`data/workspaces.db`).
 * Saving under an existing name overwrites it, like saving a file.
 * Snapshots hold the spec and pinned ids; card data stays in the Python
 * artifact store (DuckDB), addressed by the artifact ids inside the spec.
 */
import { DatabaseSync } from 'node:sqlite'

import type { WorkspaceListItem, WorkspaceSnapshot } from 'shared/workspaces'

export function openWorkspaceStore(path: string) {
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE IF NOT EXISTS snapshots (
    name TEXT PRIMARY KEY,
    saved_at TEXT NOT NULL,
    spec TEXT NOT NULL,
    pinned TEXT NOT NULL
  )`)

  return {
    save(snap: WorkspaceSnapshot, savedAt = new Date()): void {
      db.prepare(
        `INSERT INTO snapshots (name, saved_at, spec, pinned) VALUES (?, ?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET
           saved_at = excluded.saved_at, spec = excluded.spec, pinned = excluded.pinned`
      ).run(
        snap.name,
        savedAt.toISOString(),
        JSON.stringify(snap.spec),
        JSON.stringify(snap.pinnedIds)
      )
    },

    list(): WorkspaceListItem[] {
      const rows = db
        .prepare(
          'SELECT name, saved_at, spec, pinned FROM snapshots ORDER BY saved_at DESC'
        )
        .all() as Array<{
        name: string
        saved_at: string
        spec: string
        pinned: string
      }>
      return rows.map(r => {
        const spec = JSON.parse(r.spec) as WorkspaceSnapshot['spec']
        return {
          name: r.name,
          savedAt: r.saved_at,
          cards: (spec.elements[spec.root]?.children ?? []).filter(
            id => spec.elements[id]?.type !== 'SectionHeader'
          ).length,
          pinned: (JSON.parse(r.pinned) as string[]).length,
        }
      })
    },

    load(name: string): WorkspaceSnapshot | null {
      const row = db
        .prepare('SELECT name, spec, pinned FROM snapshots WHERE name = ?')
        .get(name) as { name: string; spec: string; pinned: string } | undefined
      if (!row) return null
      return {
        name: row.name,
        spec: JSON.parse(row.spec),
        pinnedIds: JSON.parse(row.pinned),
      }
    },

    close: () => db.close(),
  }
}

export type WorkspaceStore = ReturnType<typeof openWorkspaceStore>
