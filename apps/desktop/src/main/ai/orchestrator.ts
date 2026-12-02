/** System 2 analyst turn: tools → note → reply → candidates → System 1 router → patch. */
import { applySpecPatch, type Spec } from '@json-render/core'

import type {
  ActiveDomain,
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
import { buildCloseOps, HEADER_ID, MAX_WIDGETS } from './layoutPatch'
import { type AnalystConversation, getProvider, LlmRefusal } from './llm'
import { callPython } from './python'
import { unverifiedFigures } from './numberGuard'
import { type CanvasCard, makeTools, type TurnCollector } from './tools'

const SYSTEM_PROMPT = `You are the analyst in a personal research terminal: macro (US, Euro area, France, Germany) and individual companies.
The user asks questions; you answer by registering data artifacts with your tools. Each artifact becomes a card on the user's Research Canvas, chosen and laid out by a separate router.

Hard rules:
- Every number you state must appear verbatim in a tool result's summary_stats or provenance. Never compute, convert, round or estimate numbers yourself; all arithmetic happens in Python. If you want a derived figure (a spread, a YoY rate, a change), request it with the right tool or transform.
- Never invent data. If a tool reports a series or region as unavailable (some Euro-area sources can be down), say so plainly and work with what is available.
- Tools return summaries only, never raw arrays; that is intentional.
- If a summary is flagged partial or has notes (missing years, approximations), say so in your reply instead of presenting the result as complete.

How to work:
1. Pick the artifacts that answer the question. Lead with 2-4 KPIs (build_kpi) for the headline figures when the question is about the current state; then build_timeseries for trends (group comparable units, at most 6 series), build_yield_curves for curves, build_snapshot for cross-country comparisons, build_regime for a growth/inflation/liquidity read, build_spread for differentials. Call independent tools in parallel.
   For companies: company_profile to check a ticker; build_statement for statements (free cash flow is on the cashflow statement); build_health for quality, leverage, coverage and growth; build_dcf for valuation. US tickers are plain (MSFT); European ones use Yahoo suffixes (MC.PA, SAP.DE, ASML.AS, NESN.SW, ULVR.L). Python chooses every DCF input; pass wacc, terminal_growth or growth only when the user stated that rate, unchanged. Company and macro tools can be combined.
2. Then call write_analyst_note once: 2-4 thesis bullets, 1-3 risks, citations = the artifact_ids you relied on.
Canvas: each user message ends with the cards currently on the canvas (id · card · title · pinned). When the user asks to close, clear or tidy cards, call close_cards with their ids (or allUnpinned: true for "close everything"); no note is needed for a pure close request. Never try to close pinned cards: say which pinned cards you kept and that the user can unpin them or use their ✕. To close cards and show new ones in the same request, call close_cards and the data tools in the same turn.
Keep the canvas relevant: on every question, compare it with the canvas listing and, in the same turn, call close_cards for unpinned cards that are unrelated to the new question (another company, macro versus company, or a different macro theme), including the analyst notes written for them. Keep follow-ups on the same subject ("and its debt?"), cards needed for a comparison the user asks for, and any card the user mentions. If in doubt, keep the card. Never count pinned cards as removed. When you removed cards, say so in one short clause of your reply (e.g. "I cleared the Microsoft cards").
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
  health: 5,
  statement: 6,
  dcf: 7,
}

const COMPANY_KINDS = new Set(['statement', 'health', 'dcf'])

/** Router domain from the kinds of artifacts a turn produced (design §7). */
export function domainOf(kinds: string[]): ActiveDomain {
  const company = kinds.some(k => COMPANY_KINDS.has(k))
  const macro = kinds.some(k => !COMPANY_KINDS.has(k))
  if (company && macro) return 'mixed'
  return company ? 'company' : 'macro'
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
  if (name === 'build_statement') return `${i.statement} statement ${i.ticker}`
  if (name === 'build_health') return `health ${i.ticker}`
  if (name === 'build_dcf') {
    const o = (['wacc', 'terminal_growth', 'growth'] as const)
      .filter(k => i[k] != null)
      .map(k => `${k} ${i[k]}%`)
    return `DCF ${i.ticker}${o.length ? ` (${o.join(', ')})` : ''}`
  }
  if (name === 'company_profile') return `profile ${i.ticker}`
  return name.replace(/_/g, ' ')
}

function canvasCards(spec: Spec | null, pinned: Set<string>): CanvasCard[] {
  if (!spec?.root || !spec.elements[spec.root]) return []
  return (spec.elements[spec.root].children ?? [])
    .filter(id => id !== HEADER_ID && spec.elements[id])
    .map(id => {
      const el = spec.elements[id]
      const p = el.props as Record<string, unknown>
      return {
        id,
        type: el.type,
        title: String(p.title ?? p.label ?? id),
        pinned: pinned.has(id),
      }
    })
}

/** Appended to the user's message so the model can name cards (design §6). */
function canvasListing(cards: CanvasCard[]): string {
  if (cards.length === 0) return '\n\n[Canvas: empty]'
  const lines = cards.map(
    c => `${c.id} · ${c.type} · "${c.title}"${c.pinned ? ' · pinned' : ''}`
  )
  return `\n\n[Canvas now: id · card · title · pinned]\n${lines.join('\n')}`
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
  const pinned = new Set(req.canvas.pinnedIds)
  collector = {
    artifacts: [],
    note: null,
    canvas: canvasCards(req.canvas.spec, pinned),
    close: [],
  }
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
    const { text: reply } = await convo.send(
      req.text + canvasListing(collector.canvas ?? []),
      {
        onText: delta => emit({ turnId, type: 'text', delta }),
        onNotice: text =>
          emit({
            turnId,
            type: 'status',
            id: 'llm-fallback',
            state: 'warn',
            text,
          }),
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
          // Only artifact tools return an ArtifactSummary; close_cards and
          // company_profile return other JSON and keep the raw detail.
          const parsed =
            ok && detail.startsWith('{') ? JSON.parse(detail) : null
          if (parsed?.artifact_id && parsed.summary_stats) {
            const a = parsed as ArtifactSummary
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
      }
    )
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

    // Close requested cards first (deterministic ops, pinned protected), then route
    // any new cards against the post-close canvas so both patches apply in order.
    let spec = req.canvas.spec
    if (collector.close?.length) {
      const close = buildCloseOps(spec, collector.close, pinned)
      if (close.ops.length) {
        let next = structuredClone(spec ?? { root: '', elements: {} })
        for (const op of close.ops)
          next = applySpecPatch(
            next,
            op as Parameters<typeof applySpecPatch>[1]
          )
        spec = close.empty ? null : next
        emit({
          turnId,
          type: 'canvas',
          ops: close.ops,
          closedIds: close.closed,
          empty: close.empty,
        })
      }
    }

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
    const existing = existingWidgets(spec, pinned)
    const regime = artifacts.find(a => a.kind === 'regime')?.summary_stats as
      | Record<string, string>
      | undefined
    const result = await routeLayout(
      {
        userQuery: req.text,
        activeDomain: domainOf(artifacts.map(a => a.kind)),
        pinnedWidgetIds: [...pinned],
        existingWidgets: existing,
        availableSlots: MAX_WIDGETS - existing.filter(w => w.pinned).length,
        candidates,
      },
      {
        spec,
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
