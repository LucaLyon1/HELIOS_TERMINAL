# company-analysis Specification

## Purpose

Lets the analyst answer company questions (statements, cash generation, leverage, valuation) by registering Python-computed artifacts and having them laid out on the Research Canvas, with no figure computed by a language model.

## Requirements

### Requirement: Company tools
The analyst SHALL have tools to fetch a company profile and to register statement, health and DCF artifacts for a ticker. Each tool SHALL return only the artifact summary (or profile) produced by Python.

#### Scenario: Statement request
- **WHEN** the user asks for Microsoft's cash flow
- **THEN** the analyst registers the `MSFT` cash-flow statement artifact and the status log shows the artifact id and title

#### Scenario: Unknown ticker
- **WHEN** a company tool returns "not found" for a ticker
- **THEN** the analyst tells the user no data was found for that ticker and registers no card for it

### Requirement: DCF inputs come from Python
The analyst SHALL use the DCF's Python defaults unless the user explicitly gives a WACC, terminal growth or stage-1 growth, in which case it passes those values unchanged as overrides.

#### Scenario: Default valuation
- **WHEN** the user asks to "run a DCF" without giving rates
- **THEN** the DCF tool is called without overrides

#### Scenario: User-given rate
- **WHEN** the user asks for a DCF "at a 9 % WACC"
- **THEN** the DCF tool is called with WACC 9.0 and no other override

### Requirement: No model arithmetic on company figures
Every figure in the analyst's note and reply SHALL appear verbatim in an artifact summary produced this session; the existing number guard SHALL cover company artifacts.

#### Scenario: Derived figure rejected
- **WHEN** the analyst's note states a figure that no company or macro summary contains
- **THEN** the note is rejected and the analyst is told to request it from a tool or remove it

### Requirement: Partial data is disclosed
When a company artifact is flagged `partial` or carries notes, the analyst SHALL mention the limitation in its reply instead of presenting the result as complete.

#### Scenario: Missing history
- **WHEN** the health artifact reports 5Y CAGRs as unavailable
- **THEN** the reply says only 3-year growth rates are available for that company

### Requirement: Company cards are routed
The layout router SHALL accept statement, health and DCF candidates. The turn's domain SHALL be `company` when only company artifacts were produced, `mixed` when company and macro artifacts were, and `macro` otherwise.

#### Scenario: Phase 2 Definition of Done
- **WHEN** the user asks "Analyze MSFT's 5Y FCF, leverage, and run a DCF sensitivity matrix"
- **THEN** the canvas shows a cash-flow statement card, a health scorecard and an interactive DCF card backed by SEC XBRL data, and the reply's figures all come from their summaries

#### Scenario: Pinned card survives a company turn
- **WHEN** a macro card is pinned and the user then asks a company question
- **THEN** the pinned card stays and the company cards are added around it

### Requirement: Company module chip
The rail's COMPANY module chip SHALL be shown as available.

#### Scenario: Chip state
- **WHEN** the app starts
- **THEN** the MACRO and COMPANY chips are enabled and PORTFOLIO and NEWS remain disabled with their phase in the tooltip
