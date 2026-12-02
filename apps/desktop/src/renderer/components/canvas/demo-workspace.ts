/**
 * DEV-ONLY demo workspace: builds real artifacts through the Python API and maps
 * them with the same shared candidate mapping the router uses. Exercises every
 * catalog component plus the error state.
 */
import type { Spec } from '@json-render/core'

import { getJson, postJson, prefetchArtifacts } from 'renderer/lib/api'
import type { ArtifactSummary } from 'renderer/lib/types'
import {
  type CandidateElement,
  elementForArtifact,
  elementForNote,
} from 'shared/candidates'

export async function buildDemoSpec(): Promise<Spec> {
  const requests: Array<Promise<ArtifactSummary>> = [
    getJson('/api/macro/kpi/us_10y'),
    getJson('/api/macro/kpi/us_cpi?transform=yoy'),
    getJson('/api/macro/kpi/spx'),
    getJson('/api/macro/kpi/eurusd'),
    getJson('/api/macro/regime/US'),
    postJson('/api/macro/timeseries', {
      title: 'US inflation vs policy rate',
      lookback: '10Y',
      series: [
        { key: 'us_cpi', transform: 'yoy' },
        { key: 'us_core_pce', transform: 'yoy' },
        { key: 'us_fedfunds' },
      ],
    }),
    getJson('/api/macro/yield-curves?regions=US&regions=EA'),
    postJson('/api/macro/spread', { a: 'us_10y', b: 'us_2y', lookback: '10Y' }),
    getJson('/api/macro/snapshot'),
    // Company cards (Phase 2): SEC filer, partial yfinance company, DCF.
    getJson('/api/equity/MSFT/statement/cashflow'),
    getJson('/api/equity/AAPL/health'),
    getJson('/api/equity/SAP.DE/health'),
    getJson('/api/equity/MSFT/dcf'),
  ]
  const settled = await Promise.allSettled(requests)
  const artifacts = settled.flatMap(r =>
    r.status === 'fulfilled' ? [r.value] : []
  )

  const cards: CandidateElement[] = artifacts.map(elementForArtifact)
  const table = cards.find(c => c.type === 'DataTableCard')
  if (table)
    table.props.highlightThreshold = {
      key: 'inflation_yoy',
      operator: '>',
      value: 3,
    }
  cards.push(
    elementForNote(
      {
        title: 'Demo analyst note',
        thesisBullets: [
          'Placeholder text. The System 2 analyst writes this from artifact summaries.',
        ],
        risks: ['Demo content only; it states no figures.'],
        citations: artifacts.slice(0, 3).map(a => a.artifact_id),
      },
      'demo'
    ),
    {
      id: 'broken',
      type: 'TimeSeriesChartCard',
      props: {
        artifactId: 'timeseries_doesnotexist',
        title: 'Error state check',
        chartMode: 'line',
        series: [{ key: 'x', label: 'x' }],
        defaultTimeframe: '1Y',
        span: 1,
      },
    }
  )

  const regime = artifacts.find(a => a.kind === 'regime')?.summary_stats as
    | Record<string, string>
    | undefined
  const elements: Spec['elements'] = {
    header: {
      type: 'SectionHeader',
      props: {
        title: 'Demo workspace',
        subtitle:
          'Dev-only component gallery: live data from the Python backend',
        ...(regime
          ? { badge: `${regime.region} · ${regime.regime}`.toUpperCase() }
          : {}),
      },
      children: [],
    },
  }
  for (const c of cards)
    elements[c.id] = { type: c.type, props: c.props, children: [] }
  // Load every card's data first so cards animate in at their final size.
  await prefetchArtifacts(
    cards.flatMap(c => {
      const id = c.props.artifactId
      return typeof id === 'string' ? [id] : []
    })
  )
  elements.canvas = {
    type: 'CanvasGrid',
    props: { columns: 3, gap: 'md' },
    children: ['header', ...cards.map(c => c.id)],
  }
  return { root: 'canvas', elements }
}
