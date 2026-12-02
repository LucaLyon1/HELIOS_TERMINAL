"""DBnomics (zero-key) provider, with a circuit breaker for when the API is down."""

import time

import dbnomics
import httpx
import pandas as pd
import requests
from tenacity import RetryError, stop_after_attempt

from app.providers.types import FetchResult, ProviderError, clean

API_URL = dbnomics.default_api_base_url
REQUEST_TIMEOUT_S = 10
PROBE_TIMEOUT_S = 5
PROBE_EVERY_S = 300  # re-check reachability at most every 5 minutes
CIRCUIT_OPEN_S = 300  # after a connection failure, skip DBnomics for 5 minutes

_down_until = 0.0
_probed_at = float("-inf")

# The client retries every request 3x with random exponential waits (~50 s against a
# hanging host). Outages are handled by the circuit breaker below, so attempt once.
dbnomics._fetch_response.retry.stop = stop_after_attempt(1)


def is_down() -> bool:
    return time.monotonic() < _down_until


def _trip() -> None:
    global _down_until
    _down_until = time.monotonic() + CIRCUIT_OPEN_S


def probe(timeout_s: float = PROBE_TIMEOUT_S) -> bool:
    """One quick request; opens the circuit when DBnomics doesn't answer."""
    global _down_until, _probed_at
    _probed_at = time.monotonic()
    try:
        res = httpx.get(f"{API_URL}providers", params={"limit": 1}, timeout=timeout_s)
        res.raise_for_status()
    except httpx.HTTPError:
        _trip()
        return False
    _down_until = 0.0
    return True


def _network_cause(exc: BaseException) -> BaseException | None:
    """Find a connection/timeout error in the chain (the client wraps them in
    tenacity RetryError and its own FetchError)."""
    seen: BaseException | None = exc
    while seen is not None:
        if isinstance(seen, (requests.ConnectionError, requests.Timeout)):
            return seen
        if isinstance(seen, RetryError):
            seen = seen.last_attempt.exception()
            continue
        seen = seen.__cause__ or seen.__context__
    return None


def fetch(series_id: str) -> FetchResult:
    # The client retries 3× with backoff (~50 s against a dead host), so check
    # reachability cheaply first.
    if not is_down() and time.monotonic() - _probed_at > PROBE_EVERY_S:
        probe()
    if is_down():
        raise ProviderError(f"DBnomics unreachable (circuit open), skipped {series_id}")
    try:
        df = dbnomics.fetch_series(series_id, timeout=REQUEST_TIMEOUT_S)
    except Exception as exc:  # FetchError / RetryError / bare errors for unknown series
        cause = _network_cause(exc)
        if cause is not None:
            _trip()
        detail = cause or exc
        raise ProviderError(f"DBnomics {series_id}: {type(detail).__name__}: {detail}") from exc

    if df.empty or "value" not in df:
        raise ProviderError(f"DBnomics {series_id}: empty response")
    raw = pd.Series(df["value"].to_numpy(), index=pd.to_datetime(df["period"]))
    return FetchResult("DBnomics", series_id, clean(raw, series_id))
