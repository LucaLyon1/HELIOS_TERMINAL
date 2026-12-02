# Proposal

## Why

Change 1 (`add-equity-fundamentals-api`) built company statements, health metrics and the DCF in Python, but nothing in the app uses them: asked for "a good analysis of Apple", the analyst could only reply in text and then built US macro cards. This change brings company analysis onto the canvas and completes the Phase 2 Definition of Done. It also fixes a gap the user hit in the same session: asked to "close everything", the analyst could not touch the canvas at all.

## What Changes

- Three new catalog cards (DESIGN §7.7):
  - `FinancialStatementTable` (FIN): line items × fiscal years with subtotals, hierarchy indent and a YoY column.
  - `CompanyHealthScorecard` (HLTH): metric · value · 5-step meter · label.
  - `DCFMatrixCard` (DCF): WACC × terminal-growth heatmap with sliders for WACC, terminal growth and stage-1 growth; every slider change is recomputed by Python.
- A `PARTIAL` footer tag on any card whose artifact is flagged partial, with the notes shown in the artifact popover.
- New analyst (System 2) tools: company profile, statement, health and DCF, each returning the Python summary only; the system prompt covers companies as well as macro.
- Router support for the new card types; the turn's domain becomes `company` / `mixed` / `macro` from the artifacts produced.
- **The analyst can close cards:** a `close_cards` tool closes named cards or all unpinned cards. Pinned cards are never closed by the analyst (CLAUDE rule 6); it says which pinned cards it kept. When nothing remains, the canvas returns to its empty state.
- The rail's COMPANY module chip becomes active.
- The Phase 2 DoD run in the real app.

## Capabilities

### New Capabilities
- `company-cards`: how statement, health and DCF artifacts render as cards, the DCF sliders and recompute, and the PARTIAL tag.
- `company-analysis`: the analyst answering company questions with Python-backed artifacts, and routing those cards onto the canvas.
- `canvas-chat-control`: the analyst closing canvas cards on request, with pinned cards protected.

### Modified Capabilities
<!-- None: change 1's `equity-fundamentals` / `equity-valuation` behaviour is consumed as-is; Phase 1 macro behaviour has no specs. -->

## Impact

- **Desktop main:** `main/ai/tools.ts` (equity tools, `close_cards`), `main/ai/orchestrator.ts` (system prompt, canvas context per turn, close ops before routing, domain, kind order), `main/ai/decisionRouter.ts` (card labels), `shared/analyst.ts` (canvas event), `shared/artifacts.ts` (new kinds), `shared/candidates.ts` (new elements), `shared/catalogSchema.ts` (three components).
- **Desktop renderer:** three new catalog components, `catalog/registry.tsx` (type tags FIN / HLTH / DCF), `components/canvas/widget-card.tsx` (PARTIAL tag, notes), `state/analyst-store.ts` (apply close events), `lib/api.ts` (recompute call), rail module chips.
- **API:** none (uses change 1's endpoints; CORS already allows POST).
- **Dependencies:** `@radix-ui/react-slider` declared as a direct dependency (already installed through `@json-render/shadcn`, same version) for the shadcn-style DCF sliders DESIGN §7.7 asks for.
