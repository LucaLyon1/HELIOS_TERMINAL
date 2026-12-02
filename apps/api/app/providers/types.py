from dataclasses import dataclass

import numpy as np
import pandas as pd


class ProviderError(Exception):
    """A provider could not return usable observations."""


@dataclass(frozen=True)
class FetchResult:
    provider: str  # provenance display name: "DBnomics", "ECB", "Eurostat", "FRED", "yfinance"
    series_id: str  # exact id that answered, e.g. "FRED/DGS10" or "DGS10"
    data: pd.Series  # float values, tz-naive ascending DatetimeIndex, no NaN


def clean(raw: pd.Series, name: str) -> pd.Series:
    """Coerce to finite floats on a sorted, de-duplicated, tz-naive DatetimeIndex.

    Provider placeholders such as "NA", "." or "" become NaN and are dropped.
    """
    values = pd.to_numeric(pd.Series(raw.to_numpy(), dtype="object"), errors="coerce")
    index = pd.to_datetime(pd.Index(raw.index), errors="coerce")
    if index.tz is not None:
        index = index.tz_localize(None)
    s = pd.Series(values.to_numpy(dtype=float), index=index, name=name)
    s = s[s.index.notna() & np.isfinite(s.to_numpy())]
    s = s[~s.index.duplicated(keep="last")].sort_index()
    if s.empty:
        raise ProviderError(f"{name}: no finite observations")
    return s
