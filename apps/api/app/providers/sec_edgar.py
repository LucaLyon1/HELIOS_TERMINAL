"""SEC EDGAR annual fundamentals from XBRL company facts (design §2).

One `companyfacts` request per company gives every 10-K fact. For each fiscal
year end we take duration facts spanning 350–380 days or instants on that date,
from 10-K forms only; when several filings report the same period, the latest
filed value wins (restatements). edgartools reads EDGAR_IDENTITY from the env.
"""

import os
from collections.abc import Iterable
from datetime import date
from typing import Protocol

from app.modules.equity.canonical import SEC_MAP, CompanyData, FiscalPeriod, approximation_notes, normalize, resolve
from app.providers.types import ProviderError

MAX_YEARS = 6
ANNUAL_DAYS = (350, 380)
# SIC 6000–6799: finance, insurance, real estate (metrics like ROIC don't apply to banks).
FINANCIAL_SIC = range(6000, 6800)

_CONCEPTS = {t.name for alts in SEC_MAP.values() for alt in alts for t in alt}


class NotSecFiler(LookupError):
    """SEC doesn't know the ticker, or the company files no 10-K XBRL (e.g. 20-F filers)."""


class Fact(Protocol):
    concept: str
    taxonomy: str
    numeric_value: float | None
    unit: str
    period_start: date | None
    period_end: date
    period_type: str
    fiscal_year: int
    fiscal_period: str
    filing_date: date
    form_type: str


def configured() -> bool:
    return bool(os.environ.get("EDGAR_IDENTITY", "").strip())


def _is_annual(f: Fact) -> bool:
    if f.period_type == "instant":
        return True
    if f.period_start is None:
        return False
    return ANNUAL_DAYS[0] <= (f.period_end - f.period_start).days <= ANNUAL_DAYS[1]


def build_periods(facts: Iterable[Fact]) -> tuple[list[FiscalPeriod], str, list[str]]:
    """10-K facts → canonical fiscal periods (oldest → newest), reporting currency, notes."""
    usable = [
        f for f in facts
        if f.taxonomy == "us-gaap"
        and f.form_type.startswith("10-K")
        and f.numeric_value is not None
        and f.concept.split(":")[-1] in _CONCEPTS
        and _is_annual(f)
    ]
    # Fiscal year ends = ends of annual duration facts. A fact's `fiscal_year` belongs to its
    # filing (comparatives carry the newer year), so only the newest end's earliest filing
    # gives a trustworthy label; older ends count back one year per year of distance.
    first_fy: dict[date, tuple[date, int]] = {}
    for f in usable:
        if f.period_type != "instant" and f.fiscal_period == "FY":
            seen = first_fy.get(f.period_end)
            if seen is None or f.filing_date < seen[0]:
                first_fy[f.period_end] = (f.filing_date, f.fiscal_year)
    ends = sorted(first_fy)[-MAX_YEARS:]
    if not ends:
        return [], "USD", []

    # Latest filed value per (period end, concept).
    best: dict[tuple[date, str], Fact] = {}
    money_units: dict[str, int] = {}
    for f in usable:
        if f.period_end not in first_fy:
            continue
        key = (f.period_end, f.concept.split(":")[-1])
        if key not in best or f.filing_date > best[key].filing_date:
            best[key] = f
    periods, notes = [], []
    for end in ends:
        fields = {c: float(f.numeric_value) for (e, c), f in best.items() if e == end}
        for (e, _), f in best.items():
            if e == end and len(f.unit) == 3 and f.unit.isupper():
                money_units[f.unit] = money_units.get(f.unit, 0) + 1
        values = {}
        for key, alternatives in SEC_MAP.items():
            hit = resolve(alternatives, fields)
            if hit is not None:
                values[key] = hit[0]
                approximation_notes(hit[1], notes)
        values, derived = normalize(values)
        notes.extend(n for n in derived if n not in notes)
        latest_fy = first_fy[ends[-1]][1] or ends[-1].year
        fy = latest_fy - round((ends[-1] - end).days / 365.25)
        periods.append(FiscalPeriod(fiscal_year=fy, end=end, values=values))
    currency = max(money_units, key=money_units.get) if money_units else "USD"
    return periods, currency, notes


def fetch_statements(ticker: str) -> CompanyData:
    if not configured():
        raise ProviderError("SEC identity not configured")
    from edgar import Company
    from edgar.exceptions import NotFoundError

    try:
        company = Company(ticker)
        facts = company.get_facts()
        name, sic = company.name, getattr(company.data, "sic", None)
        # A ticker moved to a new registrant (holding company, redomicile) keeps part of its
        # history under the old CIK; merge it (latest filed value still wins per period).
        predecessor = company.predecessor if facts is not None else None
        if predecessor is not None and (old := predecessor.get_facts()) is not None:
            facts = [*facts, *old]
    except NotFoundError as exc:
        raise NotSecFiler(ticker) from exc
    except Exception as exc:  # HTTP / parsing failures
        raise ProviderError(f"SEC EDGAR {ticker}: {type(exc).__name__}: {exc}") from exc
    if facts is None:
        raise NotSecFiler(ticker)

    periods, currency, notes = build_periods(facts)
    if not periods:
        raise NotSecFiler(ticker)  # no 10-K XBRL: 20-F/40-F filers go to yfinance
    try:
        financial = int(sic) in FINANCIAL_SIC if sic else False
    except ValueError:
        financial = False
    return CompanyData(
        ticker=ticker.upper(),
        name=name or ticker,
        source="SEC EDGAR",
        currency=currency,
        periods=periods,
        filing=f"{ticker.upper()} 10-K FY{periods[-1].fiscal_year}",
        financial_sector=financial,
        notes=notes,
    )
