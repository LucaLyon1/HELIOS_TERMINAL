# DESIGN.md — Visual & Interaction Design System (Electron Renderer)

> **Scope:** look, feel, layout behaviour and interaction of the renderer only.
> Architecture, IPC, data contracts and component **props** live in `SPEC.md` and `UI_CATALOG.md`. If this document seems to conflict with them, the catalog's Zod props and the Hard Engineering Rules in `CLAUDE.md` take precedence. Log the conflict in `docs/DECISIONS.md` and do not change props to fit a design detail.
>
> Add to `CLAUDE.md` → "Before writing any code, read": `5. docs/DESIGN.md — visual system, tokens, zone and card design, motion, states.`

---

## 0. Rules for the coding agent

1. **Tokens only.** No raw hex values, pixel sizes or font names inside components. Everything comes from the tokens in §2 (Tailwind 4 `@theme` + shadcn CSS variables).
2. **Restyle shadcn; don't fork it.** `@json-render/shadcn` and shadcn/ui components get the terminal look through CSS variables and `className`. Do not copy their source just to change colours.
3. **No arithmetic in the renderer.** Cards display the pre-formatted strings they receive (`valueFormatted`, `deltaFormatted`, `provenanceText`…). The formatting conventions in §8 describe what the **Python** formatters must output. The renderer must never recompute, round or reformat a number. The one allowed exception is chart axis and crosshair labels produced by lightweight-charts from the raw arrays.
4. **Dark only** in v1. Do not build a light theme. Still define everything through variables so one could be added later.
5. **Spatial memory is a design feature.** Pinned cards never move, resize or animate because of an AI turn (§9).

---

## 1. Design intent

**Mood:** a calm mission-control console. It should feel futuristic through **precision**: thin 1 px lines, HUD corner brackets on focus, monospaced tabular numerals, one cool accent (cyan) and one warm signal colour (amber).

**What we avoid:** neon glow everywhere, gradient washes, glassmorphism, 3D charts, pie charts, emoji in the UI, dual-axis clutter and decorative animation.

| Principle | In practice |
|---|---|
| Data first | Numbers are the brightest thing on screen; chrome recedes. |
| Honest provenance | Every card shows its source and as-of time. Stale or partial data is flagged visually and never hidden. |
| Stable space | Zones A and B never move. In Zone C, pinned cards are anchors and only unpinned slots change. |
| Legible density | Professional density (12–13 px body), with enough contrast and spacing that it is never cramped. |
| Motion = meaning | Animation only signals change: a new card, a patched card or a live tick. |

---

## 2. Design tokens

### 2.1 Colour palette (raw)

| Token | Hex | Use |
|---|---|---|
| `bg-0` | `#05070A` | App background, behind zones |
| `bg-1` | `#0A0E14` | Card body, rail, pulse bar |
| `bg-2` | `#101720` | Card header, hover, input background |
| `bg-3` | `#16202B` | Selected rows, tooltips, active chips |
| `line` | `#1C2633` | Default borders, gridlines |
| `line-strong` | `#2A3848` | Axes, emphasised dividers, chip borders |
| `text-hi` | `#E6EDF3` | Values, titles |
| `text-mid` | `#A3B3C2` | Body text, labels |
| `text-lo` | `#7A8B9E` | Captions, provenance, axis labels (≥ 4.5:1 on `bg-1`) |
| `cyan` | `#38D9F5` | Primary accent: focus, active, first series, links |
| `cyan-dim` | `rgba(56,217,245,0.45)` | Focus borders, active chip borders |
| `amber` | `#F5A623` | Second series, pinned marker, stale and warnings |
| `positive` | `#2FD8A0` | Positive sentiment |
| `negative` | `#FF5C7A` | Negative sentiment |
| `neutral` | `#8A9BB0` | Neutral sentiment, flat |
| `danger` | `#FF4D4D` | Errors, backend down |
| `violet` | `#B18CFF` | Third series |
| `lime` | `#7BE07B` | Fourth series |
| `pink` | `#FF7AB6` | Fifth series; the `MOCK` tag |

**Colour-blind mode** (a settings toggle that swaps variables only): `positive → #4DA3FF`, `negative → #FF9F40`. These differ in lightness as well as hue.

### 2.2 Tailwind 4 + shadcn variable mapping

Put this in `src/renderer/src/styles/globals.css`. shadcn components read the semantic variables, and our own components use the `--color-*` utilities (`bg-card`, `text-positive`, `border-line`…).

