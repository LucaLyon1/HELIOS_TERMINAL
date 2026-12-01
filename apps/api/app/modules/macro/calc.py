"""Deterministic macro calculations. All numbers shown in the app come from here."""

from typing import Literal

import numpy as np
import pandas as pd

Transform = Literal["level", "yoy", "qoq", "mom", "ann3m", "ann6m", "chg1y", "zscore5y", "zscore10y"]

# Ratio transforms only make sense for levels (indices, prices, amounts), not for rates.
RATE_UNITS = {"%", "% YoY", "% QoQ"}
RATIO_TRANSFORMS = {"yoy", "qoq", "mom", "ann3m", "ann6m"}


class TransformError(ValueError):
    pass


def lag(s: pd.Series, offset: pd.DateOffset) -> pd.Series:
    """Value at (t - offset) for every t, using the last observation on or before it."""
    prior = s.asof(s.index - offset)
    return pd.Series(prior.to_numpy(), index=s.index)


def pct_change_over(s: pd.Series, offset: pd.DateOffset) -> pd.Series:
    return (s / lag(s, offset) - 1) * 100


def change_over(s: pd.Series, offset: pd.DateOffset) -> pd.Series:
    return s - lag(s, offset)


def annualized(s: pd.Series, months: int) -> pd.Series:
    """Compounded annualized growth over the last `months` months, in %."""
    ratio = s / lag(s, pd.DateOffset(months=months))
    return (ratio ** (12 / months) - 1) * 100


def rolling_zscore(s: pd.Series, years: int) -> pd.Series:
    window = f"{365 * years}D"
    mean = s.rolling(window, min_periods=2).mean()
    std = s.rolling(window, min_periods=2).std(ddof=1)
    return (s - mean) / std.replace(0, np.nan)


def apply(s: pd.Series, transform: Transform, unit: str) -> tuple[pd.Series, str]:
    """Return the transformed series and its display unit."""
    if transform in RATIO_TRANSFORMS and unit in RATE_UNITS:
        raise TransformError(f"'{transform}' is not meaningful for a rate series ({unit}); use 'level' or 'chg1y'")
    match transform:
        case "level":
            out, out_unit = s, unit
        case "yoy":
            out, out_unit = pct_change_over(s, pd.DateOffset(years=1)), "% YoY"
        case "qoq":
            out, out_unit = pct_change_over(s, pd.DateOffset(months=3)), "% QoQ"
        case "mom":
            out, out_unit = pct_change_over(s, pd.DateOffset(months=1)), "% MoM"
        case "ann3m":
            out, out_unit = annualized(s, 3), "% 3M ann."
        case "ann6m":
            out, out_unit = annualized(s, 6), "% 6M ann."
        case "chg1y":  # DESIGN §8: rate/yield changes in bp, % metric changes in pp
            out = change_over(s, pd.DateOffset(years=1))
            if unit == "%":
                out, out_unit = out * 100, "bp"
            else:
                out_unit = "pp" if unit in RATE_UNITS else unit
        case "zscore5y":
            out, out_unit = rolling_zscore(s, 5), "σ (5Y)"
        case "zscore10y":
            out, out_unit = rolling_zscore(s, 10), "σ (10Y)"
        case _:
            raise TransformError(f"unknown transform {transform!r}")
    out = out.replace([np.inf, -np.inf], np.nan).dropna()
    if out.empty:
        raise TransformError(f"'{transform}' left no observations (series too short?)")
    return out, out_unit


def spread_bps(a: pd.Series, b: pd.Series, a_daily: bool, b_daily: bool) -> pd.Series:
    """(a − b) in basis points for two % series. Mixed frequencies align on monthly last values."""
    if not (a_daily and b_daily):
        a = a.resample("MS").last()
        b = b.resample("MS").last()
    joined = pd.concat([a, b], axis=1, join="inner").dropna()
    if joined.empty:
        raise TransformError("series have no overlapping dates")
    return (joined.iloc[:, 0] - joined.iloc[:, 1]) * 100


def value_asof(s: pd.Series, when: pd.Timestamp) -> tuple[pd.Timestamp, float] | None:
    """Last observation on or before `when`."""
    sub = s[s.index <= when]
    if sub.empty:
        return None
    return sub.index[-1], float(sub.iloc[-1])


def zscore_last(s: pd.Series, years: int) -> float | None:
    window = s[s.index > s.index[-1] - pd.DateOffset(years=years)]
    if window.size < 3 or window.std(ddof=1) == 0:
        return None
    return float((window.iloc[-1] - window.mean()) / window.std(ddof=1))


# --- Macro regime -----------------------------------------------------------

Growth = Literal["accelerating", "slowing", "contracting"]
Inflation = Literal["heating", "cooling", "target"]
Liquidity = Literal["easing", "tightening", "neutral"]


def growth_signal(qoq_growth: pd.Series) -> Growth:
    """From quarterly real GDP growth (%): <0 contracting; above the prior 2-quarter
    average accelerating; otherwise slowing."""
    if qoq_growth.size < 3:
        raise TransformError("need at least 3 quarters of growth")
    last = float(qoq_growth.iloc[-1])
    if last < 0:
        return "contracting"
    return "accelerating" if last > float(qoq_growth.iloc[-3:-1].mean()) else "slowing"


def inflation_signal(yoy: float, ann3m: float | None, target: float = 2.0) -> Inflation:
    """Near target (±0.5pp YoY) with no momentum gap → target. Otherwise the 3M
    annualized pace vs YoY decides; without momentum, YoY vs target decides."""
    if ann3m is not None:
        if ann3m > yoy + 0.25:
            return "heating"
        if ann3m < yoy - 0.25:
            return "cooling"
    if abs(yoy - target) <= 0.5:
        return "target"
    return "heating" if yoy > target else "cooling"


def liquidity_signal(policy_rate: pd.Series) -> Liquidity:
    """Policy rate change over 6 months: ≤ −25bp easing, ≥ +25bp tightening."""
    change = change_over(policy_rate, pd.DateOffset(months=6)).dropna()
    if change.empty:
        raise TransformError("policy rate history shorter than 6 months")
    bps = float(change.iloc[-1]) * 100
    if bps <= -25:
        return "easing"
    if bps >= 25:
        return "tightening"
    return "neutral"


def regime_name(growth: Growth, inflation: Inflation) -> str:
    """DESIGN §7.4 quadrant lookup: growth accelerating → right; inflation heating → top."""
    right = growth == "accelerating"
    top = inflation == "heating"
    return {(True, True): "Reflation", (False, True): "Stagflation",
            (True, False): "Goldilocks", (False, False): "Deflation"}[(right, top)]
