# equity-fundamentals Specification

## Purpose

Provides annual company financial statements, normalized to one canonical set of line items with explicit completeness reporting, so valuation math and cards can treat US and non-US companies the same way and every figure traces to its source.

## Requirements

### Requirement: Ticker source resolution
The system SHALL resolve each ticker to one statement source: SEC XBRL filings for companies that file 10-Ks with the SEC, otherwise Yahoo Finance. The chosen source SHALL be reported with the data.

#### Scenario: US 10-K filer
- **WHEN** fundamentals are requested for `MSFT` and an SEC identity is configured
- **THEN** the statements come from SEC XBRL filings and the reported source is `SEC EDGAR`

#### Scenario: Non-US company
- **WHEN** fundamentals are requested for `MC.PA`
- **THEN** the statements come from Yahoo Finance and the reported source is `yfinance`

#### Scenario: Unknown ticker
- **WHEN** fundamentals are requested for a ticker that no source recognizes
- **THEN** the API responds 404 with a message naming the ticker

### Requirement: SEC identity is required for SEC access
The system SHALL send SEC requests only with the identity configured in `EDGAR_IDENTITY`. Without it, US companies SHALL be served from Yahoo Finance and the result SHALL say why.

#### Scenario: No identity configured
- **WHEN** `EDGAR_IDENTITY` is unset and fundamentals are requested for `AAPL`
- **THEN** no request is sent to SEC, the statements come from yfinance, and the completeness notes include "SEC identity not configured"

### Requirement: Canonical line items
The system SHALL express every statement in one canonical set of annual line items (for example revenue, operating income, interest expense, income tax, net income, diluted EPS, D&A, total debt, cash and equivalents, short-term investments, equity, diluted shares, operating cash flow, capex, free cash flow), in the company's reporting currency, in absolute units.

#### Scenario: Same keys across sources
- **WHEN** cash-flow statements are fetched for `MSFT` (SEC) and `SAP.DE` (yfinance)
- **THEN** both use the same canonical keys, and each reports its currency (`USD`, `EUR`)

#### Scenario: Free cash flow is derived when not reported
- **WHEN** a period has operating cash flow and capex but no reported free cash flow
- **THEN** free cash flow equals operating cash flow minus capital expenditure for that period

### Requirement: Annual history depth
The system SHALL return up to 6 fiscal years per statement, most recent last, and SHALL never mix quarterly with annual periods.

#### Scenario: Total revenue preferred
- **WHEN** a filer reports both total revenues and revenue from contracts with customers (e.g. `WMT`, whose membership income is outside the latter)
- **THEN** revenue is total revenues

#### Scenario: US filer history
- **WHEN** the income statement for `AAPL` is requested from SEC
- **THEN** up to 6 fiscal years are returned, each labelled with its fiscal year and period end date

#### Scenario: Shorter history from Yahoo
- **WHEN** yfinance returns only 4 fiscal years
- **THEN** 4 years are returned and the completeness report states the available period count

#### Scenario: Fiscal year follows the filer's own numbering
- **WHEN** a company's fiscal year ends in January 2026 and its 10-K calls that year FY2025
- **THEN** the period is labelled FY2025, even though later filings report it as a comparative under a newer year

#### Scenario: Padded Yahoo periods are dropped
- **WHEN** yfinance returns an extra oldest period that has no revenue
- **THEN** that period is not returned

### Requirement: Completeness reporting
Every company dataset SHALL report, per statement, the canonical line items missing in any returned period. Results built from incomplete inputs SHALL be flagged `partial` with human-readable notes naming the gaps.

#### Scenario: Missing line item
- **WHEN** a company's balance sheet lacks total debt for its oldest period
- **THEN** the completeness report lists `total_debt` for that fiscal year, and any statement artifact including it is flagged `partial`

#### Scenario: Complete data
- **WHEN** every canonical item is present for every returned period
- **THEN** the dataset is not flagged `partial` and its notes are empty

#### Scenario: Optional items are not gaps
- **WHEN** a company reports no short-term investments or no interest expense
- **THEN** the item counts as zero in calculations and is not listed as missing