```css
@import "tailwindcss";

:root {
  /* shadcn semantic variables (dark terminal values) */
  --background: #05070A;
  --foreground: #E6EDF3;
  --card: #0A0E14;
  --card-foreground: #E6EDF3;
  --popover: #16202B;
  --popover-foreground: #E6EDF3;
  --primary: #38D9F5;
  --primary-foreground: #05070A;
  --secondary: #101720;
  --secondary-foreground: #E6EDF3;
  --muted: #101720;
  --muted-foreground: #7A8B9E;
  --accent: #16202B;            /* shadcn "accent" = hover surface, NOT our cyan */
  --accent-foreground: #E6EDF3;
  --destructive: #FF4D4D;
  --border: #1C2633;
  --input: #2A3848;
  --ring: #38D9F5;
  --radius: 4px;
  --chart-1: #38D9F5;
  --chart-2: #F5A623;
  --chart-3: #B18CFF;
  --chart-4: #7BE07B;
  --chart-5: #FF7AB6;
  --sidebar: #0A0E14;
  --sidebar-foreground: #A3B3C2;
  --sidebar-border: #1C2633;
  --sidebar-primary: #38D9F5;
  --sidebar-primary-foreground: #05070A;
  --sidebar-accent: #16202B;
  --sidebar-accent-foreground: #E6EDF3;
  --sidebar-ring: #38D9F5;

  /* terminal-specific variables */
  --bg-0: #05070A; --bg-1: #0A0E14; --bg-2: #101720; --bg-3: #16202B;
  --line: #1C2633; --line-strong: #2A3848;
  --text-hi: #E6EDF3; --text-mid: #A3B3C2; --text-lo: #7A8B9E;
  --cyan: #38D9F5; --cyan-dim: rgba(56,217,245,0.45);
  --amber: #F5A623;
  --positive: #2FD8A0; --negative: #FF5C7A; --neutral: #8A9BB0; --danger: #FF4D4D;
}

:root[data-cvd="true"] { --positive: #4DA3FF; --negative: #FF9F40; }

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);

  --color-bg-0: var(--bg-0); --color-bg-1: var(--bg-1);
  --color-bg-2: var(--bg-2); --color-bg-3: var(--bg-3);
  --color-line: var(--line); --color-line-strong: var(--line-strong);
  --color-text-hi: var(--text-hi); --color-text-mid: var(--text-mid); --color-text-lo: var(--text-lo);
  --color-cyan: var(--cyan); --color-amber: var(--amber);
  --color-positive: var(--positive); --color-negative: var(--negative);
  --color-neutral: var(--neutral); --color-danger: var(--danger);

  --font-sans: "Space Grotesk", "Inter", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", "IBM Plex Mono", ui-monospace, monospace;

  --radius-sm: 2px;
  --radius-md: 4px;
  --radius-lg: 6px;
}

html, body { background: var(--bg-0); color: var(--text-mid); }
.num { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
```

### 2.3 Typography

- **Fonts:** Space Grotesk (UI, titles) and JetBrains Mono (numbers, tickers, series IDs, tables, chat status log). **Bundle both locally** with `@fontsource/space-grotesk` and `@fontsource/jetbrains-mono`, so there is no network font loading in Electron and the app works offline.
- **Numbers are always mono + `tabular-nums`**, right-aligned in tables.

| Role | Font | Size / line height | Weight | Notes |
|---|---|---|---|---|
| Micro label | mono | 11 / 14 | 500 | UPPERCASE, `tracking-[0.08em]`, `text-lo` |
| Table body | mono | 12 / 16 | 400 | |
| Body / chat | sans | 13 / 19 | 400 | `text-mid` |
| Card title | sans | 14 / 18 | 500 | `text-hi` |
| Section header | sans | 18 / 24 | 600 | |
| KPI value | mono | 24 / 28 | 500 | `text-hi` |
| KPI hero (1-up card) | mono | 32 / 36 | 500 | |

### 2.4 Spacing, radius, borders, elevation

- 4 px base grid. Standard steps: 4 · 8 · 12 · 16 · 24.
- Radius: 4 px for cards and inputs, 2 px for chips and tags. No pill shapes except status dots.
- Borders: 1 px `line`. Emphasis: 1 px `line-strong`. Focus: 1 px `cyan-dim` plus corner brackets (§6.3).
- **No drop shadows.** Depth comes from surface steps (`bg-0` → `bg-1` → `bg-2` → `bg-3`). The one exception is popovers and tooltips, which get `0 8px 24px rgba(0,0,0,0.5)`.

