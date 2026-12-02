/** Mirrors apps/api Pydantic models (app/core/artifacts.py, app/modules/macro/pulse.py). */

export type Trend = 'up' | 'down' | 'flat'
export type Sentiment = 'positive' | 'negative' | 'neutral'
export type Point = [date: string, value: number]

export type {
  Artifact,
  ArtifactKind,
  ArtifactSummary,
  Provenance,
} from 'shared/artifacts'

export interface TimeseriesData {
  series: Array<{ key: string; label: string; unit: string; points: Point[] }>
  lookback: string
}

export interface YieldCurveData {
  tenors: string[]
  curves: Array<{
    label: string
    region: string
    which: 'current' | '1Y ago'
    date: string
    date_label: string
    values: number[]
  }>
}

export interface TableData {
  columns: Array<{ key: string; label: string; align?: 'left' | 'right' }>
  rows: Array<Record<string, string>>
  raw: Array<Record<string, number | string | null>>
  as_of: Array<Record<string, string>>
}

/** app/modules/equity/service.py: statement artifact data. */
export interface StatementData {
  ticker: string
  currency: string
  fiscal_years: string[]
  period_ends: string[]
  rows: Array<{
    key: string
    label: string
    level: number
    subtotal: boolean
    values: Array<number | null>
    display: string[]
    yoy: number | null
    yoy_display: string
  }>
  partial: boolean
  missing: Record<string, string[]>
}

export interface HealthData {
  metrics: Array<{
    key: string
    label: string
    raw: number | null
    display: string
    band: number | null
    band_label: string | null
    status: 'ok' | 'n/m' | 'unavailable'
    reason: string | null
  }>
  partial: boolean
}

export interface DcfCell {
  value: number | null
  upside: number | null
  reason?: string
  display: string
  upside_display: string
}

/** Grid payload: artifact data of a DCF, and the recompute response (same shape). */
export interface DcfGrid {
  currency: string
  waccs: number[]
  wacc_labels: string[]
  growths: number[]
  growth_labels: string[]
  cells: DcfCell[][]
  base: { row: number; col: number }
  value_per_share: number
  value_display: string
  upside: number | null
  upside_display: string
  range_display: string
  inputs: { wacc: number; terminal_growth: number; growth: number }
  bounds: Record<'wacc' | 'terminal_growth' | 'growth', [number, number]>
  partial: boolean
  notes: string[]
}

export interface KpiData {
  sparkline: Point[]
  unit: string
}

export interface PulseDelta {
  formatted: string
  trend: Trend
  sentiment: Sentiment
}

export interface PulseItem {
  key: string
  label: string
  value_formatted: string | null
  delta_1d: PulseDelta | null
  delta_1m: PulseDelta | null
  series_id: string | null
  provider: string | null
  as_of: string | null
  provenance_text: string | null
  stale: boolean
  sparkline: Point[]
  error: string | null
}
