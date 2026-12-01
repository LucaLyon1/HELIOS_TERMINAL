"""DuckDB-backed TTL cache for registry series."""

import threading
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pandas as pd

from app import providers
from app.core.db import connect, ensure_schema, write_lock
from app.modules.macro.registry import BY_KEY, Frequency, SeriesSpec

DEFAULT_TTL = timedelta(hours=6)

_SCHEMA = """
CREATE TABLE IF NOT EXISTS series_meta (
    key VARCHAR PRIMARY KEY, provider VARCHAR, series_id VARCHAR,
    frequency VARCHAR, fetched_at TIMESTAMP
);
CREATE TABLE IF NOT EXISTS series_obs (key VARCHAR, date DATE, value DOUBLE);
"""

_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


class UnknownSeries(LookupError):
    """Key not in the registry."""


class SeriesUnavailable(Exception):
    """No source answered and nothing is cached."""


@dataclass(frozen=True)
class CachedSeries:
    spec: SeriesSpec
    provider: str  # provenance display name of the source that answered
    series_id: str  # exact id that answered
    frequency: Frequency
    fetched_at: datetime  # UTC
    stale: bool  # served from cache because the refresh failed
    data: pd.Series


def _lock(key: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(key, threading.Lock())


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _read(key: str) -> tuple[tuple, pd.Series] | None:
    with connect() as con:
        ensure_schema(con, _SCHEMA)
        meta = con.execute(
            "SELECT provider, series_id, frequency, fetched_at FROM series_meta WHERE key = ?", [key]
        ).fetchone()
        if meta is None:
            return None
        df = con.execute(
            "SELECT date, value FROM series_obs WHERE key = ? ORDER BY date", [key]
        ).df()
    data = pd.Series(df["value"].to_numpy(dtype=float), index=pd.to_datetime(df["date"]), name=key)
    return meta, data


def _write(key: str, result: providers.FetchResult, frequency: Frequency) -> datetime:
    fetched_at = _now()
    obs = pd.DataFrame({"key": key, "date": result.data.index.date, "value": result.data.to_numpy()})
    with write_lock, connect() as con:
        con.register("new_obs", obs)
        con.execute("BEGIN TRANSACTION")
        con.execute("DELETE FROM series_obs WHERE key = ?", [key])
        con.execute("INSERT INTO series_obs SELECT key, date, value FROM new_obs")
        con.execute(
            "INSERT OR REPLACE INTO series_meta VALUES (?, ?, ?, ?, ?)",
            [key, result.provider, result.series_id, frequency, fetched_at],
        )
        con.execute("COMMIT")
    return fetched_at


def get_series(key: str, ttl: timedelta | None = None) -> CachedSeries:
    ttl = DEFAULT_TTL if ttl is None else ttl
    spec = BY_KEY.get(key)
    if spec is None:
        raise UnknownSeries(f"unknown series key {key!r}")

    with _lock(key):
        cached = _read(key)
        if cached and _now() - cached[0][3] < ttl:
            (provider, series_id, frequency, fetched_at), data = cached
            return CachedSeries(spec, provider, series_id, frequency, fetched_at, False, data)

        errors = []
        for source in spec.sources:
            try:
                result = providers.fetch(source.provider, source.series_id)
            except providers.ProviderError as exc:
                errors.append(str(exc))
                continue
            fetched_at = _write(key, result, source.frequency)
            return CachedSeries(
                spec, result.provider, result.series_id, source.frequency, fetched_at, False,
                result.data.rename(key),
            )

        if cached:  # refresh failed: serve the last good copy, flagged stale
            (provider, series_id, frequency, fetched_at), data = cached
            return CachedSeries(spec, provider, series_id, frequency, fetched_at, True, data)
        raise SeriesUnavailable(f"{key}: " + " | ".join(errors))
