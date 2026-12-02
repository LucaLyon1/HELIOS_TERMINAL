"""Two-stage FCF DCF with a WACC × terminal-growth grid (spec equity-valuation; design §8).

Pure functions: rates are fractions (0.09 = 9 %). The caller supplies the
risk-free rate (from the macro registry) and the market quote.
"""

from dataclasses import dataclass, field

from app.modules.equity import metrics
from app.modules.equity.canonical import CompanyData
from app.providers.yahoo_fundamentals import Quote

YEARS = 5
TERMINAL_GROWTH = 0.025
EQUITY_RISK_PREMIUM = 0.05
BETA_BOUNDS = (0.6, 2.0)
GROWTH_BOUNDS_DEFAULT = (0.0, 0.12)
FALLBACK_GROWTH = 0.03
DEBT_SPREAD_MAX = 0.06
MIN_SPREAD = 0.005  # WACC must exceed terminal growth by at least 0.5 pp
STEP = 0.005
# Accepted overrides (fractions), checked on every request.
BOUNDS = {"wacc": (0.03, 0.20), "terminal_growth": (-0.01, 0.05), "growth": (-0.20, 0.30)}
LABELS = {"wacc": "WACC", "terminal_growth": "terminal growth", "growth": "stage-1 growth"}


class DCFError(ValueError):
    """Inputs violate a DCF rule (→ HTTP 422)."""


@dataclass(frozen=True)
class Wacc:
    risk_free: float
    beta: float
    equity_risk_premium: float
    cost_of_equity: float
    cost_of_debt_pre_tax: float
    tax_rate: float
    weight_equity: float
    weight_debt: float
    wacc: float


@dataclass
class Valuation:
    currency: str
    fiscal_year: int
    base_fcf: float
    growth: float
    wacc: float
    terminal_growth: float
    net_debt: float
    shares: float
    price: float | None  # None when unavailable or in another currency
    value_per_share: float
    upside: float | None  # value / price − 1
    wacc_detail: Wacc | None  # None when WACC was overridden
    waccs: list[float]
    growths: list[float]
    cells: list[list[dict]]  # [wacc row][growth col] → {value, upside} or {reason}
    partial: bool = False
    notes: list[str] = field(default_factory=list)


def check_bounds(**overrides: float | None) -> None:
    for name, x in overrides.items():
        if x is None:
            continue
        lo, hi = BOUNDS[name]
        if not lo <= x <= hi:
            raise DCFError(f"{LABELS[name]} must be between {lo * 100:.1f}% and {hi * 100:.1f}%")


def per_share(base_fcf: float, growth: float, wacc: float, g: float, net_debt: float, shares: float) -> float | None:
    """Equity value per share, or None when WACC − g < 0.5 pp."""
    if wacc - g < MIN_SPREAD - 1e-9:
        return None
    pv, fcf = 0.0, base_fcf
    for t in range(1, YEARS + 1):
        fcf *= 1 + growth
        pv += fcf / (1 + wacc) ** t
    terminal = fcf * (1 + g) / (wacc - g)
    enterprise = pv + terminal / (1 + wacc) ** YEARS
    return (enterprise - net_debt) / shares


def default_growth(data: CompanyData) -> tuple[float, str | None]:
    c = metrics.cagr(data.periods, "revenue", 3, "Revenue CAGR 3Y")
    if c.value is None:
        return FALLBACK_GROWTH, f"stage-1 growth defaulted to {FALLBACK_GROWTH:.0%} (3Y revenue CAGR {c.status})"
    lo, hi = GROWTH_BOUNDS_DEFAULT
    return min(max(c.value, lo), hi), None


def capm_wacc(v: dict[str, float], beta: float | None, risk_free: float,
              market_cap: float | None) -> tuple[Wacc, list[str]]:
    notes = []
    if beta is None:
        beta, notes = 1.0, ["beta unavailable: 1.0 used"]
    beta = min(max(beta, BETA_BOUNDS[0]), BETA_BOUNDS[1])
    cost_equity = risk_free + beta * EQUITY_RISK_PREMIUM
    tax = metrics.tax_rate(v)
    debt = v["total_debt"]
    interest = abs(v.get("interest_expense", 0.0))
    if debt > 0 and interest > 0:
        pre_tax = min(max(interest / debt, risk_free), risk_free + DEBT_SPREAD_MAX)
    else:
        pre_tax = risk_free
    if market_cap is None:
        market_cap = v["total_equity"]
        notes.append("equity weight from book equity (no market price in the reporting currency)")
    total = market_cap + debt
    we, wd = (market_cap / total, debt / total) if total > 0 else (1.0, 0.0)
    wacc = we * cost_equity + wd * pre_tax * (1 - tax)
    return Wacc(risk_free, beta, EQUITY_RISK_PREMIUM, cost_equity, pre_tax, tax, we, wd, wacc), notes


def value(data: CompanyData, quote: Quote | None, risk_free: float, risk_free_note: str | None = None,
          wacc: float | None = None, terminal_growth: float | None = None,
          growth: float | None = None) -> Valuation:
    check_bounds(wacc=wacc, terminal_growth=terminal_growth, growth=growth)
    latest = data.periods[-1]
    v = latest.values
    base = v.get("free_cash_flow")
    if base is None or base <= 0:
        raise DCFError("the DCF needs positive base free cash flow "
                       f"(FY{latest.fiscal_year}: {'missing' if base is None else 'zero or negative'})")
    missing = [k for k in ("diluted_shares", "total_debt", "cash") if k not in v]
    if missing:
        raise DCFError(f"the DCF needs {', '.join(missing)} for FY{latest.fiscal_year}")

    notes = [risk_free_note] if risk_free_note else []
    price = None
    if quote is None or quote.price is None:
        notes.append("current price unavailable")
    elif quote.currency != data.currency:
        notes.append(f"price quoted in {quote.currency}, statements in {data.currency}: no % vs price")
    else:
        price = quote.price
    shares = v["diluted_shares"]
    net_debt = v["total_debt"] - metrics.liquidity(v)

    detail = None
    if wacc is None:
        market_cap = price * shares if price else None
        detail, wacc_notes = capm_wacc(v, quote.beta if quote else None, risk_free, market_cap)
        notes += wacc_notes
        wacc = detail.wacc
    if terminal_growth is None:
        terminal_growth = TERMINAL_GROWTH
    if growth is None:
        growth, note = default_growth(data)
        if note:
            notes.append(note)

    base_value = per_share(base, growth, wacc, terminal_growth, net_debt, shares)
    if base_value is None:
        raise DCFError("WACC must exceed terminal growth by at least 0.5 pp")
    waccs = [wacc + STEP * i for i in range(-2, 3)]
    growths = [terminal_growth + STEP * i for i in range(-2, 3)]
    cells = []
    for w in waccs:
        row = []
        for g in growths:
            x = per_share(base, growth, w, g, net_debt, shares)
            if x is None:
                row.append({"value": None, "upside": None, "reason": "WACC must exceed terminal growth"})
            else:
                row.append({"value": x, "upside": x / price - 1 if price else None})
        cells.append(row)

    return Valuation(
        currency=data.currency, fiscal_year=latest.fiscal_year, base_fcf=base, growth=growth,
        wacc=wacc, terminal_growth=terminal_growth, net_debt=net_debt, shares=shares, price=price,
        value_per_share=base_value, upside=base_value / price - 1 if price else None,
        wacc_detail=detail, waccs=waccs, growths=growths, cells=cells,
        partial=bool(notes), notes=notes,
    )
