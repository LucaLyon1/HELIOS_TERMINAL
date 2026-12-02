import { describe, expect, it } from 'vitest'

import { enterDelays } from './motion'

describe('enterDelays (spec ui-motion)', () => {
  it('8 new cards: 90 ms apart, capped at 450 ms', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    expect([...enterDelays(ids, new Set(ids)).values()]).toEqual([
      0, 90, 180, 270, 360, 450, 450, 450,
    ])
  })

  it('existing cards get no delay; new ones count in canvas order', () => {
    const d = enterDelays(['old1', 'n1', 'old2', 'n2'], new Set(['n2', 'n1']))
    expect(Object.fromEntries(d)).toEqual({ n1: 0, n2: 90 })
  })

  it('nothing new (e.g. a restored workspace): no delays at all', () => {
    expect(enterDelays(['a', 'b'], new Set()).size).toBe(0)
  })
})
