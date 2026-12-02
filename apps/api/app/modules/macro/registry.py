"""Phase 1 starter macro series registry (docs/MACRO_SERIES_EJS.txt).

Each indicator lists its sources in preference order. `scripts/verify_series.py`
fetches them, and its output (`scripts/verified_series.json`) is used to lock
the order below to what actually answers.
"""

from dataclasses import dataclass
from typing import Literal

Provider = Literal["dbnomics", "ecb", "eurostat", "fred", "yfinance"]
Frequency = Literal["D", "M", "Q"]
Region = Literal["US", "EA", "FR", "DE"]
# How a rise reads, used for deterministic sentiment: up_good (equities, GDP),
# up_bad (inflation, unemployment, credit spreads), neutral (rates, FX, commodities).
Direction = Literal["up_good", "up_bad", "neutral"]


@dataclass(frozen=True)
class Source:
    provider: Provider
    series_id: str
    frequency: Frequency


@dataclass(frozen=True)
class SeriesSpec:
    key: str
    label: str
    region: Region
    unit: str
    sources: tuple[Source, ...]
    direction: Direction = "neutral"


def _db(series_id: str, freq: Frequency) -> Source:
    return Source("dbnomics", series_id, freq)


def _ecb(series_id: str, freq: Frequency) -> Source:
    return Source("ecb", series_id, freq)


def _es(series_id: str, freq: Frequency) -> Source:
    return Source("eurostat", series_id, freq)


def _db_ecb(series_id: str, freq: Frequency) -> tuple[Source, Source]:
    """DBnomics mirror first, then the ECB Data Portal (same `<flow>/<key>`)."""
    return _db(f"ECB/{series_id}", freq), _ecb(series_id, freq)


def _db_es(series_id: str, freq: Frequency) -> tuple[Source, Source]:
    """DBnomics mirror first, then the Eurostat API (same `<dataset>/<key>`)."""
    return _db(f"Eurostat/{series_id}", freq), _es(series_id, freq)


def _fred(series_id: str, freq: Frequency) -> Source:
    return Source("fred", series_id, freq)


def _yf(ticker: str) -> Source:
    return Source("yfinance", ticker, "D")


_EA_CURVE = "YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_{}"
_UNE = "Eurostat/{}/M.SA.TOTAL.PC_ACT.T.{}"
# HICP moved to ECOICOP ver.2 in 2026: Eurostat `prc_hicp_minr` and ECB flow `HICP`
# replace `prc_hicp_manr` / `ICP`, which stop at 2025-12.
_HICP = "prc_hicp_minr/M.RCH_A.{}.{}"

