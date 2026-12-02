/**
 * Deterministic RFC 6902 patch from a router decision (UI_CATALOG §1, DESIGN §9).
 * Pinned widgets are never removed, replaced or moved by an AI turn.
 */
import type { Spec } from '@json-render/core'

import type { PatchOp } from 'shared/analyst'
import type { CandidateElement } from 'shared/candidates'

export const CANVAS_ROOT = 'canvas'
export const HEADER_ID = 'section-header'
export const MAX_WIDGETS = 12

const esc = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1')

export interface PatchArgs {
  spec: Spec | null
  pinnedIds: ReadonlySet<string>
  mode: 'patch' | 'replace_unpinned'
  /** Selected candidates in display order. */
  selected: CandidateElement[]
  header: { title: string; subtitle?: string; badge?: string }
}

export function buildLayoutPatch(a: PatchArgs): {
  ops: PatchOp[]
  newIds: string[]
} {
  const ops: PatchOp[] = []
  const hasCanvas = !!a.spec?.root && !!a.spec.elements[a.spec.root]
  const root = hasCanvas && a.spec ? a.spec.root : CANVAS_ROOT
  const children =
    hasCanvas && a.spec ? [...(a.spec.elements[root].children ?? [])] : []
  if (!hasCanvas) {
    ops.push({ op: 'replace', path: '/root', value: CANVAS_ROOT })
    ops.push({
      op: 'add',
      path: `/elements/${CANVAS_ROOT}`,
      value: {
        type: 'CanvasGrid',
        props: { columns: 3, gap: 'md' },
        children: [],
      },
    })
  }

  const selectedIds = new Set(a.selected.map(s => s.id))
  const toAdd = a.selected.filter(s => !children.includes(s.id)) // never duplicate a card
  const removable = (id: string) =>
    !a.pinnedIds.has(id) && id !== HEADER_ID && !selectedIds.has(id)

  const freed = a.mode === 'replace_unpinned' ? children.filter(removable) : []
  // Capacity: evict the oldest unpinned widgets beyond MAX_WIDGETS.
  let overflow =
    children.filter(id => id !== HEADER_ID && !freed.includes(id)).length +
    toAdd.length -
    MAX_WIDGETS
  for (const id of children) {
    if (overflow <= 0) break
    if (removable(id) && !freed.includes(id)) {
      freed.push(id)
      overflow--
    }
  }
  const adds = overflow > 0 ? toAdd.slice(0, toAdd.length - overflow) : toAdd // all pinned: drop extras

  // 1. Fill freed slots in place (keeps later cards, incl. pinned ones, at their index).
  const freedByIndex = freed
    .map(id => children.indexOf(id))
    .sort((x, y) => x - y)
  const inPlace = adds.slice(0, freedByIndex.length)
  inPlace.forEach((el, k) => {
    ops.push({
      op: 'add',
      path: `/elements/${esc(el.id)}`,
      value: { type: el.type, props: el.props, children: [] },
    })
    ops.push({
      op: 'replace',
      path: `/elements/${root}/children/${freedByIndex[k]}`,
      value: el.id,
    })
  })
  // 2. Remove leftover freed slots, highest index first.
  for (const i of freedByIndex.slice(inPlace.length).reverse())
    ops.push({ op: 'remove', path: `/elements/${root}/children/${i}` })
  for (const id of freed)
    ops.push({ op: 'remove', path: `/elements/${esc(id)}` })

  // 3. Section header (not pinnable) at the top.
  const header = { type: 'SectionHeader', props: a.header, children: [] }
  if (children.includes(HEADER_ID)) {
    ops.push({ op: 'replace', path: `/elements/${HEADER_ID}`, value: header })
  } else {
    ops.push({ op: 'add', path: `/elements/${HEADER_ID}`, value: header })
    ops.push({
      op: 'add',
      path: `/elements/${root}/children/0`,
      value: HEADER_ID,
    })
  }

  // 4. Append the rest.
  for (const el of adds.slice(inPlace.length)) {
    ops.push({
      op: 'add',
      path: `/elements/${esc(el.id)}`,
      value: { type: el.type, props: el.props, children: [] },
    })
    ops.push({ op: 'add', path: `/elements/${root}/children/-`, value: el.id })
  }

  assertPinnedUntouched(ops, children, root, a.pinnedIds)
  return { ops, newIds: adds.map(e => e.id) }
}

/** Defence in depth: no op may remove/replace a pinned element or its slot. */
export function assertPinnedUntouched(
  ops: PatchOp[],
  children: string[],
  root: string,
  pinned: ReadonlySet<string>
): void {
  for (const op of ops) {
    if (op.op === 'add') continue
    const slot = op.path.match(
      new RegExp(`^/elements/${root}/children/(\\d+)$`)
    )
    const target = slot
      ? children[Number(slot[1])]
      : op.path.match(/^\/elements\/([^/]+)$/)?.[1]
    if (target && pinned.has(target))
      throw new Error(`layout patch would touch pinned widget ${target}`)
  }
}

/**
 * Close cards on request from chat (canvas-chat-control). Pinned cards and the
 * section header are never closed; `empty` means no widget remains, so the
 * renderer returns the canvas to its empty state.
 */
export function buildCloseOps(
  spec: Spec | null,
  ids: string[],
  pinnedIds: ReadonlySet<string>
): { ops: PatchOp[]; closed: string[]; empty: boolean } {
  if (!spec?.root || !spec.elements[spec.root])
    return { ops: [], closed: [], empty: false }
  const root = spec.root
  const children = [...(spec.elements[root].children ?? [])]
  const closed = children.filter(
    id => ids.includes(id) && !pinnedIds.has(id) && id !== HEADER_ID
  )
  const ops: PatchOp[] = []
  // Slots first, highest index first so earlier indices stay valid; then elements.
  const slots = closed.map(id => children.indexOf(id)).sort((x, y) => y - x)
  for (const i of slots)
    ops.push({ op: 'remove', path: `/elements/${root}/children/${i}` })
  for (const id of closed)
    ops.push({ op: 'remove', path: `/elements/${esc(id)}` })
  assertPinnedUntouched(ops, children, root, pinnedIds)
  const remaining = children.filter(
    id => id !== HEADER_ID && !closed.includes(id)
  )
  return { ops, closed, empty: closed.length > 0 && remaining.length === 0 }
}
