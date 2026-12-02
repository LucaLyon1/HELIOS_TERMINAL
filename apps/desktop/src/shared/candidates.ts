/**
 * Candidate elements: artifact summary → catalog element. Props are copied
 * verbatim from Python's summaries, so no model ever writes a number into a card.
 */
import type { ArtifactSummary } from './artifacts'

export interface CandidateElement {
  id: string
  type: string
  props: Record<string, unknown>
}

export interface AnalystNote {
  title: string
  thesisBullets: string[]
  risks: string[]
  citations: string[]
}

type Stats = Record<string, Record<string, unknown>>

function seriesEntries(a: ArtifactSummary) {
  return Object.entries(a.summary_stats as Stats).filter(
    ([k]) => k !== 'unavailable'
  )
}

export function widgetIdFor(a: ArtifactSummary): string {
  return `w-${a.artifact_id}`
}

export function elementForArtifact(a: ArtifactSummary): CandidateElement {
  const id = widgetIdFor(a)
  const s = a.summary_stats as Record<string, unknown>

  switch (a.kind) {
    case 'kpi':
      return {
        id,
        type: 'KpiStatCard',
        props: {
          artifactId: a.artifact_id,
          label: s.label,
          valueFormatted: s.valueFormatted,
          deltaFormatted: s.deltaFormatted,
          trend: s.trend,
          sentiment: s.sentiment,
          sparklineSeriesKey: 'sparkline',
          provenanceText: s.provenanceText,
        },
      }
    case 'timeseries': {
      const entries = seriesEntries(a)
      const spread = entries.length === 1 && entries[0][1].unit === 'bp'
      return {
        id,
        type: 'TimeSeriesChartCard',
        props: {
          artifactId: a.artifact_id,
          title: a.title,
          ...(spread ? { subtitle: 'bp', showZeroLine: true } : {}),
          chartMode: spread ? 'histogram' : 'line',
          series: entries.map(([key, v]) => ({ key, label: String(v.label) })),
          defaultTimeframe: '5Y',
          span: 2,
        },
      }
    }
    case 'yield_curve':
      return {
        id,
        type: 'YieldCurveCard',
        props: {
          artifactId: a.artifact_id,
          title: a.title,
          curves: seriesEntries(a).flatMap(([, v]) => [
            { label: String(v.label), dateLabel: String(v.date_label) },
            ...(v.compare_date_label
              ? [
                  {
                    label: String(v.label),
                    dateLabel: String(v.compare_date_label),
                  },
                ]
              : []),
          ]),
          span: 1,
        },
      }
    case 'regime': {
      const ev = (s.evidence ?? {}) as Record<string, string>
      return {
        id,
        type: 'MacroRegimeMatrixCard',
        props: {
          artifactId: a.artifact_id,
          title: a.title,
          growthSignal: s.growthSignal,
          inflationSignal: s.inflationSignal,
          liquiditySignal: s.liquiditySignal,
          // Evidence strings are Python-formatted; this only joins them.
          summaryBullets: [
            `${ev.growth_measure}: QoQ ${ev.gdp_qoq_last} vs ${ev.gdp_qoq_prior_2q_avg} prior 2Q avg`,
            `${ev.inflation_measure}: ${ev.inflation_yoy} YoY${ev.inflation_3m_ann ? `, ${ev.inflation_3m_ann} 3M ann.` : ''}`,
            `Policy rate ${ev.policy_rate} (${ev.policy_change_6m} over 6M)`,
          ],
          span: 1,
        },
      }
    }
    case 'table':
      return {
        id,
        type: 'DataTableCard',
        props: {
          artifactId: a.artifact_id,
          title: a.title,
          columns: s.columns,
          span: 2,
        },
      }
    // Company cards: thin props, the body reads rows/metrics/grid from the artifact.
    case 'statement':
      return {
        id,
        type: 'FinancialStatementTable',
        props: {
          artifactId: a.artifact_id,
          title: a.title,
          statement: s.statement,
          span: 2,
        },
      }
    case 'health':
      return {
        id,
        type: 'CompanyHealthScorecard',
        props: { artifactId: a.artifact_id, title: a.title, span: 1 },
      }
    case 'dcf':
      return {
        id,
        type: 'DCFMatrixCard',
        props: {
          artifactId: a.artifact_id,
          ticker: s.ticker,
          title: a.title,
          span: 2,
        },
      }
  }
}

export function elementForNote(
  note: AnalystNote,
  turnId: string
): CandidateElement {
  return {
    id: `note-${turnId}`,
    type: 'AnalystNoteCard',
    props: { ...note, span: 1 },
  }
}
