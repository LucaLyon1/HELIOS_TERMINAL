"""Equity DataArtifacts: statement, health, DCF (design §6). Summaries hold display strings only."""

from datetime import UTC, datetime

from app.core import fmt
from app.core.artifacts import ArtifactSummary, Provenance, register
from app.core.cache import get_series
from app.modules.equity import dcf, metrics, store
from app.modules.equity.canonical import ITEMS, CompanyData, Item, StatementKind
from app.modules.macro import display

STATEMENT_TITLES = {"income": "Income statement", "balance": "Balance sheet", "cashflow": "Cash flow"}
HEADLINE = {
    "income": ("revenue", "net_income", "diluted_eps"),
    "balance": ("total_debt", "cash", "total_equity"),
    "cashflow": ("free_cash_flow", "operating_cash_flow", "capex"),
}
RISK_FREE = {"USD": "us_10y", "EUR": "ea_aaa_10y"}
BY_LABEL = {i.key: i.label for i in ITEMS}


def _pct(x: float) -> str:
    return fmt.pct_level(x * 100)


def _value(item: Item, x: float, currency: str) -> str:
    if item.unit == "per_share":
        return fmt.price(x, currency)
    if item.unit == "shares":
        return fmt.compact(x)
    return fmt.money(x, currency)


def _company_provenance(cc: store.CachedCompany) -> Provenance:
    d = cc.data
    as_of = d.periods[-1].end
    return Provenance(provider=d.source, series_id=d.filing, as_of=as_of.isoformat(), stale=cc.stale,
                      text=fmt.provenance(d.source, d.filing, as_of))


def _span(d: CompanyData) -> str:
    return f"FY{d.periods[0].fiscal_year}–FY{d.periods[-1].fiscal_year}"


# --- statement -------------------------------------------------------------------

def build_statement(ticker: str, kind: StatementKind) -> ArtifactSummary:
    cc = store.get_company(ticker)
    d = cc.data
    comp = store.completeness(d, kind)
    years = [f"FY{p.fiscal_year}" for p in d.periods]
    rows = []
    for item in (i for i in ITEMS if i.statement == kind):
        raw = [p.values.get(item.key) for p in d.periods]
        cells = ["—" if x is None else _value(item, x, d.currency) for x in raw]
        a, b = (raw[-2], raw[-1]) if len(raw) > 1 else (None, None)
        yoy = (b / a - 1) * 100 if a and b is not None and a > 0 else None
        rows.append({
            "key": item.key, "label": item.label, "level": item.level, "subtotal": item.subtotal,
            "values": raw, "display": cells,
            "yoy": yoy, "yoy_display": fmt.pct_change(yoy) if yoy is not None else "—",
        })
    headline = {
        BY_LABEL[k]: {y: r["display"][i] for i, y in enumerate(years)}
        for r in rows if (k := r["key"]) in HEADLINE[kind]
    }
    stats = {
        "company": d.name, "ticker": d.ticker, "source": d.source, "currency": d.currency,
        "statement": kind, "fiscal_years": years,
        "period_end": d.periods[-1].end.isoformat(),
        "headline": headline, "partial": comp.partial, "notes": comp.notes,
    }
    title = f"{d.name} · {STATEMENT_TITLES[kind]} ({_span(d)})"
    data = {"ticker": d.ticker, "currency": d.currency, "fiscal_years": years,
            "period_ends": [p.end.isoformat() for p in d.periods], "rows": rows,
            "partial": comp.partial, "missing": comp.missing}
    return register("statement", title, stats, [_company_provenance(cc)], data)


# --- health ----------------------------------------------------------------------

def build_health(ticker: str) -> ArtifactSummary:
    cc = store.get_company(ticker)
    d = cc.data
    h = metrics.health(d)
    comp = store.completeness(d)
    entries = {
        m.key: {"label": m.label, "value": m.display, "band": m.band, "band_label": m.band_label,
                "status": m.status, **({"reason": m.reason} if m.reason else {})}
        for m in h.metrics
    }
    partial = h.partial or comp.partial
    notes = h.notes + [n for n in comp.notes if n not in h.notes]
    stats = {"company": d.name, "ticker": d.ticker, "fiscal_year": f"FY{h.fiscal_year}",
             "currency": d.currency, "metrics": entries, "partial": partial, "notes": notes}
    data = {"metrics": [{"key": m.key, "label": m.label, "raw": m.value, "display": m.display,
                         "band": m.band, "band_label": m.band_label, "status": m.status, "reason": m.reason}
                        for m in h.metrics],
            "partial": partial}
    return register("health", f"{d.name} · Financial health (FY{h.fiscal_year})", stats,
                    [_company_provenance(cc)], data)


