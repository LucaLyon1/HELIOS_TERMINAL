/**
 * System 2 tools. Each wraps a Python artifact endpoint and returns only the
 * artifact summary (id + summary stats + provenance), never raw arrays (CLAUDE rule 4).
 */
import { z } from 'zod'

import type { ArtifactSummary } from 'shared/artifacts'
import type { AnalystNote } from 'shared/candidates'
import type { AnalystTool } from './llm'
import { unverifiedFigures } from './numberGuard'
import { callPython } from './python'

/** A card on the canvas when the turn started (what the model may refer to). */
export interface CanvasCard {
  id: string
  type: string
  title: string
  pinned: boolean
}

/** What one turn produced; the orchestrator resets it per turn. */
export interface TurnCollector {
  artifacts: ArtifactSummary[]
  note: AnalystNote | null
  /** Canvas at turn start, and the card ids `close_cards` accepted. */
  canvas?: CanvasCard[]
  close?: string[]
}

const transform = z
  .enum([
    'level',
    'yoy',
    'qoq',
    'mom',
    'ann3m',
    'ann6m',
    'chg1y',
    'zscore5y',
    'zscore10y',
  ])
  .describe(
    'Python-side transform. Ratio transforms (yoy, qoq, mom, ann3m, ann6m) only for index/price levels, never for rates.'
  )
const lookback = z.enum(['1Y', '3Y', '5Y', '10Y', 'MAX'])
const region = z.enum(['US', 'EA', 'FR', 'DE'])
const ticker = z
  .string()
  .min(1)
  .max(15)
  .describe(
    'Ticker. US companies: plain symbol (MSFT, AAPL). Europe: Yahoo suffix (MC.PA, SAP.DE, ASML.AS, NESN.SW, ULVR.L).'
  )
const pctOverride = (what: string) =>
  z
    .number()
    .optional()
    .describe(
      `${what} in percent (9.0 = 9 %). Only when the user gave this value; otherwise omit to use Python's default.`
    )

function forModel(a: ArtifactSummary): string {
  return JSON.stringify({
    artifact_id: a.artifact_id,
    kind: a.kind,
    title: a.title,
    summary_stats: a.summary_stats,
    provenance: a.provenance.map(p => p.text + (p.stale ? ' (STALE)' : '')),
  })
}

