"""Builds DataArtifacts from cached registry series (all arithmetic via calc)."""

from typing import Literal

import pandas as pd
from pydantic import BaseModel

from app.core import fmt
from app.core.artifacts import ArtifactSummary, Provenance, register
from app.core.cache import CachedSeries, SeriesUnavailable, get_series
from app.modules.macro import calc, display
from app.modules.macro.calc import Transform, TransformError

Lookback = Literal["1Y", "3Y", "5Y", "10Y", "MAX"]

TRANSFORM_LABEL = {
    "yoy": "YoY", "qoq": "QoQ", "mom": "MoM", "ann3m": "3M ann.", "ann6m": "6M ann.",
    "chg1y": "1Y change", "zscore5y": "5Y z-score", "zscore10y": "10Y z-score",
}


class SeriesRequest(BaseModel):
    key: str
    transform: Transform = "level"


def _label(cs: CachedSeries, transform: Transform) -> str:
    if transform == "level":
        return cs.spec.label
    return f"{cs.spec.label} ({TRANSFORM_LABEL[transform]})"


def _truncate(s: pd.Series, lookback: Lookback) -> pd.Series:
    if lookback == "MAX":
        return s
    return s[s.index > s.index[-1] - pd.DateOffset(years=int(lookback[:-1]))]


def _series_stats(window: pd.Series, full: pd.Series, unit: str, label: str) -> dict:
    last_d, last_v = window.index[-1], float(window.iloc[-1])
    lo_d, hi_d = window.idxmin(), window.idxmax()
    stats = {
        "label": label,
        "unit": unit,
        "as_of": last_d.date().isoformat(),
        "last": display.format_value(last_v, unit),
        "window_low": f"{display.format_value(float(window[lo_d]), unit)} on {lo_d.date().isoformat()}",
        "window_high": f"{display.format_value(float(window[hi_d]), unit)} on {hi_d.date().isoformat()}",
    }
    prior = calc.value_asof(full, last_d - pd.DateOffset(years=1))
    if prior:
        stats["change_1y"] = display.delta(last_v, prior[1], unit)[1]
    return stats


def build_timeseries(
    items: list[SeriesRequest], title: str, lookback: Lookback = "10Y"
) -> ArtifactSummary:
    series, stats, prov, unavailable = [], {}, [], []
    for item in items:
        try:
            cs = get_series(item.key)
        except SeriesUnavailable as exc:
            unavailable.append({"key": item.key, "error": str(exc)})
            continue
        full, unit = calc.apply(cs.data, item.transform, cs.spec.unit)
        window = _truncate(full, lookback)
        sid, label = f"{item.key}:{item.transform}", _label(cs, item.transform)
        series.append({"key": sid, "label": label, "unit": unit, "points": display.points(window)})
        stats[sid] = _series_stats(window, full, unit, label)
        prov.append(display.provenance(cs))
    if not series:
        raise SeriesUnavailable("; ".join(u["error"] for u in unavailable))
    if unavailable:
        stats["unavailable"] = unavailable
    return register("timeseries", title, stats, prov, {"series": series, "lookback": lookback})


def build_spread(a: str, b: str, title: str | None = None, lookback: Lookback = "10Y") -> ArtifactSummary:
    ca, cb = get_series(a), get_series(b)
    if ca.spec.unit != "%" or cb.spec.unit != "%":
        raise TransformError("spreads need two rate/yield series (unit %)")
    full = calc.spread_bps(ca.data, cb.data, ca.frequency == "D", cb.frequency == "D")
    window = _truncate(full, lookback)
    label = f"{ca.spec.label} − {cb.spec.label}"
    sid = f"{a}-{b}:spread"
    return register(
        "timeseries",
        title or label,
        {sid: _series_stats(window, full, "bp", label)},
        [display.provenance(ca), display.provenance(cb)],
        {"series": [{"key": sid, "label": label, "unit": "bp", "points": display.points(window)}],
         "lookback": lookback},
    )


