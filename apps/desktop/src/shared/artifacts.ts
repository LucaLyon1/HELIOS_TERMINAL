/** Mirrors apps/api Pydantic models (app/core/artifacts.py). Shared by main and renderer. */

export interface Provenance {
  provider: string
  series_id: string
  as_of: string
  stale: boolean
  text: string
}

export type ArtifactKind =
  | 'timeseries'
  | 'yield_curve'
  | 'kpi'
  | 'table'
  | 'regime'
  | 'statement'
  | 'health'
  | 'dcf'

/** What the LLM and the router may see: no arrays (Prepared Data Handle pattern). */
export interface ArtifactSummary {
  artifact_id: string
  kind: ArtifactKind
  title: string
  summary_stats: Record<string, unknown>
  provenance: Provenance[]
}

export interface Artifact extends ArtifactSummary {
  data: Record<string, unknown>
}
