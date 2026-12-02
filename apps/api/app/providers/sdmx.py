"""Official zero-key SDMX APIs: ECB Data Portal and Eurostat dissemination.

Second sources for DBnomics, whose `ECB/<flow>/<key>` and `Eurostat/<dataset>/<key>`
ids map 1:1 onto these: series ids here are `<flow>/<key>` without the prefix.
"""

import io
import time

import httpx
import pandas as pd

from app.providers.types import FetchResult, ProviderError, clean

ECB_URL = "https://data-api.ecb.europa.eu/service/data/"
EUROSTAT_URL = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/"
REQUEST_TIMEOUT_S = 20
# The ECB portal sheds rapid sequential calls with short-lived 503s; one retry clears them.
RETRY_AFTER_S = 1.5


def _fetch_csv(name: str, url: str, params: dict, series_id: str) -> FetchResult:
    try:
        res = httpx.get(url + series_id, params=params, timeout=REQUEST_TIMEOUT_S)
        if res.status_code == 503:
            time.sleep(RETRY_AFTER_S)
            res = httpx.get(url + series_id, params=params, timeout=REQUEST_TIMEOUT_S)
        res.raise_for_status()
        df = pd.read_csv(io.StringIO(res.text), dtype={"TIME_PERIOD": str})
    except (httpx.HTTPError, ValueError) as exc:
        raise ProviderError(f"{name} {series_id}: {type(exc).__name__}: {exc}") from exc
    if not {"TIME_PERIOD", "OBS_VALUE"} <= set(df.columns):
        raise ProviderError(f"{name} {series_id}: unexpected CSV columns {list(df.columns)}")
    # Periods come as "2026-11-27", "2026-11" or "2026-Q3"; all map to the period start,
    # matching DBnomics.
    index = [pd.Period(p).to_timestamp() for p in df["TIME_PERIOD"]]
    return FetchResult(name, series_id, clean(pd.Series(df["OBS_VALUE"].to_numpy(), index=index), series_id))


def fetch_ecb(series_id: str) -> FetchResult:
    """`series_id` like "FM/D.U2.EUR.4F.KR.DFR.LEV"."""
    return _fetch_csv("ECB", ECB_URL, {"format": "csvdata", "detail": "dataonly"}, series_id)


def fetch_eurostat(series_id: str) -> FetchResult:
    """`series_id` like "prc_hicp_minr/M.RCH_A.TOTAL.FR"."""
    return _fetch_csv("Eurostat", EUROSTAT_URL, {"format": "SDMX-CSV"}, series_id)