def build_kpi(key: str, transform: Transform = "level") -> ArtifactSummary:
    cs = get_series(key)
    s, unit = calc.apply(cs.data, transform, cs.spec.unit)
    last_d, last_v = s.index[-1], float(s.iloc[-1])
    if cs.frequency == "D":
        basis, ref = "1M", calc.value_asof(s, last_d - pd.DateOffset(months=1))
    else:
        basis, ref = "vs prior", (s.index[-2], float(s.iloc[-2])) if s.size > 1 else None
    d, d_fmt = display.delta(last_v, ref[1], unit) if ref else (0.0, "—")
    trend = display.trend_of(d, d_fmt)
    prov = display.provenance(cs)
    label = _label(cs, transform)
    stats = {
        "label": label,
        "valueFormatted": display.format_value(last_v, unit),
        "deltaFormatted": f"{d_fmt} {basis}" if ref else "—",
        "trend": trend,
        "sentiment": display.sentiment_of(trend, cs.spec.direction),
        "provenanceText": prov.text,
        "as_of": prov.as_of,
    }
    spark = s.tail(120 if cs.frequency == "D" else 24)
    return register("kpi", label, stats, [prov],
                    {"sparkline": display.points(spark), "unit": unit})


TENORS = ("3M", "1Y", "2Y", "5Y", "10Y", "20Y", "30Y")
CURVES = {"US": ("US Treasury", "us_{}"), "EA": ("Euro AAA", "ea_aaa_{}")}


def build_yield_curves(regions: list[str]) -> ArtifactSummary:
    curves, stats, prov, unavailable = [], {}, [], []
    for region in regions:
        label, pattern = CURVES[region]
        try:
            tenors = {t: get_series(pattern.format(t.lower())) for t in TENORS}
        except SeriesUnavailable as exc:
            unavailable.append({"region": region, "error": str(exc)})
            continue
        frame = pd.concat({t: cs.data for t, cs in tenors.items()}, axis=1, join="inner").dropna()
        if frame.empty:
            unavailable.append({"region": region, "error": "tenors share no common date"})
            continue
        now = frame.iloc[-1]
        past = frame[frame.index <= frame.index[-1] - pd.DateOffset(years=1)]
        snaps = [("current", frame.index[-1], now)]
        if not past.empty:
            snaps.append(("1Y ago", past.index[-1], past.iloc[-1]))
        for which, d, row in snaps:
            curves.append({
                "label": label, "region": region, "which": which,
                "date": d.date().isoformat(), "date_label": fmt.card_date(d.date()),
                "values": [round(float(row[t]), 6) for t in TENORS],
            })
        region_stats = {
            "label": label,
            "as_of": frame.index[-1].date().isoformat(),
            "date_label": fmt.card_date(frame.index[-1].date()),
            "10Y": fmt.pct_level(float(now["10Y"])),
            "2s10s": fmt.bp(float(now["10Y"] - now["2Y"]) * 100),
        }
        if not past.empty:
            p = past.iloc[-1]
            region_stats |= {
                "compare_date": past.index[-1].date().isoformat(),
                "compare_date_label": fmt.card_date(past.index[-1].date()),
                "2s10s_1y_ago": fmt.bp(float(p["10Y"] - p["2Y"]) * 100),
                "10Y_change_1y": fmt.bp(float(now["10Y"] - p["10Y"]) * 100),
            }
        stats[region] = region_stats
        prov.extend(display.provenance(cs) for cs in tenors.values())
    if not curves:
        raise SeriesUnavailable("; ".join(u["error"] for u in unavailable))
    if unavailable:
        stats["unavailable"] = unavailable
    drawn = [r for r in regions if r in stats]  # title only names curves actually present
    title = " vs ".join(CURVES[r][0] for r in drawn) + " yield curves: today vs 1Y ago"
    return register("yield_curve", title, stats, prov, {"tenors": list(TENORS), "curves": curves})


REGION_NAMES = {"US": "United States", "EA": "Euro area", "FR": "France", "DE": "Germany"}
SNAPSHOT_METRICS: dict[str, tuple[str, dict[str, tuple[str, Transform]]]] = {
    "inflation_yoy": ("Inflation YoY", {"US": ("us_cpi", "yoy"), "EA": ("ea_hicp_yoy", "level"),
                                        "FR": ("fr_hicp_yoy", "level"), "DE": ("de_hicp_yoy", "level")}),
    "unemployment": ("Unemployment", {"US": ("us_unrate", "level"), "EA": ("ea_unrate", "level"),
                                      "FR": ("fr_unrate", "level"), "DE": ("de_unrate", "level")}),
    "policy_rate": ("Policy rate", {"US": ("us_fedfunds", "level"), "EA": ("ecb_dfr", "level"),
                                    "FR": ("ecb_dfr", "level"), "DE": ("ecb_dfr", "level")}),
    "yield_10y": ("10Y yield", {"US": ("us_10y", "level"), "EA": ("ea_aaa_10y", "level"),
                                "FR": ("fr_oat_10y", "level")}),
    "gdp_qoq": ("Real GDP QoQ", {"US": ("us_real_gdp", "qoq"), "EA": ("ea_gdp_qoq", "level")}),
}