SERIES: tuple[SeriesSpec, ...] = (
    # 1. Policy rates & sovereign yield curves
    SeriesSpec("ecb_dfr", "ECB Deposit Facility Rate", "EA", "%",
               (*_db_ecb("FM/D.U2.EUR.4F.KR.DFR.LEV", "D"), _fred("ECBDFR", "D"))),
    SeriesSpec("us_fedfunds", "Fed Funds Effective Rate", "US", "%", (_fred("FEDFUNDS", "M"),)),
    *(
        SeriesSpec(f"us_{tenor.lower()}", f"US {tenor} Treasury Yield", "US", "%",
                   (_fred(fred_id, "D"),))
        for tenor, fred_id in (
            ("3M", "DGS3MO"), ("1Y", "DGS1"), ("2Y", "DGS2"), ("5Y", "DGS5"),
            ("10Y", "DGS10"), ("20Y", "DGS20"), ("30Y", "DGS30"),
        )
    ),
    SeriesSpec("us_10y2y", "US 10Y–2Y Spread", "US", "%", (_fred("T10Y2Y", "D"),)),
    SeriesSpec("us_hy_oas", "US High Yield OAS", "US", "%", (_fred("BAMLH0A0HYM2", "D"),), "up_bad"),
    *(
        SeriesSpec(f"ea_aaa_{tenor.lower()}", f"Euro AAA {tenor} Spot Yield", "EA", "%",
                   _db_ecb(_EA_CURVE.format(tenor), "D"))
        for tenor in ("3M", "1Y", "2Y", "5Y", "10Y", "20Y", "30Y")
    ),
    SeriesSpec("fr_oat_10y", "France OAT 10Y Yield", "FR", "%",
               (_db("BDF/FM/FM.D.FR.EUR.FR2.BB.FRMOYTEC10.HSTA", "D"),
                *_db_ecb("IRS/M.FR.L.L40.CI.0000.EUR.N.Z", "M"))),
    # 2. Inflation
    SeriesSpec("us_cpi", "US CPI All Items", "US", "index", (_fred("CPIAUCSL", "M"),), "up_bad"),
    SeriesSpec("us_core_cpi", "US Core CPI", "US", "index", (_fred("CPILFESL", "M"),), "up_bad"),
    SeriesSpec("us_core_pce", "US Core PCE", "US", "index", (_fred("PCEPILFE", "M"),), "up_bad"),
    SeriesSpec("ea_hicp_yoy", "Eurozone HICP YoY", "EA", "% YoY",
               (*_db_ecb("HICP/M.U2.N.000000.4D0.ANR", "M"), *_db_es(_HICP.format("TOTAL", "EA"), "M")),
               "up_bad"),
    SeriesSpec("de_core_hicp_yoy", "Germany Core HICP YoY", "DE", "% YoY",
               (*_db_ecb("HICP/M.DE.N.XEF000.4D0.ANR", "M"),
                *_db_es(_HICP.format("TOT_X_NRG_FOOD", "DE"), "M")), "up_bad"),
    *(
        SeriesSpec(f"{geo.lower()}_hicp_yoy", f"{name} HICP YoY", geo, "% YoY",
                   (*_db_es(_HICP.format("TOTAL", geo), "M"),
                    *_db_ecb(f"HICP/M.{geo}.N.000000.4D0.ANR", "M")), "up_bad")
        for geo, name in (("FR", "France"), ("DE", "Germany"))
    ),
    # 3. Growth & labour market
    SeriesSpec("us_real_gdp", "US Real GDP", "US", "bn chained 2017 USD", (_fred("GDPC1", "Q"),), "up_good"),
    SeriesSpec("us_unrate", "US Unemployment Rate", "US", "%", (_fred("UNRATE", "M"),), "up_bad"),
    SeriesSpec("ea_gdp_qoq", "Eurozone Real GDP QoQ", "EA", "% QoQ",
               tuple(src for geo in ("EA20", "EA21")
                     for src in _db_es(f"namq_10_gdp/Q.CLV_PCH_PRE.SCA.B1GQ.{geo}", "Q")),
               "up_good"),
    *(
        SeriesSpec(f"{geo.lower()}_unrate", f"{name} Unemployment (ILO)", geo, "%",
                   (*(_db(_UNE.format(ds, g), "M") for g in geos for ds in ("UNE_RT_M", "une_rt_m")),
                    *(_es(f"une_rt_m/M.SA.TOTAL.PC_ACT.T.{g}", "M") for g in geos)), "up_bad")
        for geo, name, geos in (
            ("FR", "France", ("FR",)),
            ("DE", "Germany", ("DE",)),
            ("EA", "Eurozone", ("EA20", "EA21")),
        )
    ),
    # 4. Pulse bar & market benchmarks
    SeriesSpec("spx", "S&P 500", "US", "index", (_yf("^GSPC"),), "up_good"),
    SeriesSpec("sx5e", "EURO STOXX 50", "EA", "index", (_yf("^STOXX50E"),), "up_good"),
    SeriesSpec("cac40", "CAC 40", "FR", "index", (_yf("^FCHI"),), "up_good"),
    SeriesSpec("eurusd", "EUR/USD", "EA", "USD per EUR", (_yf("EURUSD=X"),)),
    SeriesSpec("gold", "Gold Futures", "US", "USD/oz", (_yf("GC=F"),)),
    SeriesSpec("brent", "Brent Crude", "EA", "USD/bbl", (_yf("BZ=F"),)),
)

BY_KEY: dict[str, SeriesSpec] = {s.key: s for s in SERIES}
