# Tasks

## 1. Setup

- [x] 1.1 Add `edgartools` to `apps/api/pyproject.toml` and run `uv sync`; verify `uv run python -c "import edgar"` succeeds and the existing 43 API tests still pass
- [x] 1.2 Add `EDGAR_IDENTITY` (format `Name email`, with SEC's reason) to `.env.example`; ask the user to set it in `.env` before task 2.4's live check
- [x] 1.3 Log deferred Form 4 insider data in `docs/BACKLOG.md`, and the FMP-free-tier-is-US-only finding in `docs/DECISIONS.md`; verify both entries exist

## 2. Canonical data and sources

- [x] 2.1 Create `app/modules/equity/canonical.py` with the canonical items (key, label, statement, hierarchy level, subtotal flag) and the SEC concept / yfinance row mapping tables (design §4); verify by a unit test that every item has a mapping in both sources (or a documented derivation)
- [x] 2.2 Implement `app/providers/yahoo_fundamentals.py` (annual statements + quote: price, beta, currency, sector) returning canonical periods with capex as a positive outflow, lease-free total debt, FCF derivation, EPS fallback, ordinary-shares approximation (noted) and padded no-revenue periods dropped; verify with unit tests on recorded DataFrame fixtures (MC.PA-like shape, a missing-row case, missing diluted shares)
- [x] 2.3 Implement `app/providers/sec_edgar.py` on `Company.get_facts()` with 10-K-only filtering, 350–380-day durations, fiscal-year-end instants, latest-filed-wins, fiscal-year labels counted back from the newest 10-K, predecessor-registrant merge and the basic-shares approximation (design §2, §4); verify with unit tests on a recorded companyfacts fixture, including a restated value, a concept that only exists under its fallback tag, a January year-end label and the basic-shares note
- [x] 2.4 Write `scripts/verify_equity.py` (tickers in design Risks) printing source, fiscal years, missing items, and the SEC cross-check vs `get_revenue()` / `get_net_income()` / `get_operating_cash_flow()` (fail > 0.5 %); verify it runs live and record its output in `scripts/verified_equity.json`

## 3. Resolution, completeness and cache

- [x] 3.1 Implement source resolution in `app/modules/equity/store.py` (suffix → yfinance; 10-K filer → SEC; 20-F/40-F → yfinance; no identity → yfinance with note; nothing → `UnknownTicker`); verify each branch with unit tests using fake providers
- [x] 3.2 Implement completeness reporting (missing items per fiscal year, `partial`, notes); verify the spec's "Missing line item" and "Complete data" scenarios as tests
- [x] 3.3 Implement the 24 h DuckDB cache (`equity_fundamentals`) and 1 h quote cache with stale-on-failure; verify tests for "second request within TTL makes no outbound call" and "source down with cached copy is served stale"

## 4. Valuation math

- [x] 4.1 Implement `app/modules/equity/metrics.py`: ROIC, FCF margin, net debt / EBITDA (liquidity incl. short-term investments), interest coverage, 3Y/5Y CAGRs with "n/m" and "unavailable" cases; verify every equity-valuation Health / Growth scenario as a unit test (incl. 100 → 161.05 = 10.00 %)
- [x] 4.2 Implement score bands and labels from the design §7 table; verify boundary values (e.g. ROIC exactly 10 % → band 4) in tests
- [x] 4.3 Implement `app/modules/equity/dcf.py` (design §8): default inputs, CAPM WACC with registry risk-free rates, two-stage valuation, 5 × 5 grid with empty invalid cells, % vs price, bounds checks; verify against a hand-computed case in a test, plus negative-FCF (422 rule), unsupported currency, missing beta and missing price cases
- [x] 4.4 Add `fmt.money(x, currency)` to `app/core/fmt.py`; verify `$245.1B`, `€34.2B`, negative values and non-USD/EUR codes in `tests/test_calc_fmt.py`

## 5. Artifacts and endpoints

- [x] 5.1 Extend `ArtifactKind` with `statement`, `health`, `dcf`; implement the builders in `app/modules/equity/service.py` (summaries with formatted strings only, tables/grids in `data`, provenance format from design §6); verify a test that summaries hold display strings only — no list of raw numbers (the health summary keys metrics by name, so a length limit on lists no longer applies)
- [x] 5.2 Add `app/modules/equity/router.py` with the five endpoints (design §9) and exception mapping (404 / 422 / 503) in `main.py`; verify API tests for each endpoint with fake providers, including recompute bounds (WACC 40 % → 422)
- [x] 5.3 Exclude `equity_dcf_recompute` from MCP; verify a test that the MCP tool list contains `equity_profile`, `equity_statement`, `equity_health`, `equity_dcf` and not `equity_dcf_recompute`
- [x] 5.4 Record the equity decisions (company facts over stitched statements, canonical items, DCF defaults, score bands, `EDGAR_IDENTITY` fallback) in `docs/DECISIONS.md`; verify the entries exist

## 6. Integration check

- [x] 6.1 Run the full API suite (`uv run pytest -q`) and `scripts/verify_series.py`; verify both pass
- [x] 6.2 Start the API and call `/api/equity/MSFT/statement/cashflow`, `/api/equity/AAPL/health`, `/api/equity/MSFT/dcf`, `/api/equity/SAP.DE/dcf` and a recompute; verify summaries, provenance and `partial` flags match the specs and the artifact data endpoint returns the tables and grid

## 7. Gap workarounds (found by the live runs)

- [x] 7.1 Approximate missing operating income as pretax income + interest expense (noted); verify a unit test and that XOM/JNJ/PFE/GE health metrics compute
- [x] 7.2 Show interest coverage for the last year that disclosed interest expense, dated (AAPL); verify unit tests for the fallback and that health stays non-partial with a note
- [x] 7.3 Add revenue (total first, utilities), net income (`ProfitLoss`, noted), cash (restricted-inclusive, noted; banks) and lease-inclusive debt (noted) fallbacks; verify unit tests for each note
- [x] 7.4 Retry ECB/Eurostat requests once after 1.5 s on HTTP 503; verify unit tests for success-after-retry and failure after a second 503
- [x] 7.5 Widen `verify_equity.py` to 30 tickers (US sectors incl. a bank and a utility; EUR/CHF/GBP/DKK reporters); verify 30/30 resolve and every SEC cross-check passes
- [x] 7.6 Log the edgartools-standardization gap filler in `docs/BACKLOG.md` with the 30-ticker evidence; verify the entry exists

## Workflow follow-up

- Propose change 2, `add-equity-cards-and-analyst` (FinancialStatementTable, DCFMatrixCard with sliders, CompanyHealthScorecard, System 2 tools, router wiring, Phase 2 DoD run).
- Archive this change once change 2's DoD run confirms the API contract.
