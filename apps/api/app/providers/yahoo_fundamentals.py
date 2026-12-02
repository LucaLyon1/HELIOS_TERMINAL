"""yfinance annual statements and quote, mapped to canonical items (zero-key)."""

import math
from dataclasses import dataclass

import pandas as pd
import yfinance as yf

from app.modules.equity.canonical import YF_MAP, CompanyData, FiscalPeriod, approximation_notes, normalize, resolve
from app.providers.types import ProviderError


class NoStatements(LookupError):
    """Yahoo knows no annual statements for this ticker."""


@dataclass(frozen=True)
class Quote:
    price: float | None
    currency: str | None  # price currency
    beta: float | None
    name: str | None
    reporting_currency: str | None
    sector: str | None


def _finite(x) -> bool:
    return x is not None and isinstance(x, (int, float)) and math.isfinite(x)


def _column_fields(frames: list[pd.DataFrame], col: pd.Timestamp) -> dict[str, float]:
    fields: dict[str, float] = {}
    for df in frames:
        if col not in df.columns:
            continue
        for row, value in df[col].items():
            if _finite(value):
                fields[str(row)] = float(value)
    return fields


def fetch_statements(ticker: str) -> CompanyData:
    try:
        t = yf.Ticker(ticker)
        inc, bs, cf = t.income_stmt, t.balance_sheet, t.cashflow
        info = t.info or {}
    except Exception as exc:  # yfinance raises assorted HTTP/parse errors
        raise ProviderError(f"yfinance {ticker}: {type(exc).__name__}: {exc}") from exc
    if inc is None or inc.empty:
        raise NoStatements(ticker)

    periods, notes = [], []
    # Yahoo pads the oldest column with stray rows; a period without revenue is unusable.
    for col in sorted(inc.columns):
        fields = _column_fields([inc, bs, cf], col)
        values = {}
        for key, alternatives in YF_MAP.items():
            hit = resolve(alternatives, fields)
            if hit is not None:
                values[key] = hit[0]
                approximation_notes(hit[1], notes)
        if "revenue" not in values:
            continue
        values, derived = normalize(values)
        notes.extend(n for n in derived if n not in notes)
        end = pd.Timestamp(col).date()
        periods.append(FiscalPeriod(fiscal_year=end.year, end=end, values=values))
    if not periods:
        raise NoStatements(ticker)

    return CompanyData(
        ticker=ticker,
        name=info.get("longName") or info.get("shortName") or ticker,
        source="yfinance",
        currency=info.get("financialCurrency") or info.get("currency") or "USD",
        periods=periods,
        filing=f"{ticker} annual statements",
        financial_sector=info.get("sector") == "Financial Services",
        notes=notes,
    )


def fetch_quote(ticker: str) -> Quote:
    try:
        t = yf.Ticker(ticker)
        info = t.info or {}
        price = t.fast_info.get("lastPrice")
    except Exception as exc:
        raise ProviderError(f"yfinance quote {ticker}: {type(exc).__name__}: {exc}") from exc
    if not _finite(price):
        price = info.get("currentPrice") or info.get("regularMarketPrice")
    beta = info.get("beta")
    return Quote(
        price=float(price) if _finite(price) else None,
        currency=info.get("currency"),
        beta=float(beta) if _finite(beta) else None,
        name=info.get("longName") or info.get("shortName"),
        reporting_currency=info.get("financialCurrency"),
        sector=info.get("sector"),
    )
