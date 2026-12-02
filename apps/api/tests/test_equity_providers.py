import pandas as pd
import pytest

from app.providers import yahoo_fundamentals as yfp

COLS = pd.to_datetime(["2021-12-31", "2022-12-31", "2023-12-31", "2024-12-31", "2025-12-31"])


def _frame(rows: dict[str, list]) -> pd.DataFrame:
    # yfinance layout: rows = line items, columns = period ends (newest first).
    return pd.DataFrame(rows, index=COLS).T[COLS[::-1]]


class FakeTicker:
    def __init__(self, inc, bs, cf, info):
        self.income_stmt, self.balance_sheet, self.cashflow, self.info = inc, bs, cf, info
        self.fast_info = {"lastPrice": 600.0}


def _mc_like(missing_debt_oldest=False):
    nan = float("nan")
    inc = _frame({
        "Total Revenue": [nan, 79e9, 86e9, 84e9, 80e9],  # oldest column padded empty
        "Operating Income": [nan, 21e9, 23e9, 19e9, 18e9],
        "Interest Expense": [nan, 0.3e9, 0.9e9, 1.2e9, 1.1e9],
        "Pretax Income": [nan, 20e9, 21e9, 18e9, 17e9],
        "Tax Provision": [nan, 5e9, 5.6e9, 5.2e9, 5e9],
        "Net Income Common Stockholders": [nan, 14e9, 15e9, 12.5e9, 11e9],
        "Diluted Average Shares": [nan, 0.5e9, 0.5e9, 0.5e9, 0.49e9],
    })
    bs = _frame({
        "Cash And Cash Equivalents": [nan, 7e9, 9e9, 9.6e9, 10e9],
        "Long Term Debt": [nan, nan if missing_debt_oldest else 10e9, 11e9, 12e9, 12.4e9],
        "Current Debt": [nan, 8e9, 8e9, 8e9, 7.9e9],
        "Total Debt": [nan, 30e9, 33e9, 35e9, 36.7e9],
        "Capital Lease Obligations": [nan, 14e9, 15e9, 16e9, 16.4e9],
        "Stockholders Equity": [nan, 56e9, 61e9, 67e9, 70e9],
        "Total Assets": [nan, 134e9, 143e9, 149e9, 150e9],
        "Other Short Term Investments": [nan, 3e9, 3e9, 3e9, 3e9],
    })
    cf = _frame({
        "Operating Cash Flow": [nan, 18.9e9, 22e9, 18.9e9, 19e9],
        "Capital Expenditure": [nan, -4.9e9, -7.5e9, -5.6e9, -5e9],
        "Free Cash Flow": [nan, 14e9, 14.5e9, 13.3e9, 14e9],
        "Depreciation And Amortization": [nan, 6e9, 6.5e9, 7e9, 7.2e9],
    })
    info = {"longName": "LVMH", "financialCurrency": "EUR", "currency": "EUR", "beta": 0.9, "sector": "Consumer Cyclical"}
    return FakeTicker(inc, bs, cf, info)


def test_yahoo_statements_map_to_canonical(monkeypatch):
    monkeypatch.setattr(yfp.yf, "Ticker", lambda t: _mc_like())
    data = yfp.fetch_statements("MC.PA")
    assert (data.source, data.currency, data.name) == ("yfinance", "EUR", "LVMH")
    assert [p.fiscal_year for p in data.periods] == [2022, 2023, 2024, 2025]  # empty 2021 dropped
    last = data.periods[-1].values
    assert last["capex"] == 5e9  # positive outflow
    assert last["total_debt"] == 12.4e9 + 7.9e9  # borrowings, leases excluded
    assert last["free_cash_flow"] == 14e9  # reported value kept
    assert last["diluted_eps"] == pytest.approx(11e9 / 0.49e9)
    assert "diluted EPS computed as net income / diluted shares" in data.notes
    assert not data.financial_sector


def test_yahoo_missing_row_is_absent_not_zero(monkeypatch):
    monkeypatch.setattr(yfp.yf, "Ticker", lambda t: _mc_like(missing_debt_oldest=True))
    oldest = yfp.fetch_statements("MC.PA").periods[0].values
    # Long Term Debt missing → falls back to Total Debt − leases for that year.
    assert oldest["total_debt"] == 30e9 - 14e9


def test_yahoo_shares_fall_back_to_ordinary_shares(monkeypatch):
    fake = _mc_like()
    fake.income_stmt = fake.income_stmt.drop(index="Diluted Average Shares")
    fake.balance_sheet.loc["Ordinary Shares Number"] = [0.48e9, 0.5e9, 0.5e9, 0.5e9, float("nan")]
    monkeypatch.setattr(yfp.yf, "Ticker", lambda t: fake)
    data = yfp.fetch_statements("MC.PA")
    assert data.periods[-1].values["diluted_shares"] == 0.48e9
    assert "diluted shares approximated by period-end ordinary shares" in data.notes


def test_yahoo_unknown_ticker_raises_no_statements(monkeypatch):
    empty = FakeTicker(pd.DataFrame(), pd.DataFrame(), pd.DataFrame(), {})
    monkeypatch.setattr(yfp.yf, "Ticker", lambda t: empty)
    with pytest.raises(yfp.NoStatements):
        yfp.fetch_statements("NOPE")


def test_yahoo_quote(monkeypatch):
    monkeypatch.setattr(yfp.yf, "Ticker", lambda t: _mc_like())
    q = yfp.fetch_quote("MC.PA")
    assert (q.price, q.currency, q.beta, q.reporting_currency) == (600.0, "EUR", 0.9, "EUR")