### 2.5 Iconography

- **lucide-react** (already used by shadcn), 16 px in card chrome and 20 px in the rail, `stroke-width: 1.5`, `currentColor`.
- The catalog's `📌` and `✕` are **notation only**. Render them as lucide `Pin` / `PinOff` and `X`, never as emoji.
- Every icon-only button has an `aria-label`.

---

## 3. Window & app shell

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ TITLE BAR (32px) · drag region · app mark · workspace name · window controls │
├──────────────────────────────────────────────────────────────────────────────┤
│ ZONE A — MACRO PULSE BAR (44px) · 4–6 metrics ······· backend status badge   │
├───────────────────────┬──────────────────────────────────────────────────────┤
│ ZONE B — ANALYST RAIL │ ZONE C — RESEARCH CANVAS                             │
│ 360px (min 300,       │ SectionHeader                                        │
│ max 480, resizable)   │ CanvasGrid of widget cards                           │
│ collapsible to 48px   │                                                      │
│                       │                                                      │
├───────────────────────┴──────────────────────────────────────────────────────┤
│ STATUS LINE (22px) · router backend · cache · artifacts · shortcuts hint     │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Window:** default 1600×1000 and minimum 1100×700. Background `bg-0` (also set it as the `BrowserWindow` `backgroundColor` so there is no white flash on launch).
- **Title bar:** hidden native title bar with a custom 32 px bar (`-webkit-app-region: drag`; all interactive children use `no-drag`). On Windows, use the native window controls overlay tinted `bg-1` / `text-mid`. On macOS, keep the traffic lights and pad the left side by 76 px.
- **Content:** the app mark (a 16 px circle-and-crosshair glyph in cyan), `TERMINAL` in mono 11 px with tracking, then the current workspace name in `text-mid`.
- Zones are separated by 1 px `line` borders, not gaps.

---

## 4. Zone A — Macro Pulse Bar

Height 44 px, `bg-1`, bottom border `line`. Horizontal row of **pulse items**, separated by 1 px vertical `line` dividers.

**Pulse item** (min width 132 px, padding 0 12 px):

```
US 10Y            ← micro label (mono 11, uppercase, text-lo)
4.27%  ▲ 3bp  ▲ 18bp   ← value (mono 13/500 text-hi) · 1D delta · 1M delta (mono 11)
```

- Delta colour comes from the **sentiment** that Python provides, not from the sign. Show `1D` and `1M` with tiny `text-lo` labels in a hover tooltip, not inline.
- Show 4–6 items. If they don't fit, the row scrolls horizontally with a soft 24 px `bg-1` fade mask on the right edge. Never wrap the row.
- Hovering an item shows a tooltip with the exact series ID, provider and as-of timestamp, plus a 120×32 sparkline.
- Clicking an item sends a prompt to the rail ("Show {label} history") and does not navigate.
- On a **live update**, the value cell flashes for 600 ms with a 20 % `positive`/`negative` background, then fades back.

**Backend status badge** (right-aligned, separated by a `line` divider):

| State | Dot | Text (mono 11) |
|---|---|---|
| Starting | amber, pulsing | `STARTING PYTHON…` |
| Connected | positive | `CONNECTED :8000` |
| Degraded (slow or partial provider) | amber | `DEGRADED · DBNOMICS` |
| Disconnected | danger | `BACKEND DOWN · RETRY` (a button) |

Clicking the badge opens a popover showing the port, DuckDB cache status and age, per-provider health (DBnomics / FRED / yfinance), the active router (`local-laya` · `hosted-jev` · `llm-fallback`) and the Laya bundle status.

---

## 5. Zone B — Analyst Rail

Width 360 px by default, user-resizable between 300 and 480 px with a 4 px drag handle that highlights `cyan-dim` on hover. It collapses to a 48 px icon strip (`Ctrl+B`). Surface `bg-1`, right border `line`.

**Top to bottom:**

