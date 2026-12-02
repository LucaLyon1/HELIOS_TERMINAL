/** Card appearance stagger (spec ui-motion "Staggered appearance", design §2). */
// Slower than MOTION_SPEC after user feedback ("a bit fast", twice).
export const STAGGER_MS = 90
export const STAGGER_CAP_MS = 450

/** Start delay per new card, in canvas order; cards not in `newIds` get none. */
export function enterDelays(
  children: readonly string[],
  newIds: ReadonlySet<string>
): Map<string, number> {
  const delays = new Map<string, number>()
  let i = 0
  for (const id of children) {
    if (!newIds.has(id)) continue
    delays.set(id, Math.min(i * STAGGER_MS, STAGGER_CAP_MS))
    i++
  }
  return delays
}