# --- SEC company facts -------------------------------------------------------
from dataclasses import dataclass as _dc  # noqa: E402
from datetime import date  # noqa: E402

from app.providers import sec_edgar  # noqa: E402
from app.providers.types import ProviderError  # noqa: E402


@_dc
class F:
    concept: str
    numeric_value: float
    period_end: date
    period_start: date | None
    fiscal_year: int
    filing_date: date
    form_type: str = "10-K"
    fiscal_period: str = "FY"
    unit: str = "USD"
    taxonomy: str = "us-gaap"

    @property
    def period_type(self):
        return "instant" if self.period_start is None else "duration"


FY24, FY25, FY26 = date(2024, 6, 30), date(2025, 6, 30), date(2026, 6, 30)
K25, K26 = date(2025, 7, 30), date(2026, 7, 29)


def _year(end):
    return date(end.year - 1, 7, 1)


def _facts():
    return [
        # FY2025 10-K: current year + FY2024 comparative.
        F("RevenueFromContractWithCustomerExcludingAssessedTax", 245e9, FY25, _year(FY25), 2025, K25),
        F("Revenues", 211e9, FY24, _year(FY24), 2025, K25),  # older year only under the fallback tag
        F("NetCashProvidedByUsedInOperatingActivities", 118e9, FY24, _year(FY24), 2025, K25),
        F("PaymentsToAcquirePropertyPlantAndEquipment", 44e9, FY24, _year(FY24), 2025, K25),
        F("Assets", 512e9, FY24, None, 2025, K25),
        # FY2026 10-K: current year + FY2025 comparative restated.
        F("RevenueFromContractWithCustomerExcludingAssessedTax", 281e9, FY26, _year(FY26), 2026, K26),
        F("RevenueFromContractWithCustomerExcludingAssessedTax", 246e9, FY25, _year(FY25), 2026, K26),
        F("NetCashProvidedByUsedInOperatingActivities", 136e9, FY26, _year(FY26), 2026, K26),
        F("PaymentsToAcquirePropertyPlantAndEquipment", 64e9, FY26, _year(FY26), 2026, K26),
        F("EarningsPerShareDiluted", 13.6, FY26, _year(FY26), 2026, K26, unit="USD per share"),
        F("Assets", 619e9, FY26, None, 2026, K26),
        # Noise that must be ignored: 10-Q, a quarter-long duration, dei taxonomy.
        F("RevenueFromContractWithCustomerExcludingAssessedTax", 70e9, FY26, date(2026, 4, 1), 2026, K26),
        F("RevenueFromContractWithCustomerExcludingAssessedTax", 1.0, date(2026, 3, 31),
          date(2025, 7, 1), 2026, date(2026, 4, 29), form_type="10-Q", fiscal_period="Q3"),
        F("Revenues", 9.0, FY26, _year(FY26), 2026, K26, taxonomy="dei"),
    ]


def test_sec_build_periods_restatement_fallback_and_noise():
    periods, currency, notes = sec_edgar.build_periods(_facts())
    assert currency == "USD" and notes == []
    assert [(p.fiscal_year, p.end) for p in periods] == [(2024, FY24), (2025, FY25), (2026, FY26)]
    by_year = {p.fiscal_year: p.values for p in periods}
    assert by_year[2025]["revenue"] == 246e9  # restated value from the later 10-K wins
    assert by_year[2024]["revenue"] == 211e9  # fallback concept
    assert by_year[2026]["revenue"] == 281e9  # quarter-long duration ignored
    assert by_year[2024]["free_cash_flow"] == 118e9 - 44e9
    assert by_year[2026]["total_assets"] == 619e9
    assert by_year[2026]["diluted_eps"] == 13.6


def test_sec_basic_shares_fallback_is_noted():
    facts = [F("NetIncomeLoss", 33.5e9, FY26, _year(FY26), 2026, K26),
             F("WeightedAverageNumberOfSharesOutstandingBasic", 4.3e9, FY26, _year(FY26), 2026, K26, unit="shares")]
    periods, _, notes = sec_edgar.build_periods(facts)
    assert periods[0].values["diluted_shares"] == 4.3e9
    assert "diluted shares approximated by basic weighted shares" in notes


def test_sec_fiscal_year_label_follows_the_filers_own_label():
    # A 52/53-week retailer: year ending Jan 2026 first reported as FY2025.
    end = date(2026, 1, 31)
    facts = [F("NetIncomeLoss", 1.0, end, date(2025, 2, 1), 2025, date(2026, 3, 15)),
             F("NetIncomeLoss", 1.0, end, date(2025, 2, 1), 2026, date(2027, 3, 15))]
    periods, _, _ = sec_edgar.build_periods(facts)
    assert periods[0].fiscal_year == 2025


def test_sec_requires_identity(monkeypatch):
    monkeypatch.delenv("EDGAR_IDENTITY", raising=False)
    with pytest.raises(ProviderError, match="SEC identity not configured"):
        sec_edgar.fetch_statements("MSFT")


def test_sec_unknown_ticker_is_not_a_filer(monkeypatch):
    import edgar
    from edgar.exceptions import CompanyNotFoundError

    monkeypatch.setenv("EDGAR_IDENTITY", "Test test@example.com")

    def unknown(t):
        raise CompanyNotFoundError(t)

    monkeypatch.setattr(edgar, "Company", unknown)
    with pytest.raises(sec_edgar.NotSecFiler):
        sec_edgar.fetch_statements("NOPE")