1. **Module filter chips:** `MACRO` · `COMPANY` · `PORTFOLIO` · `NEWS`. Mono 11 uppercase, 24 px tall, 2 px radius. Inactive chips have a `line-strong` border and `text-mid` text. Active chips have a `cyan-dim` border, cyan text and `bg-3` fill. Chips for phases not built yet are disabled (40 % opacity, with a "Phase N" tooltip).
2. **Thread** (scrolls):
   - **User message:** right-aligned block, max 85 % width, `bg-3`, 4 px radius, sans 13 `text-hi`.
   - **Agent message:** full width with no bubble. A 2 px cyan bar on the left edge marks the agent, but only beside the first line as a 12 px tick (never a full-height left border). Sans 13 `text-mid`, with key figures in mono `text-hi`.
   - **Status stream** (IPC progress events): terminal-style log lines in mono 11 `text-lo`, each prefixed by a state glyph: `›` running (cyan, blinking caret), `✓` done (positive), `!` warning (amber), `×` failed (danger). The lines collapse into one summary line ("6 steps · 1.4 s") once the turn completes, and expand on click.
     ```
     › fetching ECB/ICP/M.U2.N.000000.3.ANR …
     ✓ computed YoY, 3M ann. (python) 212 ms
     ✓ router: llm-fallback · 4 cards · patch
     ```
   - **Artifact chips:** below the agent message that produced them. Mono 11, `line-strong` border, with a small dataset icon and the `artifactTitle`. Hovering a chip highlights the matching card in Zone C (cyan-dim outline for 1.2 s). Clicking it scrolls to the card.
3. **Composer** (pinned to the bottom): a textarea in a `bg-2` box with a 1 px `line-strong` border, which becomes `cyan-dim` with a faint outer ring on focus. A `›` prompt glyph in cyan sits on the left. `Enter` sends and `Shift+Enter` adds a new line. Above the composer is a row of 2–3 suggested follow-up prompts as ghost chips. On an empty thread, placeholder text suggests a first question.

---

## 6. Zone C — Research Canvas

### 6.1 `SectionHeader`

18 px sans 600 `text-hi` title, then an optional subtitle in 13 `text-mid`. An optional `badge` sits to the right as a mono 11 uppercase tag (`bg-3`, `line-strong` border; for a regime badge, the border and text use the regime colour from §7.4). Bottom spacing 12 px. No divider line.

### 6.2 `CanvasGrid`

- Padding 16 px. `gap` `sm` = 8 px and `md` = 12 px (default `md`).
- `columns` (1|2|3) is the **maximum** number of columns. The effective count also depends on the **canvas width**, not the window width:

| Canvas width | Effective columns |
|---|---|
| < 720 px | 1 |
| 720–1199 px | min(columns, 2) |
| ≥ 1200 px | columns |

- A card's `span` is clamped to the effective column count. Rows use `grid-auto-rows: minmax(0, auto)` and cards keep their natural height:

| Component | Default body height |
|---|---|
| KpiStatCard | 112 px |
| TimeSeriesChartCard | 320 px |
| YieldCurveCard | 300 px |
| DataTableCard | auto, max 420 px then scroll |
| MacroRegimeMatrixCard | 300 px |
| AnalystNoteCard | auto |

- Two or more `KpiStatCard`s added in the same patch are visually grouped: they sit in one row and share borders (1 px `line` gaps on a `line` background), so they read as a single strip.

### 6.3 Widget card anatomy (shared chrome for every catalog component)

```
┌ HEADER 32px · bg-2 ─────────────────────────────────────────────────┐
│ [TYPE TAG] Title                       [artifact ⧉] [pin] [×]       │
├─────────────────────────────────────────────────────────────────────┤
│ BODY · bg-1 · padding 12–16px                                       │
│                                                                     │
├ FOOTER 24px ────────────────────────────────────────────────────────┤
│ provenanceText (mono 11, text-lo, truncated with tooltip)    [tags] │
└─────────────────────────────────────────────────────────────────────┘
```

- **Type tag:** a 2–4 letter code in mono 11/600 cyan: `KPI`, `TS`, `YC`, `RGM`, `TBL`, `NOTE`. Future components: `CNDL`, `FIN`, `DCF`, `HLTH`, `BT`, `CORR`, `CITE`, `NEWS`. It is a visual anchor that lets the eye identify the card type in 100 ms.
- **Title:** sans 14/500 `text-hi`, single line with ellipsis. The subtitle (if any) is inline after the title in `text-lo` 12.
- **Header actions:** 28×28 hit area each, `text-lo` → `text-hi` on hover:
  - `artifact` (lucide `Database`): opens a popover with the artifact ID, series IDs, provider, as-of time and summary stats.
  - `pin` (lucide `Pin`): toggles pinned state.
  - `close` (lucide `X`).
