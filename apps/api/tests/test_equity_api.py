from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import MCP_EXCLUDED, app
from app.modules.equity.canonical import CompanyData, FiscalPeriod
from app.providers import sec_edgar, yahoo_fundamentals
from app.providers.yahoo_fundamentals import Quote

client = TestClient(app)


def _values(scale: float) -> dict:
    return {
        "revenue": 200e9 * scale, "operating_income": 90e9 * scale, "interest_expense": 2e9,
        "pretax_income": 88e9 * scale, "income_tax": 16e9 * scale, "net_income": 72e9 * scale,
        "diluted_shares": 7.5e9, "diluted_eps": 72e9 * scale / 7.5e9, "d_and_a": 15e9,
        "cash": 30e9, "short_term_investments": 50e9, "total_assets": 500e9, "total_debt": 45e9,
        "total_equity": 250e9, "operating_cash_flow": 110e9 * scale, "capex": 40e9 * scale,
        "free_cash_flow": 70e9 * scale,
    }


def company(ticker: str, source="SEC EDGAR", currency="USD", years=6) -> CompanyData:
    periods = [FiscalPeriod(fiscal_year=2021 + i, end=date(2021 + i, 6, 30), values=_values(1.1 ** i))
               for i in range(6 - years, 6)]
    return CompanyData(ticker=ticker, name=f"{ticker} Corp", source=source, currency=currency,
                       periods=periods, filing=f"{ticker} 10-K FY2026" if source == "SEC EDGAR"
                       else f"{ticker} annual statements")


@pytest.fixture
def equity(fake_providers, monkeypatch):
    monkeypatch.setenv("EDGAR_IDENTITY", "Test test@example.com")

    def sec(t):
        if "." in t or t == "NOPE":
            raise sec_edgar.NotSecFiler(t)
        return company(t)

    def yf(t):
        if t == "NOPE":
            raise yahoo_fundamentals.NoStatements(t)
        return company(t, source="yfinance", currency="EUR", years=4)

    monkeypatch.setattr(sec_edgar, "fetch_statements", sec)
    monkeypatch.setattr(yahoo_fundamentals, "fetch_statements", yf)
    monkeypatch.setattr(yahoo_fundamentals, "fetch_quote",
                        lambda t: Quote(400.0, "EUR" if "." in t else "USD", 1.1, t, None, None))
    return fake_providers


def _no_raw_number_lists(obj) -> bool:
    if isinstance(obj, dict):
        return all(_no_raw_number_lists(v) for v in obj.values())
    if isinstance(obj, list):
        return all(isinstance(x, str) for x in obj)
    return True


def test_statement_summary_and_full_table(equity):
    body = client.get("/api/equity/MSFT/statement/cashflow").json()
    s = body["summary_stats"]
    assert body["kind"] == "statement" and s["source"] == "SEC EDGAR" and s["currency"] == "USD"
    assert s["fiscal_years"] == [f"FY{y}" for y in range(2021, 2027)]
    assert s["headline"]["Free cash flow"]["FY2021"] == "$70.0B"
    assert body["provenance"][0]["text"] == "SEC EDGAR · MSFT 10-K FY2026 · as of 2026-06-30"
    assert not s["partial"] and "data" not in body and _no_raw_number_lists(s)
    full = client.get(f"/api/artifacts/{body['artifact_id']}").json()["data"]
    fcf = next(r for r in full["rows"] if r["key"] == "free_cash_flow")
    assert fcf["subtotal"] and fcf["level"] == 0 and len(fcf["values"]) == 6
    assert fcf["yoy_display"] == "+10.00%"


def test_health_summary(equity):
    body = client.get("/api/equity/AAPL/health").json()
    m = body["summary_stats"]["metrics"]
    assert set(m) >= {"roic", "fcf_margin", "net_debt_ebitda", "interest_coverage",
                      "revenue_cagr_3y", "revenue_cagr_5y", "free_cash_flow_cagr_5y", "diluted_eps_cagr_3y"}
    assert m["fcf_margin"]["value"] == "35.00%" and m["fcf_margin"]["band"] == 5
    assert m["net_debt_ebitda"]["value"] == "net cash"
    assert m["revenue_cagr_5y"]["value"] == "10.00%"
    assert _no_raw_number_lists(body["summary_stats"])


def test_eu_company_health_is_partial_without_5y(equity):
    s = client.get("/api/equity/SAP.DE/health").json()["summary_stats"]
    assert s["partial"] and s["metrics"]["revenue_cagr_5y"]["status"] == "unavailable"
    assert s["metrics"]["revenue_cagr_3y"]["status"] == "ok"


def test_dcf_summary_grid_and_risk_free_provenance(equity):
    body = client.get("/api/equity/MSFT/dcf").json()
    s = body["summary_stats"]
    assert {"wacc", "terminal_growth", "stage1_growth", "value_per_share", "upside", "grid_range"} <= set(s)
    assert s["terminal_growth"] == "2.50%" and s["wacc_inputs"]["equity_risk_premium"] == "5.00%"
    assert any("DGS10" in p["text"] for p in body["provenance"])
    full = client.get(f"/api/artifacts/{body['artifact_id']}").json()["data"]
    assert len(full["cells"]) == 5 and all(len(r) == 5 for r in full["cells"])
    assert full["cells"][2][2]["display"] == s["value_per_share"]


def test_dcf_eur_uses_euro_aaa(equity):
    body = client.get("/api/equity/SAP.DE/dcf").json()
    assert any("SR_10Y" in p["text"] for p in body["provenance"])


def test_recompute_and_bounds(equity):
    res = client.post("/api/equity/MSFT/dcf/recompute", json={"wacc": 9.0, "terminal_growth": 2.0})
    assert res.status_code == 200
    grid = res.json()
    assert grid["wacc_labels"][2] == "9.00%" and grid["growth_labels"][2] == "2.00%"
    bad = client.post("/api/equity/MSFT/dcf/recompute", json={"wacc": 40})
    assert bad.status_code == 422 and "3.0% and 20.0%" in bad.json()["detail"]


def test_unknown_ticker_404(equity):
    res = client.get("/api/equity/NOPE/health")
    assert res.status_code == 404 and "NOPE" in res.json()["detail"]


def test_profile(equity):
    p = client.get("/api/equity/MC.PA/profile").json()
    assert p["source"] == "yfinance" and p["currency"] == "EUR" and len(p["fiscal_years"]) == 4


def test_mcp_tools_exclude_recompute():
    from fastapi_mcp import FastApiMCP

    names = {t.name for t in FastApiMCP(app, exclude_operations=MCP_EXCLUDED).tools}
    assert {"equity_profile", "equity_statement", "equity_health", "equity_dcf"} <= names
    assert "equity_dcf_recompute" not in names
