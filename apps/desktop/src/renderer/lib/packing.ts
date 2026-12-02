/**
 * Row filling for the Research Canvas (spec canvas-layout, design §1): keep the card
 * order, and widen the last card of an incomplete row so no row has a hole.
 * Never reorders (pins and spatial memory stay put).
 */
export interface PackItem {
  id: string
  span: number
  /** Section headers: always a full row of their own. */
  fullWidth?: boolean
}

export function fillRows(items: PackItem[], cols: number): Map<string, number> {
  const spans = new Map<string, number>()
  let row: string[] = []
  let used = 0
  const closeRow = () => {
    const last = row.at(-1)
    if (last && used < cols)
      spans.set(last, (spans.get(last) ?? 0) + cols - used)
    row = []
    used = 0
  }
  for (const item of items) {
    if (item.fullWidth) {
      closeRow()
      spans.set(item.id, cols)
      continue
    }
    const span = Math.max(1, Math.min(item.span, cols))
    if (used + span > cols) closeRow()
    spans.set(item.id, span)
    row.push(item.id)
    used += span
  }
  closeRow()
  return spans
}
