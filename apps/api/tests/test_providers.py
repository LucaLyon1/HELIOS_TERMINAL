import pandas as pd
import pytest

from app.providers import dbnomics, fred, sdmx
from app.providers.types import FetchResult, ProviderError, clean


def test_clean_drops_placeholders_sorts_and_strips_tz():
    raw = pd.Series(
        ["2.5", ".", "NA", "", 3.0, float("inf")],
        index=pd.to_datetime(
            ["2026-03-01", "2026-02-01", "2026-01-01", "2025-12-01", "2025-11-01", "2025-10-01"]
        ).tz_localize("Europe/London"),
    )
    s = clean(raw, "X")
    assert s.index.tz is None
    assert list(s.index.strftime("%Y-%m-%d")) == ["2025-11-01", "2026-03-01"]
    assert s.tolist() == [3.0, 2.5]


def test_clean_raises_when_nothing_usable():
    with pytest.raises(ProviderError):
        clean(pd.Series(["."], index=pd.to_datetime(["2026-01-01"])), "X")


def _ok(provider, sid):
    return FetchResult(provider, sid, pd.Series([1.0], index=pd.to_datetime(["2026-01-01"])))


def test_fred_without_key_prefers_dbnomics_mirror(monkeypatch):
    monkeypatch.delenv("FRED_API_KEY", raising=False)
    monkeypatch.setattr(dbnomics, "fetch", lambda sid: _ok("DBnomics", sid))
    monkeypatch.setattr(fred, "fetch_fredgraph", lambda sid: pytest.fail("should not reach fredgraph"))
    assert fred.fetch("DGS10").series_id == "FRED/DGS10"


def test_fred_falls_back_to_fredgraph_when_mirror_fails(monkeypatch):
    monkeypatch.delenv("FRED_API_KEY", raising=False)

    def down(sid):
        raise ProviderError("down")

    monkeypatch.setattr(dbnomics, "fetch", down)
    monkeypatch.setattr(fred, "fetch_fredgraph", lambda sid: _ok("FRED", sid))
    res = fred.fetch("DGS10")
    assert (res.provider, res.series_id) == ("FRED", "DGS10")


def test_fred_reports_every_failed_route(monkeypatch):
    monkeypatch.delenv("FRED_API_KEY", raising=False)

    def fail(name):
        def _f(sid):
            raise ProviderError(f"{name} failed")
        return _f

    monkeypatch.setattr(dbnomics, "fetch", fail("mirror"))
    monkeypatch.setattr(fred, "fetch_fredgraph", fail("fredgraph"))
    with pytest.raises(ProviderError, match="mirror failed.*fredgraph failed"):
        fred.fetch("DGS10")


def test_dbnomics_circuit_skips_calls_while_open(monkeypatch):
    monkeypatch.setattr(dbnomics, "_down_until", 0.0)
    dbnomics._trip()
    monkeypatch.setattr(
        dbnomics.dbnomics, "fetch_series", lambda *a, **k: pytest.fail("network call while open")
    )
    with pytest.raises(ProviderError, match="circuit open"):
        dbnomics.fetch("ECB/FM/D.U2.EUR.4F.KR.DFR.LEV")


def test_dbnomics_probe_failure_opens_circuit_before_fetching(monkeypatch):
    monkeypatch.setattr(dbnomics, "_down_until", 0.0)
    monkeypatch.setattr(dbnomics, "_probed_at", float("-inf"))

    def unreachable(*a, **k):
        raise dbnomics.httpx.ConnectTimeout("timed out")

    monkeypatch.setattr(dbnomics.httpx, "get", unreachable)
    monkeypatch.setattr(
        dbnomics.dbnomics, "fetch_series", lambda *a, **k: pytest.fail("fetched despite failed probe")
    )
    with pytest.raises(ProviderError, match="circuit open"):
        dbnomics.fetch("ECB/FM/D.U2.EUR.4F.KR.DFR.LEV")
    assert dbnomics.is_down()