### Requirement: Approximations are disclosed
When a canonical item is unavailable in its exact form, the system SHALL use the closest reported figure and SHALL add a note naming the substitution, without flagging the data `partial`.

#### Scenario: Yahoo omits diluted shares
- **WHEN** yfinance has no diluted average shares for a company
- **THEN** period-end ordinary shares are used and the notes include "diluted shares approximated by period-end ordinary shares"

#### Scenario: SEC filer tags only basic shares
- **WHEN** an SEC filer (e.g. `XOM`) reports only basic weighted shares
- **THEN** basic weighted shares are used and the notes include "diluted shares approximated by basic weighted shares"

#### Scenario: EPS not reported
- **WHEN** diluted EPS is absent but net income and shares are present
- **THEN** diluted EPS is computed as net income / shares and the notes say so

#### Scenario: No operating income line
- **WHEN** a filer reports no operating income (e.g. `XOM`, `JNJ`, `PFE`)
- **THEN** operating income is pretax income plus interest expense, and the notes say it includes non-operating items

#### Scenario: Cash reported with restricted cash
- **WHEN** a filer reports cash only together with restricted cash (e.g. `PG`, `GE`)
- **THEN** that figure is used and the notes include "cash includes restricted cash"

#### Scenario: Net income reported including minority interests
- **WHEN** a filer reports neither attributable nor common-stockholder net income, only profit including minority interests
- **THEN** that figure is used and the notes say it includes minority interests

### Requirement: Total debt definition
Total debt SHALL be borrowings (short- and long-term, current portion included) excluding lease obligations wherever the source allows separating them; when a filer reports debt only together with finance leases, that combined figure SHALL be used.

#### Scenario: Yahoo total debt includes leases
- **WHEN** yfinance reports Total Debt 56.8B including 16.5B of lease obligations
- **THEN** total debt is long-term plus current debt (40.3B), or Total Debt minus lease obligations when those rows are absent

#### Scenario: Filer tags only lease-inclusive debt
- **WHEN** an SEC filer (e.g. `KO` from FY2024) reports debt only as debt and finance lease obligations
- **THEN** that figure, plus commercial paper and other short-term borrowings, is used as total debt, with the note "total debt includes lease obligations"

#### Scenario: Yahoo gives no lease breakdown
- **WHEN** yfinance reports only lease-inclusive debt rows (e.g. `NESN.SW`)
- **THEN** Total Debt is used with the same note

### Requirement: Successor registrants include predecessor history
When a ticker moved to a new SEC registrant, the system SHALL combine the new and the predecessor registrant's filings, so history and the latest balance sheet stay complete.

#### Scenario: Holding-company reorganisation
- **WHEN** fundamentals are requested for `XOM`, whose filings moved to a new registrant in July 2026
- **THEN** FY2025 balance-sheet items filed under the predecessor are included

### Requirement: Statement artifacts
The system SHALL register a statement (income, balance or cash flow) for a ticker as a DataArtifact whose summary carries the company, source, currency, fiscal years, headline values formatted for display, the `partial` flag and provenance. The line-item × period table SHALL be available only through the artifact data endpoint.

#### Scenario: Summary without arrays
- **WHEN** the cash-flow statement artifact for `MSFT` is registered
- **THEN** the summary includes formatted free cash flow per fiscal year and provenance like `SEC EDGAR · MSFT 10-K FY2026 · as of 2026-06-30`, and contains no line-item table

#### Scenario: Full table for the renderer
- **WHEN** the artifact is fetched from the artifact data endpoint
- **THEN** it contains every canonical line item with its label, hierarchy level, subtotal marker and one value per fiscal year

### Requirement: Fundamentals caching
The system SHALL cache each company's fundamentals for 24 hours. When a refresh fails and a cached copy exists, the cached copy SHALL be served and marked stale.

#### Scenario: Second request within TTL
- **WHEN** the same company is requested twice within 24 hours
- **THEN** the second request makes no outbound data call

#### Scenario: Source down with cached copy
- **WHEN** the source fails after the TTL expired and a cached copy exists
- **THEN** the cached data is returned and its provenance is marked stale
