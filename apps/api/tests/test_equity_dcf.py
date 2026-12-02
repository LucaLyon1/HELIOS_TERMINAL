from datetime import date

import pytest

from app.modules.equity import dcf
from app.modules.equity.canonical import CompanyData, FiscalPeriod
from app.providers.yahoo_fundamentals import Quote

LATEST = {
    "revenue": 1000.0, "operating_income": 150.0, "pretax_income": 125.0, "income_tax": 25.0,
    "interest_expense": 5.0, "total_debt": 100.0, "cash": 25.0, "total_equity": 400.0,
    "diluted_shares": 10.0, "free_cash_flow": 100.0,
}


def company(latest=LATEST, revenues=(751.31, 826.45, 909.09), currency="USD"):
    periods = [FiscalPeriod(fiscal_year=2022 + i, end=date(2022 + i, 12, 31), values={"revenue": r})
               for i, r in enumerate(revenues)]
    periods.append(FiscalPeriod(fiscal_year=2025, end=date(2025, 12, 31), values=dict(latest)))
    return CompanyData(ticker="X", name="X", source="SEC EDGAR", currency=currency, periods=periods, filing="X")


QUOTE = Quote(price=50.0, currency="USD", beta=1.2, name="X", reporting_currency="USD", sector="Tech")


def test_per_share_matches_hand_computation():
    # No growth, g = 0: EV is the plain perpetuity 100 / 10 % = 1000.
    assert dcf.per_share(100, 0.0, 0.10, 0.0, 200, 10) == pytest.approx(80.0)
    # growth = WACC: every explicit year discounts to 100; TV = 161.051·1.02/0.08 discounted = 1275.
    assert dcf.per_share(100, 0.10, 0.10, 0.02, 75, 10) == pytest.approx((500 + 1275 - 75) / 10)


def test_capm_wacc_default_case():
    val = dcf.value(company(), QUOTE, risk_free=0.04)
    w = val.wacc_detail
    assert w.cost_of_equity == pytest.approx(0.10)  # 4 % + 1.2 × 5 %
    assert w.cost_of_debt_pre_tax == pytest.approx(0.05) and w.tax_rate == pytest.approx(0.20)
    assert w.weight_equity == pytest.approx(500 / 600)
    assert val.wacc == pytest.approx(500 / 600 * 0.10 + 100 / 600 * 0.05 * 0.8)  # = 9 %
    assert val.growth == pytest.approx(0.10, abs=1e-4)  # 3Y revenue CAGR 751.31 → 1000
    assert val.net_debt == 75 and val.price == 50.0 and not val.partial
    assert val.upside == pytest.approx(val.value_per_share / 50 - 1)


def test_grid_shape_and_centre():
    val = dcf.value(company(), QUOTE, risk_free=0.04)
    assert len(val.waccs) == len(val.growths) == 5
    assert sum(len(r) for r in val.cells) == 25
    assert val.cells[2][2]["value"] == pytest.approx(val.value_per_share)
    assert val.waccs[0] == pytest.approx(val.wacc - 0.01) and val.growths[4] == pytest.approx(0.035)


def test_invalid_cell_has_reason():
    val = dcf.value(company(), QUOTE, risk_free=0.04, wacc=0.04, terminal_growth=0.03)
    # wacc row 0 = 3.0 %, growth col 2 = 3.0 %
    cell = val.cells[0][2]
    assert cell["value"] is None and cell["reason"] == "WACC must exceed terminal growth"


def test_negative_base_fcf_is_rejected():
    with pytest.raises(dcf.DCFError, match="positive base free cash flow"):
        dcf.value(company({**LATEST, "free_cash_flow": -1.0}), QUOTE, risk_free=0.04)


def test_out_of_range_override():
    with pytest.raises(dcf.DCFError, match="WACC must be between 3.0% and 20.0%"):
        dcf.value(company(), QUOTE, risk_free=0.04, wacc=0.40)


def test_overrides_centre_the_grid():
    val = dcf.value(company(), QUOTE, risk_free=0.04, wacc=0.09, terminal_growth=0.02)
    assert val.waccs[2] == pytest.approx(0.09) and val.growths[2] == pytest.approx(0.02)
    assert val.wacc_detail is None


def test_missing_price_keeps_values_drops_upside():
    val = dcf.value(company(), None, risk_free=0.04)
    assert val.value_per_share > 0 and val.upside is None
    assert all(c["upside"] is None for row in val.cells for c in row)
    assert val.partial and "current price unavailable" in val.notes


def test_missing_beta_and_unsupported_currency_are_partial():
    q = Quote(price=50.0, currency="USD", beta=None, name="X", reporting_currency="USD", sector=None)
    val = dcf.value(company(), q, risk_free=0.04, risk_free_note="no 10Y yield for CHF: US 10Y used")
    assert val.wacc_detail.beta == 1.0
    assert val.partial and "beta unavailable: 1.0 used" in val.notes
    assert "no 10Y yield for CHF: US 10Y used" in val.notes


def test_price_in_other_currency_gives_no_upside():
    q = Quote(price=50.0, currency="USD", beta=1.0, name="X", reporting_currency="EUR", sector=None)
    val = dcf.value(company(currency="EUR"), q, risk_free=0.03)
    assert val.upside is None and val.partial
