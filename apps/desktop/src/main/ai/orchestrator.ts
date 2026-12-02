/** System 2 analyst turn: tools → note → reply → candidates → System 1 router → patch. */
import type { Spec } from '@json-render/core'

import type {
  AnalystEvent,
  AnalystRequest,
  LayoutDecisionInput,
  RouterStatus,
} from 'shared/analyst'
import type { ArtifactSummary } from 'shared/artifacts'
import {
  type CandidateElement,
  elementForArtifact,
  elementForNote,
} from 'shared/candidates'
import { routeLayout } from './decisionRouter'
import { HEADER_ID, MAX_WIDGETS } from './layoutPatch'
import { type AnalystConversation, getProvider, LlmRefusal } from './llm'
import { callPython } from './python'
import { unverifiedFigures } from './numberGuard'
import { makeTools, type TurnCollector } from './tools'

const SYSTEM_PROMPT = `You are the analyst in a personal macro research terminal (US, Euro area, France, Germany).
The user asks questions; you answer by registering data artifacts with your tools. Each artifact becomes a card on the user's Research Canvas, chosen and laid out by a separate router.

Hard rules:
- Every number you state must appear verbatim in a tool result's summary_stats or provenance. Never compute, convert, round or estimate numbers yourself; all arithmetic happens in Python. If you want a derived figure (a spread, a YoY rate, a change), request it with the right tool or transform.
- Never invent data. If a tool reports a series or region as unavailable (some Euro-area sources can be down), say so plainly and work with what is available.
- Tools return summaries only, never raw arrays; that is intentional.

How to work:
1. Pick the artifacts that answer the question. Lead with 2-4 KPIs (build_kpi) for the headline figures when the question is about the current state; then build_timeseries for trends (group comparable units, at most 6 series), build_yield_curves for curves, build_snapshot for cross-country comparisons, build_regime for a growth/inflation/liquidity read, build_spread for differentials. Call independent tools in parallel.
2. Then call write_analyst_note once: 2-4 thesis bullets, 1-3 risks, citations = the artifact_ids you relied on.
3. Finally reply in 2-4 sentences of plain text summarising the answer and naming the cards you built. The rail shows raw text, so use no markdown at all (no **bold**, headings, bullet lists or tables).

Series keys you can use (key · label · region · unit · frequency):
`

function catalogLines(series: Array<Record<string, string>>): string {
  return series
    .map(
      s => `${s.key} · ${s.label} · ${s.region} · ${s.unit} · ${s.frequency}`
    )
    .join('\n')
}

const KIND_ORDER: Record<string, number> = {
  kpi: 0,
  regime: 1,
  timeseries: 2,
  yield_curve: 3,
  table: 4,
}

let conversation: AnalystConversation | null = null
let collector: TurnCollector = { artifacts: [], note: null }
/** All artifact summaries produced this session (earlier turns can be cited). */
const sessionArtifacts: ArtifactSummary[] = []

function corpus(): string {
  return JSON.stringify(
    [...sessionArtifacts, ...collector.artifacts].map(a => [
      a.summary_stats,
      a.provenance,
    ])
  )
}
let busy = false
let lastRoute: RouterStatus['last'] = null

export function getLastRoute(): RouterStatus['last'] {
  return lastRoute
}

async function getConversation(): Promise<AnalystConversation> {
  if (conversation) return conversation
  const catalog = await callPython<{ series: Array<Record<string, string>> }>(
    '/api/macro/catalog'
  )
  conversation = getProvider().createConversation(
    SYSTEM_PROMPT + catalogLines(catalog.series),
    makeTools(() => collector, corpus)
  )
  return conversation
}

function describeCall(name: string, input: unknown): string {
  const i = input as Record<string, unknown>
  if (name === 'build_timeseries')
    return `timeseries ${(i.series as Array<{ key: string; transform: string }>).map(s => `${s.key}:${s.transform}`).join(', ')}`
  if (name === 'build_kpi') return `kpi ${i.key}:${i.transform}`
  if (name === 'build_spread') return `spread ${i.a} − ${i.b}`
  if (name === 'build_yield_curves')
    return `yield curves ${(i.regions as string[]).join(', ')}`
  if (name === 'build_snapshot')
    return `snapshot ${(i.regions as string[]).join(', ')}`
  if (name === 'build_regime') return `regime ${i.region}`
  return name.replace(/_/g, ' ')
}

function existingWidgets(
  spec: Spec | null,
  pinned: Set<string>
): LayoutDecisionInput['existingWidgets'] {
  if (!spec?.root || !spec.elements[spec.root]) return []
  return (spec.elements[spec.root].children ?? [])
    .filter(id => id !== HEADER_ID && spec.elements[id])
    .map(id => {
      const el = spec.elements[id]
      const span = Number((el.props as Record<string, unknown>).span ?? 1)
      return {
        widgetId: id,
        componentType: el.type,
        pinned: pinned.has(id),
        span: (span === 2 || span === 3 ? span : 1) as 1 | 2 | 3,
      }
    })
}