export function makeTools(
  current: () => TurnCollector,
  /** Every artifact summary produced this session, as text (number-guard corpus). */
  corpus: () => string
): AnalystTool[] {
  const artifactTool = <I>(
    name: string,
    description: string,
    input: z.ZodType<I>,
    request: (i: I) => Promise<ArtifactSummary>
  ): AnalystTool<I> => ({
    name,
    description,
    input,
    run: async i => {
      const summary = await request(i)
      current().artifacts.push(summary)
      return forModel(summary)
    },
  })
  const post = (path: string, body: unknown) =>
    callPython<ArtifactSummary>(path, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  const qs = (key: string, values: string[]) =>
    values.map(v => `${key}=${encodeURIComponent(v)}`).join('&')

  const tools = [
    artifactTool(
      'build_timeseries',
      'Register a time-series artifact (up to 6 series) for a chart card. Returns its summary stats.',
      z.object({
        title: z.string(),
        series: z
          .array(z.object({ key: z.string(), transform }))
          .min(1)
          .max(6),
        lookback,
      }),
      i => post('/api/macro/timeseries', i)
    ),
    artifactTool(
      'build_spread',
      'Register a spread artifact (a minus b, in basis points) between two rate/yield series.',
      z.object({
        a: z.string(),
        b: z.string(),
        title: z.string().optional(),
        lookback,
      }),
      i => post('/api/macro/spread', i)
    ),
    artifactTool(
      'build_kpi',
      'Register a KPI artifact: latest value, delta, trend and sentiment for one series.',
      z.object({ key: z.string(), transform }),
      i =>
        callPython<ArtifactSummary>(
          `/api/macro/kpi/${encodeURIComponent(i.key)}?transform=${i.transform}`
        )
    ),
    artifactTool(
      'build_yield_curves',
      'Register a yield-curve artifact (current vs 1Y ago, with 2s10s) for US Treasury and/or Euro AAA.',
      z.object({ regions: z.array(z.enum(['US', 'EA'])).min(1) }),
      i =>
        callPython<ArtifactSummary>(
          `/api/macro/yield-curves?${qs('regions', i.regions)}`
        )
    ),
    artifactTool(
      'build_snapshot',
      'Register a cross-country comparison table artifact.',
      z.object({
        regions: z.array(region).min(1),
        metrics: z
          .array(
            z.enum([
              'inflation_yoy',
              'unemployment',
              'policy_rate',
              'yield_10y',
              'gdp_qoq',
            ])
          )
          .min(1),
      }),
      i =>
        callPython<ArtifactSummary>(
          `/api/macro/snapshot?${qs('regions', i.regions)}&${qs('metrics', i.metrics)}`
        )
    ),
    {
      name: 'company_profile',
      description:
        'Company name, statement source (SEC EDGAR or yfinance), currency, fiscal years and data completeness for a ticker. Use it to check a ticker before building cards.',
      input: z.object({ ticker }),
      run: async (i: { ticker: string }) =>
        JSON.stringify(
          await callPython(
            `/api/equity/${encodeURIComponent(i.ticker)}/profile`
          )
        ),
    } satisfies AnalystTool<{ ticker: string }>,
    artifactTool(
      'build_statement',
      'Register a company annual statement artifact (income, balance or cashflow; up to 6 fiscal years) for a statement table card. Free cash flow is on the cashflow statement.',
      z.object({
        ticker,
        statement: z.enum(['income', 'balance', 'cashflow']),
      }),
      i =>
        callPython<ArtifactSummary>(
          `/api/equity/${encodeURIComponent(i.ticker)}/statement/${i.statement}`
        )
    ),
    artifactTool(
      'build_health',
      'Register a company financial-health artifact: ROIC, FCF margin, net debt / EBITDA, interest coverage and 3Y/5Y CAGRs, each with a 1–5 score band.',
      z.object({ ticker }),
      i =>
        callPython<ArtifactSummary>(
          `/api/equity/${encodeURIComponent(i.ticker)}/health`
        )
    ),
    artifactTool(
      'build_dcf',
      'Register a company DCF artifact with its WACC × terminal-growth sensitivity grid. Python chooses every default input; pass an override only when the user stated that rate.',
      z.object({
        ticker,
        wacc: pctOverride('WACC'),
        terminal_growth: pctOverride('Terminal growth'),
        growth: pctOverride('Stage-1 (5-year) FCF growth'),
      }),
      i => {
        const params = (['wacc', 'terminal_growth', 'growth'] as const)
          .filter(k => i[k] != null)
          .map(k => `${k}=${i[k]}`)
          .join('&')
        return callPython<ArtifactSummary>(
          `/api/equity/${encodeURIComponent(i.ticker)}/dcf${params ? `?${params}` : ''}`
        )
      }
    ),
    artifactTool(
      'build_regime',
      'Register a macro regime artifact (growth / inflation / liquidity signals) for US or EA.',
      z.object({ region: z.enum(['US', 'EA']) }),
      i => callPython<ArtifactSummary>(`/api/macro/regime/${i.region}`)
    ),
    {
      name: 'close_cards',
      description:
        'Close cards on the canvas (ids from the canvas listing in the user message), or all unpinned cards. Pinned cards are never closed: tell the user which pinned cards you kept and that they can unpin or close them with their ✕.',
      input: z.object({
        widgetIds: z.array(z.string()).optional(),
        allUnpinned: z.boolean().optional(),
      }),
      run: async (i: { widgetIds?: string[]; allUnpinned?: boolean }) => {
        const turn = current()
        const cards = new Map((turn.canvas ?? []).map(c => [c.id, c]))
        turn.close ??= []
        const requested = i.allUnpinned
          ? [...cards.keys()]
          : (i.widgetIds ?? [])
        const closed: string[] = []
        const keptPinned: string[] = []
        const notFound: string[] = []
        for (const id of requested) {
          const card = cards.get(id)
          if (!card) notFound.push(id)
          else if (card.pinned) keptPinned.push(`${id} (${card.title})`)
          else {
            if (!turn.close.includes(id)) turn.close.push(id)
            closed.push(id)
          }
        }
        return JSON.stringify({ closed, keptPinned, notFound })
      },
    } satisfies AnalystTool<{ widgetIds?: string[]; allUnpinned?: boolean }>,
    {
      name: 'write_analyst_note',
      description:
        'Write the structured takeaways card. Call once per turn, after the data tools. Quote figures only verbatim from artifact summaries.',
      input: z.object({
        title: z.string(),
        thesisBullets: z.array(z.string()).min(1).max(5),
        risks: z.array(z.string()).max(4),
        citations: z
          .array(z.string())
          .describe('artifact_ids the bullets rely on'),
      }),
      run: async (note: AnalystNote) => {
        // Hard rule 1: figures on the canvas must come from Python, verbatim.
        const text = [note.title, ...note.thesisBullets, ...note.risks].join(
          ' | '
        )
        const bad = unverifiedFigures(text, corpus())
        if (bad.length)
          throw new Error(
            `Rejected: ${bad.join(', ')} not found verbatim in any artifact summary. Do not compute figures; request them with a tool (e.g. build_spread for a rate gap) or remove them, then call write_analyst_note again.`
          )
        current().note = note
        return 'Analyst note recorded.'
      },
    } satisfies AnalystTool<AnalystNote>,
  ]
  return tools as AnalystTool[]
}