# --- DCF -------------------------------------------------------------------------

def _risk_free(currency: str):
    key = RISK_FREE.get(currency, "us_10y")
    note = None if currency in RISK_FREE else f"no 10Y government yield for {currency} in the registry: US 10Y used"
    cs = get_series(key)
    return float(cs.data.iloc[-1]) / 100, note, display.provenance(cs)


def _frac(x: float | None) -> float | None:
    return None if x is None else x / 100


def _valuation(ticker: str, wacc: float | None, terminal_growth: float | None, growth: float | None):
    """Overrides in percent (9.0 = 9 %)."""
    dcf.check_bounds(wacc=_frac(wacc), terminal_growth=_frac(terminal_growth), growth=_frac(growth))
    cc = store.get_company(ticker)
    quote = store.get_quote(ticker)
    rf, rf_note, rf_prov = _risk_free(cc.data.currency)
    val = dcf.value(cc.data, quote, rf, rf_note, _frac(wacc), _frac(terminal_growth), _frac(growth))
    return cc, quote, rf_prov, val


def _grid(val: dcf.Valuation) -> dict:
    cur = val.currency
    values = [c["value"] for row in val.cells for c in row if c["value"] is not None]
    return {
        "currency": cur,
        "waccs": val.waccs, "wacc_labels": [_pct(w) for w in val.waccs],
        "growths": val.growths, "growth_labels": [_pct(g) for g in val.growths],
        "cells": [[{**c,
                    "display": fmt.price(c["value"], cur) if c["value"] is not None else "—",
                    "upside_display": fmt.pct_change(c["upside"] * 100) if c.get("upside") is not None else "—"}
                   for c in row] for row in val.cells],
        "base": {"row": 2, "col": 2},
        "value_per_share": val.value_per_share, "value_display": fmt.price(val.value_per_share, cur),
        "upside": val.upside,
        "upside_display": fmt.pct_change(val.upside * 100) if val.upside is not None else "—",
        "range_display": f"{fmt.price(min(values), cur)} – {fmt.price(max(values), cur)}",
        "inputs": {"wacc": val.wacc * 100, "terminal_growth": val.terminal_growth * 100,
                   "growth": val.growth * 100},
        "bounds": {k: [lo * 100, hi * 100] for k, (lo, hi) in dcf.BOUNDS.items()},
        "partial": val.partial, "notes": val.notes,
    }


def build_dcf(ticker: str, wacc: float | None = None, terminal_growth: float | None = None,
              growth: float | None = None) -> ArtifactSummary:
    cc, quote, rf_prov, val = _valuation(ticker, wacc, terminal_growth, growth)
    d, cur = cc.data, val.currency
    grid = _grid(val)
    stats = {
        "company": d.name, "ticker": d.ticker, "currency": cur, "fiscal_year": f"FY{val.fiscal_year}",
        "base_fcf": fmt.money(val.base_fcf, cur), "stage1_growth": _pct(val.growth),
        "wacc": _pct(val.wacc), "terminal_growth": _pct(val.terminal_growth),
        "net_debt": fmt.money(val.net_debt, cur), "diluted_shares": fmt.compact(val.shares),
        "price": fmt.price(val.price, cur) if val.price is not None else "—",
        "value_per_share": grid["value_display"], "upside": grid["upside_display"],
        "grid_range": grid["range_display"], "partial": val.partial, "notes": val.notes,
    }
    if (w := val.wacc_detail) is not None:
        stats["wacc_inputs"] = {
            "risk_free": _pct(w.risk_free), "beta": f"{w.beta:.2f}",
            "equity_risk_premium": _pct(w.equity_risk_premium), "cost_of_equity": _pct(w.cost_of_equity),
            "cost_of_debt_pre_tax": _pct(w.cost_of_debt_pre_tax), "tax_rate": _pct(w.tax_rate),
            "weight_equity": _pct(w.weight_equity), "weight_debt": _pct(w.weight_debt),
        }
    prov = [_company_provenance(cc), rf_prov]
    if quote and quote.price is not None:
        today = datetime.now(UTC).date()
        prov.append(Provenance(provider="yfinance", series_id=f"{d.ticker} price", as_of=today.isoformat(),
                               text=fmt.provenance("yfinance", f"{d.ticker} price", today)))
    title = f"{d.name} · DCF: WACC × terminal growth"
    return register("dcf", title, stats, prov, {"ticker": d.ticker, **grid})


def recompute_dcf(ticker: str, wacc: float | None, terminal_growth: float | None,
                  growth: float | None) -> dict:
    """Grid for new slider values; not registered as an artifact (renderer only)."""
    _, _, _, val = _valuation(ticker, wacc, terminal_growth, growth)
    return _grid(val)

