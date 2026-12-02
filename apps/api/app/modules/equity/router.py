"""/api/equity endpoints (design §9). Rates in requests are percent (9.0 = 9 %)."""

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.core.artifacts import ArtifactSummary
from app.modules.equity import service, store
from app.modules.equity.canonical import StatementKind

router = APIRouter(prefix="/api/equity", tags=["equity"])

_WACC = "WACC override in percent (3–20)"
_TG = "Terminal growth override in percent (−1–5)"
_G = "Stage-1 (5-year) FCF growth override in percent (−20–30)"


class RecomputeRequest(BaseModel):
    wacc: float | None = Field(default=None, description=_WACC)
    terminal_growth: float | None = Field(default=None, description=_TG)
    growth: float | None = Field(default=None, description=_G)


@router.get("/{ticker}/profile", operation_id="equity_profile")
def profile(ticker: str) -> dict:
    """Company name, statement source, currency, fiscal years and data completeness."""
    cc = store.get_company(ticker)
    d = cc.data
    comp = store.completeness(d)
    return {
        "ticker": d.ticker, "company": d.name, "source": d.source, "currency": d.currency,
        "fiscal_years": [f"FY{p.fiscal_year}" for p in d.periods],
        "period_end": d.periods[-1].end.isoformat(), "financial_sector": d.financial_sector,
        "stale": cc.stale, "partial": comp.partial, "notes": comp.notes,
    }


@router.get("/{ticker}/statement/{kind}", operation_id="equity_statement", response_model=ArtifactSummary)
def statement(ticker: str, kind: StatementKind) -> ArtifactSummary:
    """Register an annual statement artifact (income, balance or cashflow), up to 6 fiscal years."""
    return service.build_statement(ticker, kind)


@router.get("/{ticker}/health", operation_id="equity_health", response_model=ArtifactSummary)
def health(ticker: str) -> ArtifactSummary:
    """Register a health artifact: ROIC, FCF margin, leverage, coverage, CAGRs with 1–5 bands."""
    return service.build_health(ticker)


@router.get("/{ticker}/dcf", operation_id="equity_dcf", response_model=ArtifactSummary)
def dcf(
    ticker: str,
    wacc: float | None = Query(default=None, description=_WACC),
    terminal_growth: float | None = Query(default=None, description=_TG),
    growth: float | None = Query(default=None, description=_G),
) -> ArtifactSummary:
    """Register a DCF artifact with its WACC × terminal-growth sensitivity grid (Python defaults unless overridden)."""
    return service.build_dcf(ticker, wacc, terminal_growth, growth)


@router.post("/{ticker}/dcf/recompute", operation_id="equity_dcf_recompute")
def dcf_recompute(ticker: str, req: RecomputeRequest) -> dict:
    """Recompute the DCF grid for slider values (renderer only; no artifact, not an MCP tool)."""
    return service.recompute_dcf(ticker, req.wacc, req.terminal_growth, req.growth)
