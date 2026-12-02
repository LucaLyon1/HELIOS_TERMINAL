import { describe, expect, it } from 'vitest'

import { unverifiedFigures } from './numberGuard'

const corpus = JSON.stringify({
  us_fedfunds: {
    last: '3.88%',
    change_1y: '−21bp',
    window_low: '2.00% on 2025-06-11',
  },
  ecb_dfr: { last: '2.50%', change_1y: '+50bp' },
  kpi: { valueFormatted: '4.08%', deltaFormatted: '+0.36 pp vs prior' },
  spx: { last: '7,376.90' },
  curve: { '2s10s': '+25bp', '2s10s_1y_ago': '+55bp', '10Y': '4.94%' },
})

describe('unverifiedFigures', () => {
  it('accepts figures quoted verbatim, regardless of sign or thousands separators', () => {
    const text =
      'Fed funds 3.88%, down 21bp; ECB 2.50%, up 50bp. CPI 4.08%, up 0.36 pp (0.36 points). S&P 7376.90. 2s10s +25bp vs +55bp, 10Y 4.94%.'
    expect(unverifiedFigures(text, corpus)).toEqual([])
  })

  it('flags a figure the model computed itself', () => {
    // 3.88 - 2.50 = 1.38 -> "138bp": the exact case seen in the Phase 1 E2E run.
    expect(unverifiedFigures('The Fed-ECB gap is 138bp.', corpus)).toEqual([
      '138bp',
    ])
    expect(unverifiedFigures('a 1.38 point gap', corpus)).toEqual(['1.38'])
  })

  it('does not let a figure match inside a longer one', () => {
    // "5bp" must not pass because "+55bp" or "+25bp" exist.
    expect(unverifiedFigures('a 5bp move', corpus)).toEqual(['5bp'])
  })

  it('ignores years, dates, tenors and counts', () => {
    expect(
      unverifiedFigures(
        'Since 2025-06-11 the 10Y and 2Y moved; 3 cards over 5 years',
        corpus
      )
    ).toEqual([])
  })
})
