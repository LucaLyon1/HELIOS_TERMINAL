# Backlog

Work we have agreed to do later. Newest first.

---

## Equity gap filler from edgartools standardized statements (priority: medium, deferred)

**Need:** fill canonical items that no us-gaap concept fallback reaches because the company uses its own XBRL tag.

**Evidence (30-ticker `verify_equity.py`, 2026-12-02):** NEE capex missing in every year (so no FCF or DCF for NextEra), NVDA FY2021 capex, GOOGL FY2020–21 diluted shares, PG FY2021 pretax income: 4 of 21 US names.

**Suggested approach:** after concept mapping, only for items still missing, read edgartools' standardized statements (`get_financials()` / `MultiFinancials`, which map company-specific tags to standard lines) for the affected fiscal years, and add a note per filled item ("capex from edgartools standardized statement"). Costs one XBRL download per gap year, cached with the rest. Re-run `verify_equity.py` to measure what remains.

---

## Insider transactions (Form 4) (priority: medium, deferred)

**Need:** recent insider buys and sells per US company, from SEC Form 4 filings (edgartools `ownership`).

**Why deferred:** listed in the Phase 2 roadmap tasks but not in its Definition of Done; Phase 2 stays focused on statements and valuation (decided 2026-12-02).

**When picked up:** a Python endpoint + System 2 tool returning a summary, shown in the existing `DataTableCard`; no new card needed.

---

## Backup / fallback data sources (priority: high, deferred)

**Need:** many more backup and fallback data sources, so that no single provider outage blanks out part of the terminal.

**Why:** on 2026-12-01, DBnomics (our primary zero-key source for every ECB and Eurostat series) went down for the whole day. Everything Euro-area went dark: the HICP series, Euro AAA curves, Eurozone GDP, unemployment for France/Germany/Euro area, and the France OAT 10Y. The terminal handled it honestly (`—` cells, "unavailable" notes, an analyst that says so), but half of the macro picture was missing.

**What exists today:**
- Per-indicator ordered `sources` in `apps/api/app/modules/macro/registry.py`, with fallback tried in order.
- FRED: fredapi (key) → DBnomics `FRED/…` mirror → no-key `fredgraph.csv`.
- ECB deposit rate: DBnomics → FRED `ECBDFR`.
- A 6 h DuckDB cache that serves the last good copy, flagged STALE, when a refresh fails.
- A DBnomics circuit breaker, so an outage costs about 11 s once, not on every call.
- Almost every Euro-area series still has **only one source** (DBnomics).

**Done (2026-12-02):** ECB Data Portal and Eurostat APIs are now the second source for every DBnomics series (`app/providers/sdmx.py`); all 38 series resolve with DBnomics down.

**Still to do:**
- Add further backups where useful:
  - Banque de France Webstat for the daily OAT (its catalog endpoint answered during the outage; series access not yet checked). Without DBnomics the OAT falls back to the ECB's monthly IRS series.
  - Bundesbank (we have no Bund series yet)
  - OECD, IMF and BIS for cross-country checks
  - Stooq as a market-data backup to yfinance (Databento could back the futures, gold and Brent, but it is paid per GB and has no cash indices)
- Re-run `scripts/verify_series.py` against every source per indicator, and lock the order in the registry from its output.
- Consider a health dashboard per provider: the badge popover in DESIGN §4 already plans per-provider health.
- Decide the policy when sources disagree: which one wins, and whether to show a note in the provenance footer.
