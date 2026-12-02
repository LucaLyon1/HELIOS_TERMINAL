import { applySpecPatch, type Spec } from '@json-render/core'
import { describe, expect, it } from 'vitest'

import type { CandidateElement } from 'shared/candidates'
import {
  buildLayoutPatch,
  CANVAS_ROOT,
  HEADER_ID,
  MAX_WIDGETS,
} from './layoutPatch'

const card = (id: string): CandidateElement => ({
  id,
  type: 'KpiStatCard',
  props: { label: id },
})
const header = { title: 'Turn' }

function apply(
  spec: Spec | null,
  ops: ReturnType<typeof buildLayoutPatch>['ops']
): Spec {
  let s: Spec = structuredClone(spec ?? { root: '', elements: {} })
  for (const op of ops)
    s = applySpecPatch(s, op as Parameters<typeof applySpecPatch>[1])
  return s
}

function canvas(ids: string[]): Spec {
  const elements: Spec['elements'] = {
    [CANVAS_ROOT]: {
      type: 'CanvasGrid',
      props: { columns: 3, gap: 'md' },
      children: [HEADER_ID, ...ids],
    },
    [HEADER_ID]: {
      type: 'SectionHeader',
      props: { title: 'old' },
      children: [],
    },
  }
  for (const id of ids)
    elements[id] = { type: 'KpiStatCard', props: { label: id }, children: [] }
  return { root: CANVAS_ROOT, elements }
}

const childrenOf = (s: Spec) => s.elements[s.root].children ?? []

describe('buildLayoutPatch', () => {
  it('creates the canvas from nothing, header first', () => {
    const { ops, newIds } = buildLayoutPatch({
      spec: null,
      pinnedIds: new Set(),
      mode: 'patch',
      selected: [card('a'), card('b')],
      header,
    })
    const s = apply(null, ops)
    expect(childrenOf(s)).toEqual([HEADER_ID, 'a', 'b'])
    expect(newIds).toEqual(['a', 'b'])
  })

  it('patch mode appends and never duplicates an existing card', () => {
    const spec = canvas(['a', 'b'])
    const { ops, newIds } = buildLayoutPatch({
      spec,
      pinnedIds: new Set(),
      mode: 'patch',
      selected: [card('b'), card('c')],
      header,
    })
    expect(childrenOf(apply(spec, ops))).toEqual([HEADER_ID, 'a', 'b', 'c'])
    expect(newIds).toEqual(['c'])
  })

  it('replace_unpinned keeps pinned cards at their exact index', () => {
    const spec = canvas(['a', 'p', 'b', 'q'])
    const pinned = new Set(['p', 'q'])
    const { ops } = buildLayoutPatch({
      spec,
      pinnedIds: pinned,
      mode: 'replace_unpinned',
      selected: [card('x')],
      header,
    })
    const after = childrenOf(apply(spec, ops))
    expect(after.indexOf('p')).toBe(childrenOf(spec).indexOf('p') - 0) // 'a' slot refilled by 'x'
    expect(after).toEqual([HEADER_ID, 'x', 'p', 'q'])
    expect(after).toContain('q')
  })

  it('pinned cards survive and keep order across consecutive turns', () => {
    let spec = canvas(['a', 'p', 'b'])
    const pinned = new Set(['p'])
    for (const [turn, mode] of [
      ['t1', 'replace_unpinned'],
      ['t2', 'patch'],
      ['t3', 'replace_unpinned'],
    ] as const) {
      const { ops } = buildLayoutPatch({
        spec,
        pinnedIds: pinned,
        mode,
        selected: [card(`${turn}-1`), card(`${turn}-2`)],
        header,
      })
      spec = apply(spec, ops)
      expect(childrenOf(spec)).toContain('p')
      expect(spec.elements.p.props).toEqual({ label: 'p' })
    }
  })

  it('evicts the oldest unpinned widgets beyond capacity, never pinned ones', () => {
    const ids = Array.from({ length: MAX_WIDGETS }, (_, i) => `w${i}`)
    const spec = canvas(ids)
    const { ops } = buildLayoutPatch({
      spec,
      pinnedIds: new Set(['w0']),
      mode: 'patch',
      selected: [card('n1'), card('n2')],
      header,
    })
    const after = childrenOf(apply(spec, ops))
    expect(after).toContain('w0')
    expect(after).not.toContain('w1')
    expect(after.filter(id => id !== HEADER_ID)).toHaveLength(MAX_WIDGETS)
  })

  it('replaces the section header instead of adding a second one', () => {
    const spec = canvas(['a'])
    const { ops } = buildLayoutPatch({
      spec,
      pinnedIds: new Set(),
      mode: 'patch',
      selected: [],
      header: { title: 'new' },
    })
    const s = apply(spec, ops)
    expect(childrenOf(s).filter(id => id === HEADER_ID)).toHaveLength(1)
    expect(s.elements[HEADER_ID].props).toEqual({ title: 'new' })
  })
})
