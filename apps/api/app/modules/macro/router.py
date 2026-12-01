"""/api/macro endpoints. Artifact builders return summaries only (no arrays)."""

from typing import Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.core.artifacts import ArtifactSummary
from app.modules.macro import service
from app.modules.macro.calc import Transform
from app.modules.macro.pulse import PulseItem, pulse
from app.modules.macro.registry import SERIES

router = APIRouter(prefix="/api/macro", tags=["macro"])

CurveRegion = Literal["US", "EA"]
Region = Literal["US", "EA", "FR", "DE"]
SnapshotMetric = Literal["inflation_yoy", "unemployment", "policy_rate", "yield_10y", "gdp_qoq"]


class TimeseriesRequest(BaseModel):
    title: str
    series: list[service.SeriesRequest] = Field(min_length=1, max_length=6)
    lookback: service.Lookback = "10Y"


class SpreadRequest(BaseModel):
    a: str = Field(description="Series key of the minuend, e.g. us_10y")
    b: str = Field(description="Series key of the subtrahend, e.g. ea_aaa_10y")
    title: str | None = None
    lookback: service.Lookback = "10Y"


@router.get("/catalog", operation_id="macro_catalog")
def catalog() -> dict:
    """Available series keys, transforms and snapshot metrics."""
    return {
        "series": [
            {"key": s.key, "label": s.label, "region": s.region, "unit": s.unit,
             "frequency": s.sources[0].frequency, "direction": s.direction}
            for s in SERIES
        ],
        "transforms": list(Transform.__args__),
        "snapshot_metrics": list(SnapshotMetric.__args__),
        "curve_regions": list(CurveRegion.__args__),
    }


@router.get("/pulse", operation_id="macro_pulse", response_model=list[PulseItem])
def get_pulse() -> list[PulseItem]:
    """Headline metrics for the pulse bar (values, 1D/1M deltas, sparklines)."""
    return pulse()


@router.post("/timeseries", operation_id="macro_timeseries", response_model=ArtifactSummary)
def timeseries(req: TimeseriesRequest) -> ArtifactSummary:
    """Register a time-series artifact for up to 6 (series, transform) pairs."""
    return service.build_timeseries(req.series, req.title, req.lookback)


@router.post("/spread", operation_id="macro_spread", response_model=ArtifactSummary)
def spread(req: SpreadRequest) -> ArtifactSummary:
    """Register a spread (a − b, in bp) artifact between two rate/yield series."""
    return service.build_spread(req.a, req.b, req.title, req.lookback)


@router.get("/kpi/{key}", operation_id="macro_kpi", response_model=ArtifactSummary)
def kpi(key: str, transform: Transform = "level") -> ArtifactSummary:
    """Register a KPI artifact: latest value, delta, trend, sentiment, provenance."""
    return service.build_kpi(key, transform)


@router.get("/yield-curves", operation_id="macro_yield_curves", response_model=ArtifactSummary)
def yield_curves(regions: list[CurveRegion] = Query(default=["US", "EA"])) -> ArtifactSummary:
    """Register a yield-curve artifact: current vs 1Y-ago curves with 2s10s."""
    return service.build_yield_curves(regions)


@router.get("/snapshot", operation_id="macro_snapshot", response_model=ArtifactSummary)
def snapshot(
    regions: list[Region] = Query(default=["US", "EA", "FR", "DE"]),
    metrics: list[SnapshotMetric] = Query(default=list(SnapshotMetric.__args__)),
) -> ArtifactSummary:
    """Register a cross-country comparison table artifact."""
    return service.build_snapshot(regions, metrics)


@router.get("/regime/{region}", operation_id="macro_regime", response_model=ArtifactSummary)
def regime(region: CurveRegion) -> ArtifactSummary:
    """Register a macro regime artifact (growth / inflation / liquidity signals)."""
    return service.build_regime(region)
