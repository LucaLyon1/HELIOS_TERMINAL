import { describe, expect, it, vi } from 'vitest'

// The orchestrator imports the Python client and LLM provider; neither is used here.
vi.mock('./python', () => ({ callPython: async () => ({}) }))

import { domainOf } from './orchestrator'

describe('domainOf', () => {
  it('classifies a turn by the artifact kinds it produced', () => {
    expect(domainOf(['statement', 'health', 'dcf'])).toBe('company')
    expect(domainOf(['kpi', 'dcf'])).toBe('mixed')
    expect(domainOf(['kpi', 'timeseries'])).toBe('macro')
    expect(domainOf([])).toBe('macro')
  })
})
