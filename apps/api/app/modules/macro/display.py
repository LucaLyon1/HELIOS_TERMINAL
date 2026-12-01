"""Unit-aware value/delta formatting plus trend & sentiment (DESIGN §7.1, §8)."""

from typing import Literal

import pandas as pd

from app.core import fmt
from app.core.artifacts import Provenance
from app.core.cache import CachedSeries
from app.modules.macro.registry import Direction

Trend = Literal["up", "down", "flat"]
Sentiment = Literal["positive", "negative", "neutral"]

PCT_UNITS = {"%", "% YoY", "% QoQ", "% MoM", "% 3M ann.", "% 6M ann."}


def format_value(x: float, unit: str) -> str:
    if unit in PCT_UNITS:
        return fmt.pct_level(x)
    if unit == "bp":
        return fmt.bp(x)
    if unit == "pp":
        return fmt.pp(x)
    if unit.startswith("σ"):
        return fmt.zscore(x)
    if unit == "USD per EUR":
        return fmt.fx(x)
    if unit == "bn chained 2017 USD":
        return fmt.compact(x * 1e9, "$")
    return fmt.index_level(x)


def delta(current: float, previous: float, unit: str) -> tuple[float, str]:
    """(raw delta in display units, formatted). Yields → bp, % metrics → pp, levels → %."""
    if unit == "%":
        d = (current - previous) * 100
        return d, fmt.bp(d)
    if unit in PCT_UNITS or unit == "pp":
        d = current - previous
        return d, fmt.pp(d)
    if unit == "bp":
        d = current - previous
        return d, fmt.bp(d)
    if unit.startswith("σ"):
        d = current - previous
        return d, fmt.zscore(d)
    if previous == 0:
        return 0.0, "—"
    d = (current / previous - 1) * 100
    return d, fmt.pct_change(d)


def trend_of(d: float, formatted: str) -> Trend:
    """Flat when the displayed delta rounds to zero (no sign shown)."""
    if not formatted.startswith(("+", fmt.MINUS)):
        return "flat"
    return "up" if d > 0 else "down"


def sentiment_of(trend: Trend, direction: Direction) -> Sentiment:
    if trend == "flat" or direction == "neutral":
        return "neutral"
    good = (trend == "up") == (direction == "up_good")
    return "positive" if good else "negative"


def provenance(cs: CachedSeries) -> Provenance:
    as_of = cs.data.index[-1].date()
    return Provenance(
        provider=cs.provider,
        series_id=cs.series_id,
        as_of=as_of.isoformat(),
        stale=cs.stale,
        text=fmt.provenance(cs.provider, cs.series_id, as_of),
    )


def points(s: pd.Series) -> list[list]:
    """[[ISO date, value], …] for the renderer (never sent to the LLM)."""
    return [[d.date().isoformat(), round(float(v), 6)] for d, v in s.items()]
