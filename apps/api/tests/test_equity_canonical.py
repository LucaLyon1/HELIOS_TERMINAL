import pytest

from app.modules.equity import canonical as c


def test_every_item_maps_in_both_sources_or_is_derived():
    for item in c.ITEMS:
        for name, mapping in (("SEC", c.SEC_MAP), ("yfinance", c.YF_MAP)):
            assert item.key in mapping or item.key in c.DERIVED, f"{item.key} unmapped for {name}"
    assert set(c.SEC_MAP) | set(c.YF_MAP) <= set(c.BY_KEY)


def test_resolve_prefers_first_applicable_alternative_and_sums_optional_terms():
    fields = {"LongTermDebtNoncurrent": 90.0, "LongTermDebtCurrent": 10.0, "CommercialPaper": 5.0}
    value, used = c.resolve(c.SEC_MAP["total_debt"], fields)
    assert value == 105.0 and "LongTermDebtNoncurrent" in used
    assert c.resolve(c.SEC_MAP["total_debt"], {"LongTermDebt": 70.0})[0] == 70.0
    assert c.resolve(c.SEC_MAP["total_debt"], {"CommercialPaper": 5.0}) is None


def test_yfinance_debt_excludes_leases_and_capex_is_positive():
    rows = {"Total Debt": 56.8, "Capital Lease Obligations": 16.5}
    assert round(c.resolve(c.YF_MAP["total_debt"], rows)[0], 1) == 40.3
    assert c.resolve(c.YF_MAP["capex"], {"Capital Expenditure": -64.6})[0] == 64.6


def test_normalize_derives_fcf_and_eps():
    vals, notes = c.normalize({"operating_cash_flow": 100.0, "capex": 30.0, "net_income": 50.0, "diluted_shares": 10.0})
    assert vals["free_cash_flow"] == 70.0 and vals["diluted_eps"] == 5.0
    assert notes == ["diluted EPS computed as net income / diluted shares"]
    reported, _ = c.normalize({"free_cash_flow": 1.0, "operating_cash_flow": 100.0, "capex": 30.0})
    assert reported["free_cash_flow"] == 1.0


def test_sec_debt_and_da_fallbacks_for_lease_inclusive_and_split_tags():
    ko = {"LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities": 40.0,
          "CommercialPaper": 3.0, "OtherShortTermBorrowings": 1.0}
    assert c.resolve(c.SEC_MAP["total_debt"], ko)[0] == 44.0
    xom = {"LongTermDebtAndCapitalLeaseObligations": 37.0, "DebtCurrent": 5.0}
    assert c.resolve(c.SEC_MAP["total_debt"], xom)[0] == 42.0
    msft = {"Depreciation": 34.3, "AmortizationOfIntangibleAssets": 4.7}
    assert c.resolve(c.SEC_MAP["d_and_a"], msft)[0] == 39.0


def test_operating_income_approximated_from_pretax_and_interest():
    vals, notes = c.normalize({"pretax_income": 41.0, "interest_expense": 0.6})
    assert vals["operating_income"] == pytest.approx(41.6)
    assert c.OPERATING_INCOME_NOTE in notes
    reported, notes = c.normalize({"operating_income": 10.0, "pretax_income": 41.0})
    assert reported["operating_income"] == 10.0 and notes == []


def test_new_fallbacks_and_their_notes():
    assert c.resolve(c.SEC_MAP["revenue"], {"Revenues": 680.0, "RevenueFromContractWithCustomerExcludingAssessedTax": 674.0})[0] == 680.0
    hit = c.resolve(c.SEC_MAP["cash"], {"CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents": 9.0})
    notes: list[str] = []
    c.approximation_notes(hit[1], notes)
    assert hit[0] == 9.0 and notes == ["cash includes restricted cash"]
    ko = c.resolve(c.SEC_MAP["total_debt"], {"LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities": 40.0, "CommercialPaper": 3.0})
    notes = []
    c.approximation_notes(ko[1], notes)
    assert ko[0] == 43.0 and notes == ["total debt includes lease obligations (no separate debt figure reported)"]
    assert c.resolve(c.YF_MAP["total_debt"], {"Total Debt": 57.85})[1] == "Total Debt"
    assert c.resolve(c.SEC_MAP["net_income"], {"ProfitLoss": 10.0})[1] == "ProfitLoss"