- **Footer:** the `provenanceText` always shows. Right-aligned tags as needed: `STALE` (amber), `PARTIAL` (amber; the Phase 2 data-completeness badge), `MOCK` (pink), `BIAS` (amber; Phase 3 survivorship and look-ahead warning, opens an explanation popover).
- **Card border:** 1 px `line`, radius 4 px, `overflow: hidden`.

**States:**

| State | Visual |
|---|---|
| Default | As above |
| Hover | Border `line-strong` |
| Focused (keyboard or click) | Border `cyan-dim` + four 10×10 px **corner brackets** (2 px cyan L-shapes at each corner, drawn with absolutely positioned spans) |
| **Pinned** | Pin icon filled amber (`PinOff` on hover to signal unpin), a 2 px amber line across the top edge of the header, and an amber `PINNED` micro tag before the title. The card cannot be dragged by the AI; the user can still close it. |
| New (just added by a patch) | `NEW` cyan micro tag for 4 s plus the entry animation (§11) |
| Updated (replaced by a patch) | Body cross-fade (180 ms) + `UPDATED` tag for 3 s |
| Loading (artifact arrays fetching) | Skeleton body (§12), header already rendered |
| Error | Body shows the error panel (§12), header and footer stay |

---

## 7. Catalog component designs

### 7.1 `KpiStatCard`

```
US CORE PCE YoY                 ← label: micro label, text-lo
2.84%                           ← valueFormatted: KPI value (24 mono, text-hi)
▼ −0.12 pp  vs prior            ← trend glyph + deltaFormatted (mono 12)
▁▂▃▅▄▃▂▂                        ← sparkline (if sparklineSeriesKey), 100% × 28px
```

- **Trend sets the glyph; sentiment sets the colour.** `trend: up|down|flat` → `▲` / `▼` / `▬`. `sentiment: positive|negative|neutral` → `positive` / `negative` / `neutral` colour. For example, inflation trending **up** with **negative** sentiment shows a red ▲. Never derive one from the other.
- Sparkline: a 1.5 px line in the sentiment colour at 80 % opacity, no axes and no fill. The last point is a 3 px dot.
- In a 1-up layout (span ≥ 2 and alone in its row), use the hero size (32 px) and put the sparkline beside the value instead of under it.

### 7.2 `TimeSeriesChartCard` (lightweight-charts)

**Body layout:** a legend row (series swatches + labels, mono 11) on the left and a **timeframe switcher** (`1Y 3Y 5Y 10Y MAX`, segmented control, mono 11, active = `bg-3` + cyan text) on the right. Below that sits the chart, filling the body.

**Chart styling** (map these to lightweight-charts options):

| Option | Value |
|---|---|
| Background | transparent |
| Text colour / font | `text-lo`, JetBrains Mono 11 |
| Horizontal gridlines | `line` at 60 % opacity |
| Vertical gridlines | hidden |
| Price scale / time scale borders | `line-strong` |
| Crosshair | dashed 1 px `line-strong`; label background `bg-3` |
| Last-value label | on the price scale, filled in the series colour with `bg-0` text |
| Series colours (in order) | `cyan`, `amber`, `violet`, `lime`, `pink`, `text-hi`; overridden by the `series[].color` prop if given |
| Line width | 2 px (primary), 1.5 px (others) |
| `area` mode | series colour line + vertical fade from 20 % → 0 % opacity |
| `histogram` mode | positive bars `positive`, negative bars `negative` at 85 % opacity |
| Zero line (`showZeroLine`) | 1 px solid `text-lo` at 50 % opacity |
| `axis: "right"` series | right price scale; left scale shows only when some series uses `axis: "left"`. Label each scale with its unit in a mono 11 caption at the top. |

- **Tooltip** (crosshair-synced, top-left floating panel inside the chart): `bg-3`, `line-strong` border, mono 11, date on the first line, then one line per series with its swatch and value.
- Recession shading (optional future): bands in `text-hi` at 4 % opacity.

### 7.3 `YieldCurveCard`

- X axis = tenor (`3M 1Y 2Y 5Y 10Y 20Y 30Y`), spaced **evenly by category**, not by maturity, so the short end stays readable.
- **Today's curve:** 2 px solid line in the primary colour with 4 px point markers. **Past curve** (for example 1Y ago): 1.5 px **dashed** in the same colour at 60 % opacity. Multiple regions (US vs Euro AAA): cyan vs amber, each with its own solid/dashed pair.
- Legend shows `label · dateLabel` per curve.
- Under the chart: a mono 11 strip giving the 2s10s figure for each curve, **exactly as provided** in the artifact summary stats (no computation in the renderer).

