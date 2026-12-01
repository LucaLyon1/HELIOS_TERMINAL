"""Fixed Zone A: Top Macro Pulse Bar items."""

from concurrent.futures import ThreadPoolExecutor

import pandas as pd
from pydantic import BaseModel

from app.core.cache import SeriesUnavailable, get_series
from app.modules.macro import calc, display

PULSE_ITEMS = (
    ("us_10y", "US 10Y"),
    ("ea_aaa_10y", "EURO AAA 10Y"),
    ("eurusd", "EUR/USD"),
    ("spx", "S&P 500"),
    ("sx5e", "EURO STOXX 50"),
    ("cac40", "CAC 40"),
)


class PulseDelta(BaseModel):
    formatted: str
    trend: display.Trend
    sentiment: display.Sentiment


class PulseItem(BaseModel):
    key: str
    label: str
    value_formatted: str | None = None
    delta_1d: PulseDelta | None = None
    delta_1m: PulseDelta | None = None
    series_id: str | None = None
    provider: str | None = None
    as_of: str | None = None
    provenance_text: str | None = None
    stale: bool = False
    sparkline: list[list] = []
    error: str | None = None


def _delta(cur: float, ref: float | None, unit: str, direction) -> PulseDelta | None:
    if ref is None:
        return None
    d, formatted = display.delta(cur, ref, unit)
    trend = display.trend_of(d, formatted)
    return PulseDelta(formatted=formatted, trend=trend, sentiment=display.sentiment_of(trend, direction))


def _item(key: str, label: str) -> PulseItem:
    try:
        cs = get_series(key)
    except SeriesUnavailable as exc:
        return PulseItem(key=key, label=label, error=str(exc))
    s, unit = cs.data, cs.spec.unit
    cur = float(s.iloc[-1])
    prev_1d = float(s.iloc[-2]) if s.size > 1 else None
    prev_1m = calc.value_asof(s, s.index[-1] - pd.DateOffset(months=1))
    prov = display.provenance(cs)
    return PulseItem(
        key=key,
        label=label,
        value_formatted=display.format_value(cur, unit),
        delta_1d=_delta(cur, prev_1d, unit, cs.spec.direction),
        delta_1m=_delta(cur, prev_1m[1] if prev_1m else None, unit, cs.spec.direction),
        series_id=cs.series_id,
        provider=cs.provider,
        as_of=prov.as_of,
        provenance_text=prov.text,
        stale=cs.stale,
        sparkline=display.points(s.tail(30)),
    )


def pulse() -> list[PulseItem]:
    with ThreadPoolExecutor(max_workers=len(PULSE_ITEMS)) as pool:
        return list(pool.map(lambda kv: _item(*kv), PULSE_ITEMS))
