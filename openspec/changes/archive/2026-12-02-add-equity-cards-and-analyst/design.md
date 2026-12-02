# Design

## Context

See proposal.md for motivation and specs/ for behaviour. Current state (observed in code):

- **Turn flow** (`main/ai/orchestrator.ts`): the model calls tools → each tool registers a Python artifact and returns its summary → `write_analyst_note` → reply → candidates (`shared/candidates.ts`, props copied from summaries) → System 1 router (`decisionRouter.ts`: Laya / llm-fallback / rules) → deterministic RFC 6902 patch (`layoutPatch.ts`, `assertPinnedUntouched`) → `layout` event → renderer `canvasStore.applyPatch`.
- **The canvas only changes through a `layout` event, and only when the turn produced candidates.** That's why "close everything" did nothing: no candidates, no patch, and the model had no tool for it and no view of the canvas.
- **Catalog:** `shared/catalogSchema.ts` (Zod props) + `renderer/catalog/registry.tsx` + components; the chrome (type tag, pin/close, provenance footer, STALE tag, artifact popover) lives in `components/canvas/widget-card.tsx`. Bodies fetch arrays with `useArtifact(artifactId)`.
- **Number guard** (`numberGuard.ts`) checks figures with %/bp/pp/σ or decimals against all session summaries, so "$67.0B", "29.1×" and "10.11%" are covered with no change.
- **Change 1 API** (`/api/equity/*`): summaries carry display strings; `data` carries rows, grid, inputs (percent) and bounds; recompute is `POST /api/equity/{ticker}/dcf/recompute` (percent in, grid out); CORS allows POST from the dev server and `file://`.
- `@radix-ui/react-slider` 1.6.1 is already in `node_modules` through `@json-render/shadcn`.

## Goals / Non-Goals

**Goals:**
- Company answers on the canvas with the same guarantees as macro: Python numbers only, provenance on every card, pins respected.
- Closing cards from chat as a deterministic operation, not a model-written patch.

