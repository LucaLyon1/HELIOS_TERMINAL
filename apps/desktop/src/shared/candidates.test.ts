import { describe, expect, it } from 'vitest'

import type { ArtifactSummary } from './artifacts'
import { elementForArtifact } from './candidates'

const summary = (
  kind: ArtifactSummary['kind'],
  stats: Record<string, unknown>
): ArtifactSummary => ({
  artifact_id: `${kind}_abc123`,
  kind,
  title: `MICROSOFT CORP · ${kind}`,
  summary_stats: stats,
  provenance: [],
})

describe('company candidates', () => {
  it('maps a statement artifact to FinancialStatementTable', () => {
    const el = elementForArtifact(
      summary('statement', { statement: 'cashflow', ticker: 'MSFT' })
    )
    expect(el).toEqual({
      id: 'w-statement_abc123',
      type: 'FinancialStatementTable',
      props: {
        artifactId: 'statement_abc123',
        title: 'MICROSOFT CORP · statement',
        statement: 'cashflow',
        span: 2,
      },
    })
  })

  it('maps a health artifact to CompanyHealthScorecard', () => {
    const el = elementForArtifact(summary('health', { ticker: 'AAPL' }))
    expect(el.type).toBe('CompanyHealthScorecard')
    expect(el.props).toEqual({
      artifactId: 'health_abc123',
      title: 'MICROSOFT CORP · health',
      span: 1,
    })
  })

  it('maps a dcf artifact to DCFMatrixCard with its ticker', () => {
    const el = elementForArtifact(summary('dcf', { ticker: 'MSFT' }))
    expect(el.type).toBe('DCFMatrixCard')
    expect(el.props).toMatchObject({ ticker: 'MSFT', span: 2 })
  })
})