def build_snapshot(regions: list[str], metrics: list[str]) -> ArtifactSummary:
    columns = [{"key": "region", "label": "Region", "align": "left"}] + [
        {"key": m, "label": SNAPSHOT_METRICS[m][0], "align": "right"} for m in metrics
    ]
    rows, raw, as_of, prov, missing = [], [], [], {}, []
    for region in regions:
        row, raw_row, asof_row = {"region": REGION_NAMES[region]}, {"region": region}, {}
        for m in metrics:
            source = SNAPSHOT_METRICS[m][1].get(region)
            row[m], raw_row[m] = "—", None
            if source is None:
                continue
            try:
                cs = get_series(source[0])
            except SeriesUnavailable:
                missing.append(f"{region}.{m}")
                continue
            s, unit = calc.apply(cs.data, source[1], cs.spec.unit)
            row[m] = display.format_value(float(s.iloc[-1]), unit)
            raw_row[m] = round(float(s.iloc[-1]), 6)
            asof_row[m] = s.index[-1].date().isoformat()
            p = display.provenance(cs)
            prov[p.series_id] = p
        rows.append(row)
        raw.append(raw_row)
        as_of.append(asof_row)
    stats = {"columns": columns, "rows": rows, "as_of": dict(zip(regions, as_of, strict=True))}
    if missing:
        stats["unavailable"] = missing
    title = "Cross-country snapshot: " + ", ".join(SNAPSHOT_METRICS[m][0] for m in metrics)
    return register("table", title, stats, list(prov.values()),
                    {"columns": columns, "rows": rows, "raw": raw, "as_of": as_of})


REGIME_INPUTS = {  # region: (gdp key, gdp transform, inflation key, policy rate key)
    "US": ("us_real_gdp", "qoq", "us_core_pce", "us_fedfunds"),
    "EA": ("ea_gdp_qoq", "level", "ea_hicp_yoy", "ecb_dfr"),
}


def build_regime(region: str) -> ArtifactSummary:
    gdp_key, gdp_tf, infl_key, policy_key = REGIME_INPUTS[region]
    gdp, infl, policy = get_series(gdp_key), get_series(infl_key), get_series(policy_key)

    growth_s, _ = calc.apply(gdp.data, gdp_tf, gdp.spec.unit)
    growth = calc.growth_signal(growth_s)
    if infl.spec.unit == "index":
        yoy = float(calc.apply(infl.data, "yoy", "index")[0].iloc[-1])
        ann3m: float | None = float(calc.apply(infl.data, "ann3m", "index")[0].iloc[-1])
    else:  # already a YoY rate
        yoy, ann3m = float(infl.data.iloc[-1]), None
    inflation = calc.inflation_signal(yoy, ann3m)
    liquidity = calc.liquidity_signal(policy.data)
    policy_chg = calc.change_over(policy.data, pd.DateOffset(months=6)).dropna()

    evidence = {
        "growth_measure": gdp.spec.label,
        "gdp_qoq_last": fmt.pct_level(float(growth_s.iloc[-1])),
        "gdp_qoq_prior_2q_avg": fmt.pct_level(float(growth_s.iloc[-3:-1].mean())),
        "inflation_measure": infl.spec.label,
        "inflation_yoy": fmt.pct_level(yoy),
        "policy_rate": fmt.pct_level(float(policy.data.iloc[-1])),
        "policy_change_6m": fmt.bp(float(policy_chg.iloc[-1]) * 100),
    }
    if ann3m is not None:
        evidence["inflation_3m_ann"] = fmt.pct_level(ann3m)
    stats = {
        "region": region,
        "regime": calc.regime_name(growth, inflation),
        "growthSignal": growth,
        "inflationSignal": inflation,
        "liquiditySignal": liquidity,
        "evidence": evidence,
    }
    prov: list[Provenance] = [display.provenance(cs) for cs in (gdp, infl, policy)]
    return register("regime", f"{REGION_NAMES[region]} macro regime", stats, prov, {})