### 7.4 `MacroRegimeMatrixCard`

A 2×2 quadrant: X = growth, Y = inflation.

```
              INFLATION ↑
   ┌──────────────────┬──────────────────┐
   │   STAGFLATION    │    REFLATION     │
   ├──────────────────┼──────────────────┤
   │    DEFLATION     │   GOLDILOCKS     │
   └──────────────────┴──────────────────┘
  GROWTH ↓                         GROWTH ↑
```

- Enum to quadrant: growth `accelerating` → right; `slowing`/`contracting` → left. Inflation `heating` → top; `cooling`/`target` → bottom. (This is a display lookup, not a calculation.)
- **Regime colours:** Goldilocks `positive`, Reflation `amber`, Stagflation `negative`, Deflation `violet`.
- The active quadrant gets a 12 % fill of its regime colour, a 1 px border in the regime colour, its name in `text-hi` 13/600 and a 6 px dot at its centre. Inactive quadrants are `bg-1` with their name in `text-lo` 11.
- Below the matrix: three signal chips (`GROWTH · slowing`, `INFLATION · cooling`, `LIQUIDITY · easing`), then `summaryBullets` in 13 sans. Bullets use a 4 px square cyan marker, not discs.

### 7.5 `DataTableCard` (TanStack Table + shadcn Table)

- Header row: `bg-2`, mono 11 uppercase `text-lo`, sticky. Sortable columns show a caret on hover and a cyan caret when sorted.
- Rows: 32 px tall, mono 12, 1 px `line` bottom border, hover `bg-2`. Zebra striping is off by default.
- `align` per column (numbers right-aligned).
- **`highlightThreshold`:** matching cells get `text-hi`, a 2 px left inset bar and a 10 % background, all in the `amber` signal colour. The rule is described in a footer tag (`> 3.0 highlighted`).
- First column (entity or country) is sans 13/500 `text-hi`.
- Wide tables scroll horizontally inside the card, with the first column frozen.

### 7.6 `AnalystNoteCard`

- Top-left label `ANALYST NOTE`, plus a small `AI` tag (`line-strong` border) to make clear the content is LLM-written.
- **Thesis:** `thesisBullets` in sans 13 `text-mid`, 4 px cyan square markers, 8 px between items.
- **Risks:** a sub-heading `RISKS` (micro label in amber), with bullets marked by a 4 px amber square.
- **Citations:** numbered `[1] [2]` in mono 11 `text-lo`. Clicking one highlights the source card or artifact (as with artifact chips in §5).
- Max readable width of 72 characters inside the card, even when the card spans 2 columns.

### 7.7 Future-phase components (design direction only)

| Component | Direction |
|---|---|
| `CandlestickTechnicalCard` | Candles: up hollow `positive`, down filled `negative`. Volume pane at 20 % height with bars at 40 % opacity. Indicator panes (RSI, MACD) stacked below with a shared crosshair. RSI 30/70 band shaded `text-hi` at 4 %. |
| `FinancialStatementTable` | DataTable variant. Line items × periods, with subtotals in `text-hi` 600 and a `line-strong` top border. YoY column coloured by sign. Indent 12 px per hierarchy level. |
| `DCFMatrixCard` | WACC × terminal-growth grid as a diverging heatmap (negative ← neutral → positive, by % from current price, values from Python). Base case cell outlined in cyan. Sliders use shadcn Slider restyled with a cyan thumb and `line-strong` track; while Python recomputes, cells show a 120 ms shimmer. |
| `CompanyHealthScorecard` | Rows of metric · value · 5-step segmented meter (segments coloured from the provided score band) · label. |
| `PortfolioBacktestCard` | Equity curves (strategy cyan, benchmark amber dashed) with a drawdown pane beneath as a `negative` area. Metrics strip of KPI mini-tiles. `BIAS` tag always visible in the footer. |
| `CorrelationHeatmapCard` | −1 → 0 → +1 diverging scale (`#FF9F40` → `bg-2` → `#38D9F5`, colour-blind-safe by default). Cell values mono 10 shown only when cell ≥ 28 px. Diagonal is `bg-3`. |
| `FilingCitationCard` | Quote block with a 2 px `line-strong` left rule (not a coloured card border). Doc name, page and section in mono 11, and an "Open source" button. |
| `NewsDigestCard` | Dense list: `time · source · headline`, with ticker or region chips. Unread items have a 6 px cyan dot. |

