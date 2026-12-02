/**
 * Resolved design-token values for canvas-based libraries (lightweight-charts
 * can't read CSS variables). Source of truth stays in globals.css.
 */
const NAMES = [
  'bg-0',
  'bg-1',
  'bg-2',
  'bg-3',
  'line',
  'line-strong',
  'text-hi',
  'text-mid',
  'text-lo',
  'cyan',
  'amber',
  'positive',
  'negative',
  'neutral',
  'danger',
  'violet',
  'lime',
  'pink',
] as const

export type TokenName = (typeof NAMES)[number]

export function readTokens(): Record<TokenName, string> {
  const style = getComputedStyle(document.documentElement)
  return Object.fromEntries(
    NAMES.map(n => [n, style.getPropertyValue(`--${n}`).trim()])
  ) as Record<TokenName, string>
}

/** DESIGN §7.2 series colour order. */
export const SERIES_ORDER: TokenName[] = [
  'cyan',
  'amber',
  'violet',
  'lime',
  'pink',
  'text-hi',
]

/** '#38d9f5' + 0.6 → 'rgba(56, 217, 245, 0.6)' */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map(i => Number.parseInt(h.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export const MONO_FONT =
  '"JetBrains Mono", "IBM Plex Mono", ui-monospace, monospace'
