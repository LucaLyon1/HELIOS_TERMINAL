/**
 * Enforces CLAUDE hard rule 1 (no LLM arithmetic) on analyst text: every figure
 * must appear verbatim in an artifact summary Python produced this session.
 * Figures = numbers with a unit (%, bp, pp, σ) or with decimals. Plain integers
 * (years, tenors like 10Y, counts) are not checked.
 */
const FIGURE = /[+\-−]?\d[\d,]*(?:\.\d+)?\s?(?:%|bp|pp|σ)|[+\-−]?\d[\d,]*\.\d+/g

/** Signs and separators are dropped: prose carries direction in words ("down 21bp"). */
function normalize(figure: string): string {
  return figure.replace(/[\s,+\-−]/g, '')
}

function numericPart(figure: string): string {
  return normalize(figure).replace(/(?:%|bp|pp|σ)$/, '')
}

export function unverifiedFigures(text: string, corpus: string): string[] {
  const tokens = new Set<string>()
  const numbers = new Set<string>()
  for (const m of corpus.match(FIGURE) ?? []) {
    tokens.add(normalize(m))
    numbers.add(numericPart(m))
  }
  const bad = (text.match(FIGURE) ?? []).filter(f => {
    const hasUnit = /(?:%|bp|pp|σ)$/.test(f.trim())
    // With a unit the figure must match exactly; a bare decimal may match any unit.
    return hasUnit ? !tokens.has(normalize(f)) : !numbers.has(numericPart(f))
  })
  return [...new Set(bad.map(f => f.trim()))]
}
