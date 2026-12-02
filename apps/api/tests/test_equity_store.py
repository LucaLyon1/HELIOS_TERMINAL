from datetime import date, timedelta

import pytest

from app.modules.equity import store
from app.modules.equity.canonical import ITEMS, CompanyData, FiscalPeriod
from app.providers import sec_edgar, yahoo_fundamentals
from app.providers.types import ProviderError
from app.providers.yahoo_fundamentals import Quote

FULL = {i.key: 1.0 for i in ITEMS}


def company(ticker="MSFT", source="SEC EDGAR", years=(2024, 2025, 2026), drop=None, notes=()):
    periods = []
    for y in years:
        values = dict(FULL)
        if drop and drop[0] == y:
            values.pop(drop[1])
        periods.append(FiscalPeriod(fiscal_year=y, end=date(y, 6, 30), values=values))
    return CompanyData(ticker=ticker, name=ticker, source=source, currency="USD", periods=periods,
                       filing=f"{ticker} 10-K", notes=list(notes))


@pytest.fixture
def sources(data_dir, monkeypatch):
    state = {"sec": [], "yf": [], "quote": [], "sec_down": False, "yf_down": False,
             "sec_unknown": set(), "yf_unknown": set()}

    def sec(t):
        state["sec"].append(t)
        if state["sec_down"]:
            raise ProviderError("SEC down")
        if t in state["sec_unknown"]:
            raise sec_edgar.NotSecFiler(t)
        return company(t)

    def yf(t):
        state["yf"].append(t)
        if state["yf_down"]:
            raise ProviderError("Yahoo down")
        if t in state["yf_unknown"]:
            raise yahoo_fundamentals.NoStatements(t)
        return company(t, source="yfinance")

    def quote(t):
        state["quote"].append(t)
        if state["yf_down"]:
            raise ProviderError("Yahoo down")
        return Quote(100.0, "USD", 1.1, t, "USD", "Technology")

    monkeypatch.setenv("EDGAR_IDENTITY", "Test test@example.com")
    monkeypatch.setattr(sec_edgar, "fetch_statements", sec)
    monkeypatch.setattr(yahoo_fundamentals, "fetch_statements", yf)
    monkeypatch.setattr(yahoo_fundamentals, "fetch_quote", quote)
    return state


def test_us_filer_uses_sec(sources):
    assert store.fetch_company("MSFT").source == "SEC EDGAR"
    assert sources["yf"] == []


def test_exchange_suffix_goes_to_yahoo_without_sec_call(sources):
    assert store.fetch_company("MC.PA").source == "yfinance"
    assert sources["sec"] == []
    assert store.has_exchange_suffix("SAP.DE") and not store.has_exchange_suffix("BRK.B")


def test_non_10k_filer_falls_through_to_yahoo(sources):
    sources["sec_unknown"].add("ASML")  # e.g. a 20-F filer
    assert store.fetch_company("ASML").source == "yfinance"


def test_no_identity_uses_yahoo_and_says_why(sources, monkeypatch):
    monkeypatch.delenv("EDGAR_IDENTITY")
    data = store.fetch_company("AAPL")
    assert sources["sec"] == [] and data.source == "yfinance"
    c = store.completeness(data)
    assert store.SEC_IDENTITY_NOTE in c.notes and c.partial


def test_unknown_everywhere_is_unknown_ticker(sources):
    sources["sec_unknown"].add("NOPE")
    sources["yf_unknown"].add("NOPE")
    with pytest.raises(store.UnknownTicker, match="NOPE"):
        store.fetch_company("NOPE")


def test_completeness_missing_line_item_is_partial():
    c = store.completeness(company(drop=(2024, "total_debt")), "balance")
    assert c.partial and c.missing == {"FY2024": ["total_debt"]}
    assert c.notes == ["FY2024: missing total_debt"]
    assert not store.completeness(company(drop=(2024, "total_debt")), "income").partial


def test_completeness_complete_data():
    c = store.completeness(company())
    assert not c.partial and c.notes == [] and c.periods == 3


def test_second_request_within_ttl_makes_no_outbound_call(sources):
    store.get_company("MSFT")
    store.get_company("msft")
    assert sources["sec"] == ["MSFT"]


def test_source_down_serves_stale_cache(sources, monkeypatch):
    store.get_company("MSFT")
    monkeypatch.setattr(store, "_now", lambda: store.datetime.now(store.UTC).replace(tzinfo=None) + timedelta(days=2))
    sources["sec_down"] = True
    cached = store.get_company("MSFT")
    assert cached.stale and cached.data.ticker == "MSFT"


def test_source_down_without_cache_is_unavailable(sources):
    sources["sec_down"] = True
    with pytest.raises(store.FundamentalsUnavailable):
        store.get_company("MSFT")


def test_quote_cached_and_none_when_down_without_cache(sources):
    assert store.get_quote("MSFT").price == 100.0
    store.get_quote("MSFT")
    assert sources["quote"] == ["MSFT"]
    sources["yf_down"] = True
    assert store.get_quote("AAPL") is None
