# Design

## Context

See proposal.md for motivation and specs/ for the required behaviour.

What already exists in `apps/api` and is reused as-is:
- `app/core/artifacts.py`: content-addressed DataArtifacts persisted in DuckDB (`register`, `get`, `GET /api/artifacts/{id}`). Summaries go to the LLM; arrays only to the renderer.
- `app/core/db.py`: one DuckDB file, `ensure_schema`, a process-wide `write_lock` for writes.
- `app/core/cache.py`: TTL + stale-on-failure pattern for macro series; `get_series("us_10y")` / `("ea_aaa_10y")` supply DCF risk-free rates.
- `app/core/fmt.py`: display formatting (`pct_level`, `bp`, `pp`, `compact`, `provenance`).
- `app/main.py`: router mounting, exception → HTTP mapping, `FastApiMCP(..., exclude_operations=[...])`.

External facts checked while planning (2026-12-02):
- `edgartools` 6.5.0 needs a declared SEC identity (`EDGAR_IDENTITY` or `set_identity`). `get_financials()` covers only 3 fiscal years; longer history needs stitching several 10-Ks or company facts.
- yfinance returns 4 annual periods for `MC.PA` / `SAP.DE`, in EUR, with all canonical rows present except diluted EPS (computed instead from net income / diluted shares).
- FMP's free plan is US-only, so no FMP adapter (user decision).

## Goals / Non-Goals

**Goals:**
- One canonical, source-independent company dataset that every metric, the DCF and later cards consume.
- Every number reproducible from the cached dataset plus documented defaults; unit-testable without network.
- Honest gaps: `partial` + notes rather than silent fills or guessed values.

**Non-Goals:**
- Quarterly / TTM data, Form 4, segment data, IFRS XBRL from 20-F filers (they go to yfinance).
- Sector-specific valuation: banks and insurers get the same metrics, which are not meaningful for them (noted in the notes, not modelled).
- Any desktop code (change 2).

## Decisions

### 1. Module layout
- `app/providers/sec_edgar.py` and `app/providers/yahoo_fundamentals.py`: fetch raw statements and return canonical periods (STRUCTURE.md puts providers there).
- `app/modules/equity/canonical.py`: canonical line items (key, label, statement, hierarchy level, subtotal flag) and per-source mapping tables.
- `app/modules/equity/store.py`: resolve ticker → source, 24 h DuckDB cache, stale fallback.
- `app/modules/equity/metrics.py`, `dcf.py`: pure functions on the canonical dataset (no I/O) — the unit-test surface.
- `app/modules/equity/service.py`, `router.py`: artifact builders and endpoints, mirroring `modules/macro`.

### 2. SEC data from company facts, not stitched statements
Use `Company(ticker).get_facts()` (SEC `companyfacts`, one request, full 10-K history), and pick each canonical item from an ordered list of us-gaap concepts (e.g. revenue: `RevenueFromContractWithCustomerExcludingAssessedTax` → `Revenues` → `SalesRevenueNet`). For each fiscal year, keep only 10-K facts; duration facts must span 350–380 days, instants must sit on the fiscal year end; when several filings report the same period, the latest filed value wins (restatements).
- *Alternative:* `get_financials()` — aligned and simple, but 3 years only and company-specific labels.
- *Alternative:* `MultiFinancials` over 4 10-Ks — 6 years, but 4 XBRL downloads per company and filed (not canonical) line items.
- *Check:* `verify_equity.py` compares our latest-year revenue, net income and operating cash flow with edgartools' own aligned getters (`get_revenue()` etc.) and fails beyond 0.5 % difference.
- *Fiscal-year labels (found in implementation):* a fact's `fiscal_year` belongs to the filing that carries it, so a FY2026 10-K labels its FY2025 comparatives "2026". The newest period takes the label of the earliest filing that reports it; older periods count back one year per year of distance. *Alternative:* `period_end.year` — wrong for filers whose January year-end is named after the previous year.
- *Successor registrants (found in implementation):* XOM moved to a new CIK in July 2026 and its new `companyfacts` lacks the FY2025 balance sheet. When edgartools reports a `company.predecessor`, its facts are merged before mapping; latest-filed-wins dedupes overlaps. *Alternative:* follow `get_filings()` across CIKs — needs per-filing XBRL downloads.

### 3. Source resolution
- Ticker with an exchange suffix (`.PA`, `.DE`, `.AS`, …) → yfinance.
- Otherwise, if SEC knows the ticker and the company files 10-Ks → SEC; 20-F/40-F filers → yfinance.
- No `EDGAR_IDENTITY` → yfinance for everyone, with the note "SEC identity not configured".
- Neither source has statements → `UnknownTicker` (404).

