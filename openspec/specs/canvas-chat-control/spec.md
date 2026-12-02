# canvas-chat-control Specification

## Purpose

Lets the user tidy the Research Canvas by asking the analyst in chat to close cards, while pinned cards stay under the user's sole control.

## Requirements

### Requirement: Analyst knows the canvas
On every turn the analyst SHALL receive the current canvas cards (id, card type, title, pinned or not), so it can refer to cards the user names.

#### Scenario: Card named by its title
- **WHEN** the canvas holds "Policy rates: Fed Funds vs ECB Deposit Rate" and the user says "close the policy rates chart"
- **THEN** the analyst identifies that card by its id

### Requirement: Close cards from chat
The analyst SHALL be able to close specific unpinned cards, or all unpinned cards at once. Closing SHALL happen even when the turn produces no new data.

#### Scenario: Close everything
- **WHEN** the user says "close everything" and the canvas has 7 cards, 1 of them pinned
- **THEN** the 6 unpinned cards are removed, the pinned card stays, and the analyst replies that it kept the pinned card and that the user can unpin or ✕ it

#### Scenario: Close named cards
- **WHEN** the user asks to close two named unpinned cards
- **THEN** exactly those two cards are removed and the others stay in place

#### Scenario: Close then add
- **WHEN** the user says "clear the canvas and show Apple's health"
- **THEN** the unpinned cards are closed first and the new health card is laid out on the cleared canvas

### Requirement: Pinned cards are never closed by the analyst
The analyst SHALL NOT close a pinned card, even when asked by name or in bulk (CLAUDE rule 6). A request naming a pinned card SHALL leave it in place and the analyst SHALL say it is pinned.

#### Scenario: Pinned card named
- **WHEN** the user says "close the pinned yield curve"
- **THEN** the card stays and the reply says it is pinned and can be unpinned or closed with its ✕

### Requirement: Empty canvas after closing
When closing leaves no cards (only the section header or nothing), the canvas SHALL return to its empty state.

#### Scenario: Nothing pinned
- **WHEN** the user says "close everything" and no card is pinned
- **THEN** the canvas shows the empty state with its prompt

### Requirement: Unknown card ids are reported
A close request naming ids that are not on the canvas SHALL not fail the turn; the analyst SHALL be told which ids were not found.

#### Scenario: Stale id
- **WHEN** the analyst asks to close an id that is no longer on the canvas
- **THEN** the other requested cards are closed and the tool result lists the id as not found
