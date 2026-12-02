import { describe, expect, it, vi } from 'vitest'

vi.mock('./laya', () => ({ getLaya: () => null }))
vi.mock('./llm', () => ({ getProvider: () => null }))

import { keepCandidates } from './decisionRouter'

describe('keepCandidates', () => {
  it('keeps company cards below the Laya floor, drops low macro cards', () => {
    const kept = keepCandidates([
      { id: 'fin', type: 'FinancialStatementTable', p: 0.02 },
      { id: 'hlth', type: 'CompanyHealthScorecard', p: 0.4 },
      { id: 'kpi', type: 'KpiStatCard', p: 0.05 },
      { id: 'ts', type: 'TimeSeriesChartCard', p: 0.3 },
    ])
    expect(kept).toEqual(['fin', 'hlth', 'ts'])
  })

  it('falls back to the top 3 when nothing passes', () => {
    const kept = keepCandidates([
      { id: 'a', type: 'KpiStatCard', p: 0.01 },
      { id: 'b', type: 'KpiStatCard', p: 0.05 },
      { id: 'c', type: 'KpiStatCard', p: 0.03 },
      { id: 'd', type: 'KpiStatCard', p: 0.02 },
    ])
    expect(kept).toEqual(['b', 'c', 'd'])
  })
})
