# equity-valuation Specification

## Purpose

Computes company health metrics, growth rates and a DCF valuation with its WACC × terminal-growth sensitivity grid, deterministically from normalized fundamentals, so no model ever does valuation arithmetic.

## Requirements

### Requirement: Health metrics
The system SHALL compute, for the latest fiscal year: ROIC, FCF margin, net debt / EBITDA and interest coverage, using the definitions in the scenarios. Each SHALL be returned as a raw value and a display string.

#### Scenario: Metric definitions
- **WHEN** health metrics are computed for a fiscal year
- **THEN** ROIC = operating income × (1 − effective tax rate) / (equity + total debt − liquidity); FCF margin = free cash flow / revenue; net debt / EBITDA = (total debt − liquidity) / (operating income + D&A); interest coverage = operating income / interest expense, where liquidity = cash, cash equivalents and short-term investments

#### Scenario: Net cash company
- **WHEN** liquidity exceeds total debt
- **THEN** net debt / EBITDA is reported as "net cash" with the most favourable band

#### Scenario: No interest expense
- **WHEN** interest expense is zero or absent while total debt is zero
- **THEN** interest coverage is reported as "no interest expense" instead of a division by zero

#### Scenario: Interest expense no longer disclosed
- **WHEN** a company with debt stopped disclosing interest expense (e.g. `AAPL` after FY2023)
- **THEN** interest coverage is computed for the last fiscal year that disclosed it, shown with that year (e.g. "29.1× (FY2023)") and a note, without flagging `partial`

### Requirement: Growth rates
The system SHALL compute 3-year and 5-year CAGRs of revenue, free cash flow and diluted EPS from annual values. A CAGR SHALL be reported as not meaningful when either endpoint is zero or negative, or when too few fiscal years exist.

#### Scenario: Positive endpoints
- **WHEN** revenue was 100 five fiscal years before the latest year and 161.05 in the latest year
- **THEN** the 5Y revenue CAGR is 10.00%

#### Scenario: Negative endpoint
- **WHEN** free cash flow is negative at either endpoint
- **THEN** that CAGR is reported as "n/m" with the reason, not as a number

#### Scenario: Not enough history
- **WHEN** only 4 fiscal years are available
- **THEN** 5Y CAGRs are reported as unavailable, 3Y CAGRs are computed, and the result is flagged `partial`

### Requirement: Score bands
Every health metric and CAGR SHALL carry a deterministic score band from 1 (weak) to 5 (strong) and a short label, from fixed thresholds that are the same for every company.

#### Scenario: Band is reproducible
- **WHEN** two companies have the same ROIC
- **THEN** they receive the same band and label

### Requirement: Health artifact
The system SHALL register the health metrics and CAGRs for a ticker as a DataArtifact whose summary contains each metric's display value, band, label and fiscal year, plus the `partial` flag, notes and provenance.

#### Scenario: Scorecard summary
- **WHEN** the health artifact for `AAPL` is registered
- **THEN** its summary lists ROIC, FCF margin, net debt / EBITDA, interest coverage and the CAGRs, each with value, band 1–5 and label

### Requirement: DCF valuation
The system SHALL value a company with a two-stage free-cash-flow DCF: 5 explicit years growing from the latest fiscal year's free cash flow, then a terminal value at the terminal growth rate, discounted at WACC. Equity value SHALL equal enterprise value minus net debt, per diluted share.

#### Scenario: Base case
- **WHEN** the DCF for `MSFT` is requested with default inputs
- **THEN** the result includes every input used (base FCF, stage-1 growth, WACC and its components, terminal growth, net debt, shares, current price) and the implied value per share in the reporting currency

#### Scenario: Negative base free cash flow
- **WHEN** the latest fiscal year's free cash flow is zero or negative
- **THEN** the API responds 422 stating that the DCF needs positive base free cash flow

### Requirement: Default WACC
When not overridden, WACC SHALL be computed by CAPM: the risk-free rate is the latest 10-year government yield for the reporting currency from the macro registry, beta comes from market data, and the equity risk premium is a fixed documented default. Cost of debt is interest expense over total debt, after tax; weights use market capitalization and total debt.

#### Scenario: Euro reporter
- **WHEN** the DCF for `SAP.DE` uses default inputs
- **THEN** the risk-free rate is the Euro AAA 10Y yield, and its provenance is listed with the DCF

#### Scenario: Unsupported currency
- **WHEN** the reporting currency has no 10-year yield in the registry
- **THEN** the DCF is still computed with the US 10Y as risk-free rate, and the result is flagged `partial` with a note saying so

### Requirement: Sensitivity grid
The DCF SHALL include a 5 × 5 grid of implied value per share over WACC (base ±1 pp in 0.5 pp steps) and terminal growth (base ±1 pp in 0.5 pp steps), each cell with its % difference from the current price. Cells where WACC does not exceed terminal growth by at least 0.5 pp SHALL be empty with a reason.

#### Scenario: Grid shape
- **WHEN** the DCF artifact is fetched from the artifact data endpoint
- **THEN** it holds 5 WACC values, 5 growth values and 25 cells, the base case at the centre

#### Scenario: Invalid cell
- **WHEN** a grid cell has WACC 3.0% and terminal growth 3.0%
- **THEN** the cell has no value and the reason "WACC must exceed terminal growth"

#### Scenario: Price unavailable
- **WHEN** the current price cannot be fetched
- **THEN** values per share are still returned, % differences are empty, and the result is flagged `partial`

### Requirement: DCF artifact
The system SHALL register the DCF as a DataArtifact whose summary holds the base-case inputs, base implied value, % vs price and the grid's value range, but not the grid itself.

#### Scenario: Summary contents
- **WHEN** the DCF artifact is registered
- **THEN** the summary contains display strings for WACC, terminal growth, stage-1 growth, implied value, upside/downside and the min–max of the grid

### Requirement: DCF recompute
The system SHALL offer a recompute operation that takes a ticker and overrides for WACC, terminal growth and stage-1 growth, and returns the new base case and grid within the same DCF rules, without registering an artifact. It SHALL NOT be exposed to the language model.

#### Scenario: Slider change
- **WHEN** recompute is called for `MSFT` with WACC 9.0% and terminal growth 2.0%
- **THEN** the response contains the grid centred on those values and the implied value per share

#### Scenario: Out-of-range override
- **WHEN** recompute is called with WACC 40%
- **THEN** the API responds 422 naming the allowed range

#### Scenario: Not an MCP tool
- **WHEN** the MCP tool list is retrieved
- **THEN** the recompute operation is absent, while the statement, health and DCF operations are present
