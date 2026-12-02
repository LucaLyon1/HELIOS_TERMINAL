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
