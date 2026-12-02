# Proposal

## Why

Phase 1 stops at the macro level: the terminal can say "US inflation is sticky" but cannot drill into a company's statements, cash generation, leverage or valuation. Phase 2 (ROADMAP) adds that drill-down. This change builds its backend half first — the company data, the normalized statements and every valuation/health number — so the numbers exist, are tested and traceable before any card or analyst tool depends on them (CLAUDE rule 1: no LLM arithmetic).

This is change 1 of 2 for Phase 2. Change 2 (`add-equity-cards-and-analyst`, proposed separately) adds the three catalog cards, the DCF sliders, the System 2 tools, the router wiring and the end-to-end DoD run.

## What Changes

- New `apps/api/app/modules/equity/` module and `/api/equity/*` endpoints.
- **US companies (SEC filers):** annual income statement, balance sheet and cash flow from XBRL via `edgartools`, mapped to one canonical set of line items, up to 6 fiscal years. Needs a declared SEC identity (`EDGAR_IDENTITY` in `.env`, as SEC requires).
- **Non-US companies (and US fallback):** the same canonical line items from `yfinance` annual statements (zero-key, usually 4 fiscal years). No FMP/EODHD adapter (FMP's free plan is US-only).
- **Data completeness:** every company dataset reports which line items and periods are missing; artifacts built on incomplete data carry a `PARTIAL` flag naming the gaps (the badge DESIGN §6.3 reserves for Phase 2).
- **Deterministic Python math:** ROIC, FCF margin, Net debt / EBITDA, interest coverage, 3Y/5Y CAGRs (revenue, FCF, EPS), each with a 5-step score band for the health scorecard.
- **DCF:** a two-stage FCF DCF with a WACC × terminal-growth sensitivity grid (implied value per share and % vs current price), CAPM-based default WACC from registry rates, and a recompute endpoint for the future sliders.
- New artifact kinds `statement`, `health`, `dcf` in the existing DataArtifact store; all equity endpoints except the recompute endpoint are exposed over MCP (summaries only).
- DuckDB cache for company fundamentals (24 h TTL, stale-on-failure like the macro cache).
- `scripts/verify_equity.py`: live check of the canonical mapping against a fixed ticker list (US and EU).
- Form 4 insider data is **out of scope** (moved to the backlog).

## Capabilities

### New Capabilities
- `equity-fundamentals`: resolving a ticker to a data source, fetching and caching annual statements, normalizing them to canonical line items, completeness reporting, and the statement artifact.
- `equity-valuation`: health metrics with score bands, CAGRs, the DCF model, its sensitivity grid and the recompute endpoint.

### Modified Capabilities
<!-- None: no existing specs (Phases 0–1 were built without OpenSpec). -->

## Impact

- **Code:** new `apps/api/app/modules/equity/` (router, providers, normalization, metrics, dcf); `app/core/artifacts.py` (`ArtifactKind` gains `statement`, `health`, `dcf`); `app/main.py` (router + MCP exclusion for the recompute endpoint); new `scripts/verify_equity.py`; tests.
- **Dependencies:** `edgartools` added to `apps/api/pyproject.toml` (pure Python). `yfinance` already present.
- **Configuration:** `EDGAR_IDENTITY` ("Name email") added to `.env.example`. Without it, US companies fall back to yfinance with a `PARTIAL` note instead of failing.
- **Network:** new outbound calls to SEC EDGAR (`data.sec.gov`, rate-limited to 10 req/s by SEC policy) and Yahoo Finance.
- **Desktop:** none in this change; `shared/artifacts.ts` kinds are extended in change 2.
