"""FRED provider.

With FRED_API_KEY: fredapi. Without: the DBnomics `FRED/<id>` mirror (per
docs/MACRO_SERIES), then FRED's public no-key `fredgraph.csv` as last resort.
"""

import io
import os

import httpx
import pandas as pd
from fredapi import Fred

from app.providers import dbnomics
from app.providers.types import FetchResult, ProviderError, clean

FREDGRAPH_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv"
REQUEST_TIMEOUT_S = 20


def fetch(series_id: str) -> FetchResult:
    errors: list[str] = []

    api_key = os.environ.get("FRED_API_KEY")
    if api_key:
        try:
            raw = Fred(api_key=api_key).get_series(series_id)
            return FetchResult("FRED", series_id, clean(raw, series_id))
        except Exception as exc:  # fredapi raises ValueError / URLError
            errors.append(f"fredapi: {exc}")

    try:
        return dbnomics.fetch(f"FRED/{series_id}")
    except ProviderError as exc:
        errors.append(str(exc))

    try:
        return fetch_fredgraph(series_id)
    except ProviderError as exc:
        errors.append(str(exc))

    raise ProviderError(f"FRED {series_id}: " + " | ".join(errors))


def fetch_fredgraph(series_id: str) -> FetchResult:
    try:
        res = httpx.get(FREDGRAPH_URL, params={"id": series_id}, timeout=REQUEST_TIMEOUT_S)
        res.raise_for_status()
        df = pd.read_csv(io.StringIO(res.text))
    except (httpx.HTTPError, ValueError) as exc:
        raise ProviderError(f"fredgraph {series_id}: {exc}") from exc
    if series_id not in df.columns:
        raise ProviderError(f"fredgraph {series_id}: unexpected CSV columns {list(df.columns)}")
    raw = pd.Series(df[series_id].to_numpy(), index=df.iloc[:, 0])
    return FetchResult("FRED", series_id, clean(raw, series_id))
