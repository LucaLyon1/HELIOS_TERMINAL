"""Health metrics, CAGRs and score bands (spec equity-valuation; design §7). Pure functions."""

from dataclasses import dataclass
from typing import Literal

from app.core import fmt
from app.modules.equity.canonical import CompanyData, FiscalPeriod

Status = Literal["ok", "n/m", "unavailable"]
BAND_LABELS = {1: "Weak", 2: "Soft", 3: "Fair", 4: "Good", 5: "Strong"}
DEFAULT_TAX = 0.21
MAX_TAX = 0.35


@dataclass(frozen=True)
class Metric:
    key: str
    label: str
    value: float | None  # raw: fraction for %, ratio for ×
    display: str
    band: int | None
    status: Status = "ok"
    reason: str | None = None

    @property
    def band_label(self) -> str | None:
        return BAND_LABELS.get(self.band) if self.band else None


# --- bands -------------------------------------------------------------------

def _ascending(x: float, cuts: tuple[float, float, float, float]) -> int:
    """Band 1–5 where higher is better; each cut is the inclusive lower bound of the next band."""
    return 1 + sum(x >= c for c in cuts)


def band_return(x: float) -> int:  # ROIC, FCF margin (fractions)
    return _ascending(x, (0.0, 0.05, 0.10, 0.20))


def band_growth(x: float) -> int:  # CAGRs (fractions)
    return _ascending(x, (0.0, 0.03, 0.07, 0.12))


def band_coverage(x: float) -> int:  # interest coverage (×)
    return _ascending(x, (1.5, 3.0, 6.0, 12.0))


def band_leverage(x: float) -> int:  # net debt / EBITDA (×), lower is better
    if x < 1:
        return 5
    if x < 2:
        return 4
    if x < 3:
        return 3
    return 2 if x <= 4 else 1


# --- inputs --------------------------------------------------------------------

def tax_rate(v: dict[str, float]) -> float:
    """Effective tax rate clamped to [0, 35 %]; 21 % when not computable."""
    tax, pretax = v.get("income_tax"), v.get("pretax_income")
    if tax is None or not pretax or pretax <= 0:
        return DEFAULT_TAX
    return min(max(tax / pretax, 0.0), MAX_TAX)


def liquidity(v: dict[str, float]) -> float | None:
    """Cash, equivalents and short-term investments (absent investments count as zero)."""
    if "cash" not in v:
        return None
    return v["cash"] + v.get("short_term_investments", 0.0)


def _missing(key: str, label: str, needs: list[str], v: dict[str, float]) -> Metric | None:
    gaps = [n for n in needs if n not in v]
    if gaps:
        return Metric(key, label, None, "—", None, "unavailable", f"missing {', '.join(gaps)}")
    return None


# --- metrics -------------------------------------------------------------------

def roic(v: dict[str, float]) -> Metric:
    key, label = "roic", "ROIC"
    if m := _missing(key, label, ["operating_income", "total_equity", "total_debt", "cash"], v):
        return m
    capital = v["total_equity"] + v["total_debt"] - liquidity(v)
    if capital <= 0:
        return Metric(key, label, None, "n/m", None, "n/m", "invested capital is zero or negative")
    x = v["operating_income"] * (1 - tax_rate(v)) / capital
    return Metric(key, label, x, fmt.pct_level(x * 100), band_return(x))


def fcf_margin(v: dict[str, float]) -> Metric:
    key, label = "fcf_margin", "FCF margin"
    if m := _missing(key, label, ["free_cash_flow", "revenue"], v):
        return m
    if v["revenue"] <= 0:
        return Metric(key, label, None, "n/m", None, "n/m", "revenue is zero or negative")
    x = v["free_cash_flow"] / v["revenue"]
    return Metric(key, label, x, fmt.pct_level(x * 100), band_return(x))


