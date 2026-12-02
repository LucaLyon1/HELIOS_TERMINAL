from datetime import date

import pytest

from app.modules.equity import metrics as m
from app.modules.equity.canonical import CompanyData, FiscalPeriod

BASE = {
    "revenue": 200.0, "operating_income": 50.0, "interest_expense": 5.0, "pretax_income": 40.0,
    "income_tax": 8.0, "net_income": 32.0, "diluted_eps": 3.2, "diluted_shares": 10.0,
    "d_and_a": 10.0, "cash": 20.0, "short_term_investments": 10.0, "total_assets": 400.0,
    "total_debt": 90.0, "total_equity": 140.0, "operating_cash_flow": 60.0, "capex": 20.0,
    "free_cash_flow": 40.0,
}


def test_metric_definitions():
    # tax 8/40 = 20 %; liquidity 30; capital 140 + 90 − 30 = 200
    assert m.roic(BASE).value == pytest.approx(50 * 0.8 / 200)
    assert m.roic(BASE).display == "20.00%" and m.roic(BASE).band == 5
    assert m.fcf_margin(BASE).value == pytest.approx(0.2)
    nd = m.net_debt_to_ebitda(BASE)
    assert nd.value == pytest.approx(60 / 60) and nd.display == "1.0×" and nd.band == 4
    ic = m.interest_coverage(BASE)
    assert ic.value == pytest.approx(10.0) and ic.display == "10.0×" and ic.band == 4


def test_net_cash_company():
    v = {**BASE, "cash": 100.0}
    nd = m.net_debt_to_ebitda(v)
    assert nd.display == "net cash" and nd.band == 5 and nd.band_label == "Strong"


def test_no_interest_expense_without_debt():
    v = {k: x for k, x in BASE.items() if k != "interest_expense"} | {"total_debt": 0.0}
    ic = m.interest_coverage(v)
    assert ic.display == "no interest expense" and ic.band == 5
    with_debt = m.interest_coverage({k: x for k, x in BASE.items() if k != "interest_expense"})
    assert with_debt.status == "unavailable"


def test_missing_inputs_are_unavailable_not_zero():
    v = {k: x for k, x in BASE.items() if k != "d_and_a"}
    nd = m.net_debt_to_ebitda(v)
    assert nd.status == "unavailable" and nd.reason == "missing d_and_a" and nd.value is None


def _periods(values_by_year: dict[int, dict]) -> list[FiscalPeriod]:
    return [FiscalPeriod(fiscal_year=y, end=date(y, 12, 31), values=v) for y, v in sorted(values_by_year.items())]


def test_cagr_positive_endpoints():
    ps = _periods({2020 + i: {"revenue": r} for i, r in enumerate([100, 110, 121, 133.1, 146.41, 161.051])})
    c = m.cagr(ps, "revenue", 5, "Revenue CAGR 5Y")
    assert c.display == "10.00%" and c.band == 4


def test_cagr_negative_endpoint_is_nm():
    ps = _periods({2022: {"free_cash_flow": -5.0}, 2025: {"free_cash_flow": 10.0}})
    c = m.cagr(ps, "free_cash_flow", 3, "FCF CAGR 3Y")
    assert c.display == "n/m" and c.status == "n/m" and "negative" in c.reason


def test_not_enough_history_partial_with_3y_computed():
    ps = _periods({y: dict(BASE) for y in (2022, 2023, 2024, 2025)})
    data = CompanyData(ticker="X", name="X", source="yfinance", currency="EUR", periods=ps, filing="X")
    h = m.health(data)
    by_key = {x.key: x for x in h.metrics}
    assert by_key["revenue_cagr_3y"].status == "ok"
    assert by_key["revenue_cagr_5y"].status == "unavailable"
    assert "needs FY2020" in by_key["revenue_cagr_5y"].reason
    assert h.partial and h.fiscal_year == 2025


@pytest.mark.parametrize("fn,x,band", [
    (m.band_return, -0.001, 1), (m.band_return, 0.0, 2), (m.band_return, 0.10, 4), (m.band_return, 0.20, 5),
    (m.band_growth, 0.03, 3), (m.band_growth, 0.12, 5),
    (m.band_coverage, 1.49, 1), (m.band_coverage, 12.0, 5),
    (m.band_leverage, 0.99, 5), (m.band_leverage, 1.0, 4), (m.band_leverage, 4.0, 2), (m.band_leverage, 4.01, 1),
])
def test_band_boundaries(fn, x, band):
    assert fn(x) == band


def test_same_value_same_band_and_label():
    assert m.roic(BASE).band_label == m.roic(dict(BASE)).band_label == "Strong"


def test_financial_sector_note():
    ps = _periods({y: dict(BASE) for y in range(2020, 2026)})
    data = CompanyData(ticker="JPM", name="JPM", source="SEC EDGAR", currency="USD", periods=ps,
                       filing="JPM", financial_sector=True)
    h = m.health(data)
    assert not h.partial and any("financial-sector" in n for n in h.notes)


def test_interest_coverage_falls_back_to_last_reported_year():
    earlier = _periods({2023: {**BASE, "interest_expense": 4.0}, 2024: {k: x for k, x in BASE.items() if k != "interest_expense"}})
    latest = {k: x for k, x in BASE.items() if k != "interest_expense"}
    ic = m.interest_coverage(latest, earlier)
    assert ic.value == pytest.approx(50 / 4) and ic.display == "12.5× (FY2023)" and ic.band == 5
    assert ic.status == "ok" and ic.reason == "interest expense last reported in FY2023"


def test_health_notes_dated_coverage_without_partial():
    years = {y: dict(BASE) for y in range(2020, 2025)}
    years[2025] = {k: x for k, x in BASE.items() if k != "interest_expense"}
    data = CompanyData(ticker="AAPL", name="AAPL", source="SEC EDGAR", currency="USD",
                       periods=_periods(years), filing="AAPL")
    h = m.health(data)
    assert not h.partial
    assert "Interest coverage: interest expense last reported in FY2024" in h.notes
