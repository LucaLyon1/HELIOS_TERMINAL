from app.providers import dbnomics, fred, sdmx, yahoo
from app.providers.types import FetchResult, ProviderError

__all__ = ["FetchResult", "ProviderError", "fetch"]


def fetch(provider: str, series_id: str) -> FetchResult:
    if provider == "dbnomics":
        return dbnomics.fetch(series_id)
    if provider == "ecb":
        return sdmx.fetch_ecb(series_id)
    if provider == "eurostat":
        return sdmx.fetch_eurostat(series_id)
    if provider == "fred":
        return fred.fetch(series_id)
    if provider == "yfinance":
        return yahoo.fetch(series_id)
    raise ValueError(f"unknown provider {provider!r}")
