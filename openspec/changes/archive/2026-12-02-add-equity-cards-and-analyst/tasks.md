# Tasks

## 1. Contracts and setup

- [x] 1.1 Declare `@radix-ui/react-slider` as a direct dependency in `apps/desktop/package.json` (same version as installed) and verify `npm ls @radix-ui/react-slider` shows it at the top level and `npm run typecheck` passes
- [x] 1.2 Add `statement | health | dcf` to `shared/artifacts.ts`, the three components to `shared/catalogSchema.ts` (design §1 props) and their data shapes to `renderer/lib/types.ts`; verify `npm run typecheck`
- [x] 1.3 Map the new kinds in `shared/candidates.ts` (`elementForArtifact`, spans per design §2); verify a new `shared/candidates.test.ts` covering one artifact of each kind (ids, types, props copied verbatim)

## 2. Cards

- [x] 2.1 Build `FinancialStatementTable` (subtotal emphasis, 12 px indent per level, sticky line-item column, YoY coloured by sign, "—" for missing); verify by rendering an MSFT cash-flow artifact in the dev app and screenshotting it
- [x] 2.2 Build `CompanyHealthScorecard` (label · value · 5-segment meter · band label; empty meter + reason tooltip for unavailable / n/m); verify with an AAPL and an SAP.DE health artifact in the dev app
- [x] 2.3 Build `DCFMatrixCard` heatmap (5 upside buckets, outlined base cell, "—" + reason for invalid cells, neutral cells when no upside); verify with MSFT and SAP.DE DCF artifacts in the dev app
- [x] 2.4 Add DCF sliders (Radix, bounds from the artifact, `onValueCommit` → `recomputeDcf` in `renderer/lib/api.ts`, sequence counter, 120 ms shimmer, inline error, reset without a request); verify in the dev app that moving WACC re-centres the grid on the new value and reset restores the original
- [x] 2.5 Register the cards and their type tags (FIN, HLTH, DCF) in `catalog/registry.tsx`; add the `PARTIAL` footer tag and a Notes list in the artifact popover in `widget-card.tsx`; verify an SAP.DE health card shows PARTIAL with its notes and an MSFT card shows none
- [x] 2.6 Add the three cards to the dev-only demo workspace (`components/canvas/demo-workspace.ts`) so they can be exercised without the analyst; verify "DEV · LOAD DEMO WORKSPACE" renders them

## 3. Analyst company tools

- [x] 3.1 Add `company_profile`, `build_statement`, `build_health`, `build_dcf` to `main/ai/tools.ts` (overrides passed through in percent; Python `detail` surfaced on 404/422/503) and labels in `describeCall`; verify unit tests for request paths and error surfacing with a stubbed `callPython`
- [x] 3.2 Extend the system prompt (companies, ticker conventions, DCF overrides only from the user, mention partial results); add `health`, `statement`, `dcf` to `KIND_ORDER`; compute `activeDomain` from artifact kinds; verify a unit test for the domain function
- [x] 3.3 Add the company card labels to `CARD_LABEL` in `decisionRouter.ts`; verify the existing router tests still pass
- [x] 3.4 Enable the COMPANY chip in the rail; verify in the dev app that MACRO and COMPANY are enabled and PORTFOLIO / NEWS still show their phase

## 4. Closing cards from chat

- [x] 4.1 Add `buildCloseOps(spec, ids, pinned)` to `layoutPatch.ts` (slots removed highest-first, elements removed, `assertPinnedUntouched`, `empty` when no widget remains); verify `layoutPatch.test.ts` cases: close named, close all unpinned with one pinned, close everything with none pinned → empty, pinned id ignored
- [x] 4.2 Add the per-turn canvas listing to the user message and the `close_cards` tool (validation → closed / keptPinned / notFound recorded in the collector); verify unit tests for each outcome
- [x] 4.3 In the orchestrator, emit the `canvas` event (new `AnalystEvent` variant in `shared/analyst.ts`) before routing and route new candidates against the post-close spec; handle it in `analyst-store.ts` with a new `canvasStore.clear()` for `empty`; verify a unit test that "close then add" yields ops the renderer can apply in order
- [x] 4.4 Extend the system prompt with `close_cards` usage and the pinned rule (say which pinned cards were kept and that the user can unpin or ✕ them); verify in the dev app: "close everything" with one pinned card leaves only that card and the reply names it

## 5. Integration and Definition of Done

- [x] 5.1 Run desktop `npm run typecheck`, `npm test`, Biome on changed files and `npx electron-vite build`; verify all pass
- [x] 5.2 Phase 2 DoD in the real app (Playwright over CDP, as for Phase 1): ask "Analyze MSFT's 5Y FCF, leverage, and run a DCF sensitivity matrix"; verify FIN, HLTH and DCF cards render with SEC provenance, no number-guard warning, and a slider change recomputes the grid; screenshot each step
- [x] 5.3 With a macro card pinned, ask a company question, then "close everything"; verify the pinned card survives both turns and the canvas ends with only that card; then unpin and "close everything" again → empty state
- [x] 5.4 If Laya drops a company card the question asked for, apply the design's Risks workaround and record it in design.md and `docs/DECISIONS.md`; verify the DoD prompt shows all three cards
- [x] 5.5 Record this change's decisions (thin props, in-card recompute, close-cards flow, domain rule) in `docs/DECISIONS.md`; verify the entries exist

## Workflow follow-up

- Archive `add-equity-fundamentals-api` and this change once the DoD run passes (`openspec archive`), which creates the main specs for all five capabilities.