---

## 8. Data display conventions (what Python formatters must output)

The renderer displays these strings as given. This section lets the backend formatters and the UI agree on one convention.

| Kind | Format | Example |
|---|---|---|
| Rates, yields, % levels | 2 decimals + `%` | `4.27%` |
| Change in rates/yields | basis points, signed, integer | `+18bp`, `−3bp` |
| Change in % metrics (CPI YoY, margins) | percentage points, signed, 2 decimals | `−0.12 pp` |
| Price/index change | signed %, 2 decimals | `+1.34%` |
| Index levels | thousands separator, 2 decimals | `5,123.40` |
| FX | 4 decimals | `1.0832` |
| Large amounts | compact, 1 decimal + unit | `$1.3T`, `€212.6B`, `48.2M` |
| Multiples | 1 decimal + `×` | `21.3×` |
| z-scores | signed, 2 decimals + `σ` | `+1.84σ` |
| Minus sign | always the true minus `−` (U+2212), not a hyphen | |
| Dates | `14 Nov 2026` in cards; ISO `2026-11-14` in provenance | |
| Provenance | `{Provider} · {series_id} · as of {ISO date}` | `DBnomics · ECB/ICP/M.U2.N.000000.3.ANR · as of 2026-11-14` |

- Locale: English labels and a `.` decimal separator by default, with an optional `fr-FR` setting later (handled in Python, not the renderer).
- Units belong in labels and headers, not repeated in every table cell.

---

## 9. Adaptive layout behaviour (how AI-driven changes look)

The goal is that a new turn reads as "the canvas grew or changed here", never as "the whole dashboard jumped".

1. **While the router decides:** append 1–N **ghost slots** at the end of the grid (dashed 1 px `line-strong` border, `bg-1`, a centred mono 11 `text-lo` label `COMPOSING…` with a slow 1.6 s opacity breathe). Never put a ghost slot before a pinned card.
2. **Patch `add`:** the ghost slot becomes the real card using the entry animation (§11). The `NEW` tag shows for 4 s.
3. **Patch `replace`:** the card keeps its frame and position; only the body cross-fades. If `span` changes, the width animates over 200 ms, and neighbours that are not pinned reflow with a 200 ms layout transition (FLIP).
4. **Patch `remove`:** the card fades to 0 and its height collapses over 180 ms, then neighbours reflow.
5. **`replace_unpinned` mode:** unpinned cards fade out together (120 ms) and new cards stagger in (40 ms apart). Pinned cards stay perfectly still: no reflow animation crosses or displaces them.
6. **Pinned cards** keep their grid position across all AI turns. Unpinned cards flow around them.
7. **Scroll:** after a patch, if the first new card is off-screen, show a floating cyan `↓ 2 new` pill at the bottom of the canvas. Don't auto-scroll while the user is reading. Auto-scroll only on the first turn of an empty canvas.
8. **Router transparency:** the status line (§3) shows the router backend and mode of the last turn (`llm-fallback · patch · 4 cards · 0.82 conf`).

---

## 10. Interaction & keyboard

| Key | Action |
|---|---|
| `Ctrl/⌘+K` or `/` | Focus composer |
| `Ctrl/⌘+B` | Collapse or expand the Analyst Rail |
| `Tab` / `Shift+Tab` | Move focus between canvas cards |
| `P` | Pin/unpin the focused card |
| `Delete` / `Backspace` | Close the focused card (with a 5 s **Undo** toast) |
| `F` | Expand the focused card to full canvas (overlay, `Esc` to exit) |
| `1`–`5` | Switch timeframe on the focused chart card (1Y…MAX) |
| `Ctrl/⌘+S` | Save workspace snapshot |
| `Ctrl/⌘+O` | Open workspace snapshot list |
| `?` | Shortcut overlay |

- Closing a card always offers **Undo** (shadcn Sonner toast, bottom-right, `bg-3`).
- Users can drag cards to reorder by grabbing the header (unpinned cards only, or after unpinning). Dropping a card shows a 2 px cyan insertion bar.
- **Save/Load snapshots:** a shadcn Dialog listing snapshots with name, date, pinned count and a thumbnail (a captured 320×200 image of the canvas, if feasible).

---

## 11. Motion

