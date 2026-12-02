import type { Spec } from '@json-render/core'
import { afterEach, describe, expect, it } from 'vitest'

import { openWorkspaceStore, type WorkspaceStore } from './workspaces'

const spec = (children: string[]): Spec => ({
  root: 'grid',
  elements: {
    grid: { type: 'CanvasGrid', props: {}, children: ['head', ...children] },
    head: { type: 'SectionHeader', props: { title: 't' } }, // not a card
    ...Object.fromEntries(
      children.map(c => [
        c,
        { type: 'KpiStatCard', props: { artifactId: `kpi_${c}` } },
      ])
    ),
  },
})

describe('workspace store', () => {
  let store: WorkspaceStore
  afterEach(() => store?.close())

  it('round-trips a snapshot', () => {
    store = openWorkspaceStore(':memory:')
    store.save({ name: 'Inflation', spec: spec(['a', 'b']), pinnedIds: ['a'] })
    expect(store.load('Inflation')).toEqual({
      name: 'Inflation',
      spec: spec(['a', 'b']),
      pinnedIds: ['a'],
    })
    expect(store.load('missing')).toBeNull()
  })

  it('overwrites by name and lists newest first with counts', () => {
    store = openWorkspaceStore(':memory:')
    store.save(
      { name: 'A', spec: spec(['x']), pinnedIds: [] },
      new Date('2026-12-01')
    )
    store.save(
      { name: 'B', spec: spec(['x', 'y', 'z']), pinnedIds: ['y'] },
      new Date('2026-12-02')
    )
    store.save(
      { name: 'A', spec: spec(['x', 'y']), pinnedIds: ['x', 'y'] },
      new Date('2026-12-03')
    )
    expect(store.list()).toEqual([
      { name: 'A', savedAt: '2026-12-03T00:00:00.000Z', cards: 2, pinned: 2 },
      { name: 'B', savedAt: '2026-12-02T00:00:00.000Z', cards: 3, pinned: 1 },
    ])
  })
})