def net_debt_to_ebitda(v: dict[str, float]) -> Metric:
    key, label = "net_debt_ebitda", "Net debt / EBITDA"
    if m := _missing(key, label, ["total_debt", "cash", "operating_income", "d_and_a"], v):
        return m
    net_debt = v["total_debt"] - liquidity(v)
    ebitda = v["operating_income"] + v["d_and_a"]
    if net_debt <= 0:
        return Metric(key, label, net_debt / ebitda if ebitda > 0 else None, "net cash", 5)
    if ebitda <= 0:
        return Metric(key, label, None, "n/m", 1, "n/m", "EBITDA is zero or negative")
    x = net_debt / ebitda
    return Metric(key, label, x, fmt.multiple(x), band_leverage(x))


def interest_coverage(v: dict[str, float], earlier: list[FiscalPeriod] | None = None) -> Metric:
    """`earlier`: prior fiscal years (oldest → newest), used when the latest year stopped
    disclosing interest expense (e.g. AAPL after FY2023): the last reported year is shown, dated."""
    key, label = "interest_coverage", "Interest coverage"
    if m := _missing(key, label, ["operating_income"], v):
        return m
    expense = abs(v.get("interest_expense", 0.0))
    if expense == 0:
        if v.get("total_debt", 0.0) == 0:
            return Metric(key, label, None, "no interest expense", 5)
        for p in reversed(earlier or []):
            pe, oi = abs(p.values.get("interest_expense", 0.0)), p.values.get("operating_income")
            if pe and oi is not None:
                x = oi / pe
                return Metric(key, label, x, f"{fmt.multiple(x)} (FY{p.fiscal_year})", band_coverage(x),
                              reason=f"interest expense last reported in FY{p.fiscal_year}")
        return Metric(key, label, None, "—", None, "unavailable", "interest expense not reported")
    x = v["operating_income"] / expense
    return Metric(key, label, x, fmt.multiple(x), band_coverage(x))


def cagr(periods: list[FiscalPeriod], item: str, years: int, label: str) -> Metric:
    """CAGR between the latest fiscal year and the one `years` earlier (by fiscal year label)."""
    key = f"{item}_cagr_{years}y"
    latest = periods[-1]
    start = next((p for p in periods if p.fiscal_year == latest.fiscal_year - years), None)
    if start is None:
        return Metric(key, label, None, "—", None, "unavailable",
                      f"needs FY{latest.fiscal_year - years} ({len(periods)} fiscal years available)")
    a, b = start.values.get(item), latest.values.get(item)
    if a is None or b is None:
        return Metric(key, label, None, "—", None, "unavailable", f"{item} missing at an endpoint")
    if a <= 0 or b <= 0:
        return Metric(key, label, None, "n/m", None, "n/m", "an endpoint is zero or negative")
    x = (b / a) ** (1 / years) - 1
    return Metric(key, label, x, fmt.pct_level(x * 100), band_growth(x))


CAGR_ITEMS = (("revenue", "Revenue"), ("free_cash_flow", "FCF"), ("diluted_eps", "EPS"))


@dataclass(frozen=True)
class Health:
    fiscal_year: int
    metrics: list[Metric]
    partial: bool
    notes: list[str]


def health(data: CompanyData) -> Health:
    latest = data.periods[-1]
    v = latest.values
    metrics = [roic(v), fcf_margin(v), net_debt_to_ebitda(v), interest_coverage(v, data.periods[:-1])]
    for years in (3, 5):
        metrics += [cagr(data.periods, item, years, f"{label} CAGR {years}Y") for item, label in CAGR_ITEMS]
    notes = [f"{m.label}: {m.reason}" for m in metrics if m.reason and m.status != "n/m"]
    if data.financial_sector:
        notes.append("financial-sector company: ROIC, FCF and leverage metrics are not meaningful for banks and insurers")
    partial = any(m.status == "unavailable" for m in metrics)
    return Health(latest.fiscal_year, metrics, partial, notes)
