# company-cards Specification

## Purpose

Renders company statement, health and DCF artifacts as Research Canvas cards, shows every figure exactly as Python formatted it, and lets the user explore DCF sensitivity with sliders whose results Python recomputes.

## Requirements

### Requirement: Statement card
A statement artifact SHALL render as a `FinancialStatementTable` card (type tag `FIN`): one row per canonical line item and one column per fiscal year, plus a YoY column. Subtotal rows SHALL be emphasised and items indented by hierarchy level.

#### Scenario: Cash-flow statement
- **WHEN** the cash-flow statement artifact for `MSFT` is on the canvas
- **THEN** the card shows operating cash flow, D&A, capex and free cash flow for FY2021–FY2026 with the display strings from the artifact, and free cash flow's YoY cell coloured by its sign

#### Scenario: Missing value
- **WHEN** a line item has no value for a fiscal year
- **THEN** that cell shows "—"

### Requirement: Health scorecard card
A health artifact SHALL render as a `CompanyHealthScorecard` card (type tag `HLTH`): one row per metric with its label, display value, a 5-segment meter filled to its score band and the band label.

#### Scenario: Banded metric
- **WHEN** ROIC has band 5 "Strong"
- **THEN** its meter shows 5 filled segments and the label "Strong"

#### Scenario: Metric without a band
- **WHEN** a metric has no band (status `unavailable`, or `n/m` such as a CAGR with a negative endpoint)
- **THEN** its meter is empty and the row shows the display value ("—" or "n/m") with the reason on hover

#### Scenario: Not meaningful but banded
- **WHEN** Python gives an `n/m` metric a band (net debt / EBITDA with negative EBITDA and positive net debt is band 1)
- **THEN** the meter shows that band, and the reason is on hover

### Requirement: DCF card
A DCF artifact SHALL render as a `DCFMatrixCard` card (type tag `DCF`): a 5 × 5 heatmap of implied value per share over WACC (rows) and terminal growth (columns), coloured by the cell's difference from the current price (negative ← neutral → positive). The base case cell is outlined; the card also shows the base value, the price and the upside.

#### Scenario: Grid render
- **WHEN** the DCF artifact for `MSFT` is on the canvas
- **THEN** 25 cells show Python's display values, the centre cell is outlined, and cells below the price are coloured negative

#### Scenario: Invalid cell
- **WHEN** a cell has no value because WACC does not exceed terminal growth
- **THEN** it shows "—" with the reason on hover

#### Scenario: No price in the reporting currency
- **WHEN** the artifact has no upside values
- **THEN** cells show values per share on a neutral background and the upside reads "—"

### Requirement: DCF sliders
The DCF card SHALL offer sliders for WACC, terminal growth and stage-1 growth, starting at the artifact's inputs and limited to the artifact's bounds. Each change SHALL request a recompute from Python and replace the grid, base value and upside with the response; the renderer SHALL NOT compute any value.

#### Scenario: Move the WACC slider
- **WHEN** the user moves WACC to 9.0 % and releases
- **THEN** the card calls the recompute endpoint with WACC 9.0, shows a brief loading shimmer, then the returned grid centred on 9.00 %

#### Scenario: Recompute fails
- **WHEN** the recompute request fails
- **THEN** the card keeps the last grid and shows the error message inline

#### Scenario: Reset
- **WHEN** the user presses reset on the card
- **THEN** the sliders return to the artifact's original inputs and the original grid is shown without a network call

### Requirement: PARTIAL tag
Any card whose artifact summary is flagged `partial` SHALL show an amber `PARTIAL` tag in its footer, and the artifact popover SHALL list the artifact's notes.

#### Scenario: Partial company data
- **WHEN** the health artifact for `SAP.DE` is flagged partial because 5Y CAGRs are unavailable
- **THEN** the card footer shows `PARTIAL` and the popover lists "Revenue CAGR 5Y: needs FY2020 …"

#### Scenario: Notes without partial
- **WHEN** an artifact has notes (e.g. an approximation) but is not partial
- **THEN** no `PARTIAL` tag is shown and the notes are still listed in the popover