export async function runAnalystTurn(
  req: AnalystRequest,
  emit: (e: AnalystEvent) => void
): Promise<void> {
  const { turnId } = req
  const started = Date.now()
  if (busy)
    return emit({
      turnId,
      type: 'error',
      message: 'The analyst is still working on the previous question.',
    })
  busy = true
  collector = { artifacts: [], note: null }
  const callStarts = new Map<string, number>()

  try {
    emit({
      turnId,
      type: 'status',
      id: 'analyst',
      state: 'running',
      text: 'analyst: reading the question',
    })
    const convo = await getConversation()
    const { text: reply } = await convo.send(req.text, {
      onText: delta => emit({ turnId, type: 'text', delta }),
      onToolStart: (id, name, input) => {
        callStarts.set(id, Date.now())
        emit({
          turnId,
          type: 'status',
          id,
          state: 'running',
          text: `${describeCall(name, input)} …`,
        })
      },
      onToolEnd: (id, ok, detail) => {
        const ms = Date.now() - (callStarts.get(id) ?? Date.now())
        let text = detail.slice(0, 140)
        if (ok && detail.startsWith('{')) {
          const a = JSON.parse(detail) as ArtifactSummary
          const missing = (a.summary_stats as { unavailable?: unknown[] })
            .unavailable?.length
          text = `${a.artifact_id} · ${a.title}${missing ? ` · ${missing} unavailable` : ''} (python)`
        }
        emit({
          turnId,
          type: 'status',
          id,
          state: ok ? 'done' : 'warn',
          text,
          ms,
        })
      },
    })
    emit({
      turnId,
      type: 'status',
      id: 'analyst',
      state: 'done',
      text: 'analyst: answer written',
      ms: Date.now() - started,
    })
    // Hard rule 1 on the chat reply: flag figures Python never produced.
    const unverified = unverifiedFigures(reply, corpus())
    if (unverified.length)
      emit({
        turnId,
        type: 'status',
        id: 'number-guard',
        state: 'warn',
        text: `unverified figures in reply: ${unverified.join(', ')}`,
      })
    sessionArtifacts.push(...collector.artifacts)

    // Candidates: one per artifact (KPIs first), the note last.
    const artifacts = [...collector.artifacts].sort(
      (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    )
    emit({
      turnId,
      type: 'artifacts',
      items: artifacts.map(a => ({
        artifactId: a.artifact_id,
        title: a.title,
        kind: a.kind,
      })),
    })
    const elements: CandidateElement[] = artifacts.map(elementForArtifact)
    const candidates: LayoutDecisionInput['candidates'] = artifacts.map(a => ({
      candidateId: elementForArtifact(a).id,
      componentType: elementForArtifact(a).type,
      artifactId: a.artifact_id,
      artifactTitle: a.title,
      summaryStats: a.summary_stats,
    }))
    if (collector.note) {
      const note = elementForNote(collector.note, turnId)
      elements.push(note)
      candidates.push({
        candidateId: note.id,
        componentType: note.type,
        artifactTitle: collector.note.title,
        summaryStats: {},
      })
    }
    if (candidates.length === 0) {
      emit({ turnId, type: 'done', ms: Date.now() - started })
      return
    }

    const routeStart = Date.now()
    emit({
      turnId,
      type: 'status',
      id: 'router',
      state: 'running',
      text: 'router: composing layout …',
    })
    const pinned = new Set(req.canvas.pinnedIds)
    const existing = existingWidgets(req.canvas.spec, pinned)
    const regime = artifacts.find(a => a.kind === 'regime')?.summary_stats as
      | Record<string, string>
      | undefined
    const result = await routeLayout(
      {
        userQuery: req.text,
        activeDomain: 'macro',
        pinnedWidgetIds: [...pinned],
        existingWidgets: existing,
        availableSlots: MAX_WIDGETS - existing.filter(w => w.pinned).length,
        candidates,
      },
      {
        spec: req.canvas.spec,
        candidates: new Map(elements.map(e => [e.id, e])),
        header: {
          title: collector.note?.title ?? req.text.slice(0, 80),
          subtitle: req.text,
          ...(regime
            ? { badge: `${regime.region} · ${regime.regime}`.toUpperCase() }
            : {}),
        },
      }
    )
    const d = result.decision
    lastRoute = {
      backend: d.routerBackend,
      mode: d.mode,
      cards: d.selectedCandidateIds.length,
      confidence: d.confidence,
    }
    if (result.warning)
      emit({
        turnId,
        type: 'status',
        id: 'router-warn',
        state: 'warn',
        text: result.warning.slice(0, 160),
      })
    emit({
      turnId,
      type: 'status',
      id: 'router',
      state: 'done',
      text: `router: ${d.routerBackend} · ${d.selectedCandidateIds.length} cards · ${d.mode}${d.confidence != null ? ` · ${d.confidence.toFixed(2)} conf` : ''}`,
      ms: Date.now() - routeStart,
    })
    emit({ turnId, type: 'layout', decision: d, newIds: result.newIds })
    emit({ turnId, type: 'done', ms: Date.now() - started })
  } catch (err) {
    const message =
      err instanceof LlmRefusal
        ? `The model declined this request: ${err.message}`
        : (err as Error).message
    emit({
      turnId,
      type: 'status',
      id: 'analyst',
      state: 'failed',
      text: message.slice(0, 160),
    })
    emit({ turnId, type: 'error', message })
  } finally {
    busy = false
  }
}
