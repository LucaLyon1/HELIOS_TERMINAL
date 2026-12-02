import { beforeEach, describe, expect, it, vi } from 'vitest'

// A plain stub (not vi.fn): vitest's mock-result tracking re-reports rejected promises.
const py = vi.hoisted(() => ({
  calls: [] as string[],
  impl: (async () => ({})) as (path: string) => Promise<unknown>,
}))
vi.mock('./python', () => ({
  callPython: (path: string) => {
    py.calls.push(path)
    return py.impl(path)
  },
}))

import { makeTools, type TurnCollector } from './tools'

const summary = (kind: string) => ({
  artifact_id: `${kind}_1`,
  kind,
  title: 't',
  summary_stats: {},
  provenance: [],
})

function setup() {
  const collector: TurnCollector = { artifacts: [], note: null }
  const tools = makeTools(
    () => collector,
    () => ''
  )
  const tool = (name: string) => {
    const t = tools.find(x => x.name === name)
    if (!t) throw new Error(`no tool ${name}`)
    return t
  }
  return { collector, tool }
}

describe('company tools', () => {
  beforeEach(() => {
    py.calls = []
  })

  it('build_statement calls the statement endpoint and collects the artifact', async () => {
    py.impl = async () => summary('statement')
    const { collector, tool } = setup()
    await tool('build_statement').run({
      ticker: 'SAP.DE',
      statement: 'cashflow',
    })
    expect(py.calls).toEqual(['/api/equity/SAP.DE/statement/cashflow'])
    expect(collector.artifacts.map(a => a.kind)).toEqual(['statement'])
  })

  it('build_dcf passes only the overrides the user gave, in percent', async () => {
    py.impl = async () => summary('dcf')
    const { tool } = setup()
    await tool('build_dcf').run({ ticker: 'MSFT' })
    await tool('build_dcf').run({ ticker: 'MSFT', wacc: 9 })
    expect(py.calls).toEqual([
      '/api/equity/MSFT/dcf',
      '/api/equity/MSFT/dcf?wacc=9',
    ])
  })

  it('surfaces Python errors to the model', async () => {
    py.impl = async () => {
      throw new Error("HTTP 404: no annual statements found for ticker 'NOPE'")
    }
    const { collector, tool } = setup()
    await expect(tool('build_health').run({ ticker: 'NOPE' })).rejects.toThrow(
      /404.*NOPE/
    )
    expect(collector.artifacts).toEqual([])
  })

  it('company_profile returns the profile without collecting an artifact', async () => {
    py.impl = async () => ({ ticker: 'AAPL', source: 'SEC EDGAR' })
    const { collector, tool } = setup()
    expect(
      JSON.parse(await tool('company_profile').run({ ticker: 'AAPL' }))
    ).toEqual({ ticker: 'AAPL', source: 'SEC EDGAR' })
    expect(collector.artifacts).toEqual([])
  })
})

describe('close_cards', () => {
  const canvas = [
    { id: 'w-kpi_1', type: 'KpiStatCard', title: 'US CPI', pinned: false },
    { id: 'w-yc_1', type: 'YieldCurveCard', title: 'Curves', pinned: true },
    {
      id: 'w-ts_1',
      type: 'TimeSeriesChartCard',
      title: 'Policy rates',
      pinned: false,
    },
  ]
  const turn = (): TurnCollector => ({
    artifacts: [],
    note: null,
    canvas,
    close: [],
  })
  const closeTool = (c: TurnCollector) => {
    const t = makeTools(
      () => c,
      () => ''
    ).find(x => x.name === 'close_cards')
    if (!t) throw new Error('no close_cards')
    return t
  }

  it('allUnpinned closes unpinned cards and reports the pinned one kept', async () => {
    const c = turn()
    const out = JSON.parse(await closeTool(c).run({ allUnpinned: true }))
    expect(out).toEqual({
      closed: ['w-kpi_1', 'w-ts_1'],
      keptPinned: ['w-yc_1 (Curves)'],
      notFound: [],
    })
    expect(c.close).toEqual(['w-kpi_1', 'w-ts_1'])
  })

  it('named ids: pinned kept, unknown reported, the rest closed', async () => {
    const c = turn()
    const out = JSON.parse(
      await closeTool(c).run({ widgetIds: ['w-ts_1', 'w-yc_1', 'w-gone'] })
    )
    expect(out).toEqual({
      closed: ['w-ts_1'],
      keptPinned: ['w-yc_1 (Curves)'],
      notFound: ['w-gone'],
    })
    expect(c.close).toEqual(['w-ts_1'])
  })
})