| Token | Value |
|---|---|
| `--ease` | `cubic-bezier(0.2, 0, 0, 1)` |
| `--dur-fast` | 120 ms (hover, chips) |
| `--dur-base` | 180 ms (cross-fades, toasts) |
| `--dur-layout` | 200 ms (reflow, span change) |

- **Card entry:** opacity 0 → 1 and a 6 px upward rise over 220 ms. The corner brackets draw in after 80 ms, then fade if the card isn't focused.
- **Live tick flash:** a 600 ms background pulse (20 % sentiment colour → transparent).
- **Status stream caret:** 1 s blink.
- **Boot sequence** (only on launch while Python starts): a centred mono log of real startup steps from `pythonManager` (`spawning uvicorn…`, `port 8000`, `/health ok`, `duckdb ok`). It fades into the shell once healthy. It must reflect real events, not a fake timer.
- `prefers-reduced-motion`: disable rises, stagger, breathe and blink. Keep the instant state changes and the flash (at lower opacity).

---

## 12. System states

| Situation | Design |
|---|---|
| **Empty canvas** (first launch, no turn yet) | A centred block: mono 11 `RESEARCH CANVAS`, a 15 px sans line ("Ask a question in the rail to compose a workspace."), then 3 example prompt buttons (e.g. "Compare US vs Eurozone inflation, policy rates and yield curves"). The pulse bar is already live. |
| **Card loading** | Skeleton shaped like the component (chart = baseline + 3 faint gridlines; table = 5 bars; KPI = 2 bars). A 1 px cyan-dim scanning line moves top→bottom every 1.4 s. No spinners. |
| **Card error** | Body: `×` danger glyph, a one-line reason in `text-hi` 13, a technical detail in mono 11 `text-lo` (provider + series ID + HTTP code) and a `Retry` button. |
| **Stale data** | Amber `STALE` footer tag; the as-of date in the footer turns amber. |
| **Partial data** (Phase 2) | Amber `PARTIAL` tag; a popover lists the missing fields. |
| **Backend down** | The status badge shows a danger state; the canvas dims to 60 % with a top banner: "Python backend unavailable — cards show last cached data." Cards keep their last render. Never show blank cards. |
| **Mock mode** | Pink `MOCK` tag in the pulse bar and on every card. |
| **Laya bundle downloading** | A progress item in the status-badge popover and a thin 2 px cyan progress bar under the pulse bar. The router falls back silently; the status line shows `llm-fallback`. |

---

## 13. Accessibility

- Text contrast ≥ 4.5:1 on its surface, including 11 px micro labels (`text-lo` passes on `bg-1` and `bg-2`).
- Never rely on colour alone. Deltas always carry a glyph (▲▼▬) and a sign; sentiment colours sit next to text. Chart series differ by line style (solid/dashed) when there are more than 3.
- Every chart has a visually hidden data summary, plus a "View as table" toggle in the card menu.
- Use real `<button>`, `<input>` and `<a>` elements, with a 2 px cyan focus ring (`ring-2 ring-ring ring-offset-0`) on all controls. Cards are focusable (`tabIndex=0`, `role="region"`, `aria-label` = title).
- Live pulse updates use `aria-live="polite"` and are throttled (no more than one announcement per 10 s).
- Hit targets: at least 28 px in dense card chrome and at least 36 px elsewhere.

---

## 14. Design Definition of Done (add to each ROADMAP phase)

**Phase 0**
- [ ] Window opens on `bg-0` with no white flash; the custom title bar drags correctly on macOS and Windows.
- [ ] Fonts are bundled locally; no network font requests.
- [ ] The boot sequence shows the real `pythonManager` steps, and the status badge moves through `STARTING → CONNECTED`.
- [ ] Zones A and B render with the final tokens (placeholder pulse items allowed, labelled `MOCK`).

**Phase 1**
- [ ] All 8 catalog components match §6–§7, including the Pinned, Focused, New, Updated, Loading and Error states.
- [ ] KPI colour follows `sentiment` and the glyph follows `trend` (verified with an "inflation up = negative" fixture).
- [ ] lightweight-charts styling matches §7.2 in both chart modes.
- [ ] Ghost slots → card entry → `NEW` tag sequence works; pinned cards never move across 3 consecutive turns.
- [ ] Every card footer shows provenance in the §8 format.
- [ ] Reduced-motion and colour-blind modes both work.

**Phases 2–4**
- [ ] Each new catalog component follows §7.7 and the shared card chrome from §6.3.
- [ ] `PARTIAL` and `BIAS` tags and their popovers are implemented where the roadmap requires them.
