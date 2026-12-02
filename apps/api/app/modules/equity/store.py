"""Company fundamentals: source resolution, completeness and DuckDB cache (design §3, §5)."""

import dataclasses
import json
import threading
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TypeVar

from pydantic import BaseModel

from app.core.db import connect, ensure_schema, write_lock
from app.modules.equity.canonical import ITEMS, CompanyData, StatementKind
from app.providers import sec_edgar, yahoo_fundamentals
from app.providers.types import ProviderError
from app.providers.yahoo_fundamentals import Quote

TTL = timedelta(hours=24)
QUOTE_TTL = timedelta(hours=1)
SEC_IDENTITY_NOTE = "SEC identity not configured: US statements from yfinance"
# Notes that make every result built on the dataset partial.
_DEGRADING_NOTES = {SEC_IDENTITY_NOTE}

# Exchange suffixes (Yahoo convention) that are never SEC 10-K filers.
EXCHANGE_SUFFIXES = {
    "PA", "DE", "F", "AS", "BR", "MI", "MC", "LS", "L", "SW", "VI", "ST", "CO", "OL", "HE",
    "IR", "WA", "PR", "AT", "TO", "V", "HK", "T", "KS", "SS", "SZ", "AX", "NZ", "SA", "MX",
}

_SCHEMA = """
CREATE TABLE IF NOT EXISTS equity_fundamentals (ticker VARCHAR PRIMARY KEY, fetched_at TIMESTAMP, payload VARCHAR);
CREATE TABLE IF NOT EXISTS equity_quotes (ticker VARCHAR PRIMARY KEY, fetched_at TIMESTAMP, payload VARCHAR);
"""
_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


class UnknownTicker(LookupError):
    """No source has annual statements for this ticker."""


class FundamentalsUnavailable(Exception):
    """The source failed and nothing is cached."""


class Completeness(BaseModel):
    partial: bool
    periods: int
    missing: dict[str, list[str]]  # "FY2024" → canonical keys missing that year
    notes: list[str]


@dataclass(frozen=True)
class CachedCompany:
    data: CompanyData
    fetched_at: datetime
    stale: bool  # served from cache because the refresh failed


def has_exchange_suffix(ticker: str) -> bool:
    return "." in ticker and ticker.rsplit(".", 1)[1].upper() in EXCHANGE_SUFFIXES


def fetch_company(ticker: str) -> CompanyData:
    """Pick the source (design §3) and fetch; no cache."""
    notes: list[str] = []
    if not has_exchange_suffix(ticker):
        if sec_edgar.configured():
            try:
                return sec_edgar.fetch_statements(ticker)
            except sec_edgar.NotSecFiler:
                pass  # unknown to SEC, or a 20-F/40-F filer: try Yahoo
        else:
            notes.append(SEC_IDENTITY_NOTE)
    try:
        data = yahoo_fundamentals.fetch_statements(ticker)
    except yahoo_fundamentals.NoStatements as exc:
        raise UnknownTicker(f"no annual statements found for ticker {ticker!r}") from exc
    return data.model_copy(update={"notes": notes + data.notes})


def completeness(data: CompanyData, statement: StatementKind | None = None) -> Completeness:
    """Canonical items missing per fiscal year (for one statement, or all)."""
    keys = [i.key for i in ITEMS if not i.optional and (statement is None or i.statement == statement)]
    missing = {}
    for p in data.periods:
        gaps = [k for k in keys if k not in p.values]
        if gaps:
            missing[f"FY{p.fiscal_year}"] = gaps
    notes = [f"{fy}: missing {', '.join(gaps)}" for fy, gaps in missing.items()]
    notes += data.notes
    partial = bool(missing) or any(n in _DEGRADING_NOTES for n in data.notes)
    return Completeness(partial=partial, periods=len(data.periods), missing=missing, notes=notes)


# --- cache --------------------------------------------------------------------

T = TypeVar("T")


def _lock(key: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(key, threading.Lock())


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _read(table: str, ticker: str) -> tuple[datetime, str] | None:
    with connect() as con:
        ensure_schema(con, _SCHEMA)
        row = con.execute(f"SELECT fetched_at, payload FROM {table} WHERE ticker = ?", [ticker]).fetchone()
    return (row[0], row[1]) if row else None


def _write(table: str, ticker: str, payload: str) -> datetime:
    fetched_at = _now()
    with connect() as con:
        ensure_schema(con, _SCHEMA)
    with write_lock, connect() as con:
        con.execute(f"INSERT OR REPLACE INTO {table} VALUES (?, ?, ?)", [ticker, fetched_at, payload])
    return fetched_at


def _cached(table: str, ticker: str, ttl: timedelta, fetch: Callable[[], T],
            dump: Callable[[T], str], load: Callable[[str], T]) -> tuple[T, datetime, bool]:
    with _lock(f"{table}:{ticker}"):
        hit = _read(table, ticker)
        if hit and _now() - hit[0] < ttl:
            return load(hit[1]), hit[0], False
        try:
            value = fetch()
        except ProviderError:
            if hit:
                return load(hit[1]), hit[0], True
            raise
        return value, _write(table, ticker, dump(value)), False


def get_company(ticker: str) -> CachedCompany:
    key = ticker.strip().upper()
    try:
        data, fetched_at, stale = _cached(
            "equity_fundamentals", key, TTL, lambda: fetch_company(key),
            lambda d: d.model_dump_json(), CompanyData.model_validate_json,
        )
    except ProviderError as exc:
        raise FundamentalsUnavailable(str(exc)) from exc
    return CachedCompany(data, fetched_at, stale)


def get_quote(ticker: str) -> Quote | None:
    """Latest quote, or None when Yahoo fails and nothing is cached."""
    key = ticker.strip().upper()
    try:
        quote, _, _ = _cached(
            "equity_quotes", key, QUOTE_TTL, lambda: yahoo_fundamentals.fetch_quote(key),
            lambda q: json.dumps(dataclasses.asdict(q)), lambda s: Quote(**json.loads(s)),
        )
    except ProviderError:
        return None
    return quote