**Non-Goals:**
- Peer comparison tables across several companies, price charts, Form 4 (backlog).
- Letting the analyst move, resize or pin cards.
- A slider-to-chat bridge (the analyst doesn't see slider changes; the card is self-contained).

## Decisions

### 1. Card props are thin; bodies read the artifact
- `FinancialStatementTable { artifactId, title, statement, span }`, `CompanyHealthScorecard { artifactId, title, span }`, `DCFMatrixCard { artifactId, ticker, title, span }`.
- Rows, metrics and the grid come from `GET /api/artifacts/{id}`, as the existing chart and table cards do. Props stay small for the router and model, and no number travels through a prop the model could touch.
- *Alternative:* copy display strings into props (like `KpiStatCard`). Rejected: a 6-year statement or a 25-cell grid would bloat every router prompt.

### 2. Sizes and order
- Statement span 2, DCF span 2, health span 1.
- `KIND_ORDER` puts company cards after macro KPIs: health, statement, DCF.

### 3. DCF interactivity stays in the card
- Radix Slider × 3 (WACC, terminal growth, stage-1 growth), initialised from `data.inputs`, ranges from `data.bounds`, step 0.25 pp (growth 0.5 pp).
- On `onValueCommit` (release or keyboard), the card calls `recomputeDcf(ticker, {wacc, terminal_growth, growth})`. A sequence counter drops out-of-order responses, and a 120 ms shimmer shows while waiting (DESIGN §7.7).
- The recomputed grid lives in component state only; the artifact (and so any saved snapshot) keeps the analyst's base case. Reset restores it without a request.
- **Heatmap colour:** 5 buckets on Python's `upside` value (≤ −30 %, −30 to −10 %, ±10 % neutral, 10–30 %, ≥ 30 %) using the `negative` / `positive` tokens at stepped opacity.
  - This maps a number to a colour; no displayed figure is computed in TypeScript.
  - *Alternative:* Python sends a colour band per cell. Not needed: the thresholds are presentation, not finance.

### 4. PARTIAL tag and notes in the chrome
- `widget-card.tsx` reads `summary_stats.partial` / `summary_stats.notes` from the loaded artifact (any kind) and shows the amber `PARTIAL` tag next to `STALE`.
- The artifact popover gets a "Notes" list. Macro artifacts don't set these keys, so nothing changes for them.

### 5. Analyst tools
- New tools in `main/ai/tools.ts`, mirroring the macro ones:
  - `company_profile(ticker)`;
  - `build_statement(ticker, statement: income|balance|cashflow)`;
  - `build_health(ticker)`;
  - `build_dcf(ticker, wacc?, terminal_growth?, growth?)`, with percent values passed through verbatim.
- 404 / 422 / 503 come back as tool errors with Python's `detail`, so the model can explain them.
- **System prompt:**
  - covers companies;
  - explains ticker conventions (US plain, Yahoo suffixes for Europe);
  - says DCF overrides only come from the user's own words;
  - says partial results and their notes must be mentioned;
  - explains `close_cards` and the pinned rule.
- `describeCall` gains labels for the new tools.

### 6. Closing cards: model chooses ids, code builds the patch
- **Each turn**, the orchestrator appends a compact canvas listing to the user's message, one line per card: `id · type · title · pinned`. The model can map "the policy rates chart" to an id.
  - *Alternative:* a `list_canvas` tool. Rejected: it costs an extra round trip on every close request.
- **Tool `close_cards({ widgetIds?: string[], allUnpinned?: boolean })`** validates against that turn's canvas snapshot:
  - pinned ids → `keptPinned`;
  - absent ids → `notFound`;
  - the rest → `closed`, recorded in the turn collector.
  - It returns that JSON, so the model reports kept and missing cards truthfully.
- **After the model finishes**, `buildCloseOps(spec, ids, pinned)` in `layoutPatch.ts`:
  - removes the slots (highest index first) and the elements, then runs `assertPinnedUntouched`;
  - if no widget remains, it signals `empty`.
- **The orchestrator** applies those ops to its copy of the spec, emits a new `canvas` event `{ ops, closedIds, empty }`, and only then routes any new candidates against the post-close spec. The renderer applies events in order, so the router's patch matches.
- **The renderer** (`analyst-store`) handles `canvas`: `empty` → `canvasStore.clear()` (back to the empty state), else `applyPatch(ops, [])`.
- *Alternative:* let the router's `replace_unpinned` mode do it. Rejected: it only runs when a turn has new cards, and it can't close named cards.

### 7. Domain and router labels
- `activeDomain` comes from the turn's artifact kinds: only `statement|health|dcf` → `company`; both → `mixed`; else `macro`.
- `CARD_LABEL` in `decisionRouter.ts` gains "company financial statement table", "company financial health scorecard", "DCF valuation sensitivity grid", so Laya's relevance question reads naturally.

### 8. COMPANY chip
- `MODULE_CHIPS` marks Company as available. The chips stay non-filtering (as today); they show which modules exist.

## Risks / Trade-offs

- [Laya's relevance threshold (p ≥ 0.10) was calibrated on macro cards; it may drop a company card the user asked for] → **happened in the DoD run**: Laya dropped the MSFT cash-flow statement the analyst had built. Workaround applied: `keepCandidates` in `decisionRouter.ts` always keeps `FinancialStatementTable`, `CompanyHealthScorecard` and `DCFMatrixCard` candidates (each comes from one explicit tool call, so the analyst already chose it); macro cards keep the 0.10 floor. *Alternative not used:* llm-fallback for all company turns — slower and loses Laya's mode detection.
- [First company request is slow: an SEC `companyfacts` download plus parse, ~3–10 s] → the status log already shows each tool running; the 24 h cache makes repeats instant.
- [A canvas listing on every turn grows the conversation] → at most 12 one-line entries per turn, ~100 tokens.
- [Tool results that are not artifacts (`close_cards`, `company_profile`) were parsed as artifacts by the status logger, which threw and told the model its tool had failed — seen in the DoD run: "close everything" worked but the reply said it failed] → the logger only treats results with `artifact_id` and `summary_stats` as artifacts.
- [Slider recompute is lost when the workspace is saved] → by design (the artifact is the analyst's base case); noted in the card's reset tooltip.
- [Wide statement tables at span 2] → horizontal scroll inside the card body; the line-item column stays sticky.

## Migration Plan

Additive only: new components, tools and an event type. Older renderers ignoring `canvas` events can't exist (main and renderer ship together). Rollback = revert the change.
