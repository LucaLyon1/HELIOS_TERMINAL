/**
 * System 1 layout router (UI_CATALOG §3). A backend decides only {mode, which
 * candidates}; buildLayoutPatch turns that into the RFC 6902 patch.
 * Order: local-laya (if loaded) → llm-fallback → rule-based default.
 */
import type { Spec } from '@json-render/core'
import type { Laya } from '@receptron/laya'
import { z } from 'zod'

import type {
  LayoutDecisionInput,
  LayoutDecisionOutput,
  RouterBackend,
} from 'shared/analyst'
import type { CandidateElement } from 'shared/candidates'
import { getLaya } from './laya'
import { buildLayoutPatch } from './layoutPatch'
import { getProvider } from './llm'

type Mode = LayoutDecisionOutput['mode']
interface Decision {
  mode: Mode
  selected: string[]
  confidence?: number
  backend: RouterBackend
}

const RESET = /\b(reset|clear|start over|fresh|switch to)\b/i
const CARD_LABEL: Record<string, string> = {
  KpiStatCard: 'headline number',
  TimeSeriesChartCard: 'time-series chart',
  YieldCurveCard: 'yield curve chart',
  MacroRegimeMatrixCard: 'macro regime matrix',
  DataTableCard: 'comparison table',
  FinancialStatementTable: 'company financial statement table',
  CompanyHealthScorecard: 'company financial health scorecard',
  DCFMatrixCard: 'DCF valuation sensitivity grid',
  AnalystNoteCard: 'analyst takeaways note',
}

/**
 * Calibrated 2026-12-01 on real turn candidates (DECISIONS.md): Laya's relevance
 * probabilities rank well but run low in absolute terms (an on-topic yield-curve card
 * scored 0.16; off-topic controls 0.00-0.08), so cards are kept above a 0.10 floor.
 */
const KEEP_FLOOR = 0.1
/**
 * Company cards are built one per explicit tool call, so the analyst already chose
 * them; Laya's floor (calibrated on macro cards) dropped a requested cash-flow
 * statement in the Phase 2 DoD run (DECISIONS.md, 2026-12-02).
 */
const ALWAYS_KEEP = new Set([
  'FinancialStatementTable',
  'CompanyHealthScorecard',
  'DCFMatrixCard',
])

/** Candidates Laya keeps: above the floor, company cards, else the top 3. */
export function keepCandidates(
  scored: Array<{ id: string; type: string; p: number }>
): string[] {
  const selected = scored
    .filter(x => x.p >= KEEP_FLOOR || ALWAYS_KEEP.has(x.type))
    .map(x => x.id)
  if (selected.length > 0) return selected
  return [...scored]
    .sort((a, b) => b.p - a.p)
    .slice(0, 3)
    .map(x => x.id)
}
const MODE_QUESTION = {
  type: 'choice' as const,
  instructions: 'Does the user ask to reset or clear the workspace?',
  criteria: {
    no: 'the user asks a new question; keep existing cards',
    yes: 'the user explicitly asks to reset, clear, start over or switch view',
  },
}

async function withLaya(
  laya: Laya,
  input: LayoutDecisionInput
): Promise<Decision> {
  const questions: Parameters<Laya['systemOne']>[1] = { mode: MODE_QUESTION }
  input.candidates.forEach((c, i) => {
    questions[`c${i}`] = {
      type: 'noul',
      instructions: `Should the canvas show the ${CARD_LABEL[c.componentType] ?? c.componentType} "${c.artifactTitle}" to answer the request?`,
    }
  })
  const state = {
    request: input.userQuery,
    workspace: input.existingWidgets.map(
      w => `${w.componentType}${w.pinned ? ' (pinned)' : ''}`
    ),
  }
  const res = await laya.systemOne(state, questions)
  const answers = res.answers as Record<
    string,
    { choice?: string; noul?: number; answer_confidence: number }
  >
  const selected = keepCandidates(
    input.candidates.map((c, i) => ({
      id: c.candidateId,
      type: c.componentType,
      p: answers[`c${i}`].noul ?? 0,
    }))
  )
  const confs = Object.values(answers).map(a => a.answer_confidence)
  // Laya misses some explicit resets ("start over: switch to …" scored 0.53 'no'); the rule catches them.
  const reset = answers.mode.choice === 'yes' || RESET.test(input.userQuery)
  return {
    mode: reset ? 'replace_unpinned' : 'patch',
    selected,
    confidence: confs.reduce((sum, c) => sum + c, 0) / confs.length,
    backend: 'local-laya',
  }
}