### 4. Canonical items and conventions
Items: `revenue`, `operating_income`, `interest_expense`, `pretax_income`, `income_tax`, `net_income`, `diluted_eps`, `diluted_shares`, `d_and_a`, `cash`, `short_term_investments`, `total_debt`, `total_equity`, `total_assets`, `operating_cash_flow`, `capex`, `free_cash_flow`.
- Absolute units in reporting currency; `capex` stored as a positive outflow (yfinance reports it negative).
- `free_cash_flow` = reported value if present, else OCF − capex (spec).
- `total_debt` = short- plus long-term borrowings (current portion included), leases excluded where separable:
  - yfinance "Total Debt" includes lease obligations (MSFT: 56.8B vs 40.3B of borrowings), so it is rebuilt as Long Term Debt + Current Debt, else Total Debt − Capital Lease Obligations.
  - SEC filers that tag debt only with finance leases (KO from FY2024, XOM) fall back to `LongTermDebtAndCapitalLeaseObligations…` concepts (+ `DebtCurrent`, commercial paper, other short-term borrowings). Finance leases are small next to borrowings for these filers; operating leases stay excluded.
- `d_and_a` falls back to `Depreciation` + `AmortizationOfIntangibleAssets` for filers that split it (MSFT).
- `revenue` prefers total `Revenues`, then `RegulatedAndUnregulatedOperatingRevenue` (utilities), then contract revenue — WMT's contract revenue excludes membership income and failed the cross-check.
- `net_income` falls back to `NetIncomeLossAvailableToCommonStockholdersBasic`, then `ProfitLoss` (incl. minority interests, noted) — CAT tags no `NetIncomeLoss`.
- `cash` falls back to `CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents` (noted; PG, GE, INTC), then `CashAndDueFromBanks` (banks).
- `operating_income` missing (XOM, JNJ, PFE, GE) → pretax income + interest expense, noted as including non-operating items (e.g. XOM's equity-affiliate income). *Alternative:* leave ROIC/EBITDA unavailable — rejected as too common (4 of 21 US names).
- Lease-inclusive debt fallbacks (SEC `LongTermDebtAndCapitalLeaseObligations…`, Yahoo "Total Debt" without a lease row) carry the note "total debt includes lease obligations". Notes come from one `APPROXIMATIONS` table, matched per field inside summed alternatives.
- `diluted_shares` approximations, each adding a note (spec "Approximations are disclosed") without `partial`: yfinance often omits the diluted rows → period-end "Ordinary Shares Number"; SEC filers tagging basic only (XOM) → `WeightedAverageNumberOfSharesOutstandingBasic`. One `APPROXIMATIONS` table (source field → note) serves both providers.
- `diluted_eps` falls back to `net_income / diluted_shares` when not reported (flagged in notes).
- `short_term_investments` and `interest_expense` are optional items: absent counts as zero and is not a completeness gap (many companies hold neither; flagging them marked most results `partial`). The coverage metric still reports "interest expense not reported" when debt exists.
- yfinance pads the oldest column with stray rows; periods without revenue are dropped.
- Values ordered oldest → newest.

### 5. Cache
DuckDB table `equity_fundamentals(ticker, source, fetched_at, payload JSON)` holding the normalized dataset (not raw responses), TTL 24 h; on refresh failure the old payload is served with `stale = true`. Market quote (price, beta, currency) cached separately with a 1 h TTL. Same `write_lock` discipline as the macro cache.

### 6. Artifacts
`ArtifactKind` gains `statement`, `health`, `dcf`. Summaries contain formatted strings only (a few per fiscal year at most, e.g. free cash flow per year for the "5Y FCF" question); tables and grids live in `data`. Provenance text: `SEC EDGAR · MSFT 10-K FY2026 · as of 2026-06-30` or `yfinance · SAP.DE annual statements · as of 2025-12-31`. A new `fmt.money(x, currency)` renders `$245.1B` / `€34.2B`.

### 7. Score bands (1 weak → 5 strong)

| Metric | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| ROIC, FCF margin | < 0 % | 0–5 % | 5–10 % | 10–20 % | ≥ 20 % |
| Net debt / EBITDA | > 4× | 3–4× | 2–3× | 1–2× | < 1× or net cash |
| Interest coverage | < 1.5× | 1.5–3× | 3–6× | 6–12× | ≥ 12× or no interest expense |
| CAGRs | < 0 % | 0–3 % | 3–7 % | 7–12 % | ≥ 12 % |

Labels: Weak, Soft, Fair, Good, Strong. Negative EBITDA with positive net debt → band 1.

### 8. DCF defaults
- Base FCF: latest fiscal year. Stage-1 growth (5 years): 3Y revenue CAGR clamped to [0 %, 12 %]; 3 % if not meaningful.
- Terminal growth 2.5 %. Equity risk premium 5.0 %.
- Risk-free: `us_10y` for USD, `ea_aaa_10y` for EUR, else `us_10y` + `partial`.
- Beta: market data, clamped to [0.6, 2.0]; missing → 1.0 + `partial`.
- Cost of debt: interest expense / total debt, clamped to [rf, rf + 6 pp], after tax at the effective rate (tax / pretax, clamped to [0, 35 %], 21 % fallback). No debt → weight 0.
- Weights: market cap (price × diluted shares) and total debt.
- End-of-year discounting; TV = FCF₅ × (1 + g) / (WACC − g); equity = EV − (debt − liquidity); per share = equity / diluted shares.
- Grid: 5 × 5 around the base case (±1 pp, 0.5 pp steps); a cell is empty unless WACC − g ≥ 0.5 pp.
- Recompute bounds: WACC 3–20 %, terminal growth −1–5 %, stage-1 growth −20–30 %.
- *Alternative:* analyst-chosen inputs — rejected; the model would be choosing numbers. The analyst may pass overrides, but defaults are Python's.

### 9. Endpoints

| Method & path | operation_id | MCP |
|---|---|---|
| `GET /api/equity/{ticker}/profile` | `equity_profile` (name, source, currency, fiscal years, completeness) | yes |
| `GET /api/equity/{ticker}/statement/{kind}` (`income` \| `balance` \| `cashflow`) | `equity_statement` | yes |
| `GET /api/equity/{ticker}/health` | `equity_health` | yes |
| `GET /api/equity/{ticker}/dcf` (optional overrides) | `equity_dcf` | yes |
| `POST /api/equity/{ticker}/dcf/recompute` | `equity_dcf_recompute` | **excluded** |

Errors: unknown ticker 404, DCF rule violation / out-of-range override 422, source failure without cache 503 — following the existing exception-handler pattern in `main.py`.

## Risks / Trade-offs

- [XBRL concept variety: companies tag the same item differently] → ordered concept fallbacks + `verify_equity.py` over a fixed list (MSFT, AAPL, NVDA, KO, XOM, MC.PA, SAP.DE, AIR.PA, ASML.AS); missing items surface as `partial`, never as zeros.
- [SEC fair-access limits (10 req/s, identity required)] → one companyfacts request per company per 24 h thanks to the cache; edgartools' own throttling.
- [yfinance scraping breaks or changes labels] → mapping table in one place; failures become 503 / stale cache; verify script catches label drift.
- [DCF defaults drive the answer] → every input is in the summary and overridable; the grid shows sensitivity instead of a single number.
- [Fiscal years ≠ calendar years (MSFT ends June)] → label by fiscal year and show the period end date.
- [Interest expense no longer disclosed (AAPL after FY2023; neither SEC nor Yahoo has it)] → coverage uses the last year that disclosed it, displayed with that year and noted. *Alternatives rejected:* cash interest paid (AAPL stopped reporting that too); estimating interest from debt × a past rate (an invented number).
- [Company-specific XBRL tags leave gaps no us-gaap fallback reaches — 30-ticker run: NEE capex in every year (so no FCF/DCF), NVDA FY2021 capex, GOOGL FY2020–21 shares, PG FY2021 pretax] → flagged `partial`, metric unavailable. Suggested follow-up (BACKLOG): a gap filler that asks edgartools' standardized statements (which map company tags to standard lines) only for still-missing items, noted per item.
- [ECB Data Portal returns transient 503s under rapid sequential calls (seen while running `verify_series.py`)] → `app/providers/sdmx.py` retries once after 1.5 s on a 503 (done alongside this change); a second 503 falls through to the next source / stale cache.
- [Metrics meaningless for banks/insurers] → note in the health artifact when the SIC code is a financial-sector one (SEC) or sector is Financial Services (yfinance).

## Migration Plan

Additive only: new dependency, new endpoints, new DuckDB table created on first use. `EDGAR_IDENTITY` is optional (yfinance fallback). Rollback = remove the router include in `main.py`.
