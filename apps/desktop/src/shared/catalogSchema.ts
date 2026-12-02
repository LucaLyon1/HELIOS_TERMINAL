/**
 * json-render component catalog (docs/UI_CATALOG_EJS.txt §2), shared by the
 * main process (DecisionRouter prompts) and the renderer (registry).
 * Props are the contract: never change them to fit a design detail.
 */
import {
  defineCatalog,
  type InferCatalogComponents,
  type InferComponentProps,
} from '@json-render/core'
import { schema } from '@json-render/react/schema'
import { z } from 'zod'

const span3 = z.union([z.literal(1), z.literal(2), z.literal(3)])
const span2 = z.union([z.literal(1), z.literal(2)])

export const catalog = defineCatalog(schema, {
  components: {
    CanvasGrid: {
      props: z.object({
        columns: span3,
        gap: z.enum(['sm', 'md']),
      }),
      description:
        'Top-level container for the Research Canvas. Children are widget cards and section headers.',
    },
    SectionHeader: {
      props: z.object({
        title: z.string(),
        subtitle: z.string().optional(),
        badge: z.string().optional(),
      }),
      description:
        'Contextual regime/topic header spanning the full canvas width.',
    },
    KpiStatCard: {
      props: z.object({
        artifactId: z.string(),
        label: z.string(),
        valueFormatted: z.string(),
        deltaFormatted: z.string().optional(),
        trend: z.enum(['up', 'down', 'flat']),
        sentiment: z.enum(['positive', 'negative', 'neutral']),
        sparklineSeriesKey: z.string().optional(),
        provenanceText: z.string(),
      }),
      description:
        'Use when highlighting 1–4 headline macro indicators or spreads. Copy valueFormatted, deltaFormatted, trend, sentiment and provenanceText verbatim from the KPI artifact summary.',
    },
    TimeSeriesChartCard: {
      props: z.object({
        artifactId: z.string(),
        title: z.string(),
        subtitle: z.string().optional(),
        chartMode: z.enum(['line', 'area', 'histogram']),
        series: z
          .array(
            z.object({
              key: z.string(),
              label: z.string(),
              color: z.string().optional(),
              axis: z.enum(['left', 'right']).optional(),
            })
          )
          .min(1),
        defaultTimeframe: z.enum(['1Y', '3Y', '5Y', '10Y', 'MAX']),
        showZeroLine: z.boolean().optional(),
        span: span3,
      }),
      description:
        'Use when visualizing macro trends, inflation, central bank rates, or spreads over time. series[].key must match a series key in the timeseries artifact.',
    },
    YieldCurveCard: {
      props: z.object({
        artifactId: z.string(),
        title: z.string(),
        curves: z.array(z.object({ label: z.string(), dateLabel: z.string() })),
        span: span2,
      }),
      description:
        'Use when comparing current vs 1-year-ago sovereign yield curves (e.g. US Treasury vs Euro AAA).',
    },
    MacroRegimeMatrixCard: {
      props: z.object({
        artifactId: z.string(),
        title: z.string(),
        growthSignal: z.enum(['accelerating', 'slowing', 'contracting']),
        inflationSignal: z.enum(['heating', 'cooling', 'target']),
        liquiditySignal: z.enum(['easing', 'tightening', 'neutral']),
        summaryBullets: z.array(z.string()),
        span: span2,
      }),
      description:
        'Use when synthesizing a multi-indicator macro regime (Goldilocks / Reflation / Stagflation / Deflation). Signals come verbatim from the regime artifact.',
    },
    DataTableCard: {
      props: z.object({
        artifactId: z.string(),
        title: z.string(),
        columns: z.array(
          z.object({
            key: z.string(),
            label: z.string(),
            align: z.enum(['left', 'right']).optional(),
          })
        ),
        highlightThreshold: z
          .object({
            key: z.string(),
            operator: z.enum(['>', '<']),
            value: z.number(),
          })
          .optional(),
        span: span3,
      }),
      description:
        'Use for cross-country comparisons (US vs Eurozone vs France vs Germany CPI/GDP/Unemployment).',
    },
    FinancialStatementTable: {
      props: z.object({
        artifactId: z.string(),
        title: z.string(),
        statement: z.enum(['income', 'balance', 'cashflow']),
        span: span3,
      }),
      description:
        'Use for a company annual statement (income, balance sheet or cash flow): line items × fiscal years with a YoY column. Rows come from the statement artifact.',
    },
    CompanyHealthScorecard: {
      props: z.object({
        artifactId: z.string(),
        title: z.string(),
        span: span2,
      }),
      description:
        'Use for a company financial-health read: ROIC, FCF margin, leverage, interest coverage and growth rates, each with a 1–5 score band from the health artifact.',
    },
    DCFMatrixCard: {
      props: z.object({
        artifactId: z.string(),
        ticker: z.string(),
        title: z.string(),
        span: span2,
      }),
      description:
        'Use for a company DCF valuation: WACC × terminal-growth sensitivity grid with sliders; values are recomputed by Python.',
    },
    AnalystNoteCard: {
      props: z.object({
        title: z.string(),
        thesisBullets: z.array(z.string()),
        risks: z.array(z.string()),
        citations: z.array(z.string()),
        span: span2,
      }),
      description:
        'Use when pairing visual charts with structured takeaways. Never state numbers that are not in an artifact summary.',
    },
  },
  actions: {},
})

export type CatalogComponentType = keyof InferCatalogComponents<typeof catalog>
export type PropsOf<K extends CatalogComponentType> = InferComponentProps<
  typeof catalog,
  K
>
