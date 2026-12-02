import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_pulse_items_are_formatted_and_sourced(fake_providers):
    res = client.get("/api/macro/pulse")
    assert res.status_code == 200
    items = {i["key"]: i for i in res.json()}
    assert list(items) == ["us_10y", "ea_aaa_10y", "eurusd", "spx", "sx5e", "cac40"]
    spx = items["spx"]
    assert spx["value_formatted"].replace(",", "").replace(".", "").isdigit()
    assert spx["delta_1d"]["formatted"].endswith("%")
    assert (spx["delta_1m"]["trend"], spx["delta_1m"]["sentiment"]) == ("up", "positive")
    assert items["us_10y"]["delta_1m"]["formatted"].endswith("bp")
    assert items["us_10y"]["delta_1m"]["sentiment"] == "neutral"  # rates: neutral direction
    assert items["eurusd"]["provenance_text"].startswith("yfinance · EURUSD=X · as of ")
    assert len(spx["sparkline"]) == 30


def test_pulse_reports_unavailable_item_without_failing(fake_providers):
    fake_providers["down"] |= {"dbnomics", "ecb"}  # every Euro AAA curve source
    items = {i["key"]: i for i in client.get("/api/macro/pulse").json()}
    assert items["ea_aaa_10y"]["error"]
    assert items["ea_aaa_10y"]["value_formatted"] is None
    assert items["spx"]["error"] is None


def test_dbnomics_outage_falls_back_to_official_apis(fake_providers):
    fake_providers["down"].add("dbnomics")
    curve = client.get("/api/macro/kpi/ea_aaa_10y").json()["summary_stats"]
    assert curve["provenanceText"].startswith("ECB · YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y · as of ")
    hicp = client.get("/api/macro/kpi/fr_hicp_yoy").json()["summary_stats"]
    assert hicp["provenanceText"].startswith("Eurostat · prc_hicp_minr/M.RCH_A.TOTAL.FR · as of ")


def test_cache_serves_second_request_without_refetch(fake_providers):
    client.get("/api/macro/kpi/spx")
    n = len(fake_providers["calls"])
    client.get("/api/macro/kpi/spx")
    assert len(fake_providers["calls"]) == n


def test_kpi_inflation_yoy_uses_python_math_and_direction(fake_providers):
    body = client.get("/api/macro/kpi/us_cpi", params={"transform": "yoy"}).json()
    stats = body["summary_stats"]
    assert stats["valueFormatted"] == "2.43%"  # (1.002^12 − 1) × 100
    assert stats["trend"] == "flat" and stats["sentiment"] == "neutral"
    assert stats["provenanceText"].startswith("FRED · CPIAUCSL · as of ")
    assert body["kind"] == "kpi" and body["artifact_id"].startswith("kpi_")


def test_timeseries_artifact_summary_then_arrays(fake_providers):
    res = client.post(
        "/api/macro/timeseries",
        json={"title": "US vs EA inflation", "lookback": "5Y",
              "series": [{"key": "us_cpi", "transform": "yoy"}, {"key": "ea_hicp_yoy"}]},
    )
    assert res.status_code == 200
    summary = res.json()
    assert "data" not in summary  # summaries never carry arrays
    assert summary["summary_stats"]["us_cpi:yoy"]["last"] == "2.43%"
    full = client.get(f"/api/artifacts/{summary['artifact_id']}").json()
    keys = [s["key"] for s in full["data"]["series"]]
    assert keys == ["us_cpi:yoy", "ea_hicp_yoy:level"]
    assert 55 <= len(full["data"]["series"][0]["points"]) <= 61  # ~5Y of monthly points


def test_yield_curve_title_names_only_drawn_regions(fake_providers):
    fake_providers["down"] |= {"dbnomics", "ecb"}  # every Euro AAA curve source
    body = client.get("/api/macro/yield-curves", params=[("regions", "US"), ("regions", "EA")]).json()
    assert body["title"] == "US Treasury yield curves: today vs 1Y ago"
    assert body["summary_stats"]["unavailable"][0]["region"] == "EA"


def test_timeseries_partial_outage_is_reported(fake_providers):
    fake_providers["down"] |= {"dbnomics", "ecb"}  # every Euro AAA curve source
    res = client.post("/api/macro/timeseries", json={
        "title": "t", "series": [{"key": "us_10y"}, {"key": "ea_aaa_10y"}]})
    assert res.status_code == 200
    assert res.json()["summary_stats"]["unavailable"][0]["key"] == "ea_aaa_10y"


def test_spread_in_bp_and_yield_curves(fake_providers):
    spread = client.post("/api/macro/spread", json={"a": "us_10y", "b": "ea_aaa_10y"}).json()
    stats = next(iter(spread["summary_stats"].values()))
    assert stats["unit"] == "bp" and stats["last"].endswith("bp")

    curves = client.get("/api/macro/yield-curves", params=[("regions", "US"), ("regions", "EA")]).json()
    assert curves["kind"] == "yield_curve"
    assert set(curves["summary_stats"]) == {"US", "EA"}
    assert curves["summary_stats"]["US"]["2s10s"].endswith("bp")
    assert curves["summary_stats"]["US"]["date_label"] == "27 Nov 2026"
    full = client.get(f"/api/artifacts/{curves['artifact_id']}").json()
    assert [c["which"] for c in full["data"]["curves"]] == ["current", "1Y ago", "current", "1Y ago"]


def test_snapshot_and_regime(fake_providers):
    snap = client.get("/api/macro/snapshot").json()
    rows = snap["summary_stats"]["rows"]
    assert [r["region"] for r in rows] == ["United States", "Euro area", "France", "Germany"]
    assert rows[3]["yield_10y"] == "—"  # no Bund in the registry
    assert snap["summary_stats"]["columns"][0] == {"key": "region", "label": "Region", "align": "left"}

    regime = client.get("/api/macro/regime/US").json()["summary_stats"]
    assert regime["regime"] in {"Goldilocks", "Reflation", "Stagflation", "Deflation"}
    assert regime["liquiditySignal"] == "neutral"


@pytest.mark.parametrize(
    ("method", "url", "kwargs", "status"),
    [
        ("get", "/api/macro/kpi/nope", {}, 404),
        ("get", "/api/macro/kpi/us_10y", {"params": {"transform": "yoy"}}, 422),
        ("get", "/api/artifacts/kpi_doesnotexist", {}, 404),
    ],
)
def test_error_mapping(fake_providers, method, url, kwargs, status):
    assert getattr(client, method)(url, **kwargs).status_code == status


def test_unavailable_without_cache_is_503_and_stale_cache_is_served(fake_providers, monkeypatch):
    fake_providers["down"].add("DGS10")
    assert client.get("/api/macro/kpi/us_10y").status_code == 503

    fake_providers["down"].clear()
    client.get("/api/macro/kpi/us_10y")  # warm the cache
    fake_providers["down"].add("DGS10")
    from app.core import cache
    monkeypatch.setattr(cache, "DEFAULT_TTL", cache.timedelta(0))  # force a refresh attempt
    body = client.get("/api/macro/kpi/us_10y").json()
    assert body["provenance"][0]["stale"] is True


def test_mcp_excludes_array_endpoints():
    from fastapi_mcp import FastApiMCP
    mcp = FastApiMCP(app, exclude_operations=["get_artifact", "macro_pulse"])
    names = {t.name for t in mcp.tools}
    assert {"macro_timeseries", "macro_kpi", "macro_yield_curves", "health"} <= names
    assert not names & {"get_artifact", "macro_pulse"}