const LlmDecision = z.object({
  mode: z.enum(['patch', 'replace_unpinned']),
  selectedCandidateIds: z.array(z.string()),
  confidence: z.number(),
})

const ROUTER_SYSTEM = `You are the layout router (System 1) of a macro research terminal.
Given the user's request, the cards already on the canvas and new candidate cards, decide:
- mode: "patch" (keep existing cards, add new ones) unless the user explicitly asks to reset the workspace or switch to a different view; then "replace_unpinned".
- selectedCandidateIds: the candidates worth showing for this request. Prefer 3-8 cards, avoid redundant ones, keep the analyst note when present.
- confidence: 0..1, how sure you are.
Pinned cards are never affected by your decision. Only choose among the given candidate ids.`

async function withLlm(input: LayoutDecisionInput): Promise<Decision> {
  const compact = {
    ...input,
    candidates: input.candidates.map(c => ({
      ...c,
      summaryStats: JSON.stringify(c.summaryStats).slice(0, 1200),
    })),
  }
  const out = await getProvider().structured({
    system: ROUTER_SYSTEM,
    user: JSON.stringify(compact),
    schema: LlmDecision,
  })
  return {
    mode: out.mode,
    selected: out.selectedCandidateIds,
    confidence: out.confidence,
    backend: 'llm-fallback',
  }
}

function ruleBased(input: LayoutDecisionInput): Decision {
  return {
    mode: RESET.test(input.userQuery) ? 'replace_unpinned' : 'patch',
    selected: input.candidates.map(c => c.candidateId),
    backend: 'llm-fallback',
  }
}

export interface RouteResult {
  decision: LayoutDecisionOutput
  newIds: string[]
  /** Set when a backend failed and a fallback decided. */
  warning?: string
}

export async function routeLayout(
  input: LayoutDecisionInput,
  ctx: {
    spec: Spec | null
    candidates: Map<string, CandidateElement>
    header: { title: string; subtitle?: string; badge?: string }
  }
): Promise<RouteResult> {
  const warnings: string[] = []
  let d: Decision | null = null
  const laya = getLaya()
  if (laya) {
    try {
      d = await withLaya(laya, input)
    } catch (err) {
      warnings.push(`laya: ${(err as Error).message}`)
    }
  }
  if (!d && input.candidates.length > 0) {
    try {
      d = await withLlm(input)
    } catch (err) {
      warnings.push(`llm-fallback: ${(err as Error).message}`)
    }
  }
  if (!d) d = ruleBased(input)

  // Keep only real candidates, in the orchestrator's display order.
  const chosen = new Set(d.selected)
  const selected = input.candidates
    .filter(c => chosen.has(c.candidateId))
    .flatMap(c => ctx.candidates.get(c.candidateId) ?? [])
  const { ops, newIds } = buildLayoutPatch({
    spec: ctx.spec,
    pinnedIds: new Set(input.pinnedWidgetIds),
    mode: d.mode,
    selected,
    header: ctx.header,
  })
  return {
    decision: {
      mode: d.mode,
      selectedCandidateIds: selected.map(s => s.id),
      layoutPatch: ops,
      routerBackend: d.backend,
      confidence: d.confidence,
    },
    newIds,
    warning: warnings.length ? warnings.join('; ') : undefined,
  }
}
