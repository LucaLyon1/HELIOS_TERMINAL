import numpy as np
import pandas as pd
import pytest

from app import providers
from app.modules.macro.registry import SERIES
from app.providers.types import FetchResult, ProviderError

END = pd.Timestamp("2026-11-27")
_FREQ = {}
for spec in SERIES:
    for src in spec.sources:
        _FREQ[src.series_id] = (src.frequency, spec.unit)


def synthetic(series_id: str) -> pd.Series:
    """Deterministic data: rates drift linearly, levels grow 0.2% per period."""
    freq, unit = _FREQ[series_id]
    rule = {"D": "B", "M": "MS", "Q": "QS"}[freq]
    idx = pd.date_range("2014-01-01", END, freq=rule)
    n = np.arange(idx.size)
    if unit.startswith("%"):
        # distinct but stable per series: base from the id, gentle upward drift
        base = 1 + (sum(map(ord, series_id)) % 30) / 10
        values = base + n * (1.0 / idx.size)
    else:
        values = 100 * 1.002**n
    return pd.Series(values, index=idx, name=series_id)


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("TERMINAL_DATA_DIR", str(tmp_path))
    return tmp_path


@pytest.fixture
def fake_providers(data_dir, monkeypatch):
    """Route every provider call to synthetic data; record calls; allow failures."""
    state = {"calls": [], "down": set()}

    def fake_fetch(provider: str, series_id: str) -> FetchResult:
        state["calls"].append(series_id)
        if provider in state["down"] or series_id in state["down"]:
            raise ProviderError(f"{provider} {series_id}: simulated outage")
        name = {"dbnomics": "DBnomics", "ecb": "ECB", "eurostat": "Eurostat", "fred": "FRED",
                "yfinance": "yfinance"}[provider]
        return FetchResult(name, series_id, synthetic(series_id))

    monkeypatch.setattr(providers, "fetch", fake_fetch)
    return state