def test_dbnomics_wrapped_connection_error_trips_circuit(monkeypatch):
    monkeypatch.setattr(dbnomics, "_down_until", 0.0)
    monkeypatch.setattr(dbnomics, "_probed_at", dbnomics.time.monotonic())  # skip probe

    def wrapped(*a, **k):
        try:
            raise dbnomics.requests.ConnectionError("reset")
        except Exception as inner:
            raise RuntimeError("Could not fetch data") from inner

    monkeypatch.setattr(dbnomics.dbnomics, "fetch_series", wrapped)
    with pytest.raises(ProviderError, match="ConnectionError"):
        dbnomics.fetch("ECB/X")
    assert dbnomics.is_down()


class _Res:
    def __init__(self, text, status=200):
        self.text, self.status_code = text, status

    def raise_for_status(self):
        if self.status_code >= 400:
            req = sdmx.httpx.Request("GET", "http://x")
            raise sdmx.httpx.HTTPStatusError("404", request=req, response=sdmx.httpx.Response(404))


def test_sdmx_ecb_parses_monthly_and_daily_periods(monkeypatch):
    seen = {}

    def get(url, params, timeout):
        seen["url"] = url
        return _Res("KEY,TIME_PERIOD,OBS_VALUE\nX,2026-10,2.1\nX,2026-11,NaN\nX,2026-09,1.9\n")

    monkeypatch.setattr(sdmx.httpx, "get", get)
    res = sdmx.fetch_ecb("HICP/M.U2.N.000000.4D0.ANR")
    assert seen["url"].endswith("/service/data/HICP/M.U2.N.000000.4D0.ANR")
    assert (res.provider, res.series_id) == ("ECB", "HICP/M.U2.N.000000.4D0.ANR")
    assert list(res.data.index.strftime("%Y-%m-%d")) == ["2026-09-01", "2026-10-01"]
    assert res.data.tolist() == [1.9, 2.1]


def test_sdmx_eurostat_parses_quarters_to_period_start(monkeypatch):
    csv = "DATAFLOW,geo,TIME_PERIOD,OBS_VALUE\nD,EA20,2026-Q2,0.6\nD,EA20,2026-Q3,0.4\n"
    monkeypatch.setattr(sdmx.httpx, "get", lambda url, params, timeout: _Res(csv))
    res = sdmx.fetch_eurostat("namq_10_gdp/Q.CLV_PCH_PRE.SCA.B1GQ.EA20")
    assert res.provider == "Eurostat"
    assert list(res.data.index.strftime("%Y-%m-%d")) == ["2026-04-01", "2026-07-01"]


def test_sdmx_http_error_and_bad_payload_raise_provider_error(monkeypatch):
    monkeypatch.setattr(sdmx.httpx, "get", lambda url, params, timeout: _Res("", 404))
    with pytest.raises(ProviderError, match="Eurostat"):
        sdmx.fetch_eurostat("x/y")
    monkeypatch.setattr(sdmx.httpx, "get", lambda url, params, timeout: _Res("<xml>fault</xml>\n"))
    with pytest.raises(ProviderError, match="unexpected CSV columns"):
        sdmx.fetch_ecb("x/y")


def test_sdmx_retries_once_on_503(monkeypatch):
    answers = [_Res("", 503), _Res("KEY,TIME_PERIOD,OBS_VALUE\nX,2026-11-30,3.3\n")]
    calls = []

    def get(url, params, timeout):
        calls.append(url)
        return answers.pop(0)

    monkeypatch.setattr(sdmx.httpx, "get", get)
    monkeypatch.setattr(sdmx.time, "sleep", lambda s: None)
    assert sdmx.fetch_ecb("YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y").data.iloc[-1] == 3.3
    assert len(calls) == 2


def test_sdmx_gives_up_after_second_503(monkeypatch):
    monkeypatch.setattr(sdmx.httpx, "get", lambda url, params, timeout: _Res("", 503))
    monkeypatch.setattr(sdmx.time, "sleep", lambda s: None)
    with pytest.raises(ProviderError, match="ECB"):
        sdmx.fetch_ecb("YC/x")
